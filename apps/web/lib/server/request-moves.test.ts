import { claimedEditRecord, type LineupMove, planRecord } from "@injurysub/domain";
import { describe, expect, it } from "vitest";
import { requestMoves } from "./request-moves";

const swap: LineupMove[] = [
  { playerId: 1, fromSlot: "G", toSlot: "BE" },
  { playerId: 2, fromSlot: "BE", toSlot: "G" },
];
const rearranged: LineupMove[] = [
  { playerId: 1, fromSlot: "G", toSlot: "BE" },
  { playerId: 3, fromSlot: "UTIL", toSlot: "G" },
  { playerId: 2, fromSlot: "BE", toSlot: "UTIL" },
];
const filed = { phase: "request" as const, payload: planRecord({ items: swap, movedStarters: 0 }) };
const claimed = (payload: unknown) => ({ eventType: "claimed", payload });
const sent = claimed(claimedEditRecord({ items: rearranged, movedStarters: 1 }, swap));
const resumed = claimed({ resumeAt: "adjustment" });

type Input = Parameters<typeof requestMoves>[0];
const movesOf = (request: Partial<Input["request"]>, events: Input["events"] = [sent]) =>
  requestMoves({
    request: { lineupState: "pending", isRehearsal: false, ...request },
    snapshots: [filed],
    events,
  });

describe("requestMoves", () => {
  it("gives the edit sent once it went to ESPN, or would have in a rehearsal", () => {
    for (const lineupState of ["sent", "verified", "ambiguous"] as const) {
      expect(movesOf({ lineupState })).toEqual(rearranged);
    }
    expect(movesOf({ lineupState: "pending", isRehearsal: true })).toEqual(rearranged);
  });

  it("keeps the edit sent once a held adjustment's later claim carries none", () => {
    expect(movesOf({ lineupState: "verified" }, [sent, resumed])).toEqual(rearranged);
  });

  it("gives the edit confirmed before anything is sent, and once ESPN refused it", () => {
    expect(movesOf({ lineupState: "pending" }, [])).toEqual(swap);
    expect(movesOf({ lineupState: "failed" })).toEqual(swap);
  });

  it("has none for a request that recorded no plan, as a refused one", () => {
    const refused = { phase: "request" as const, payload: planRecord(null) };
    const request = { lineupState: "pending" as const, isRehearsal: false };
    expect(requestMoves({ request, snapshots: [refused], events: [] })).toBeNull();
    expect(requestMoves({ request, snapshots: [], events: [] })).toBeNull();
  });
});
