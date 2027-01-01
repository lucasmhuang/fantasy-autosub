import { describe, expect, it } from "vitest";
import { elementsByTag, elementsWithClass, renderMarkup, textOf } from "../test-support";
import { StarterCard, type StarterCardProps } from "./starter-card";

const SABONIS: StarterCardProps = {
  row: {
    slot: "F/C",
    name: "Domantas Sabonis",
    team: "SAC",
    meta: "SAC · 7:30 PM PT @ GS",
    dayToDay: true,
    weekPoints: "8.2",
    gamesPlayed: 1,
    gamesLeft: 2,
  },
  teamLine: "SAC · PF/C",
  points: "8.2",
  pointsLabel: "points this week",
  days: [
    { day: "Mon", text: "8.2", kind: "counted" },
    { day: "Tue", text: "–", kind: "none" },
    { day: "Fri", text: "@GS", kind: "to-come", today: true },
  ],
  facts: [
    { label: "This week", value: "8.2", unit: "per game" },
    { label: "Season", value: "31.4", unit: "per game" },
    { label: "Games left", value: "2", unit: "of 3" },
  ],
  children: <a href="/choose">Choose a replacement</a>,
};

describe("StarterCard", () => {
  it("opens from his row, a native disclosure closed at first, nothing to press inside it", () => {
    const html = renderMarkup(<StarterCard {...SABONIS} />);
    const summary = html.slice(html.indexOf("<summary>"), html.indexOf("</summary>"));

    expect(elementsByTag(html, "details")[0]?.attributes).toEqual({ class: "starter" });
    expect(elementsWithClass(summary, "row")).toHaveLength(1);
    expect(summary).not.toContain("<a ");
    expect(html.indexOf("Choose a replacement")).toBeGreaterThan(html.indexOf("</summary>"));
  });

  it("shows that his row opens, and that his card's top closes it", () => {
    const html = renderMarkup(<StarterCard {...SABONIS} />);
    const [row = "", art = ""] = html.split('class="starter-art"');

    expect(elementsWithClass(row, "opens")).toHaveLength(1);
    expect(elementsWithClass(art, "closes")).toHaveLength(1);
  });

  it("shows his points, his week by day with today marked, and both averages per game", () => {
    const html = renderMarkup(<StarterCard {...SABONIS} />);

    expect(elementsWithClass(html, "starter-art")[0]?.attributes.style).toBe(
      "--team:var(--team-sac)"
    );
    expect(textOf(html)).toContain("F/CDay-to-dayDomantas SabonisSAC · PF/C8.2points this week");
    expect(textOf(html)).toContain("Mon8.2Tue–Fri@GS");
    expect(elementsWithClass(html, "is-today")[0]?.attributes["aria-current"]).toBe("date");
    expect(textOf(html).replaceAll("<!-- -->", "")).toContain(
      "This week8.2 per gameSeason31.4 per gameGames left2 of 3"
    );
  });

  it("puts a note under his week only when there is one", () => {
    const note = "27.0 on your bench didn't count.";
    const html = renderMarkup(<StarterCard {...SABONIS} note={note} />);

    expect(textOf(html)).toMatch(/@GS27\.0 on your bench didn.*t count\.This week/);
    expect(elementsWithClass(renderMarkup(<StarterCard {...SABONIS} />), "starter-note")).toEqual(
      []
    );
  });

  it("has no Day-to-day pill for a healthy starter", () => {
    const html = renderMarkup(
      <StarterCard {...SABONIS} row={{ ...SABONIS.row, dayToDay: false }} />
    );

    expect(textOf(html)).not.toContain("Day-to-day");
  });
});
