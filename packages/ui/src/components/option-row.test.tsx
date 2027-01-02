import { describe, expect, it } from "vitest";
import { elementsByTag, elementsWithClass, renderMarkup, textOf } from "../test-support";
import { Note } from "./note";
import { OptionRow, type OptionStats } from "./option-row";

const STATS: OptionStats = {
  seasonAverage: "27.8",
  gamesLeft: "3",
  gameDays: "Fri, Sat, Sun",
  wontCount: "38.7",
  projected: "83",
};

const REID = {
  name: "Naz Reid",
  team: "MIN",
  face: { src: "/faces/reid.png" },
  meta: "MIN · PF/C",
  stats: STATS,
  href: "/app/requests/new?injured=1&replacement=2",
  label: "Naz Reid, ready now, projected 83 points",
};

const text = (html: string) => textOf(html).replaceAll("&#x27;", "'");

describe("OptionRow", () => {
  it("links to Confirm, named for the outcome, his numbers labelled in columns", () => {
    const html = renderMarkup(<OptionRow {...REID} />);

    expect(elementsWithClass(html, "orow")[0]).toEqual({
      tag: "a",
      attributes: {
        class: "orow",
        style: "--team:var(--team-min)",
        href: REID.href,
        "aria-label": REID.label,
      },
    });
    expect(text(html)).toBe(
      "Naz ReidMIN · PF/CSeason avg27.8Games left3 Fri, Sat, SunWon't count38.783if you swap"
    );
  });

  it("strikes out the points that won't count, and has a dash where there are none", () => {
    expect(elementsByTag(renderMarkup(<OptionRow {...REID} />), "s")).toHaveLength(1);

    const none = renderMarkup(<OptionRow {...REID} stats={{ ...STATS, wontCount: null }} />);
    expect(elementsByTag(none, "s")).toEqual([]);
    expect(text(none)).toContain("Won't count—");
  });

  it("has a dash for a player whose projection can't be told", () => {
    const html = renderMarkup(<OptionRow {...REID} stats={{ ...STATS, projected: null }} />);

    expect(text(html)).toContain("—if you swap");
  });

  it("gives a live game its own line with the dot, and puts the notes last", () => {
    const note = <Note kind="move">Takes the open UTIL.</Note>;
    const html = renderMarkup(<OptionRow {...REID} live="Live, Q3 @ HOU" notes={note} />);

    expect(elementsWithClass(renderMarkup(<OptionRow {...REID} />), "live")).toEqual([]);
    expect(elementsWithClass(html, "live")).toHaveLength(1);
    expect(text(html)).toContain("MIN · PF/CLive, Q3 @ HOUSeason avg");
    expect(text(html)).toMatch(/Takes the open UTIL\.$/);
  });

  it("is no link and has no numbers when the player isn't valid", () => {
    const html = renderMarkup(<OptionRow {...REID} href={undefined} stats={undefined} />);

    expect(elementsWithClass(html, "orow")[0]).toEqual({
      tag: "div",
      attributes: { class: "orow is-not-valid", style: "--team:var(--team-min)" },
    });
    expect(text(html)).toBe("Naz ReidMIN · PF/C");
  });
});
