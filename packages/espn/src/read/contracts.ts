// What the ESPN reads return. Read models are plain data; the client contract is an interface.

// ESPN's lineup slot ids, by index: 0 PG to 4 C, the combo slots, then UTIL, bench and IR.
export const lineupSlotNames = [
  "PG",
  "SG",
  "SF",
  "PF",
  "C",
  "G",
  "F",
  "SG/SF",
  "G/F",
  "PF/C",
  "F/C",
  "UTIL",
  "BE",
  "IR",
] as const;
export type LineupSlotName = (typeof lineupSlotNames)[number];

export const injuryDesignations = ["ACTIVE", "DAY_TO_DAY", "OUT", "SUSPENSION"] as const;
export type InjuryDesignation = (typeof injuryDesignations)[number];

// A designation ESPN sends that isn't one of the known ones is kept as sent, never mapped to a
// known one; `raw` is null when ESPN sent none.
export type PlayerDesignation =
  | { status: InjuryDesignation }
  | { status: "unrecognized"; raw: string | null };

export type LineupPlayer = {
  playerId: number;
  name: string;
  proTeamId: number;
  eligibleSlots: readonly LineupSlotName[];
  designation: PlayerDesignation;
  lineupLocked: boolean;
};

// An empty slot has no player.
export type LineupSlot = { slot: LineupSlotName; player: LineupPlayer | null };

export type TeamLineup = {
  teamId: number;
  teamName: string;
  starters: readonly LineupSlot[];
  bench: readonly LineupSlot[];
  injuredReserve: readonly LineupSlot[];
  // How many players ESPN lets the team hold off IR: every slot but IR, by the league's counts. The
  // bench can run over its own slots, so it isn't the lineup's length.
  activeLimit: number;
};

// Where a read's data came from and what it describes, so a later step can store it as is.
export type ReadMeta = {
  source: "live" | "recorded";
  season: number;
  matchupPeriodId: number;
  scoringPeriodId: number;
  readAt: string;
  capturedAt?: string;
};

export type LineupsRead = { meta: ReadMeta; teams: readonly TeamLineup[] };

export type LineupRead = { meta: ReadMeta; team: TeamLineup };

// A player ESPN credits to the side this week, with his week-to-date points, today's live points
// included. ESPN lists a player only once he has points for the side, so early in the week a side
// lists fewer players than it has starters, and it gives no lineup slot here. Whether a total also
// counts days he was benched hasn't been seen either way, so what counted for his team has to come
// from the day lines.
export type CreditedPlayer = { playerId: number; weekToDatePoints: number };

// The score is ESPN's, for the side's complete days: today's in-progress points aren't in it.
export type MatchupSide = {
  teamId: number;
  score: number;
  adjustment: number;
  // The reason ESPN shows with the adjustment; null when it sends none, or an empty one.
  adjustmentReason: string | null;
  creditedPlayers: readonly CreditedPlayer[];
  // Today's points so far, ESPN's own key for its today, which `score` leaves out; null when ESPN
  // has none for today. Absent from a worker older than this field.
  livePoints?: number | null;
  // The team's name, from the lineups the team-week read has; null from the week read alone,
  // absent from a worker older than this field.
  teamName?: string | null;
};

export type Matchup = { matchupId: number; home: MatchupSide; away: MatchupSide | null };

// A side's adjustment as ESPN holds it now: what a schedule write sets, or sends back unchanged.
export type SideAdjustment = Pick<MatchupSide, "teamId" | "adjustment" | "adjustmentReason">;

// A matchup of any matchup period, by its id, with its sides' adjustments only: ESPN lists no
// credited players for a period that has ended, so the week read can't give a past matchup.
export type MatchupAdjustments = {
  matchupId: number;
  matchupPeriodId: number;
  home: SideAdjustment;
  away: SideAdjustment | null;
};

export type MatchupRead = { meta: ReadMeta; matchup: MatchupAdjustments };

// Scoring periods are days, numbered as ESPN numbers them. Complete days run from the week's
// first day through yesterday; today's games may still be in progress, so today is apart.
export type MatchupWeek = {
  matchupPeriodId: number;
  scoringPeriodIds: readonly number[];
  completeScoringPeriodIds: readonly number[];
  todayScoringPeriodId: number;
  // The season's last scoring period, as ESPN states it (153 in 2027). Absent from a worker older
  // than this field: the week reaches the web inside the team-week read, unparsed.
  finalScoringPeriodId?: number;
  matchups: readonly Matchup[];
};

export type CurrentWeekRead = { meta: ReadMeta; week: MatchupWeek };

// One player's stats for one day, with ESPN's own fantasy points for them.
export type DayLine = {
  fantasyPoints: number;
  points: number;
  rebounds: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
};

