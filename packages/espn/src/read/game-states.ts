import { z } from "zod";
import type { GameState } from "./contracts";

// The NBA schedule with each game's status: the same season-level answer as the outlook's
// proTeamSchedules_wl, which leaves the status out. ESPN's NBA scoreboard has it too, but refuses
// the hosted worker's address (HTTP 403, 2026-12-31).
export const GAME_STATE_VIEWS = ["proTeamSchedules"] as const;

// The status is ESPN's display text ("6:49 - 3rd", "Halftime", "Final/OT", "12/30 - 9:00 PM EST").
// One that can't be read leaves that game's state unknown, never the whole answer's.
export const gameStatesResponseSchema = z.object({
  settings: z.object({
    proTeams: z.array(
      z.object({
        proGamesByScoringPeriod: z
          .record(
            z.string(),
            z.array(
              z.object({
                date: z.number(),
                homeProTeamId: z.number().int(),
                awayProTeamId: z.number().int(),
                detail: z.string().catch(""),
                inProgress: z.boolean().catch(false),
              })
            )
          )
          .optional(),
      })
    ),
  }),
});

type GameStatesResponse = z.infer<typeof gameStatesResponseSchema>;
type ProGameStatus = { detail: string; inProgress: boolean };

const PERIOD = /^(?:[\d:.]+ - |End of )(?:(\d)(?:st|nd|rd|th)|(\d*)OT)$/;
const FINAL = /^Final(?:\/\d*OT)?$/;
const TIP_TIME = / [AP]M E[SD]T$/;

// The period a game in progress is in, overtime counted on (5 is the first); null in words that
// name none.
function periodOf(detail: string): number | null {
  if (detail === "Halftime") return 2;
  const match = PERIOD.exec(detail);
  if (match === null) return null;
  const [, quarter, overtime] = match;
  return quarter === undefined ? 4 + Number(overtime || 1) : Number(quarter);
}

// Live or final only when ESPN's flag and its words agree.
function phaseOf({ detail, inProgress }: ProGameStatus): Pick<GameState, "phase" | "period"> {
  const period = periodOf(detail);
  if (inProgress && period !== null) return { phase: "live", period };
  if (!inProgress && FINAL.test(detail)) return { phase: "final", period: 0 };
  if (!inProgress && TIP_TIME.test(detail)) return { phase: "scheduled", period: 0 };
  return { phase: "other", period: 0 };
}

// The day's games, each once: ESPN lists a game under both of its teams.
export function gameStatesOf(body: GameStatesResponse, scoringPeriodId: number): GameState[] {
  const games = body.settings.proTeams.flatMap(
    (team) => team.proGamesByScoringPeriod?.[String(scoringPeriodId)] ?? []
  );
  const byTeams = new Map(
    games.map((game) => [`${game.date}:${game.homeProTeamId}:${game.awayProTeamId}`, game])
  );
  return [...byTeams.values()].map((game) => ({
    homeProTeamId: game.homeProTeamId,
    awayProTeamId: game.awayProTeamId,
    tip: new Date(game.date).toISOString(),
    ...phaseOf(game),
  }));
}
