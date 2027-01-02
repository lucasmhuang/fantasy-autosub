// What players should still score this week, by season averages. Shown only; nothing on ESPN or in a
// request reads it.

// How much of a live game is left, taken from the middle of the quarter ESPN says it's in, since
// its schedule gives no clock. Nothing in overtime.
export function liveGameShare(period: number): number {
  return Math.min(1, Math.max(0, (4.5 - period) / 4));
}

type Projectable = { seasonAverage: number | null; games: number; designation: string };

// His average for each game to come, a live one in part; an OUT or suspended player plays none.
// Null without the average his games need.
export function projectedPoints({ seasonAverage, games, designation }: Projectable): number | null {
  if (games === 0 || designation === "OUT" || designation === "SUSPENSION") return 0;
  return seasonAverage === null ? null : seasonAverage * games;
}

// A starter's points so far and what he projects to from here; null while an earlier swap leaves
// his points unknown, or where the rest can't be told.
export function keepingProjection(
  starter: Projectable & { countedTenths: number | null }
): number | null {
  const toCome = projectedPoints(starter);
  return starter.countedTenths === null || toCome === null
    ? null
    : starter.countedTenths / 10 + toCome;
}
