import type { SubRequestRecord } from "@injurysub/db";
import {
  espnDayLabel,
  formatRecentMoment,
  shortNames,
  slotLabel,
  surname,
  swapName,
} from "@injurysub/domain";
import type { ManualSteps, Reversal } from "../../lib/server/commish";
import { pacificCalendarDate } from "../../lib/server/pacific-time";

type Reading = { zone: string; now: Date };
type Request = Pick<
  SubRequestRecord,
  | "teamId"
  | "injuredPlayerId"
  | "injuredName"
  | "replacementName"
  | "requestMoment"
  | "requestDay"
  | "matchupPeriodId"
  | "lineupState"
>;

export type HandStepWords = {
  title: string;
  text?: string;
  done?: boolean;
  moves?: { playerId: number; text: string; out: boolean }[];
  // A value to type on ESPN, with what it is for the Copy button.
  value?: { text: string; long?: boolean; what: string };
};

// A note may open with a link to the request it names.
export type HandNote = {
  tone: "stop" | "warn";
  text: string;
  request?: { requestId: string; name: string };
};

export type ByHandWords =
  | { kind: "none" }
  | { kind: "unreadable"; readAt: string }
  | { kind: "steps"; readAt: string; notes: HandNote[]; steps: HandStepWords[] };

const when = (instant: Date, reading: Reading) =>
  formatRecentMoment(instant, reading.zone, reading.now);
// "Glass Cannons' pairing", "Team 4's pairing".
const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

// A value as it's typed on ESPN: one decimal, a minus where negative, no plus.
export function enteredPoints(tenths: number): string {
  return (tenths / 10).toFixed(1).replace("-", "−");
}

function signed(tenths: number): string {
  return tenths > 0 ? `+${enteredPoints(tenths)}` : enteredPoints(tenths);
}

// The calendar date of an ESPN day, counted from the day the request was made.
export function dayLabel(request: Pick<Request, "requestMoment" | "requestDay">, day: number) {
  const asked = pacificCalendarDate(request.requestMoment);
  const shifted = new Date(
    Date.parse(`${asked}T00:00:00Z`) + (day - request.requestDay) * 86_400_000
  );
  return espnDayLabel(shifted.toISOString().slice(0, 10));
}

// The form asks the day only for a lineup InjurySub didn't read back itself.
const DONE_STEP = (request: Request): HandStepWords => ({
  title: "Then settle it here",
  ...(request.lineupState === "verified"
    ? {}
    : { text: `Give the first day ESPN showed ${surname(request.replacementName)} active.` }),
});

const CHECK_FIRST: HandNote = {
  tone: "warn",
  text: "This adjustment may be on ESPN already. Check its note and total first.",
};

// What the commissioner does by hand on ESPN (FS-DETAIL-7, -8, -24, FM-DETAIL-1 to -5), from
// ESPN as the page read it.
export function byHandWords(
  { steps, request, team }: { steps: ManualSteps; request: Request; team: string },
  reading: Reading
): ByHandWords {
  if (steps.status === "not_needed") return { kind: "none" };
  if (steps.status === "unavailable" && steps.reason === "espn_unreachable") {
    return { kind: "unreadable", readAt: `Read failed ${when(steps.readAt, reading)}` };
  }
  const readAt = `From ESPN ${when(steps.readAt, reading)}`;
  if (steps.status === "unavailable") {
    if (steps.deltaTenths === null) {
      const text =
        "ESPN is past this week, so the adjustment can't be computed. Set an override first.";
      return {
        kind: "steps",
        readAt,
        notes: [{ tone: "stop", text }, ...(steps.mayBeOnEspn ? [CHECK_FIRST] : [])],
        steps: [DONE_STEP(request)],
      };
    }
    return {
      kind: "steps",
      readAt,
      notes: [
        {
          tone: "stop",
          text: "ESPN is past this week, so only the adjustment can go on.",
        },
        ...(steps.mayBeOnEspn ? [CHECK_FIRST] : []),
      ],
      steps: [
        {
          title: "Adjustment on ESPN's Scoreboard",
          text: `Open Matchup ${request.matchupPeriodId}, then Adjust Scoring on ${possessive(team)} pairing, and add this request's ${signed(steps.deltaTenths)} to the adjustment already there.`,
        },
        DONE_STEP(request),
      ],
    };
  }
  return {
    kind: "steps",
    readAt,
    notes: readyNotes(steps, request),
    steps: readySteps(steps, request, team, reading),
  };
}

type Ready = Extract<ManualSteps, { status: "ready" }>;

