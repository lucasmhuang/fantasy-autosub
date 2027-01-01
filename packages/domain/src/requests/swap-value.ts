// What keeping a starter is worth this week, by season averages: his points so far plus his
// average for each game left. Shown only; nothing on ESPN or in a request reads it.
export type KeepingValue = {
  total: number;
  soFar: number;
  gamesLeft: number;
  seasonAverage: number | null;
};

// Null while an earlier swap leaves his points unknown, or without the average his games need. An
// OUT or suspended starter plays none of his games left.
export function keepingValue(starter: {
  countedTenths: number | null;
  seasonAverage: number | null;
  gamesLeft: number;
  designation: string;
}): KeepingValue | null {
  const { countedTenths, seasonAverage, designation } = starter;
  const gamesLeft = designation === "OUT" || designation === "SUSPENSION" ? 0 : starter.gamesLeft;
  if (countedTenths === null || (gamesLeft > 0 && seasonAverage === null)) return null;
  const soFar = countedTenths / 10;
  return { total: soFar + gamesLeft * (seasonAverage ?? 0), soFar, gamesLeft, seasonAverage };
}

export type SwapValue = { worth: number | null; gain: number | null };

// What a replacement is worth over his games left, and how much better that is than keeping the
// starter; null where either can't be told.
export function swapValue(
  replacement: { seasonAverage: number | null; gamesLeft: number },
  keeping: KeepingValue | null
): SwapValue {
  const { seasonAverage, gamesLeft } = replacement;
  const worth = seasonAverage === null ? null : seasonAverage * gamesLeft;
  return { worth, gain: worth === null || keeping === null ? null : worth - keeping.total };
}
