import type { EspnWriteKind, EspnWriteStatus } from "../execution/espn-writes";
import { slotLabel } from "../names/display-names";
import type { LineupState, ReviewReason } from "./lifecycle";

// One source for why a request is with the commissioner (copy table 1, S2): the queue's pill, the
// commissioner's one fact (queue row, request detail, alert email) and the manager's sentence.
// Callers pass names, times and amounts already formatted for their reader.

export const REASON_PILLS: Record<ReviewReason, string> = {
  automation_off: "Automation off",
  not_allowlisted: "Not ticked",
  rearrangement: "Rearrangement",
  suspension: "Suspension",
  stale: "Lineup changed",
  ambiguous: "Check ESPN",
  lineup_failed: "Lineup failed",
  adjustment_failed: "Adjustment failed",
  adjustment_held_rules: "Adjustment held",
  adjustment_changed: "Adjustment changed",
  expired: "Expired",
  week_ended: "Week ended",
  playoffs: "Playoffs",
  next_week_full: "Next week full",
};

export type ReasonFacts = {
  // The injured starter's surname.
  starter: string;
  week: number;
  // The other starters a rearrangement moves, each to the slot it takes.
  moves?: readonly { name: string; slot: string }[];
  // When ESPN refused the lineup change, and ESPN's own answer ("HTTP 409 TRAN_…") when kept.
  at?: string | null;
  espnAnswer?: string | null;
  // The adjustment ESPN refused, and a changed one's amount when approved and now.
  sent?: string | null;
  approved?: string | null;
  held?: string | null;
  // The first rule that differed, in `ruleMismatchWords`' words, and how many more.
  mismatch?: { first: string; more: number } | null;
  // What InjurySub knows of ESPN when it couldn't finish: the lineup, and whether ESPN may hold an
  // adjustment it sent.
  lineup?: LineupKnown;
  adjustmentMayBeOnEspn?: boolean;
  // The test run on team 1, whose own page says what it left on ESPN.
  proving?: boolean;
  hours?: number;
  filed?: string | null;
  // The players the swap would take off IR in a full next week, by surname; the starter when unknown.
  offIr?: readonly string[];
};

export type LineupKnown = "done" | "unclear" | "untouched";

// Untouched only while no lineup change left for ESPN: one it declined or never answered can still
// land after a readback showed nothing.
export function lineupKnownOf(
  state: LineupState,
  writes: readonly { kind: EspnWriteKind; status: EspnWriteStatus }[]
): LineupKnown {
  if (state === "verified") return "done";
  const sent = writes.some(({ kind, status }) => kind === "lineup" && status !== "recorded_only");
  return sent ? "unclear" : "untouched";
}

// A rule the league's ESPN settings break, one way everywhere.
export type RuleMismatchFacts =
  | { kind: "setting"; setting: string; espn: string; expected: string }
  | { kind: "day-points"; name: string; espnPoints: number; formulaPoints: number };

export function ruleMismatchWords(mismatch: RuleMismatchFacts): string {
  return mismatch.kind === "setting"
    ? `${mismatch.setting} is ${mismatch.espn} on ESPN; InjurySub expects ${mismatch.expected}`
    : `${mismatch.name} scored ${mismatch.espnPoints} on ESPN; InjurySub's formula gives ${mismatch.formulaPoints}`;
}

const COUNT_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

function movesSentence(moves: readonly { name: string; slot: string }[]): string {
  if (moves.length === 0) return "Other starters would move.";
  const count = COUNT_WORDS[moves.length] ?? String(moves.length);
  const list = moves.map(({ name, slot }) => `${name} to ${slotLabel(slot)}`).join(", ");
  const starters = moves.length === 1 ? "starter" : "starters";
  return `${count} other ${starters} would move: ${list}.`;
}

function heldSentence(mismatch: ReasonFacts["mismatch"]): string {
  if (mismatch === null || mismatch === undefined) return "Lineup done. League rules differ.";
  const more = mismatch.more > 0 ? `; and ${mismatch.more} more` : "";
  return `Lineup done. ${mismatch.first}${more}.`;
}

const MAY_BE_ON_ESPN = "Lineup done. The adjustment may already be on ESPN.";

