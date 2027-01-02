import { readFileSync } from "node:fs";
import type { GameState, ProGame } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { BoardOption, BoardRosterRow, BoardStarter, TeamBoard } from "../../lib/server/board";
import type { HistoryEntry, TeamHistory } from "../../lib/server/request-view";
import { elementsWithClass, linksIn, renderMarkup, textOf } from "../test-support";
import { BoardView, type BoardViewProps } from "./board-view";

const PT = "America/Los_Angeles";
const NOW = new Date("2026-10-28T01:30:00.000Z");
const LILLARD = 6606;
const FEARS = 5144091;
const SHARPE = 4432194;

type Found = Extract<TeamBoard, { status: "board" }>;

const game = (fields: Partial<ProGame> = {}): ProGame => ({
  scoringPeriodId: 8,
  date: "2026-10-28T03:00:00.000Z",
  opponentProTeamId: 13,
  opponent: "LAL",
  home: false,
  ...fields,
});

const LIVE: GameState = {
  homeProTeamId: 2,
  awayProTeamId: 17,
  tip: "2026-10-27T23:30:00.000Z",
  phase: "live",
  period: 3,
};

const option = (fields: Partial<BoardOption> = {}): BoardOption => ({
  playerId: FEARS,
  name: "Jeremiah Fears",
  proTeam: "NO",
  position: "PG",
  gameState: null,
  status: "ready_now",
  reason: null,
  takenFor: null,
  edit: {
    items: [
      { playerId: LILLARD, name: "Damian Lillard", fromSlot: "G", toSlot: "BE" },
      { playerId: FEARS, name: "Jeremiah Fears", fromSlot: "BE", toSlot: "G" },
    ],
    movedStarters: 0,
  },
  warnings: [],
  gamesLeft: 3,
  todaysGame: null,
  nextGame: game({ opponent: "DAL" }),
  upcomingGames: [game({ opponent: "DAL" })],
  weekPoints: 0,
  seasonAveragePoints: 24.1,
  designation: "ACTIVE",
  projected: null,
  lineup: null,
  ...fields,
});

const starter = (fields: Partial<BoardStarter> = {}): BoardStarter => ({
  playerId: LILLARD,
  name: "Damian Lillard",
  proTeam: "POR",
  position: "PG",
  gameState: null,
  slot: "G",
  designation: "OUT",
  forfeitTenths: 465,
  keeping: null,
  days: [
    { scoringPeriodId: 7, date: "2026-10-26", countedTenths: 465, scoredTenths: 465, game: null },
    {
      scoringPeriodId: 8,
      date: "2026-10-27",
      countedTenths: null,
      scoredTenths: null,
      game: game(),
    },
  ],
  gamesPlayed: 1,
  weekPoints: 46.5,
  gamesLeft: 2,
  seasonAveragePoints: 38.5,
  todaysGame: game(),
  nextGame: game(),
  startingDays: [{ scoringPeriodId: 7, date: "2026-10-26", points: 46.5 }],
  request: null,
  options: [option()],
  ...fields,
});

const healthy = (playerId: number, fields: Partial<BoardStarter> = {}): BoardStarter =>
  starter({
    playerId,
    name: `Player ${playerId}`,
    proTeam: "BKN",
    designation: "ACTIVE",
    forfeitTenths: 125,
    ...fields,
  });

const row = (
  slot: string,
  playerId: number,
  fields: Partial<NonNullable<BoardRosterRow["player"]>> = {}
): BoardRosterRow => ({
  slot,
  player: {
    playerId,
    name: `Player ${playerId}`,
    proTeam: "BKN",
    position: "C",
    designation: "ACTIVE",
    gameState: null,
    todaysGame: null,
    nextGame: game({ date: "2026-10-30T02:00:00.000Z", opponent: "MIA" }),
    weekPoints: 12.5,
    gamesPlayed: 1,
    gamesLeft: 2,
    ...fields,
  },
});

