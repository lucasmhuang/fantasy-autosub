import { describe, expect, it } from "vitest";
import type { AdjustmentLine } from "./compute";
import type { PlayedDay } from "./day-points";
import { countedByDay, type EarlierSwap, swapAdjustment } from "./earlier-swaps";

const A = 101;
const B = 102;
const C = 103;
const week = [7, 8, 9, 10, 11, 12, 13];

type Lines = Record<number, Record<number, { points: number; active: boolean }>>;

function daysOf(lines: Lines): PlayedDay[] {
  return Object.entries(lines).map(([day, players]) => ({
    scoringPeriodId: Number(day),
    players: Object.entries(players).map(([playerId, { points, active }]) => ({
      playerId: Number(playerId),
      active,
      line: { fantasyPoints: points },
    })),
  }));
}

function earlierSwap(overrides: Partial<EarlierSwap> = {}): EarlierSwap {
  return {
    requestId: "earlier",
    status: "completed",
    injuredPlayerId: A,
    injuredName: "Invented Able",
    replacementPlayerId: B,
    replacementName: "Invented Baker",
    effectiveDay: 8,
    finalAdjustmentTenths: 0,
    lines: [],
    ...overrides,
  };
}

const line = (playerId: number, day: number, tenths: number, why: AdjustmentLine["why"]) => ({
  playerId,
  day,
  tenths,
  why,
});

// B goes out for C on day 10, having started on days 8 and 9.
const bGoesOut = {
  read: {
    week: { scoringPeriodIds: week },
    days: daysOf({
      8: { [B]: { points: 20, active: true } },
      9: { [B]: { points: 10, active: true } },
    }),
  },
  request: {
    injuredPlayerId: B,
    replacementPlayerId: C,
    requestDay: 10,
    replacementPointsAtRequestTenths: 0,
  },
  effectiveDay: 10,
};

describe("swapAdjustment", () => {
  it("forfeits only the points that counted for a starter who came in having already scored", () => {
    const earlier = earlierSwap({
      finalAdjustmentTenths: -80,
      lines: [line(B, 8, -80, "replacement_before_request")],
    });

    expect(swapAdjustment({ ...bGoesOut, earlier: [earlier] })).toMatchObject({
      ok: true,
      totalTenths: -220,
    });
  });

  it("forfeits the bench points an earlier swap credited, when its edit landed a day later", () => {
    const earlier = earlierSwap({
      finalAdjustmentTenths: 155,
      lines: [line(B, 7, 155, "replacement_after_request")],
    });

    expect(swapAdjustment({ ...bGoesOut, earlier: [earlier] })).toMatchObject({
      ok: true,
      totalTenths: -455,
      lines: expect.arrayContaining([
        { day: 7, playerId: B, tenths: -155, why: "earlier_credit_forfeited" },
      ]),
    });
  });

  it("takes nothing off again for a starter an earlier swap took out and another brought back", () => {
    const out = earlierSwap({
      requestId: "out",
      injuredPlayerId: B,
      replacementPlayerId: A,
      finalAdjustmentTenths: -300,
      lines: [
        line(B, 8, -200, "injured_credited_before_swap"),
        line(B, 9, -100, "injured_credited_before_swap"),
      ],
    });
    const back = earlierSwap({ requestId: "back" });

    expect(swapAdjustment({ ...bGoesOut, earlier: [out, back] })).toMatchObject({
      ok: true,
      totalTenths: 0,
    });
  });

  it("ignores earlier swaps that don't name the starter, settled or not", () => {
    const elsewhere = earlierSwap({
      status: "needs_review",
      injuredPlayerId: 900,
      replacementPlayerId: 901,
      finalAdjustmentTenths: null,
      lines: null,
    });

    expect(swapAdjustment({ ...bGoesOut, earlier: [elsewhere] })).toMatchObject({
      ok: true,
      totalTenths: -300,
    });
  });

  it.each([
    ["waits on the commissioner", { status: "needs_review", finalAdjustmentTenths: null }, false],
    ["is still being sent", { status: "executing", finalAdjustmentTenths: null }, false],
    ["was settled as adjustment only", { status: "completed_manually", effectiveDay: null }, true],
    ["was overridden", { finalAdjustmentTenths: -45 }, true],
    ["kept no lines", { lines: null }, true],
    ["kept lines this can't read", { lines: [{ day: "8" }] }, true],
  ] as const)("has no amount when the earlier swap %s", (_label, fields, settled) => {
    const earlier = earlierSwap(fields);

    expect(swapAdjustment({ ...bGoesOut, earlier: [earlier] })).toEqual({
      ok: false,
      reason: "earlier_swap_unknown",
      earlier: {
        requestId: "earlier",
        injuredName: "Invented Able",
        replacementName: "Invented Baker",
        settled,
      },
    });
  });

  // The one to settle comes first: it may be all that's in the way.
  it("names an unsettled earlier swap before a settled one it can't read", () => {
    const overridden = earlierSwap({ requestId: "overridden", finalAdjustmentTenths: -45 });
    const waiting = earlierSwap({
      requestId: "waiting",
      status: "needs_review",
      finalAdjustmentTenths: null,
    });

    expect(swapAdjustment({ ...bGoesOut, earlier: [overridden, waiting] })).toMatchObject({
      earlier: { requestId: "waiting", settled: false },
    });
  });

  it("refuses a day the swap can't take effect on, whatever the earlier swaps say", () => {
    const unknown = earlierSwap({ lines: null });

    expect(swapAdjustment({ ...bGoesOut, effectiveDay: 9, earlier: [unknown] })).toEqual({
      ok: false,
      reason: "effective_day_before_request_day",
    });
  });
});

