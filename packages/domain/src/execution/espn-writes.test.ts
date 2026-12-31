import { describe, expect, it } from "vitest";
import { adjustmentMayBeOnEspn } from "./espn-writes";

describe("adjustmentMayBeOnEspn", () => {
  const write = { kind: "adjustment", status: "failed", failureCode: null } as const;
  const review = (detail: string) => ({ eventType: "sent_to_review", payload: { detail } });

  it.each([
    ["ESPN accepted it", { ...write, status: "answered" }, true],
    ["the pass stopped before an answer", { ...write, status: "sending" }, true],
    ["no answer came back", { ...write, failureCode: "outcome_unknown" }, true],
    [
      "ESPN declined it, and it may still land",
      { ...write, failureCode: "espn_unavailable" },
      true,
    ],
    ["ESPN refused it outright", { ...write, failureCode: "write_refused" }, false],
    ["it was only recorded", { ...write, status: "recorded_only" }, false],
    ["the write was the lineup's", { ...write, kind: "lineup", status: "answered" }, false],
  ] as const)("judges a write by what became of it: %s", (_label, sent, expected) => {
    expect(adjustmentMayBeOnEspn({ writes: [sent], events: [] })).toBe(expected);
  });

  it("counts an entry the executor found there with nothing sent, by the latest review", () => {
    const found = [review("adjustment_unclear")];

    expect(adjustmentMayBeOnEspn({ writes: [], events: found })).toBe(true);
    expect(adjustmentMayBeOnEspn({ writes: [], events: [...found, review("stale")] })).toBe(false);
    expect(adjustmentMayBeOnEspn({ writes: [], events: [] })).toBe(false);
  });
});
