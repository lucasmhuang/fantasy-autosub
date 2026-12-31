import { describe, expect, it } from "vitest";
import type { RequestView, TrackerTimes } from "../../lib/server/request-view";
import {
  changedLineupSentence,
  recordText,
  requestStatusPanel,
  trackerSteps,
} from "./request-copy";

type Found = Extract<RequestView, { status: "found" }>;

const PT = "America/Los_Angeles";
const NOW = new Date("2026-10-28T02:00:00.000Z");
const ASKED = new Date("2026-10-28T01:41:00.000Z");
const at = (minute: number) => new Date(Date.UTC(2026, 9, 28, 1, minute));
const NO_TIMES: TrackerTimes = {
  checkedAt: null,
  lineupSentAt: null,
  lineupVerifiedAt: null,
  adjustmentSentAt: null,
  adjustmentVerifiedAt: null,
  completedAt: null,
};

const view = (request: Partial<Found["request"]> = {}, fields: Partial<Found> = {}): Found => ({
  status: "found",
  request: {
    requestId: "44444444-4444-4444-8444-444444444444",
    status: "queued",
    reviewReason: null,
    refusalReason: null,
    injuredPlayerId: 6606,
    injuredName: "Damian Lillard",
    injuredSlot: "G",
    replacementPlayerId: 5144091,
    replacementName: "Jeremiah Fears",
    filedAt: ASKED,
    requestMoment: ASKED,
    requestDay: 8,
    matchupPeriodId: 2,
    adjustmentTenths: -878,
    adjustmentIsFinal: false,
    overridden: false,
    effectiveDay: null,
    rehearsal: false,
    ...request,
  },
  breakdown: [],
  commissionerReason: null,
  lineup: "untouched",
  adjustmentMayBeOnEspn: false,
  canWithdraw: true,
  delayed: false,
  notStarted: false,
  adjustmentNotSent: false,
  sentEdit: null,
  moves: null,
  tracker: NO_TIMES,
  ahead: null,
  alertEmail: { state: "unknown" },
  events: [],
  refusal: null,
  creditGivenBackFor: null,
  ...fields,
});

const panel = (found: Found) =>
  requestStatusPanel(found, { zone: PT, now: NOW, commissioner: "Sam" });