const found = (fields: Partial<Found> = {}): Found =>
  ({
    status: "board",
    teamId: 1,
    teamName: "Invented Team",
    readAt: "2026-10-28T01:20:00.000Z",
    stale: false,
    week: {
      matchupPeriodId: 2,
      playoffs: false,
      firstDate: "2026-10-26",
      lastDate: "2026-11-01",
      afterLastGame: false,
      beforeFirstGame: false,
      today: 8,
    },
    matchup: {
      mine: { teamId: 1, name: "Invented Team", total: 412.5, livePoints: 31.2 },
      opponent: { teamId: 7, name: "Rivals", total: 398.1, livePoints: 20 },
    },
    roster: {
      starters: [
        row("G", LILLARD, { name: "Damian Lillard", designation: "OUT" }),
        row("C", 111, { gameState: LIVE, todaysGame: game({ opponent: "BOS", home: true }) }),
        row("F", 222, { designation: "DAY_TO_DAY" }),
      ],
      bench: [row("BE", SHARPE, { gameState: LIVE, todaysGame: game({ opponent: "BOS" }) })],
      injuredReserve: [],
    },
    starters: [starter(), healthy(111), healthy(222, { designation: "DAY_TO_DAY" })],
    readyRoute: "now",
    ...fields,
  }) as Found;

const NO_HISTORY: TeamHistory = { status: "found", requests: [] };

const entry = (fields: Partial<HistoryEntry> = {}): HistoryEntry => ({
  requestId: "11111111-1111-4111-8111-111111111111",
  status: "completed",
  injuredPlayerId: LILLARD,
  injuredName: "Damian Lillard",
  replacementPlayerId: FEARS,
  replacementName: "Jeremiah Fears",
  filedAt: new Date("2026-10-27T03:12:00.000Z"),
  matchupPeriodId: 2,
  amountTenths: -183,
  ...fields,
});

function view(props: Partial<BoardViewProps>) {
  return renderMarkup(
    <BoardView
      board={found()}
      history={NO_HISTORY}
      zone={PT}
      now={NOW}
      commissionerName="Sam Lee"
      title="Invented Team"
      subtitle="Dana · team 1"
      picked={null}
      {...props}
    />
  )
    .replaceAll("<!-- -->", "")
    .replaceAll("&#x27;", "'");
}

const text = (html: string) => textOf(html);
const hrefs = (html: string) => linksIn(html).map((link) => link.href);

const confirm = (injured: number, replacement: number) =>
  `/app/requests/new?injured=${injured}&replacement=${replacement}`;

// Each view beside the roster by its label, a starter's name or none for no one, and which shows.
const panels = (html: string) =>
  elementsWithClass(html, "pick-panel").map(({ attributes }) => ({
    label: attributes["aria-label"] ?? null,
    shown: !("hidden" in attributes),
  }));
const shownPanels = (html: string) => panels(html).filter((each) => each.shown);
const currentRow = (html: string) =>
  elementsWithClass(html, "pick-row").find((each) => each.attributes["aria-current"] === "true")
    ?.attributes.href;
// The markup of one starter's view.
const panelOf = (html: string, label: string) =>
  html.split('<section class="pick-panel"').find((each) => each.includes(`"${label}"`)) ?? "";

describe("BoardView: the roster", () => {
  it("links every starter to his view, in ESPN's slot order, and no bench player", () => {
    const html = view({});

    expect(elementsWithClass(html, "pick-row").map((each) => each.attributes.href)).toEqual([
      "/app?starter=6606",
      "/app?starter=111",
      "/app?starter=222",
    ]);
    expect(hrefs(html)).not.toContain(`/app?starter=${SHARPE}`);
  });

  it("marks who is OUT and day-to-day, and gives live games a dot, starters' and bench's", () => {
    const html = view({});

    expect(text(html)).toContain("Damian LillardOUT");
    expect(elementsWithClass(html, "row", "is-out")).toHaveLength(1);
    expect(text(html)).toContain("Player 222DTD");
    expect(text(html)).toContain("BKN · Live, Q3 vs BOS");
    expect(html.match(/aria-label="Live"/g)).toHaveLength(2);
  });

  it("holds an empty starting slot, and leaves out an empty bench one", () => {
    const empty = (slot: string) => ({ slot, player: null });
    const roster = found().roster;
    const html = view({
      board: found({
        roster: {
          ...roster,
          starters: [...roster.starters, empty("UTIL")],
          bench: [...roster.bench, empty("BE")],
        },
      }),
    });

    expect(text(html)).toContain("UTILEmpty");
    expect(elementsWithClass(html, "row-gap")).toHaveLength(1);
  });

  it("shows tip times and no live dot when the game states weren't read", () => {
    const board = found();
    const unread = (rows: BoardRosterRow[]) =>
      rows.map((each) =>
        each.player ? { ...each, player: { ...each.player, gameState: null } } : each
      );
    const { starters, bench } = board.roster;
    const roster = { ...board.roster, starters: unread([...starters]), bench: unread([...bench]) };
    const html = view({ board: { ...board, roster } });

    expect(text(html)).toContain("BKN · 8:00 PM PT vs BOS");
    expect(html).not.toContain('aria-label="Live"');
  });
});

