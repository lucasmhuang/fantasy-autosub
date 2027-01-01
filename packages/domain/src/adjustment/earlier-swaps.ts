import type { SubRequestStatus } from "../requests/lifecycle";
import { type AdjustmentResult, computeAdjustment, type DayPoints } from "./compute";
import { adjustmentLinesOf } from "./computed-record";
import { type PlayedDay, playerDayPoints } from "./day-points";

// A swap the team requested earlier in the matchup, as its request keeps it. `lines` is what it
// kept of the lines behind its amount, unparsed.
export type EarlierSwap = {
  requestId: string;
  status: SubRequestStatus;
  injuredPlayerId: number;
  injuredName: string;
  replacementPlayerId: number;
  replacementName: string;
  effectiveDay: number | null;
  finalAdjustmentTenths: number | null;
  lines: unknown;
};

// An earlier swap whose adjustment can't be read for a player it names. Unsettled, it may be once
// it settles; settled, it never will be.
export type UnknownEarlierSwap = Pick<
  EarlierSwap,
  "requestId" | "injuredName" | "replacementName"
> & { settled: boolean };

export type SwapAdjustment =
  | AdjustmentResult
  | { ok: false; reason: "earlier_swap_unknown"; earlier: UnknownEarlierSwap };

const SETTLED: readonly SubRequestStatus[] = ["completed", "completed_manually"];

// A swap's adjustment from ESPN's day lines: what the starter counted for before the swap, ESPN's
// credit and the earlier swaps' adjustments together, is forfeited. Refused for a day the swap
// can't take effect on, then while an earlier swap naming the starter can't be read.
export function swapAdjustment(input: {
  read: { week: { scoringPeriodIds: readonly number[] }; days: readonly PlayedDay[] };
  request: {
    injuredPlayerId: number;
    replacementPlayerId: number;
    requestDay: number;
    replacementPointsAtRequestTenths: number | null;
  };
  effectiveDay: number | null;
  earlier: readonly EarlierSwap[];
}): SwapAdjustment {
  const { read, request, effectiveDay } = input;
  const { injuredPlayerId, replacementPlayerId } = request;
  const found = earlierAdjustmentsFor(injuredPlayerId, input.earlier);
  const result = computeAdjustment({
    matchupDays: [...read.week.scoringPeriodIds],
    requestDay: request.requestDay,
    effectiveDay,
    injured: {
      playerId: injuredPlayerId,
      creditedDays: playerDayPoints(read.days, injuredPlayerId, true),
      earlierCredits: found.known ? found.adjusted : [],
    },
    replacement: {
      playerId: replacementPlayerId,
      days: playerDayPoints(read.days, replacementPlayerId, false),
      tenthsAtRequest: request.replacementPointsAtRequestTenths ?? 0,
    },
  });
  if (!result.ok || found.known) return result;
  return { ok: false, reason: "earlier_swap_unknown", earlier: found.earlier };
}

// What a starter has counted for, day by day, today's points included: what a swap would take off
// the team now. Null while an earlier swap naming him can't be read.
export function countedByDay(
  days: readonly PlayedDay[],
  playerId: number,
  earlier: readonly EarlierSwap[]
): DayPoints[] | null {
  const found = earlierAdjustmentsFor(playerId, earlier);
  if (!found.known) return null;
  const byDay = new Map<number, number>();
  for (const { day, tenths } of [...playerDayPoints(days, playerId, true), ...found.adjusted]) {
    byDay.set(day, (byDay.get(day) ?? 0) + tenths);
  }
  return [...byDay].map(([day, tenths]) => ({ day, tenths })).sort((a, b) => a.day - b.day);
}

type EarlierAdjustments =
  | { known: true; adjusted: DayPoints[] }
  | { known: false; earlier: UnknownEarlierSwap };

// What earlier swaps' adjustments did for a player, whichever way he moved in them.
function earlierAdjustmentsFor(
  playerId: number,
  earlier: readonly EarlierSwap[]
): EarlierAdjustments {
  const unknown: UnknownEarlierSwap[] = [];
  const adjusted: DayPoints[] = [];
  for (const swap of earlier) {
    if (swap.injuredPlayerId !== playerId && swap.replacementPlayerId !== playerId) continue;
    const lines = appliedLinesOf(swap);
    if (lines !== null) {
      adjusted.push(...lines.filter((line) => line.playerId === playerId));
      continue;
    }
    const { requestId, injuredName, replacementName, status } = swap;
    const settled = SETTLED.includes(status);
    unknown.push({ requestId, injuredName, replacementName, settled });
  }
  const first = unknown.find((swap) => !swap.settled) ?? unknown[0];
  return first === undefined ? { known: true, adjusted } : { known: false, earlier: first };
}

// The lines behind the amount a swap applied; null when it applied none yet, when its lineup never
// changed (the starter goes on earning), or when its lines don't account for the amount.
function appliedLinesOf(swap: EarlierSwap) {
  if (!SETTLED.includes(swap.status) || swap.effectiveDay === null) return null;
  const lines = adjustmentLinesOf(swap.lines);
  return lines !== null && total(lines) === swap.finalAdjustmentTenths ? lines : null;
}

function total(points: readonly { tenths: number }[]): number {
  return points.reduce((sum, { tenths }) => sum + tenths, 0);
}
