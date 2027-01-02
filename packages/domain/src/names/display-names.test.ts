import { describe, expect, it } from "vitest";
import {
  firstName,
  shortNames,
  surname,
  swapName,
  teamName,
  teamWithManager,
} from "./display-names";

// FS-APP-14: every team by its name and every person by first name, with "Team {id}" only while
// no name is known.
describe("teamName", () => {
  it("takes the first name it's given that isn't blank", () => {
    expect(teamName(7, "Stretch Fours", "Older Name")).toBe("Stretch Fours");
    expect(teamName(7, null, undefined, "  ", "Live Name")).toBe("Live Name");
  });

  it('falls back to "Team {id}" when no name is known', () => {
    expect(teamName(7)).toBe("Team 7");
    expect(teamName(7, null, "")).toBe("Team 7");
  });
});

describe("firstName", () => {
  it("cuts a display name to its first word", () => {
    expect(firstName("Marcus Smith")).toBe("Marcus");
    expect(firstName("  Dana  ")).toBe("Dana");
  });

  it("gives null for no name", () => {
    expect(firstName(null)).toBeNull();
    expect(firstName("   ")).toBeNull();
  });
});

describe("teamWithManager", () => {
  it('reads "{team} · {first name}" when the team has a manager', () => {
    expect(teamWithManager("Stretch Fours", "Marcus Smith")).toBe("Stretch Fours · Marcus");
  });

  it("is the team alone without one", () => {
    expect(teamWithManager("Stretch Fours", null)).toBe("Stretch Fours");
  });
});

describe("a player's short name", () => {
  it("is his surname, suffix included, or a one-word name whole", () => {
    expect(surname("Keegan Murray")).toBe("Murray");
    expect(surname("Jaren Jackson Jr.")).toBe("Jackson Jr.");
    expect(surname("Nenê")).toBe("Nenê");
  });

  it("is his whole name beside another player with his surname", () => {
    const short = shortNames(["Baba Miller", "Brandon Miller", "Zach Edey", "Zach Edey"]);

    expect(["Baba Miller", "Brandon Miller", "Zach Edey"].map(short)).toEqual([
      "Baba Miller",
      "Brandon Miller",
      "Edey",
    ]);
  });

  it("names a swap by both, whole when they share a surname", () => {
    const swap = (replacementName: string, injuredName: string) =>
      swapName({ replacementName, injuredName });

    expect(swap("Keegan Murray", "Jayson Tatum")).toBe("Murray in for Tatum");
    expect(swap("Brandon Miller", "Baba Miller")).toBe("Brandon Miller in for Baba Miller");
  });
});