describe("requestStatusPanel", () => {
  // Copy table 1, S1: each slot a different fact, or empty.
  it("says only what's ahead while it's in line, naming only the team's own request", () => {
    expect(
      panel(view({}, { ahead: { kind: "own", title: "Kessler in for Booker" } }))
    ).toMatchObject({
      tone: "busy",
      word: "In line",
      who: "",
      sentence: "After Kessler in for Booker.",
    });
    expect(panel(view({}, { ahead: { kind: "other" } })).sentence).toBe(
      "After another team's request."
    );
    expect(panel(view({}))).toMatchObject({ word: "In line", who: "", sentence: "" });
  });

  it("says when it's delayed by ESPN's access or not started while InjurySub is down", () => {
    expect(panel(view({}, { delayed: true }))).toMatchObject({
      word: "Delayed",
      who: "Sam renews the ESPN cookie",
      sentence: "Fears's points count from 6:41 PM PT.",
    });
    expect(panel(view({}, { notStarted: true }))).toMatchObject({
      tone: "neutral",
      word: "Not started",
      who: "InjurySub is down",
      sentence: "Fears's points count from 6:41 PM PT.",
    });
    expect(panel(view({}, { adjustmentNotSent: true }))).toMatchObject({
      word: "Lineup done",
      who: "InjurySub is down",
      sentence: "The adjustment posts when it's back.",
    });
  });

  // FS-REQUEST-18, FM-REQUEST-2: a run that ESPN stopped answering never reads as progressing;
  // "In progress" stays its word, as the canvas draws it (owner, 2026-11-16).
  it("says ESPN stopped answering mid-run, never that it's usually quick", () => {
    const stalled = (tracker: Partial<TrackerTimes>) =>
      panel(
        view(
          { status: "executing" },
          { delayed: true, tracker: { ...NO_TIMES, checkedAt: at(41), ...tracker } }
        )
      );

    expect(stalled({ lineupSentAt: at(41) })).toMatchObject({
      tone: "busy",
      word: "In progress",
      who: "",
      sentence: "ESPN stopped answering after the lineup change.",
    });
    expect(stalled({}).sentence).toBe("ESPN stopped answering.");
    expect(panel(view({ status: "executing" }))).toMatchObject({ who: "", sentence: "" });
  });

  it("says what waiting on the commissioner means, and when they were emailed", () => {
    expect(
      panel(view({ status: "awaiting_approval" }, { alertEmail: { state: "sent", at: at(41) } }))
    ).toMatchObject({
      tone: "wait",
      word: "Waiting for Sam",
      who: "",
      sentence: "Fears's points count from 6:41 PM PT either way. Sam was emailed 6:41 PM PT.",
    });
    const unclear = { status: "needs_review", reviewReason: "ambiguous" } as const;
    const sent = { lineup: "done", adjustmentMayBeOnEspn: true } as const;
    expect(panel(view(unclear)).sentence).toContain("nothing was sent");
    expect(panel(view(unclear, sent)).sentence).toContain("the adjustment may be too");
    const review = panel(view({ status: "needs_review", reviewReason: "automation_off" }));
    expect(review.sentence).toContain("Sam settles requests by hand");
    expect(review.sentence).toContain("Fears's points count from 6:41 PM PT");
  });

  it("says done, never on a rehearsal, and the commissioner's own settling", () => {
    expect(
      panel(view({ status: "completed" }, { tracker: { ...NO_TIMES, completedAt: at(42) } }))
    ).toMatchObject({
      tone: "ok",
      word: "Done",
      who: "On ESPN 6:42 PM PT",
    });
    expect(panel(view({ status: "completed", rehearsal: true }))).toMatchObject({
      tone: "neutral",
      word: "Rehearsal",
      who: "",
      sentence: "Nothing was sent to ESPN.",
    });
    expect(panel(view({ status: "completed_manually" }))).toMatchObject({
      word: "Settled by hand",
      who: "",
      sentence: "",
    });
  });

  it("says why it stopped, freeing the starter or not", () => {
    expect(
      panel(view({ status: "rejected" }, { commissionerReason: "He played Monday." }))
    ).toMatchObject({
      word: "Rejected",
      who: "Lillard is free for a new request",
      sentence: 'Sam: "He played Monday."',
    });
    expect(panel(view({ status: "withdrawn" })).sentence).toBe("");
    expect(panel(view({ status: "reversed" })).who).toBe("");
    expect(
      panel(
        view(
          { status: "reversed" },
          { events: [{ at: at(55), type: "reversed", actor: "commissioner" }] }
        )
      ).sentence
    ).toBe("Reversed 6:55 PM PT; your ESPN lineup wasn't changed back.");
    expect(panel(view({ status: "refused", refusalReason: "not_out" }))).toMatchObject({
      word: "Refused",
      who: "",
      sentence: "That starter is no longer OUT on ESPN.",
    });
  });

  // FM-CONFIRM-1 to -5, in the past tense where the page may be read later (owner, 2026-11-16).
  it("says why Confirm was refused, from what ESPN showed then", () => {
    const refused = (refusalReason: string, refusal: Partial<NonNullable<Found["refusal"]>>) =>
      panel(
        view(
          { status: "refused", refusalReason },
          {
            refusal: { designation: null, replacementSlot: null, activeRequest: null, ...refusal },
          }
        )
      ).sentence;

    expect(refused("not_out", { designation: "DAY_TO_DAY" })).toBe(
      "That starter is no longer OUT on ESPN. When you confirmed, ESPN showed Lillard as day-to-day."
    );
    expect(refused("not_out", { designation: "SUSPENSION" })).toBe(
      "That starter is no longer OUT on ESPN. When you confirmed, ESPN showed Lillard as suspended."
    );
    expect(refused("not_out", { designation: "none" })).toBe(
      "That starter is no longer OUT on ESPN."
    );
    expect(refused("injured_not_starting", {})).toBe(
      "Lillard is no longer in your starting lineup on ESPN."
    );
    expect(refused("replacement_not_on_bench", { replacementSlot: "UTIL" })).toBe(
      "Fears is no longer on your bench (ESPN shows him at UTIL)."
    );
    expect(refused("replacement_not_on_bench", {})).toBe("Fears is no longer on your bench.");
    expect(
      refused("active_request_exists", {
        activeRequest: {
          requestId: "55555555-5555-4555-8555-555555555555",
          title: "Edey in for Lillard",
          status: "executing",
        },
      })
    ).toBe("Lillard already has a request this week: Edey in for Lillard, in progress.");
    expect(refused("week_over", {})).toBe("Week 2 ended before you confirmed.");
    expect(refused("after_final_game", {})).toBe(
      "The week's last game has ended, so no more requests this week. Next week's lineup can already be set on ESPN, before your players' first games."
    );
  });
});

