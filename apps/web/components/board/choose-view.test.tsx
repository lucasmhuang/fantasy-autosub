import { readFileSync } from "node:fs";
import type { GameState } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { BoardOption, BoardStarter, ReadyRoute } from "../../lib/server/board";
import { linksIn, renderMarkup, textOf } from "../test-support";
import { ChooseView } from "./choose-view";

const PT = "America/Los_Angeles";

const option = (playerId: number, fields: Partial<BoardOption> = {}): BoardOption => ({
  playerId,
  name: `Bench ${playerId}`,
  proTeam: "MIA",
  position: "C",
  gameState: null,
  status: "ready_now",
  reason: null,
  takenFor: null,
  edit: null,
  warnings: [],
  gamesLeft: 2,
  todaysGame: null,
  nextGame: null,
  upcomingGames: [],
  weekPoints: 0,
  seasonAveragePoints: 20,
  value: { worth: null, gain: null },
  lineup: null,
  ...fields,
});

const starter = (fields: Partial<BoardStarter> = {}): BoardStarter => ({
  playerId: 6606,
  name: "Damian Lillard",
  proTeam: "POR",
  position: "PG",
  gameState: null,
  slot: "G",
  designation: "OUT",
  weekToDate: {
    fantasyPoints: 0,
    points: 0,
    rebounds: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    turnovers: 0,
  },
  forfeitTenths: 821,
  keeping: null,
  days: [],
  gamesPlayed: 1,
  weekPoints: 82.1,
  gamesLeft: 2,
  seasonAveragePoints: 38.5,
  todaysGame: null,
  nextGame: null,
  startingDays: [],
  request: null,
  options: [option(1)],
  hiddenOptionCount: 0,
  optionCounts: { readyNow: 1, notValid: 0 },
  ...fields,
});

const render = (fields: Partial<BoardStarter> = {}, route: ReadyRoute = "now") =>
  textOf(
    renderMarkup(
      <ChooseView
        state="found"
        starter={starter(fields)}
        route={route}
        readAt="2026-10-28T01:20:00.000Z"
        zone={PT}
        now={new Date("2026-10-28T01:30:00.000Z")}
        commissionerName="Sam Lee"
      />
    ).replaceAll("<!-- -->", "")
  );

describe("ChooseView", () => {
  it("heads the options with the starter, his slot and what a swap forfeits", () => {
    expect(render()).toContain("Replace Damian LillardG slot · a swap forfeits 82.1");
  });

  it.each([
    ["now", "Ready now · 1"],
    ["approval", "Ready once Sam approves · 1"],
    ["commissioner", "Sam makes it · 1"],
  ] as const)("labels the Ready group for the %s route", (route, label) => {
    expect(render({}, route)).toContain(label);
  });

  it.each([
    ["ACTIVE", "G slot · a swap forfeits"],
    ["DAY_TO_DAY", "G slot · day-to-day · a swap forfeits"],
  ] as const)("heads a starter who is %s without a stamp", (designation, line) => {
    const text = render({ designation });

    expect(text).toContain(line);
    expect(text).not.toContain("OUT");
    expect(text).not.toContain("SUSP");
  });

  it("says what keeping him is worth over options compared with it, and nothing it can't tell", () => {
    const keeping = { total: 71, soFar: 8.2, gamesLeft: 2, seasonAverage: 31.4 };
    const options = [option(1, { value: { worth: 83.4, gain: 12.4 } })];

    const text = render({ designation: "ACTIVE", keeping, options });

    expect(text).toContain("By season averages, keeping him is worth about 71");
    expect(text).toContain("+12vs keeping");
    expect(render()).not.toContain("keeping");
  });

  it("offers a suspended starter's options like any other's, saying he's suspended", () => {
    const text = render({ designation: "SUSPENSION" });

    expect(text).toContain("G slot · suspended · a swap forfeits");
    expect(text).toContain("Ready now · 1");
  });

  // FS-CHOOSE-5, IF-CHOOSE-2: Not valid stays closed, its count beside it, with Show why; open, it
  // says Hide. The stylesheet shows one or the other by the disclosure's state.
  it("keeps Not valid behind Show why, saying Hide once open", () => {
    const text = render({
      options: [
        option(1),
        option(2, { status: "not_valid", reason: "no_valid_lineup" }),
        option(3, { status: "not_valid", reason: "no_valid_lineup" }),
      ],
    });
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

    expect(text).toContain("Not valid · 2Show whyHide");
    expect(css).toMatch(/summary\.disclosure \.when-open\s*\{\s*display: none;/);
    expect(css).toMatch(
      /details\[open\] > summary\.disclosure \.when-closed\s*\{\s*display: none;/
    );
    expect(css).toMatch(
      /details\[open\] > summary\.disclosure \.when-open\s*\{\s*display: inline;/
    );
  });

  it("says no bench player fits when every option is Not valid", () => {
    const text = render({
      options: [option(1, { status: "not_valid", reason: "no_valid_lineup" })],
    });

    expect(text).toContain("No one on your bench fits a legal lineup with Lillard out.");
    expect(text).toContain("Sam can still settle it by hand.");
  });

  it("marks an option whose game is on as live, with its quarter", () => {
    const live: GameState = {
      homeProTeamId: 14,
      awayProTeamId: 1,
      tip: "2026-10-28T00:30:00.000Z",
      phase: "live",
      period: 3,
    };
    const todaysGame = {
      scoringPeriodId: 8,
      date: "2026-10-28T00:30:00.000Z",
      opponentProTeamId: 1,
      opponent: "ATL",
      home: true,
    };
    const markup = renderMarkup(
      <ChooseView
        state="found"
        starter={starter({ options: [option(1, { gameState: live, todaysGame })] })}
        route="now"
        readAt="2026-10-28T01:20:00.000Z"
        zone={PT}
        now={new Date("2026-10-28T01:30:00.000Z")}
        commissionerName="Sam Lee"
      />
    ).replaceAll("<!-- -->", "");

    expect(textOf(markup)).toContain("Live, Q3 vs ATL");
    expect(markup).toContain('class="live');
  });

  it("refreshes Choose itself", () => {
    const markup = renderMarkup(
      <ChooseView
        state="found"
        starter={starter()}
        route="now"
        readAt="2026-10-28T01:20:00.000Z"
        zone={PT}
        now={new Date("2026-10-28T01:30:00.000Z")}
        commissionerName={null}
      />
    );

    expect(linksIn(markup)).toContainEqual({
      href: "/app/requests/new?injured=6606",
      text: "Refresh",
    });
  });
});
