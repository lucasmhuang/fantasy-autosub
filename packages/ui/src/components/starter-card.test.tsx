import { describe, expect, it } from "vitest";
import { elementsByTag, elementsWithClass, renderMarkup, textOf } from "../test-support";
import { StarterCard, type StarterCardProps } from "./starter-card";

const SABONIS: StarterCardProps = {
  name: "Domantas Sabonis",
  slot: "F/C",
  team: "SAC",
  teamLine: "SAC · PF/C",
  status: "day-to-day",
  forfeit: "8.2",
  days: [
    { day: "Mon", text: "8.2", kind: "counted" },
    { day: "Tue", text: "–", kind: "none" },
    { day: "Fri", text: "@GS", kind: "to-come", today: true },
  ],
  keep: { name: "Sabonis", from: "8.2 so far + 2 games at 31.4", projected: "71" },
};

describe("StarterCard", () => {
  it("shows what a swap forfeits, his week by day with today marked, and his status", () => {
    const html = renderMarkup(<StarterCard {...SABONIS} />);

    expect(elementsWithClass(html, "starter-art")[0]?.attributes.style).toBe(
      "--team:var(--team-sac)"
    );
    expect(elementsByTag(html, "h2")).toHaveLength(1);
    expect(textOf(html)).toContain("F/CDay-to-dayDomantas SabonisSAC · PF/CA swap forfeits8.2");
    expect(textOf(html)).toContain("Mon8.2Tue–Fri@GS");
    expect(elementsWithClass(html, "is-today")[0]?.attributes["aria-current"]).toBe("date");
  });

  it("ends with what keeping him projects to, when it can be told", () => {
    const html = renderMarkup(<StarterCard {...SABONIS} />);

    expect(textOf(html)).toMatch(/Keep Sabonis8\.2 so far \+ 2 games at 31\.471if you keep$/);
    expect(textOf(renderMarkup(<StarterCard {...SABONIS} keep={null} />))).not.toContain("keep");
  });

  it("puts a note, then what stands in the way, under his week", () => {
    const html = renderMarkup(
      <StarterCard {...SABONIS} note="27.0 on your bench." keep={null}>
        No one fits.
      </StarterCard>
    );

    expect(textOf(html)).toMatch(/@GS27\.0 on your bench\.No one fits\.$/);
  });

  it.each([
    ["out", "starter is-out"],
    ["suspended", "starter is-suspended"],
    ["day-to-day", "starter"],
    [undefined, "starter"],
  ] as const)("is drawn for a starter who is %s as %s", (status, className) => {
    const html = renderMarkup(<StarterCard {...SABONIS} status={status} />);

    expect(elementsWithClass(html, "starter")[0]?.attributes.class).toBe(className);
  });
});
