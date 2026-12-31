import type { SubRequestRecord } from "@injurysub/db";
import { describe, expect, it } from "vitest";
import type { ManualSteps } from "../../lib/server/commish";
import { byHandWords, reverseWords } from "./by-hand-copy";

const zone = "America/Los_Angeles";
const now = new Date("2026-11-17T05:00:00.000Z");
// 8:10 PM PT.
const t = new Date("2026-11-17T04:10:00.000Z");
const reading = { zone, now };

const request = {
  teamId: 4,
  injuredPlayerId: 6606,
  injuredName: "Jaylen Brown",
  replacementPlayerId: 7,
  replacementName: "Aaron Nesmith",
  requestMoment: new Date("2026-11-12T02:10:00.000Z"),
  requestDay: 23,
  matchupPeriodId: 4,
} as SubRequestRecord;

type Ready = Extract<ManualSteps, { status: "ready" }>;
const ready = (overrides: Partial<Ready> = {}): Ready => ({
  status: "ready",
  readAt: t,
  effectiveDay: request.requestDay,
  lineupMoves: [
    { playerId: 7, name: "Aaron Nesmith", fromSlot: "BE", toSlot: "F" },
    { playerId: 6606, name: "Jaylen Brown", fromSlot: "F", toSlot: "BE" },
  ],
  lineupNoLongerFits: null,
  lineupDoneAt: null,
  confirmedMoves: null,
  heldForEarlier: null,
  sideTenths: -120,
  onEspnTenths: null,
  mayBeOnEspn: false,
  adjustment: {
    matchupPeriodId: 4,
    teamName: "Half-Court Heroes",
    currentTenths: -120,
    deltaTenths: -194,
    enterTenths: -314,
    reason: "Injury sub: Nesmith for Brown, −19.4",
    reasonTooLong: false,
  },
  ...overrides,
});

const words = (steps: ManualSteps) =>
  byHandWords({ steps, request, team: "Half-Court Heroes" }, reading);

