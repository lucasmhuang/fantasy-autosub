import { describe, expect, it } from "vitest";
import type { ClassifiableSlot, LineupMove } from "../lineup/classify-options";
import { lineup, player } from "../lineup/test-lineups";
import { isAutomatableEdit, planLineupEdit } from "./lineup-edit";
import { inverseEdit } from "./proving";

// Plays the items one at a time, counting each starting slot's players, and lists those that
// arrive at a slot with no room.
function playItems(
  starters: readonly ClassifiableSlot[],
  items: readonly LineupMove[],
  from?: ReadonlyMap<string, number>
) {
  const room = new Map<string, number>();
  for (const { slot } of starters) room.set(slot, (room.get(slot) ?? 0) + 1);
  const held = new Map(from ?? room);
  const change = (slot: string, by: number) => {
    if (room.has(slot)) held.set(slot, (held.get(slot) ?? 0) + by);
  };
  const overfull = items.filter((item) => {
    change(item.fromSlot, -1);
    change(item.toSlot, 1);
    return (held.get(item.toSlot) ?? 0) > (room.get(item.toSlot) ?? Number.POSITIVE_INFINITY);
  });
  return { overfull, held };
}

// Every starter out for every bench player, over full lineups with the F, C and UTIL starters'
// positions varied, the slots listed as the fixture lists them and by name (C first).
function variedSwaps() {
  const utils = ["pg", "pf", "c", "gf", "fc"] as const;
  const bench = [player(20, "pg"), player(21, "pf"), player(22, "c")];
  const lineups = utils.flatMap((ninth) =>
    utils.flatMap((tenth) =>
      (["pf", "gf", "fc"] as const).flatMap((forward) =>
        (["c", "fc"] as const).map((center) =>
          lineup(bench, {
            2: player(2, "gf"),
            4: player(4, forward),
            7: player(7, center),
            9: player(9, ninth),
            10: player(10, tenth),
          })
        )
      )
    )
  );
  return lineups.flatMap((listed) =>
    [listed.starters, listed.starters.toSorted((a, b) => a.slot.localeCompare(b.slot))].flatMap(
      (starters) =>
        starters.flatMap((starter) =>
          bench.map((replacement) => ({
            starters,
            bench: listed.bench,
            injuredPlayerId: starter.player!.playerId,
            replacementPlayerId: replacement.playerId,
          }))
        )
    )
  );
}

describe("planLineupEdit", () => {
  it("plans a direct swap as two items, with no other starter moving", () => {
    const edit = planLineupEdit({
      lineup: lineup([player(20, "sf")]),
      injuredPlayerId: 4,
      replacementPlayerId: 20,
    });

    expect(edit).toEqual({
      items: [
        { playerId: 4, fromSlot: "F", toSlot: "BE" },
        { playerId: 20, fromSlot: "BE", toSlot: "F" },
      ],
      movedStarters: 0,
    });
  });

  it("plans a one-move rearrangement as three items, in the order they're sent", () => {
    // A power forward can't play C: the UTIL center moves to C, and he takes the UTIL.
    const edit = planLineupEdit({
      lineup: lineup([player(20, "pf")]),
      injuredPlayerId: 7,
      replacementPlayerId: 20,
    });

    expect(edit).toEqual({
      items: [
        { playerId: 7, fromSlot: "C", toSlot: "BE" },
        { playerId: 10, fromSlot: "UTIL", toSlot: "C" },
        { playerId: 20, fromSlot: "BE", toSlot: "UTIL" },
      ],
      movedStarters: 1,
    });
  });

  it("never sends a player to a full starting slot, nor does the edit that puts it back", () => {
    let twoMoves = 0;
    for (const { starters, bench, injuredPlayerId, replacementPlayerId } of variedSwaps()) {
      const edit = planLineupEdit({
        lineup: { starters, bench, injuredReserve: [] },
        injuredPlayerId,
        replacementPlayerId,
      });
      if (edit === null) continue;
      if (edit.movedStarters === 2) twoMoves += 1;
      const sent = playItems(starters, edit.items);
      const putBack = playItems(starters, inverseEdit(edit.items), sent.held);
      expect([...sent.overfull, ...putBack.overfull]).toEqual([]);
    }
    expect(twoMoves).toBeGreaterThan(50);
  });

  it("plans a replacement who takes an open starting slot as two items, with nobody moving", () => {
    // A center can't play F, but the second UTIL is empty.
    const edit = planLineupEdit({
      lineup: lineup([player(20, "c")], { 10: null }),
      injuredPlayerId: 4,
      replacementPlayerId: 20,
    });

    expect(edit).toEqual({
      items: [
        { playerId: 4, fromSlot: "F", toSlot: "BE" },
        { playerId: 20, fromSlot: "BE", toSlot: "UTIL" },
      ],
      movedStarters: 0,
    });
  });

  it("has no plan when the starter isn't starting, the replacement isn't on the bench, or nothing fits", () => {
    const benchOnly = { playerId: 21, eligibleSlots: ["BE", "IR"] };
    const input = lineup([player(20, "sf"), benchOnly]);

    expect(planLineupEdit({ lineup: input, injuredPlayerId: 99, replacementPlayerId: 20 })).toBe(
      null
    );
    expect(planLineupEdit({ lineup: input, injuredPlayerId: 4, replacementPlayerId: 1 })).toBe(
      null
    );
    expect(planLineupEdit({ lineup: input, injuredPlayerId: 4, replacementPlayerId: 21 })).toBe(
      null
    );
  });
});

describe("isAutomatableEdit", () => {
  it("automates an edit moving at most one other starter, an open slot's included", () => {
    const items = [{ playerId: 4, fromSlot: "F", toSlot: "BE" }];

    expect(isAutomatableEdit({ items, movedStarters: 0 })).toBe(true);
    expect(isAutomatableEdit({ items, movedStarters: 1 })).toBe(true);
    expect(isAutomatableEdit({ items, movedStarters: 2 })).toBe(false);
  });

  it("leaves a two-move rearrangement to the commissioner", () => {
    // A point guard fits only once the UTIL forward moves to F/C and its forward-center to C.
    const edit = planLineupEdit({
      lineup: lineup([player(20, "pg")], { 8: player(8, "fc"), 10: player(10, "sf") }),
      injuredPlayerId: 7,
      replacementPlayerId: 20,
    });

    expect(edit?.movedStarters).toBe(2);
    expect(edit && isAutomatableEdit(edit)).toBe(false);
  });
});
