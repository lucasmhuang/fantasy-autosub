import { describe, expect, it } from "vitest";
import { keepingValue, swapValue } from "./swap-value";

const sabonis = {
  countedTenths: 82,
  seasonAverage: 31.4,
  gamesLeft: 2,
  designation: "DAY_TO_DAY",
} as const;

describe("keepingValue", () => {
  it("is a starter's points so far plus his season average for each game left", () => {
    expect(keepingValue(sabonis)).toEqual({
      total: 71,
      soFar: 8.2,
      gamesLeft: 2,
      seasonAverage: 31.4,
    });
  });

  it.each([
    "OUT",
    "SUSPENSION",
  ] as const)("counts no games to come for a starter who is %s", (designation) => {
    expect(keepingValue({ ...sabonis, designation })).toMatchObject({ total: 8.2, gamesLeft: 0 });
  });

  it("needs no average once he has no games left, and has no value without one before", () => {
    const unrated = { ...sabonis, seasonAverage: null };

    expect(keepingValue({ ...unrated, gamesLeft: 0 })).toMatchObject({ total: 8.2 });
    expect(keepingValue(unrated)).toBeNull();
  });

  it("has no value while an earlier swap leaves his points unknown", () => {
    expect(keepingValue({ ...sabonis, countedTenths: null })).toBeNull();
  });
});

describe("swapValue", () => {
  const keeping = keepingValue(sabonis);

  it("is the replacement's season average for each game left, less what keeping him is worth", () => {
    const reid = swapValue({ seasonAverage: 27.8, gamesLeft: 3 }, keeping);

    expect(reid.worth).toBeCloseTo(83.4);
    expect(reid.gain).toBeCloseTo(12.4);
    expect(swapValue({ seasonAverage: 24, gamesLeft: 1 }, keeping).gain).toBeCloseTo(-47);
  });

  it("is what keeping him is worth, lost, for a replacement with no games left", () => {
    expect(swapValue({ seasonAverage: 27.8, gamesLeft: 0 }, keeping)).toEqual({
      worth: 0,
      gain: -71,
    });
  });

  it("has no value for a replacement with no season average, nor a gain against an unknown", () => {
    expect(swapValue({ seasonAverage: null, gamesLeft: 3 }, keeping)).toEqual({
      worth: null,
      gain: null,
    });
    expect(swapValue({ seasonAverage: 20, gamesLeft: 2 }, null)).toEqual({ worth: 40, gain: null });
  });
});
