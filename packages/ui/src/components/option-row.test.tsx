import { describe, expect, it } from "vitest";
import { elementsWithClass, renderMarkup, textOf } from "../test-support";
import { Note } from "./note";
import { OptionRow } from "./option-row";

const REID = {
  name: "Naz Reid",
  team: "MIN",
  face: { src: "/faces/reid.png" },
  meta: "MIN · PF/C · avg 27.8",
  games: "3 games left · Fri, Sat, Sun",
  projected: "83",
  href: "/app/requests/new?injured=1&replacement=2",
  label: "Naz Reid, ready now, projected 83 points",
};

describe("OptionRow", () => {
  it("links to Confirm, named for the outcome, with what he's projected to score", () => {
    const html = renderMarkup(<OptionRow {...REID} />);

    expect(elementsWithClass(html, "orow")[0]).toEqual({
      tag: "a",
      attributes: {
        class: "orow",
        style: "--team:var(--team-min)",
        href: REID.href,
        "aria-label": REID.label,
      },
    });
    expect(textOf(html)).toBe(
      "Naz ReidMIN · PF/C · avg 27.83 games left · Fri, Sat, Sun83projected"
    );
  });

  it("shows no projection for a player with no season average", () => {
    const html = renderMarkup(<OptionRow {...REID} projected={null} />);

    expect(textOf(html)).not.toContain("projected");
  });

  it("says his points already scored won't count in plain text, not a warning box", () => {
    const scored = "38.7 already scored won't count";
    const html = renderMarkup(<OptionRow {...REID} alreadyScored={scored} />);

    expect(textOf(html)).toMatch(/Sun38\.7 already scored won.*t count/);
    expect(elementsWithClass(html, "note")).toEqual([]);
  });

  it("puts a live dot before his games only while his game is on, and the notes last", () => {
    const note = <Note kind="move">Takes the open UTIL.</Note>;
    const html = renderMarkup(<OptionRow {...REID} live notes={note} />);

    expect(elementsWithClass(renderMarkup(<OptionRow {...REID} />), "live")).toEqual([]);
    expect(elementsWithClass(html, "live")).toHaveLength(1);
    expect(textOf(html)).toMatch(/Takes the open UTIL\.$/);
  });

  it("is no link when the player isn't valid", () => {
    const html = renderMarkup(<OptionRow {...REID} href={undefined} />);

    expect(elementsWithClass(html, "orow")[0]).toEqual({
      tag: "div",
      attributes: { class: "orow is-not-valid", style: "--team:var(--team-min)" },
    });
  });
});
