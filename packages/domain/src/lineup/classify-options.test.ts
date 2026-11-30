import { describe, expect, it } from "vitest";
import {
  type ClassifiableLineup,
  classifyReplacementOptions,
  type ReplacementOption,
} from "./classify-options";
import { lineup, player } from "./test-lineups";

function optionsFor(input: ClassifiableLineup, injuredPlayerId: number): ReplacementOption[] {
  const result = classifyReplacementOptions({ lineup: input, injuredPlayerId });
  if (!result.ok) throw new Error(`expected options, got ${result.reason}`);
  return result.options;
}

function playersBySlot(option: ReplacementOption): string[] {
  if (option.kind === "invalid") throw new Error("an invalid option has no lineup");
  return option.lineup.map(({ slot, playerId }) => `${slot}:${playerId}`);
}

describe("classifyReplacementOptions", () => {
  it("offers a guard on the bench as a direct swap for an injured guard", () => {
    const [option] = optionsFor(lineup([player(20, "pg")]), 2);

    expect(option).toMatchObject({ playerId: 20, kind: "direct", moves: [] });
    expect(playersBySlot(option!)).toEqual([
      "G:1",
      "G:20",
      "G:3",
      "F:4",
      "F:5",
      "F:6",
      "C:7",
      "F/C:8",
      "UTIL:9",
      "UTIL:10",
    ]);
  });

  it("needs a rearrangement when a bench forward fits only once a guard-eligible UTIL starter moves to G", () => {
    const options = optionsFor(lineup([player(20, "sf")], { 9: player(9, "gf") }), 2);

    expect(options).toEqual([
      {
        playerId: 20,
        kind: "rearrangement",
        moves: [{ playerId: 9, fromSlot: "UTIL", toSlot: "G" }],
        lineup: [
          { slot: "G", playerId: 1 },
          { slot: "G", playerId: 9 },
          { slot: "G", playerId: 3 },
          { slot: "F", playerId: 4 },
          { slot: "F", playerId: 5 },
          { slot: "F", playerId: 6 },
          { slot: "C", playerId: 7 },
          { slot: "F/C", playerId: 8 },
          { slot: "UTIL", playerId: 20 },
          { slot: "UTIL", playerId: 10 },
        ],
      },
    ]);
  });

  it("lists two moves so each slot is empty when its player arrives, C listed first as ESPN does", () => {
    // A guard fits for an injured forward only if the center moves to F and a UTIL center to C
    // (2026-10-27's recording). Listed by slot, the UTIL center would reach C before it empties.
    const listed = lineup([player(20, "pg")], { 7: player(7, "fc"), 9: player(9, "c") });
    const center = listed.starters.filter(({ slot }) => slot === "C");
    const others = listed.starters.filter(({ slot }) => slot !== "C");

    const options = optionsFor({ ...listed, starters: [...center, ...others] }, 4);

    expect(options).toMatchObject([
      {
        kind: "rearrangement",
        moves: [
          { playerId: 7, fromSlot: "C", toSlot: "F" },
          { playerId: 9, fromSlot: "UTIL", toSlot: "C" },
        ],
      },
    ]);
  });

  it("refuses guards for an injured center when no starter who can play C can move", () => {
    // With a forward in place of the UTIL center (10), no starter can play C.
    const options = optionsFor(
      lineup([player(20, "pg"), player(21, "sg")], { 10: player(10, "sf") }),
      7
    );

    expect(options).toEqual([
      { playerId: 20, kind: "invalid", reason: "no_slot_fits" },
      { playerId: 21, kind: "invalid", reason: "no_slot_fits" },
    ]);
  });

  it("offers every bench player as a direct swap for an injured UTIL starter", () => {
    const options = optionsFor(lineup([player(20, "pg"), player(21, "c"), player(22, "sf")]), 9);

    expect(options.map(({ playerId, kind }) => ({ playerId, kind }))).toEqual([
      { playerId: 20, kind: "direct" },
      { playerId: 21, kind: "direct" },
      { playerId: 22, kind: "direct" },
    ]);
  });

  it("offers every player on a bench longer than its slots, beside an empty starting slot", () => {
    const bench = [
      player(20, "pg"),
      player(21, "pg"),
      player(22, "pg"),
      player(23, "pg"),
      player(24, "pg"),
    ];
    const options = optionsFor(lineup(bench, { 6: null }), 2);

    expect(options.map((option) => option.playerId)).toEqual([20, 21, 22, 23, 24]);
    expect(options.every((option) => option.kind === "direct")).toBe(true);
  });

  it("skips empty bench slots and never offers a player on IR", () => {
    const options = optionsFor(lineup([null, player(20, "pg"), null]), 2);

    expect(options.map(({ playerId }) => playerId)).toEqual([20]);
  });

  it("fills all ten starting slots, with the injured starter out of them", () => {
    const [option] = optionsFor(lineup([player(20, "pg")]), 2);

    expect(playersBySlot(option!)).toHaveLength(10);
    expect(playersBySlot(option!)).not.toContain("G:2");
  });

  it("refuses a player who isn't in a starting slot", () => {
    const result = classifyReplacementOptions({
      lineup: lineup([player(20, "pg")]),
      injuredPlayerId: 20,
    });

    expect(result).toEqual({ ok: false, reason: "injured_not_starting" });
  });
});

describe("classifyReplacementOptions' visit order", () => {
  it("plans the same moves whatever order ESPN lists a slot's occupants in", () => {
    // Either UTIL starter (9, pf; 10, sf) could move to the injured F's slot to make room for a
    // point guard: the lower player id moves, in both orders.
    const listed = lineup([player(20, "pg")], { 10: player(10, "sf") });
    const [g1, g2, g3, f1, f2, f3, c, fc, util9, util10] = listed.starters;
    const reordered = {
      ...listed,
      starters: [g1!, g2!, g3!, f1!, f2!, f3!, c!, fc!, util10!, util9!],
    };

    const [asListed] = optionsFor(listed, 4);
    const [asReordered] = optionsFor(reordered, 4);

    expect(asListed).toMatchObject({ moves: [{ playerId: 9, fromSlot: "UTIL", toSlot: "F" }] });
    expect(asReordered).toMatchObject({ moves: [{ playerId: 9, fromSlot: "UTIL", toSlot: "F" }] });
  });
});
