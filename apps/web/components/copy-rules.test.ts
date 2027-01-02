import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

// The owner's words for the app (FS-APP-7, FS-APP-9, FS-APP-10, FS-SHELL-10), checked over every
// copy module's text: its string literals, never its imports, identifiers or comments. A new
// copy module under these folders is scanned without being listed. Views join the scan as they
// are rebuilt, by their rendered markup.
const webRoot = new URL("../", import.meta.url).pathname;

type Rule = {
  name: string;
  pattern: RegExp;
  managerOnly?: boolean;
  outsideSignIn?: boolean;
  // Views that can't follow the rule, each with its reason.
  exempt?: string[];
};

// The views rebuilt so far, scanned by their own text (JSX text and string literals).
const REBUILT_VIEWS = [
  "components/shell/shell.tsx",
  "components/shell/full-state.tsx",
  "app/(auth)/login/login-view.tsx",
  "components/board/board-view.tsx",
  "components/board/option-groups.tsx",
  "components/board/starter-view.tsx",
  "components/board/confirm-unread.tsx",
  "components/board/confirm-view.tsx",
  "components/board/request-page-view.tsx",
  "components/board/live-request.tsx",
  "components/board/request-rows.tsx",
  "components/board/requests-list-view.tsx",
  "app/(app)/app/loading.tsx",
  "app/(app)/app/requests/(list)/loading.tsx",
  "components/commish/queue-view.tsx",
  "components/commish/request-detail-view.tsx",
  "components/commish/detail-panels.tsx",
  "app/(commish)/commish/requests/(queue)/loading.tsx",
];

const RULES: Rule[] = [
  { name: '"swap", never "substitution" or "sub"', pattern: /\bsubstitut|\bsubs?\b/i },
  { name: '"Team", never "board" or "dashboard"', pattern: /\b(board|dashboard)\b/i },
  // "Link your account" (to a team) is the canvas's verb, not a link sent (Board · no team).
  { name: "no links: InjurySub sends none", pattern: /\blinks?\b(?! your account)|\bclick/i },
  // "Day {manager} asked" (filing for a manager) names a person's day, not ESPN's day number.
  { name: 'no "Day N"', pattern: /\bday (\d|\$\{(?!…\} asked))/i },
  { name: '"Week {N}", never "Matchup {N}"', pattern: /\bmatchup (\d|\$\{)/i, managerOnly: true },
  {
    name: 'the commissioner by name, never "your commissioner"',
    pattern: /\byour commissioner\b/i,
    managerOnly: true,
    outsideSignIn: true,
    // The full pages show when nothing could be read, the commissioner's name included.
    exempt: ["components/shell/full-state.tsx"],
  },
];

// The glossary's one name per concept (owner, 2026-11-17; copy table 1, S3), over every source a
// reader's words come from: web pages and components, the shared components, the emails and the
// worker's misuse sentences. A string with no space in it is a value in code (a status, a slot,
// an event name), not copy, so it isn't read against these.
const GLOSSARY_RULES: Rule[] = [
  {
    name: 'InjurySub, never "the worker", "swap runner" or "the app"',
    pattern: /\bworker\b|\bswap runner\b|\bthe app\b/i,
  },
  { name: '"rejected", never "declined"', pattern: /\bdeclin/i },
  { name: '"adjustment", never "amount"', pattern: /\bamount\b/i },
  {
    name: '"the queue" and "Needs you", never "your queue" or "comes to you"',
    pattern: /\byour queue\b|InjurySub['’]s queue|\bcomes? to you\b/i,
  },
  {
    // "Post the adjustment by hand" is a step, not settling the request; proving is "marked done"
    // from Settings, which is no request at all.
    name: '"settles it by hand", never "mark done by hand", "done by" or "makes it by hand"',
    pattern:
      /\bmark(ed)? done by hand\b|\bdone by\b|\bcompleted by hand\b|\b(make|makes|making|handle|handles)\b[^.]*\bby hand\b/i,
  },
  {
    name: '"ticked", never "allowlist", "enabled" or "list of teams"',
    pattern: /\ballowlist|\benabled\b|\blist of teams\b/i,
  },
  {
    name: '"the ESPN cookie", never "ESPN access" or "access refused"',
    pattern: /\bESPN access\b|InjurySub['’]s access|\baccess refused\b/i,
  },
  { name: '"BN" for the bench, never ESPN\'s "BE"', pattern: /\bBE\b/ },
  { name: 'no "on our side"', pattern: /\bon our side\b/i },
];

function filesUnder(directory: string, keep: (path: string) => boolean): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : filesUnder(path, keep);
    return keep(path) ? [path] : [];
  });
}

const isTest = (path: string) => /\.test\.tsx?$|test-support/.test(path);
const isSource = (path: string) => /\.tsx?$/.test(path) && !path.endsWith(".d.ts") && !isTest(path);

// Copy modules: the components' plain modules (labels, "-text", formatters) and every
// status-messages file.
function copyModules(): string[] {
  const components = filesUnder(
    join(webRoot, "components"),
    (path) => path.endsWith(".ts") && !isTest(path)
  );
  const statuses = filesUnder(join(webRoot, "app"), (path) => path.endsWith("/status-messages.ts"));
  return [...components, ...statuses, ...REBUILT_VIEWS.map((path) => join(webRoot, path))];
}

const repoRoot = new URL("../../../", import.meta.url).pathname;