describe("byHandWords", () => {
  it("numbers the lineup, the adjustment, the note and marking it done, from ESPN as read", () => {
    const result = words(ready());

    expect(result).toMatchObject({ kind: "steps", readAt: "From ESPN 8:10 PM PT", notes: [] });
    expect(result.kind === "steps" && result.steps).toEqual([
      {
        title: "Lineup, Half-Court Heroes, Wed Nov 11",
        text: "In League Manager tools, edit the lineup for that day.",
        moves: [
          { playerId: 7, text: "Nesmith BN → F", out: false },
          { playerId: 6606, text: "Brown F → BN", out: true },
        ],
      },
      {
        title: "Adjustment on ESPN's Scoreboard",
        text: "Open Matchup 4, then Adjust Scoring on Half-Court Heroes' pairing. Enter −31.4: −12.0 already there, plus this request's −19.4.",
        value: { text: "−31.4", what: "the adjustment" },
      },
      {
        title: "Note (the whole league sees it on ESPN)",
        text: "Newest entry last. 36 of 1,000 characters.",
        value: { text: "Injury sub: Nesmith for Brown, −19.4", long: true, what: "the note" },
      },
      {
        title: "Then settle it here",
        text: "Give the first day ESPN showed Nesmith active.",
      },
    ]);
  });

  it("checks off a lineup already done on ESPN", () => {
    const result = words(ready({ lineupMoves: [], lineupDoneAt: t }));

    expect(result.kind === "steps" && result.steps[0]).toEqual({
      title: "Lineup, Half-Court Heroes, Wed Nov 11",
      text: "Done: on ESPN 8:10 PM PT.",
      done: true,
    });
  });

  it("says the lineup no longer fits, keeping the adjustment", () => {
    const result = words(ready({ lineupMoves: [], lineupNoLongerFits: { starterSlot: "BE" } }));

    expect(result.kind === "steps" && result.notes).toEqual([
      {
        tone: "stop",
        text: "Brown is no longer starting on ESPN (he's at BN).",
      },
    ]);
    expect(result.kind === "steps" && result.steps.map(({ title }) => title)).toEqual([
      "Adjustment on ESPN's Scoreboard",
      "Note (the whole league sees it on ESPN)",
      "Then settle it here",
    ]);
  });

  it("says when there's no adjustment, a note too long, or one held for an earlier credit", () => {
    const none = words(ready({ adjustment: null }));
    const tooLong = words(
      ready({ adjustment: { ...ready().adjustment!, reason: null, reasonTooLong: true } })
    );
    const earlier = {
      requestId: "e1",
      injuredName: "Jayson Tatum",
      replacementName: "Jaylen Brown",
      settled: false,
    };
    const held = words(ready({ adjustment: null, heldForEarlier: earlier }));
    const setByHand = words(
      ready({ adjustment: null, heldForEarlier: { ...earlier, settled: true } })
    );

    expect(none.kind === "steps" && none.notes).toEqual([
      { tone: "stop", text: "No adjustment is owed." },
    ]);
    expect(tooLong.kind === "steps" && tooLong.notes).toEqual([
      {
        tone: "warn",
        text: "This entry would take ESPN's note past 1,000 characters. Shorten the older entries first.",
      },
    ]);
    expect(tooLong.kind === "steps" && tooLong.steps[2]?.value).toBeUndefined();
    expect(held.kind === "steps" && held.notes[0]).toEqual({
      tone: "stop",
      request: { requestId: "e1", name: "Brown in for Tatum" },
      text: "moved the same player and isn't settled. Settle it first, or set an override.",
    });
    expect(setByHand.kind === "steps" && setByHand.notes[0]?.text).toContain("can't be counted");
  });

  it("says ESPN couldn't be read, or has moved past the matchup", () => {
    expect(words({ status: "unavailable", reason: "espn_unreachable", readAt: t })).toEqual({
      kind: "unreadable",
      readAt: "Read failed 8:10 PM PT",
    });
    const moved = words({
      status: "unavailable",
      reason: "week_moved_on",
      readAt: t,
      deltaTenths: -194,
      mayBeOnEspn: false,
    });
    expect(moved.kind === "steps" && moved.notes[0]?.text).toBe(
      "ESPN is past this week, so only the adjustment can go on."
    );
    expect(moved.kind === "steps" && moved.steps[0]).toEqual({
      title: "Adjustment on ESPN's Scoreboard",
      text: "Open Matchup 4, then Adjust Scoring on Half-Court Heroes' pairing, and add this request's −19.4 to the adjustment already there.",
    });
  });

  it("dates the lineup by the day its amount is for, not the day it was asked", () => {
    const later = words(ready({ effectiveDay: request.requestDay + 1 }));

    expect(later.kind === "steps" && later.steps[0]?.title).toBe(
      "Lineup, Half-Court Heroes, Thu Nov 12"
    );
  });

  it("gives nothing to enter for an amount ESPN's note already has, and what the side shows", () => {
    const there = words(ready({ adjustment: null, onEspnTenths: -404, sideTenths: -353 }));

    expect(there.kind === "steps" && there.notes).toEqual([
      {
        tone: "stop",
        text: "ESPN's note already has this request's −40.4, and the adjustment there is −35.3. Don't add it again.",
      },
    ]);
    expect(there.kind === "steps" && there.steps.some(({ value }) => value !== undefined)).toBe(
      false
    );
  });

  it("gives the corrected value when an override changes what ESPN already has", () => {
    const adjustment = {
      ...ready().adjustment!,
      ...{ currentTenths: -353, deltaTenths: -250, enterTenths: -199 },
    };
    const changed = words(ready({ adjustment, onEspnTenths: -404, sideTenths: -353 }));

    expect(changed.kind === "steps" && changed.notes[0]).toMatchObject({ tone: "warn" });
    const step = changed.kind === "steps" ? changed.steps[1] : undefined;
    expect(step?.text).toContain(
      "Enter −19.9: −35.3 there now, with this request's −40.4 changed to −25.0."
    );
    expect(step?.value?.text).toBe("−19.9");
  });

  it("says to clear the note when this swap's entry was the only one on it", () => {
    const adjustment = {
      ...ready().adjustment!,
      ...{ currentTenths: -404, deltaTenths: 0, enterTenths: 0, reason: "" },
    };
    const cleared = words(ready({ adjustment, onEspnTenths: -404, sideTenths: -404 }));
    const note = cleared.kind === "steps" ? cleared.steps[2] : undefined;

    expect(note?.text).toBe("Clear it: this swap's entry was the only one.");
    expect(note?.value).toBeUndefined();
  });

  it("says to check first when ESPN may already have it, this week or past it", () => {
    const now = words(ready({ mayBeOnEspn: true }));
    const past = words({
      status: "unavailable",
      reason: "week_moved_on",
      readAt: t,
      deltaTenths: -404,
      mayBeOnEspn: true,
    });

    for (const each of [now, past]) {
      expect(each.kind === "steps" && each.notes.at(-1)).toEqual({
        tone: "warn",
        text: "This adjustment may be on ESPN already. Check its note and total first.",
      });
    }
  });

  it("asks no day in the last step for a lineup InjurySub read back", () => {
    const verified = { ...request, lineupState: "verified" as const };
    const done = byHandWords(
      { steps: ready(), request: verified, team: "Half-Court Heroes" },
      reading
    );

    expect(done.kind === "steps" && done.steps.at(-1)).toEqual({ title: "Then settle it here" });
  });

  it("asks for an override once ESPN is past the matchup with no amount computed", () => {
    const moved = words({
      status: "unavailable",
      reason: "week_moved_on",
      readAt: t,
      deltaTenths: null,
      mayBeOnEspn: false,
    });

    expect(moved.kind === "steps" && moved.notes[0]?.text).toContain("Set an override first");
    expect(moved.kind === "steps" && moved.steps.map(({ title }) => title)).toEqual([
      "Then settle it here",
    ]);
  });

  it("has nothing to do by hand for a request that doesn't wait on the commissioner", () => {
    expect(words({ status: "not_needed" })).toEqual({ kind: "none" });
  });
});

describe("reverseWords", () => {
  it("says to check first when ESPN's note doesn't name the swap, as after taking it back", () => {
    const reversal = { currentTenths: 0, enterTenths: 404, appliedTenths: -404, inNote: false };

    expect(reverseWords({ request, team: "Glass Cannons", reversal }).text).toMatch(
      /^ESPN's note doesn't name this swap, so check its adjustment is still there\./
    );
  });

  it("says the value to set and what's there now, with no double negative", () => {
    expect(
      reverseWords({
        request,
        team: "Glass Cannons",
        reversal: { currentTenths: -878, enterTenths: 0, appliedTenths: -878, inNote: true },
      })
    ).toEqual({
      text: "On ESPN's Scoreboard, open Matchup 4, then Adjust Scoring on Glass Cannons' pairing. Set their adjustment to 0.0 (now −87.8) and take this swap out of the note. The lineup stays unless you change it on ESPN.",
      value: "0.0",
    });
  });
});