describe("BoardView: who is picked", () => {
  it("opens on the OUT starter on a wide screen, and on a phone keeps to the roster", () => {
    const html = view({});

    expect(text(html)).toContain("1 starter is OUT");
    expect(shownPanels(html)).toEqual([{ label: "Damian Lillard", shown: true }]);
    expect(currentRow(html)).toBe("/app?starter=6606");
    expect(elementsWithClass(html, "is-picked")).toEqual([]);
  });

  it("shows the starter the address names instead, filling a phone's screen", () => {
    const html = view({ picked: 222 });

    expect(shownPanels(html)).toEqual([{ label: "Player 222", shown: true }]);
    expect(currentRow(html)).toBe("/app?starter=222");
    expect(elementsWithClass(html, "is-picked")).toHaveLength(1);
    expect(linksIn(html)).toContainEqual({ href: "/app?starter=222", text: "Refresh" });
    expect(linksIn(html)).toContainEqual({ href: "/app", text: "Team" });
  });

  it("opens on the first OUT starter still to be asked about, then a suspended one", () => {
    const request = {
      ...{ requestId: "22222222-2222-4222-8222-222222222222", status: "queued" as const },
      ...{ injuredName: "Damian Lillard", replacementName: "Jeremiah Fears" },
      ...{ filedAt: NOW, amountTenths: -465 },
    };
    const second = starter({ playerId: 333, name: "Second Out" });
    const suspended = starter({ playerId: 444, name: "Sus Pended", designation: "SUSPENSION" });
    const opensOn = (...starters: BoardStarter[]) =>
      shownPanels(view({ board: found({ starters }) })).map((each) => each.label);

    expect(opensOn(suspended, starter(), second)).toEqual(["Damian Lillard"]);
    expect(opensOn(starter({ request }), second)).toEqual(["Second Out"]);
    expect(opensOn(healthy(111), suspended)).toEqual(["Sus Pended"]);
    expect(opensOn(starter({ request }))).toEqual(["Damian Lillard"]);
  });

  it("shows the matchup and how to start when no one needs replacing", () => {
    const html = view({ board: found({ starters: [healthy(111)] }) });

    expect(text(html)).toContain("No one is OUT");
    expect(shownPanels(html)).toEqual([{ label: null, shown: true }]);
    expect(text(html)).toContain("Pick a starter to see who could replace him.");
    expect(text(html)).toContain("Week 2 · Mon Oct 26 – Sun Nov 1");
    expect(text(html)).toContain("412.5+31.2 today, live");
    expect(text(html)).toContain("Rivals398.1+20.0 today, live");
    expect(elementsWithClass(html, "is-none")).toHaveLength(1);
  });
});