function readyNotes(steps: Ready, request: Request): HandNote[] {
  const starter = surname(request.injuredName);
  const notes: HandNote[] = [];
  if (steps.lineupNoLongerFits !== null) {
    notes.push({
      tone: "stop",
      text: `${starter} is no longer starting on ESPN (he's at ${slotLabel(steps.lineupNoLongerFits.starterSlot)}).`,
    });
  }
  if (steps.onEspnTenths !== null) {
    const there = `ESPN's note already has this request's ${signed(steps.onEspnTenths)}`;
    notes.push(
      steps.adjustment === null
        ? {
            tone: "stop",
            text: `${there}, and the adjustment there is ${enteredPoints(steps.sideTenths)}. Don't add it again.`,
          }
        : { tone: "warn", text: `${there}; your override changes it.` }
    );
  } else if (steps.adjustment === null && steps.heldForEarlier !== null) {
    const { requestId, settled } = steps.heldForEarlier;
    notes.push({
      tone: "stop",
      request: { requestId, name: swapName(steps.heldForEarlier) },
      text: settled
        ? "moved the same player and can't be counted. Set an override first."
        : "moved the same player and isn't settled. Settle it first, or set an override.",
    });
  } else if (steps.adjustment === null) {
    notes.push({
      tone: "stop",
      text: "No adjustment is owed.",
    });
  }
  if (steps.adjustment?.reason === null) {
    notes.push({
      tone: "warn",
      text: "This entry would take ESPN's note past 1,000 characters. Shorten the older entries first.",
    });
  }
  if (steps.mayBeOnEspn && steps.adjustment !== null) notes.push(CHECK_FIRST);
  return notes;
}

function readySteps(
  steps: Ready,
  request: Request,
  team: string,
  reading: Reading
): HandStepWords[] {
  const result: HandStepWords[] = [];
  const lineup = lineupStep(steps, request, team, reading);
  if (lineup !== null) result.push(lineup);
  const { adjustment } = steps;
  if (adjustment !== null) {
    const already = alreadyThere(adjustment, steps.onEspnTenths);
    result.push({
      title: "Adjustment on ESPN's Scoreboard",
      text: `Open Matchup ${adjustment.matchupPeriodId}, then Adjust Scoring on ${possessive(adjustment.teamName)} pairing. Enter ${enteredPoints(adjustment.enterTenths)}${already}.`,
      value: { text: enteredPoints(adjustment.enterTenths), what: "the adjustment" },
    });
    result.push(noteStep(adjustment.reason));
  }
  result.push(DONE_STEP(request));
  return result;
}

// How the value to enter comes from what ESPN has: this request's amount added, or changed.
function alreadyThere(
  { currentTenths, deltaTenths }: NonNullable<Ready["adjustment"]>,
  onEspnTenths: number | null
): string {
  const current = enteredPoints(currentTenths);
  if (onEspnTenths !== null) {
    return `: ${current} there now, with this request's ${signed(onEspnTenths)} changed to ${signed(deltaTenths)}`;
  }
  return currentTenths === 0
    ? ""
    : `: ${current} already there, plus this request's ${signed(deltaTenths)}`;
}

function lineupStep(
  steps: Ready,
  request: Request,
  team: string,
  reading: Reading
): HandStepWords | null {
  const title = `Lineup, ${team}, ${dayLabel(request, steps.effectiveDay)}`;
  if (steps.lineupDoneAt !== null) {
    return { title, text: `Done: on ESPN ${when(steps.lineupDoneAt, reading)}.`, done: true };
  }
  if (steps.lineupMoves.length === 0) return null;
  const short = shortNames(steps.lineupMoves.map((move) => move.name));
  return {
    title,
    text: "In League Manager tools, edit the lineup for that day.",
    moves: steps.lineupMoves.map((move) => ({
      playerId: move.playerId,
      text: `${short(move.name)} ${slotLabel(move.fromSlot)} → ${slotLabel(move.toSlot)}`,
      out: move.playerId === request.injuredPlayerId,
    })),
  };
}

function noteStep(reason: string | null): HandStepWords {
  const title = "Note (the whole league sees it on ESPN)";
  if (reason === null) return { title };
  if (reason === "") return { title, text: "Clear it: this swap's entry was the only one." };
  return {
    title,
    text: `Newest entry last. ${reason.length.toLocaleString("en-US")} of 1,000 characters.`,
    value: { text: reason, long: true, what: "the note" },
  };
}

// A done request's reversal (FS-DETAIL-15): the value that takes its amount back off ESPN.
export function reverseWords({
  request,
  team,
  reversal,
}: {
  request: Request;
  team: string;
  reversal: Reversal;
}): { text: string; value: string } {
  const value = enteredPoints(reversal.enterTenths);
  const gone = "ESPN's note doesn't name this swap, so check its adjustment is still there. ";
  return {
    text: `${reversal.inNote ? "" : gone}On ESPN's Scoreboard, open Matchup ${request.matchupPeriodId}, then Adjust Scoring on ${possessive(team)} pairing. Set their adjustment to ${value} (now ${enteredPoints(reversal.currentTenths)}) and take this swap out of the note. The lineup stays unless you change it on ESPN.`,
    value,
  };
}