describe("countedByDay", () => {
  const { days } = bGoesOut.read;

  it("is ESPN's credit for the starter", () => {
    expect(countedByDay(days, B, [])).toEqual([
      { day: 8, tenths: 200 },
      { day: 9, tenths: 100 },
    ]);
  });

  it("leaves out what an earlier swap already took back, and counts what it credited", () => {
    const lines = [
      line(B, 7, 50, "replacement_after_request"),
      line(B, 8, -80, "replacement_before_request"),
    ];
    const earlier = earlierSwap({ finalAdjustmentTenths: -30, lines });

    // One entry a day, in order, though day 8 has both ESPN's credit and the swap's.
    expect(countedByDay(days, B, [earlier])).toEqual([
      { day: 7, tenths: 50 },
      { day: 8, tenths: 120 },
      { day: 9, tenths: 100 },
    ]);
  });

  it("is unknown while an earlier swap naming him is", () => {
    expect(countedByDay(days, B, [earlierSwap({ lines: null })])).toBeNull();
  });
});

// A repeatable sequence of numbers from 0 up to 1 (mulberry32).
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Swap = { out: number; in: number; day: number; atTenths: number; effectiveDay: number };

// One slot's week: each player's points a day in tenths, and swaps made one after another, each
// once the one before shows on ESPN.
function randomWeek(random: () => number) {
  const pick = (count: number) => Math.floor(random() * count);
  const players = [A, B, C];
  const scored = new Map(
    players.map((id) => [id, new Map(week.map((day) => [day, pick(3) === 0 ? 0 : pick(500)]))])
  );
  const tenthsOn = (id: number, day: number) => scored.get(id)?.get(day) ?? 0;
  const swaps: Swap[] = [];
  let starter = A;
  let day = 7;
  let hour = 0;
  for (let left = 1 + pick(5); left > 0; left -= 1) {
    const later = pick(3);
    hour = later === 0 ? hour + random() * (1 - hour) : random();
    day += later;
    const effectiveDay = day + pick(3);
    if (effectiveDay > 13) break;
    const others = players.filter((id) => id !== starter);
    const next = others[pick(others.length)] ?? B;
    const atTenths = Math.floor(tenthsOn(next, day) * hour);
    swaps.push({ out: starter, in: next, day, atTenths, effectiveDay });
    if (effectiveDay > day) hour = 0;
    starter = next;
    day = effectiveDay;
  }
  return { tenthsOn, swaps, starter, players };
}

describe("a chain of swaps in one week", () => {
  // The rule itself: only the last player counts, from his request on, and never twice.
  it("leaves the team with the last player's points from his request, in 5,000 random weeks", () => {
    for (let seed = 1; seed <= 5_000; seed += 1) {
      const { tenthsOn, swaps, starter, players } = randomWeek(randomFrom(seed));
      const activeOn = (day: number) => swaps.findLast((swap) => swap.effectiveDay <= day)?.in ?? A;
      const settled: EarlierSwap[] = [];
      for (const [index, swap] of swaps.entries()) {
        // ESPN's lineups as they stood once this swap showed.
        const activeThen = (day: number) =>
          swaps.slice(0, index + 1).findLast((each) => each.effectiveDay <= day)?.in ?? A;
        const result = swapAdjustment({
          read: {
            week: { scoringPeriodIds: week },
            days: week.map((day) => ({
              scoringPeriodId: day,
              players: players.map((playerId) => ({
                playerId,
                active: activeThen(day) === playerId,
                line: { fantasyPoints: tenthsOn(playerId, day) / 10 },
              })),
            })),
          },
          request: {
            injuredPlayerId: swap.out,
            replacementPlayerId: swap.in,
            requestDay: swap.day,
            replacementPointsAtRequestTenths: swap.atTenths,
          },
          effectiveDay: swap.effectiveDay,
          earlier: settled,
        });
        if (!result.ok) throw new Error(`week ${seed}: ${result.reason}`);
        settled.push(
          earlierSwap({
            requestId: `${index}`,
            injuredPlayerId: swap.out,
            replacementPlayerId: swap.in,
            effectiveDay: swap.effectiveDay,
            finalAdjustmentTenths: result.totalTenths,
            lines: result.lines,
          })
        );
      }

      const credited = week.reduce((sum, day) => sum + tenthsOn(activeOn(day), day), 0);
      const adjusted = settled.reduce((sum, each) => sum + (each.finalAdjustmentTenths ?? 0), 0);
      const last = swaps.at(-1);
      const counted = week
        .filter((day) => last === undefined || day >= last.day)
        .reduce((sum, day) => sum + tenthsOn(starter, day), 0);
      expect(credited + adjusted, `week ${seed}`).toBe(counted - (last?.atTenths ?? 0));
    }
  });
});