// A player has a line only for a day his NBA team played and ESPN sent stats for him (none when he
// recorded nothing); bench players have lines too.
export type DayPlayer = {
  playerId: number;
  name: string;
  slot: LineupSlotName;
  active: boolean;
  // Whether his slot that day can still change: every past day is locked, and today and later
  // days follow the weekly lock (a player locks at his first game of the week).
  lineupLocked: boolean;
  line: DayLine | null;
};

export type TeamDay = { teamId: number; scoringPeriodId: number; players: readonly DayPlayer[] };

export type TeamDayRead = { meta: ReadMeta; day: TeamDay };

// The cookies are the configured member's, the league owner's. A failed check throws.
export type CredentialCheck = { ok: true; source: "live" | "recorded" };

// A league rule on ESPN that differs from the one InjurySub computes with: a setting, or a
// played day's line whose ESPN points the league formula doesn't reproduce.
export type RuleMismatch =
  | { kind: "setting"; setting: string; expected: string; espn: string }
  | {
      kind: "day-points";
      teamId: number;
      playerId: number;
      name: string;
      scoringPeriodId: number;
      formulaPoints: number;
      espnPoints: number;
    };

export type LeagueRulesRead = { meta: ReadMeta; mismatches: readonly RuleMismatch[] };

// An NBA game, from one team's side: when it starts, and against whom.
export type ProGame = {
  scoringPeriodId: number;
  date: string;
  opponentProTeamId: number;
  opponent: string;
  home: boolean;
};

// An NBA game's state from ESPN's public scoreboard. live covers halftime and the breaks between
// periods; final only a completed game. other is anything else ESPN calls the game (postponed,
// canceled, delayed): neither live nor final, so it shows as if the scoreboard weren't read.
// period counts overtime on (5 is the first); clock is ESPN's display clock ("4:41", "8.2").
export type GameState = {
  homeProTeamId: number;
  awayProTeamId: number;
  tip: string;
  phase: "scheduled" | "live" | "final" | "other";
  period: number;
  clock: string;
};

// The scoreboard has no league, so its meta has no season, week or day.
export type GameStatesRead = {
  meta: { source: "live" | "recorded"; readAt: string; capturedAt?: string };
  date: string;
  games: readonly GameState[];
};

// A rostered player's outlook for the current week.
export type PlayerOutlook = {
  playerId: number;
  name: string;
  proTeamId: number;
  // His NBA team's abbreviation, as ESPN's schedule gives it ("FA" for no NBA team).
  proTeam: string;
  // ESPN's season average for the league's season (0 before his first game), or null when ESPN
  // has no entry for the season.
  seasonAveragePoints: number | null;
  // His lines on the week's complete days, summed, whatever his slot. creditedPoints is the part
  // from days he was in an active slot, which counted for his team.
  weekToDate: DayLine;
  creditedPoints: number;
  // His NBA team's games from today through the week's last day; today's count until ESPN's day
  // ends. The next game is the first from today on, this week or later.
  gamesLeft: number;
  nextGame: ProGame | null;
  // His NBA team's games on the matchup's days, earlier days included: when each tipped.
  weekGames: ProGame[];
};

export type PlayerOutlookRead = {
  meta: ReadMeta;
  teamId: number;
  players: readonly PlayerOutlook[];
};

// One team's week in one read, for its board and its requests: the lineup, the week and the
// team's matchup in it (null if the team has none), the team's day lines on each matchup day
// through today (today's still changing), each rostered player's outlook, and when the week's
// last day's final NBA game tips (null when that day has no games).
export type TeamWeekRead = {
  meta: ReadMeta;
  teamId: number;
  lineup: TeamLineup;
  week: MatchupWeek;
  matchup: Matchup | null;
  days: readonly TeamDay[];
  players: readonly PlayerOutlook[];
  lastDayLatestTipAt: string | null;
  // The week's days with an NBA game. Absent from a worker older than this field.
  gameDays?: readonly number[];
};

export interface EspnReadClient {
  getLineups(): Promise<LineupsRead>;
  getLineup(teamId: number): Promise<LineupRead>;
  getCurrentWeek(): Promise<CurrentWeekRead>;
  getMatchup(matchupId: number): Promise<MatchupRead>;
  getTeamDay(teamId: number, scoringPeriodId: number): Promise<TeamDayRead>;
  checkCredentials(): Promise<CredentialCheck>;
  // The settings, and the current week's complete days, against the league InjurySub expects.
  checkLeagueRules(): Promise<LeagueRulesRead>;
  getPlayerOutlook(teamId: number): Promise<PlayerOutlookRead>;
  getTeamWeek(teamId: number): Promise<TeamWeekRead>;
  // ESPN's public NBA scoreboard for one calendar date (YYYY-MM-DD): no league and no cookie.
  getGameStates(date: string): Promise<GameStatesRead>;
}
