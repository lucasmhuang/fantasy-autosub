import { describe, expect, it } from "vitest";
import { elementsWithClass, renderMarkup, textOf } from "../test-support";
import { Note } from "./note";
import { OptionRow } from "./option-row";

const REID = {
  name: "Naz Reid",
  team: "MIN",
  face: { src: "/faces/reid.png" },
  meta: "MIN · PF/C · avg 27.8",
  bar: { share: 0.9, keeping: 0.75 },
  games: "3 games left · Fri, Sat, Sun",
  gain: { text: "+12", better: true },
  href: "/app/requests/new?injured=1&replacement=2",
  label: "Naz Reid, ready now, about 12 more than keeping him",
};

describe("OptionRow", () => {
  it("links to Confirm, named for the outcome, with what he's worth against keeping", () => {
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
      "Naz ReidMIN · PF/C · avg 27.83 games left · Fri, Sat, Sun+12vs keeping"
    );
    expect(elementsWithClass(html, "orow-gain", "is-better")).toHaveLength(1);
  });

  it("marks where keeping the starter stands, inside the bar even at its end", () => {
    const html = renderMarkup(<OptionRow {...REID} bar={{ share: 1.2, keeping: 1 }} />);

    expect(elementsWithClass(html, "worth-fill")[0]?.attributes.style).toBe("width:100%");
    expect(elementsWithClass(html, "worth-mark")[0]?.attributes.style).toBe(
      "left:min(100%, 100% - 2px)"
    );
    const unknown = renderMarkup(<OptionRow {...REID} bar={{ share: 1, keeping: null }} />);
    expect(elementsWithClass(unknown, "worth-mark")).toEqual([]);
  });

  it("shows neither a bar nor a comparison for a player with no season average", () => {
    const html = renderMarkup(<OptionRow {...REID} bar={null} gain={null} />);

    expect(elementsWithClass(html, "worth")).toEqual([]);
    expect(textOf(html)).not.toContain("vs keeping");
  });

  it("puts a live dot before his games only while his game is on, and the notes last", () => {
    const note = <Note kind="taken">−5.7 scored before you ask won't count</Note>;
    const html = renderMarkup(<OptionRow {...REID} live notes={note} />);

    expect(elementsWithClass(renderMarkup(<OptionRow {...REID} />), "live")).toEqual([]);
    expect(elementsWithClass(html, "live")).toHaveLength(1);
    expect(textOf(html)).toMatch(/won.*t count$/);
  });

  it("is no link when the player isn't valid", () => {
    const html = renderMarkup(<OptionRow {...REID} href={undefined} />);

    expect(elementsWithClass(html, "orow")[0]).toEqual({
      tag: "div",
      attributes: { class: "orow is-not-valid", style: "--team:var(--team-min)" },
    });
  });
});