// FS-REQUEST-17: the sent move named against the confirmed one.
describe("changedLineupSentence", () => {
  const move = (playerId: number, name: string, fromSlot: string, toSlot: string) => ({
    playerId,
    name,
    fromSlot,
    toSlot,
  });
  const swap = [
    move(6606, "Damian Lillard", "G", "BE"),
    move(5144091, "Jeremiah Fears", "BE", "G"),
  ];

  it("names the starter who moved instead of the one confirmed", () => {
    const sentEdit = {
      items: [...swap, move(1, "Lauri Markkanen", "F", "UTIL")],
      differsFromConfirmed: true,
      confirmed: [...swap, move(2, "Bam Adebayo", "UTIL", "C")],
    };

    expect(changedLineupSentence(view({}, { sentEdit }))).toBe(
      "Your ESPN lineup changed while this waited, so Markkanen moved to UTIL instead of Adebayo to C. Your score is the same."
    );
  });

  it("names every starter who moved, however many moved in the one confirmed", () => {
    const moved = [move(1, "Lauri Markkanen", "F", "UTIL"), move(2, "Bam Adebayo", "C", "F")];
    const sentenceFor = (items: typeof moved, confirmed: typeof moved) =>
      changedLineupSentence(
        view(
          {},
          {
            sentEdit: {
              items: [...swap, ...items],
              differsFromConfirmed: true,
              confirmed: [...swap, ...confirmed],
            },
          }
        )
      );

    expect(sentenceFor(moved, [])).toContain(
      "so Markkanen moved to UTIL and Adebayo to F too. Your score"
    );
    expect(sentenceFor(moved, [move(3, "Coby White", "G", "UTIL")])).toContain(
      "so Markkanen moved to UTIL and Adebayo to F instead of White to UTIL."
    );
    const [first, second] = moved as [(typeof moved)[0], (typeof moved)[0]];
    expect(sentenceFor(moved, [first])).toContain("so Adebayo moved to F too.");
    expect(sentenceFor([first], moved)).toContain("so Adebayo didn't move to F.");
    expect(sentenceFor([first, second], [first, move(3, "Coby White", "G", "F")])).toContain(
      "so Adebayo moved to F instead of White to F."
    );
    expect(sentenceFor([], moved)).toContain("so no other starter moved.");
    expect(sentenceFor([], [])).toContain("differs from the one you confirmed.");
  });

  it("says nothing when the edit sent is the one confirmed", () => {
    expect(
      changedLineupSentence(
        view({}, { sentEdit: { items: swap, differsFromConfirmed: false, confirmed: null } })
      )
    ).toBeNull();
  });
});

describe("trackerSteps", () => {
  it("marks each step done with its time, the next one active, and a skipped adjustment", () => {
    const steps = trackerSteps(
      "executing",
      { ...NO_TIMES, checkedAt: at(41), lineupSentAt: at(41) },
      { owed: true, zone: PT }
    );

    expect(steps).toEqual([
      { label: "Checked", state: "done", note: "6:41 PM PT" },
      { label: "Lineup", state: "active", note: "sent 6:41 PM PT" },
      { label: "Adjustment", state: "todo", note: "—" },
      { label: "Done", state: "todo", note: "—" },
    ]);
    expect(
      trackerSteps(
        "completed",
        {
          ...NO_TIMES,
          checkedAt: at(1),
          lineupSentAt: at(1),
          lineupVerifiedAt: at(1),
          completedAt: at(1),
        },
        { owed: false, zone: PT }
      )[2]
    ).toEqual({ label: "Adjustment", state: "skip", note: "not owed" });
  });
});

describe("recordText", () => {
  it("says each event as the manager reads it", () => {
    expect(recordText("request_filed", "Fears in for Lillard", "Sam")).toBe(
      "Asked: Fears in for Lillard"
    );
    expect(recordText("approved", "Fears in for Lillard", "Sam")).toBe("Sam approved");
    expect(recordText("lineup_verified", "Fears in for Lillard", "Sam")).toBe(
      "Lineup changed on ESPN"
    );
  });

  // IF-DETAIL-4: the commissioner approving their own team's request is marked so.
  it("marks a self-approval", () => {
    expect(recordText("approved", "Fears in for Lillard", "Sam", { selfApproval: true })).toBe(
      "Sam approved (self-approval)"
    );
  });

  // FS-REQUEST-15, without "posted": the commissioner enters a reversal on ESPN by hand, so the app
  // never sees it there (owner, 2026-11-16).
  it("gives a reversal's amount", () => {
    expect(recordText("reversed", "Fears in for Lillard", "Sam", { reversal: "+46.5" })).toBe(
      "Sam reversed it: +46.5"
    );
    expect(recordText("reversed", "Fears in for Lillard", "Sam")).toBe("Sam reversed it");
  });

  // Copy table 2: the commissioner by name, and the hours it waited.
  it("says an expired request waited 12 hours and went to the commissioner by name", () => {
    expect(recordText("expired", "Fears in for Lillard", "Sam")).toBe(
      "Waited 12 hours; sent to Sam"
    );
  });
});
