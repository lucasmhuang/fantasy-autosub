import { describe, expect, it } from "vitest";
import { keepingProjection, liveGameShare, projectedPoints } from "./projection";

const sabonis = {
  countedTenths: 82,
  seasonAverage: 31.4,
  games: 2,
  designation: "DAY_TO_DAY",
} as const;

const reid = { seasonAverage: 27.8, games: 3, designation: "ACTIVE" } as const;

describe("liveGameShare", () => {
  it("is the part of a game still to play, taken from the middle of its quarter", () => {
    expect([1, 2, 3, 4].map(liveGameShare)).toEqual([0.875, 0.625, 0.375, 0.125]);
  });

  it("is a whole game before the first quarter, and nothing in overtime", () => {
    expect([0, 5, 6].map(liveGameShare)).toEqual([1, 0, 0]);
  });
});

describe("projectedPoints", () => {
  it("is his season average for each game to come, a live one in part", () => {
    expect(projectedPoints({ ...reid, games: 3 })).toBeCloseTo(83.4);
    expect(projectedPoints({ ...reid, games: 0.625 })).toBeCloseTo(17.375);
  });

  it("is nothing with no games to come, average or not, and can't be told without one", () => {
    expect(projectedPoints({ ...reid, games: 0 })).toBe(0);
    expect(projectedPoints({ ...reid, seasonAverage: null, games: 0 })).toBe(0);
    expect(projectedPoints({ ...reid, seasonAverage: null })).toBeNull();
  });

  it.each([
    "OUT",
    "SUSPENSION",
  ] as const)("is nothing for a player who is %s, who plays none of them", (designation) => {
    expect(projectedPoints({ ...reid, designation })).toBe(0);
  });
});

describe("keepingProjection", () => {
  it("is a starter's points so far plus his season average for each game to come", () => {
    expect(keepingProjection(sabonis)).toBeCloseTo(71);
  });

  it.each([
    "OUT",
    "SUSPENSION",
  ] as const)("counts no games to come for a starter who is %s", (designation) => {
    expect(keepingProjection({ ...sabonis, designation })).toBe(8.2);
  });

  it("can't be told without the average his games need, or while his points are unknown", () => {
    expect(keepingProjection({ ...sabonis, seasonAverage: null })).toBeNull();
    expect(keepingProjection({ ...sabonis, seasonAverage: null, games: 0 })).toBe(8.2);
    expect(keepingProjection({ ...sabonis, countedTenths: null })).toBeNull();
  });
});
