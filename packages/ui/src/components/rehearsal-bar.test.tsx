import { describe, expect, it } from "vitest";
import { elementsWithClass, renderMarkup, textOf } from "../test-support";
import { RehearsalBar } from "./rehearsal-bar";

describe("RehearsalBar", () => {
  it("marks a run that sends nothing to ESPN", () => {
    const html = renderMarkup(<RehearsalBar mode="rehearsal" />);

    expect(html).toMatch(/^<aside class="rehearsal" aria-label="(Rehearsal|Practice)"/);
    expect(textOf(html)).toBe("RehearsalNothing here is sent to ESPN.");
  });

  it("marks staging, whose swaps go to a practice copy of ESPN", () => {
    const html = renderMarkup(<RehearsalBar mode="practice" />);

    expect(html).toMatch(/^<aside class="rehearsal" aria-label="(Rehearsal|Practice)"/);
    expect(textOf(html)).toBe("PracticeSwaps go to a practice copy of ESPN.");
  });
});