// The commissioner's fact for a reason, or null where the pill says it all.
export function commissionerReasonFact(reason: ReviewReason, facts: ReasonFacts): string | null {
  const unfinished = reason === "ambiguous" || reason === "adjustment_failed";
  if (facts.proving && unfinished) return "The test run stopped partway.";
  switch (reason) {
    case "automation_off":
    case "not_allowlisted":
    case "playoffs":
      return null;
    case "rearrangement":
      return movesSentence(facts.moves ?? []);
    case "suspension":
      return `${facts.starter} is suspended, not OUT.`;
    case "stale":
      return facts.lineup === "untouched"
        ? "Lineup changed on ESPN after the request; nothing was sent."
        : "Lineup changed on ESPN after the request.";
    case "ambiguous":
      if (facts.adjustmentMayBeOnEspn) return MAY_BE_ON_ESPN;
      if (facts.lineup === "done") return "Lineup done; no adjustment was posted.";
      if (facts.lineup === "untouched")
        return "InjurySub failed on it five times; nothing was sent.";
      return "The lineup change may be on ESPN; no adjustment was posted.";
    case "lineup_failed": {
      const at = facts.at ? ` at ${facts.at}` : "";
      const answer = facts.espnAnswer ? ` (${facts.espnAnswer})` : "";
      return `ESPN refused the lineup change${at}${answer}; nothing else was sent.`;
    }
    case "adjustment_failed":
      if (facts.adjustmentMayBeOnEspn) return MAY_BE_ON_ESPN;
      return facts.sent
        ? `Lineup done; ESPN refused the ${facts.sent} adjustment.`
        : "Lineup done; no adjustment was posted.";
    case "adjustment_held_rules":
      return heldSentence(facts.mismatch);
    case "adjustment_changed":
      return facts.approved && facts.held
        ? `${facts.approved} when you approved, ${facts.held} now.`
        : null;
    case "expired": {
      const filed = facts.filed ? `; filed ${facts.filed}` : "";
      return `Waited ${facts.hours ?? 12} hours${filed}.`;
    }
    case "week_ended":
      return `Week ${facts.week} ended before it ran.`;
    case "next_week_full":
      return `${onIrFromNextWeek(facts)} from week ${facts.week + 1}, and that week's roster is full. Approve once a spot opens.`;
  }
}

// ESPN's answer to a refused write as the worker keeps it on the write's event: its status and
// error type only. Any other text (a parser's message quoting what ESPN sent) is left out.
const ESPN_ANSWER = /^HTTP \d{3}( [A-Z_]+)?$/;

export function espnAnswerOf(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || !("espnAnswer" in payload)) return null;
  const { espnAnswer } = payload;
  return typeof espnAnswer === "string" && ESPN_ANSWER.test(espnAnswer) ? espnAnswer : null;
}

function onIrFromNextWeek(facts: ReasonFacts): string {
  const names = facts.offIr && facts.offIr.length > 0 ? facts.offIr : [facts.starter];
  return names.length === 1
    ? `${names[0]} is on IR`
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are on IR`;
}

// The manager's sentence for why the request is with the commissioner; the panel's word already
// says it waits for them.
export function managerReasonSentence(
  reason: ReviewReason,
  words: { commissioner: string; starter: string; week: number } & Pick<
    ReasonFacts,
    "lineup" | "adjustmentMayBeOnEspn"
  >
): string {
  const { commissioner: c, starter, week } = words;
  switch (reason) {
    case "automation_off":
      return `${c} settles requests by hand for now.`;
    case "not_allowlisted":
      return `${c} settles your team's requests by hand for now.`;
    case "rearrangement":
      return `Other starters would have to move, so ${c} settles it by hand.`;
    case "suspension":
      return `${starter} is suspended, not OUT, so ${c} decides.`;
    case "stale":
      return words.lineup === "untouched"
        ? "Your ESPN lineup changed after you asked, so nothing was sent."
        : "Your ESPN lineup changed after you asked.";
    case "ambiguous":
      if (words.adjustmentMayBeOnEspn)
        return "Your lineup is done on ESPN; the adjustment may be too.";
      if (words.lineup === "done")
        return "Your lineup is done on ESPN; the adjustment isn't posted.";
      if (words.lineup === "untouched") return "InjurySub couldn't run it, so nothing was sent.";
      return "The lineup change may be on ESPN; the adjustment isn't posted.";
    case "lineup_failed":
      return "ESPN refused the lineup change, so nothing changed.";
    case "adjustment_failed":
      return words.adjustmentMayBeOnEspn
        ? "Your lineup is done on ESPN; the adjustment may be too."
        : "Your lineup is done on ESPN; the adjustment isn't posted.";
    case "adjustment_held_rules":
      return "Your lineup is done on ESPN. The league's ESPN settings differ from InjurySub's, so the adjustment is held.";
    case "adjustment_changed":
      return `Your lineup is done. The adjustment changed after ${c} approved it.`;
    case "expired":
      return "It waited 12 hours without running.";
    case "week_ended":
      return `Week ${week} ended before it ran.`;
    case "playoffs":
      return `In playoff weeks ${c} settles every request.`;
    case "next_week_full":
      return `${starter} is on IR from next week on ESPN, and your roster is full there. Open a spot on ESPN, then ${c} approves it.`;
  }
}
