import { describe, expect, it } from "vitest";
import { elementsByTag, renderMarkup, textOf } from "../test-support";
import { HeadlineAnswer } from "./headline-answer";

describe("HeadlineAnswer", () => {
  it.each([
    [1, 0, "1 starter is OUT", "answer-words is-out"],
    [2, 1, "2 starters are OUT", "answer-words is-out"],
    [0, 1, "1 starter is suspended", "answer-words is-susp"],
    [0, 2, "2 starters are suspended", "answer-words is-susp"],
    [0, 0, "No one is OUT", "answer-words"],
  ])("with %i OUT and %i suspended, answers %s", (out, suspended, words, className) => {
    const html = renderMarkup(<HeadlineAnswer out={out} suspended={suspended} />);

    expect(elementsByTag(html, "p").map((each) => each.attributes.class)).toEqual([className]);
    expect(textOf(html)).toBe(words);
  });

  it("adds a playoff week's sentence under it", () => {
    const html = renderMarkup(<HeadlineAnswer out={1} suspended={0} sentence="Sam settles it." />);

    expect(textOf(html)).toBe("1 starter is OUTSam settles it.");
  });
});