function glossaryScope(): string[] {
  return [
    ...filesUnder(join(webRoot, "app"), isSource),
    ...filesUnder(join(webRoot, "components"), isSource),
    ...filesUnder(join(repoRoot, "packages/ui/src"), isSource),
    ...filesUnder(join(repoRoot, "packages/email/src"), isSource),
    join(repoRoot, "apps/worker/src/monitor/alert-text.ts"),
    join(repoRoot, "apps/worker/src/monitor/findings.ts"),
  ];
}

// The text of every string and template literal a reader could see: not a module name in an
// import or export, and not a literal in a type (`Exclude<Status, "board">`).
function textsIn(code: string, path: string): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const texts: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    // Class names are styling, not words a reader sees.
    if (ts.isJsxAttribute(node) && node.name.getText() === "className") return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) texts.push(node.text);
    if (ts.isJsxText(node) && node.text.trim() !== "") texts.push(node.text.trim());
    // A template reads whole, with "${…}" where each value goes, so "Matchup ${n}" is seen.
    if (ts.isTemplateExpression(node)) {
      const spans = node.templateSpans.map((span) => `\${…}${span.literal.text}`);
      texts.push(node.head.text + spans.join(""));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return texts;
}

const textsOf = (path: string) => textsIn(readFileSync(path, "utf8"), path);

function audienceOf(path: string): { manager: boolean; signIn: boolean } {
  return { manager: !/\/commish\/|\(commish\)/.test(path), signIn: path.includes("(auth)") };
}

describe("the app's copy", () => {
  it("scans the copy modules", () => {
    const modules = copyModules().map((path) => relative(webRoot, path));

    expect(modules).toContain("app/(app)/app/status-messages.ts");
    expect(modules).toContain("app/(auth)/login/status-messages.ts");
    expect(modules).toContain("components/commish/proving-text.ts");
    expect(modules).toContain("components/commish/automation-copy.ts");
  });

  it.each(RULES)("keeps the rule: $name", (rule) => {
    const breaches = copyModules().flatMap((path) => {
      const { manager, signIn } = audienceOf(path);
      if (rule.managerOnly && !manager) return [];
      if (rule.outsideSignIn && signIn) return [];
      if (rule.exempt?.includes(relative(webRoot, path))) return [];
      return textsOf(path)
        .filter((text) => rule.pattern.test(text))
        .map((text) => `${relative(webRoot, path)}: ${text}`);
    });

    expect(breaches).toEqual([]);
  });

  it("scans every page, component, email and misuse sentence for the glossary", () => {
    const scope = glossaryScope().map((path) => relative(repoRoot, path));

    expect(scope).toEqual(
      expect.arrayContaining([
        "apps/web/components/commish/proving-view.tsx",
        "apps/web/components/commish/settings-form.tsx",
        "apps/web/components/commish/filing-view.tsx",
        "apps/web/components/commish/alerts-view.tsx",
        "packages/ui/src/components/health-panel.tsx",
        "packages/email/src/notices.ts",
        "apps/worker/src/monitor/alert-text.ts",
      ])
    );
  });

  it.each(GLOSSARY_RULES)("keeps the glossary: $name", (rule) => {
    const breaches = glossaryScope().flatMap((path) =>
      textsOf(path)
        .filter((text) => /\s/.test(text) && rule.pattern.test(text))
        .map((text) => `${relative(repoRoot, path)}: ${text}`)
    );

    expect(breaches).toEqual([]);
  });

  it("reads a rebuilt view's own text", () => {
    const view = 'export const V = () => <p title="Week 3">Open the dashboard</p>;';

    expect(textsIn(view, "sample.tsx")).toEqual(["Week 3", "Open the dashboard"]);
  });

  it("scans the rebuilt views", () => {
    const modules = copyModules().map((path) => relative(webRoot, path));

    expect(modules).toEqual(expect.arrayContaining(REBUILT_VIEWS));
  });

  it.each([
    ['"Week {N}", never "Matchup {N}"', "const week = (n: number) => `Open Matchup ${n} on ESPN`;"],
    ['no "Day N"', "const day = (n: number) => `Counts for Day ${n}`;"],
  ])("keeps the rule %s when the number is put into a template", (name, code) => {
    const rule = RULES.find((each) => each.name === name);

    expect(rule).toBeDefined();
    expect(textsIn(code, "sample.ts").filter((text) => rule?.pattern.test(text))).toHaveLength(1);
  });

  // FS-APP-14: a team's number stands in for its name only through domain's `teamName`, so no web
  // or email source writes "Team ${…}" itself.
  it('leaves "Team {id}" to the one name helper', () => {
    const emailRoot = new URL("../../../packages/email/src/", import.meta.url).pathname;
    const sources = [
      ...filesUnder(join(webRoot, "app"), isSource),
      ...filesUnder(join(webRoot, "components"), isSource),
      ...filesUnder(join(webRoot, "lib"), isSource),
      ...filesUnder(emailRoot, isSource),
    ];
    const breaches = sources.flatMap((path) =>
      textsOf(path)
        .filter((text) => /\bTeam \$\{…\}/.test(text))
        .map((text) => `${relative(webRoot, path)}: ${text}`)
    );

    expect(sources.length).toBeGreaterThan(100);
    expect(breaches).toEqual([]);
  });

  // The filing form's "Day Dana asked" names a person's day, not ESPN's day number.
  it('spares "Day {manager} asked" from the "Day N" rule', () => {
    const rule = RULES.find((each) => each.name === 'no "Day N"');
    const code = "const label = (who: string) => `Day ${who} asked`;";

    expect(textsIn(code, "sample.ts").filter((text) => rule?.pattern.test(text))).toEqual([]);
  });
});