describe("BoardView: a starter's view", () => {
  it("has his week and what a swap forfeits, over his options and their projections", () => {
    const options = [option({ projected: 72.3 })];
    const html = view({ board: found({ starters: [starter({ keeping: 46.5, options })] }) });
    const panel = text(panelOf(html, "Damian Lillard"));

    expect(panel).toContain("GOUTDamian LillardPOR · PGA swap forfeits46.5");
    expect(panel).toContain("Mon46.5Tue@LAL");
    expect(panel).toContain("Keep Lillard46.5 so far, OUT47if you keep");
    expect(panel).toContain("Ready now · 1Projected this week");
    expect(panel).toContain("72if you swap");
    expect(hrefs(html)).toContain(confirm(LILLARD, FEARS));
  });

  it("is the same for a healthy starter as for an OUT one", () => {
    const html = view({});

    expect(text(panelOf(html, "Player 111"))).toContain("A swap forfeits12.5");
    expect(hrefs(html)).toContain(confirm(111, FEARS));
    expect(hrefs(html)).toContain(confirm(222, FEARS));
  });

  it("names a starter whole when a teammate shares his surname", () => {
    const roster = found().roster;
    const html = view({
      board: found({
        roster: {
          ...roster,
          starters: [row("F", 1, { name: "Baba Miller" }), row("F", 2, { name: "Bo Miller" })],
        },
        starters: [healthy(1, { name: "Baba Miller", keeping: 33 })],
      }),
    });

    expect(text(html)).toContain("Keep Baba Miller");
  });

  it("says that a starter who came in this week has bench points that didn't count", () => {
    const days = [
      {
        ...{ scoringPeriodId: 7, date: "2026-10-26", game: null },
        ...{ countedTenths: null, scoredTenths: 270 },
      },
    ];
    const html = (fields: Partial<BoardStarter>) =>
      text(view({ board: found({ starters: [healthy(111, fields)] }) }));

    expect(html({ days, forfeitTenths: 0, weekPoints: 27 })).toContain(
      "27.0 on your bench didn't count."
    );
    expect(html({})).not.toContain("didn't count");
  });

  it("says an earlier swap leaves what he forfeits unknown, with nothing to compare", () => {
    const html = view({
      board: found({ starters: [healthy(111, { forfeitTenths: null, keeping: null })] }),
    });

    expect(text(html)).toContain("An earlier swap leaves what he forfeits unknown.");
    expect(text(html)).not.toContain("if you keep");
  });

  it("keeps Not valid behind Show why, saying Hide once open", () => {
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    const notValid = { status: "not_valid", reason: "no_valid_lineup" } as const;
    const options = [
      option(),
      option({ playerId: 2, ...notValid }),
      option({ playerId: 3, ...notValid }),
    ];
    const html = view({ board: found({ starters: [starter({ options })] }) });

    expect(text(html)).toContain("Not valid · 2Show whyHide");
    expect(text(html)).toContain("No legal lineup with him in it.");
    expect(hrefs(html)).not.toContain(confirm(LILLARD, 2));
    expect(css).toMatch(/summary\.disclosure \.when-open\s*\{\s*display: none;/);
    expect(css).toMatch(
      /details\[open\] > summary\.disclosure \.when-closed\s*\{\s*display: none;/
    );
    expect(css).toMatch(
      /details\[open\] > summary\.disclosure \.when-open\s*\{\s*display: inline;/
    );
  });

  it("shows his request instead of options", () => {
    const requestId = "22222222-2222-4222-8222-222222222222";
    const request = {
      ...{ requestId, status: "executing" as const, amountTenths: -878 },
      ...{ injuredName: "Damian Lillard", replacementName: "Jeremiah Fears" },
      filedAt: new Date("2026-10-28T01:41:00.000Z"),
    };
    const html = view({ board: found({ starters: [starter({ options: [], request })] }) });

    expect(hrefs(html)).toContain(`/app/requests/${requestId}`);
    expect(text(html)).toContain("Fears in for Lillard−87.8Asked 6:41 PM PTIn progress");
    expect(text(html)).not.toContain("No one on your bench fits");
  });

  it("says no bench player fits, and that the commissioner can look further", () => {
    const options = [option({ status: "not_valid", reason: "no_valid_lineup" })];
    const html = view({ board: found({ starters: [starter({ options })] }) });

    expect(text(html)).toContain("No one on your bench fits a legal lineup with Lillard out.");
    expect(text(html)).toContain("Sam can still settle it by hand.");
    expect(text(html)).toContain("Not valid · 1");
    expect(hrefs(html)).not.toContain(confirm(LILLARD, FEARS));
  });

  it.each([
    ["now", "Ready now · 1"],
    ["approval", "Ready once Sam approves · 1"],
    ["commissioner", "Sam makes it · 1"],
  ] as const)("labels the options for the %s route", (readyRoute, label) => {
    expect(text(view({ board: found({ readyRoute }) }))).toContain(label);
  });

  it("marks an option whose game is on as live, with its quarter", () => {
    const live = option({ gameState: LIVE, todaysGame: game({ opponent: "ATL", home: true }) });
    const html = view({ board: found({ starters: [starter({ options: [live] })] }) });

    expect(text(panelOf(html, "Damian Lillard"))).toContain("Live, Q3 vs ATL");
  });
});

describe("BoardView: the head and the freshness line", () => {
  it("has the team, who is OUT and the score in one place", () => {
    const html = view({});

    expect(text(html)).toContain("Invented Team1 starter is OUT");
    expect(text(html)).toContain("Week 2 vs Rivals412.5 vs 398.1 live");
  });

  it("says in a playoff week that the commissioner settles every swap, and a bye has no opponent", () => {
    const board = found({ week: { ...found().week, playoffs: true, matchupPeriodId: 19 } });
    const html = view({
      board: { ...board, matchup: { mine: board.matchup!.mine, opponent: null } },
    });

    expect(text(html)).toContain("In playoff weeks Sam settles every request. You can still ask.");
    expect(text(html)).toContain("Playoffs · Week 19 · bye412.5");
    expect(text(html)).toContain("No opponent");
  });

  it("says when ESPN was read, with Refresh", () => {
    const html = view({});

    expect(text(html)).toContain("Updated 6:20 PM PT");
    expect(linksIn(html)).toContainEqual(
      expect.objectContaining({ href: "/app", text: "Refresh" })
    );
  });
});

describe("BoardView: stale, late and unread", () => {
  it("shows the last read under one notice, without live dots or choices", () => {
    const html = view({ board: found({ stale: true }) });

    expect(text(html)).toContain(
      "Can't reach ESPN right now. Your team below is from 6:20 PM PT. Starter ruled OUT? Text Sam; they can file it with the time you asked."
    );
    expect(text(html)).toContain("412.5+31.2 today");
    expect(text(html)).not.toContain("today, live");
    expect(html).not.toContain('aria-label="Live"');
    expect(hrefs(html)).not.toContain(confirm(LILLARD, FEARS));
    expect(shownPanels(html)).toEqual([{ label: "Damian Lillard", shown: true }]);
    expect(text(html)).not.toContain("if you keep");
  });

  it("says no more swaps after the week's last game, and when ESPN's day ends", () => {
    const html = view({ board: found({ week: { ...found().week, afterLastGame: true } }) });

    expect(text(html)).toContain("The week's last game has ended, so no more requests this week.");
    expect(text(html)).toContain(
      "ESPN's day ends at midnight PT; it can still correct stats after that."
    );
    expect(hrefs(html)).not.toContain(confirm(LILLARD, FEARS));
    expect(shownPanels(html)).toEqual([{ label: "Damian Lillard", shown: true }]);
    expect(text(html)).not.toContain("if you keep");
  });

  it.each([
    ["worker_down", "Can't load your team right now", true],
    ["credentials_rejected", "Can't read ESPN", false],
    ["not_connected", "No ESPN cookie yet", false],
    ["unavailable", "Can't reach ESPN right now", true],
    ["no_team", "No team yet", false],
  ] as const)("says why there's no team for %s, keeping the requests", (status, title, retry) => {
    const html = view({ board: { status }, history: { status: "found", requests: [entry()] } });

    expect(text(html)).toContain(title);
    expect(linksIn(html).some((link) => link.text === "Try again")).toBe(retry);
    expect(status === "no_team" || text(html).includes("Fears in for Lillard")).toBe(true);
  });
});

describe("BoardView: your requests", () => {
  it("lists them newest first with faces, amount, status and when", () => {
    const html = view({ history: { status: "found", requests: [entry()] } });

    expect(text(html)).toContain("Your requests");
    expect(text(html)).toContain("Fears in for Lillard−18.3DoneMon 8:12 PM PT · week 2");
    expect(hrefs(html)).toContain("/app/requests/11111111-1111-4111-8111-111111111111");
  });

  it("says when there are none, and when they can't be read", () => {
    expect(text(view({}))).toContain("No requests yet.");
    expect(text(view({ history: { status: "unavailable" } }))).toContain(
      "Couldn't load your requests. Try again in a moment."
    );
  });
});
