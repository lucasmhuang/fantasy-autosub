import { z } from "zod";
import type {
  EspnReadClient,
  GameStatesRead,
  LeagueRulesRead,
  TeamWeekRead,
} from "./read/contracts";
import { EspnError, isEspnErrorCode } from "./read/errors";

// The worker's internal read API, shared by the worker (which serves it) and the web (which calls
// it), so the two sides can't drift. Only reads: the API has no write path.
export const INTERNAL_READS = {
  getTeamWeek: {
    path: "/internal/espn/team-week",
    args: z.object({ teamId: z.number().int().positive() }),
  },
  checkLeagueRules: {
    path: "/internal/espn/league-rules",
    args: z.object({}),
  },
  getGameStates: {
    path: "/internal/espn/game-states",
    args: z.object({ scoringPeriodId: z.number().int().positive() }),
  },
} as const;
export type InternalReadName = keyof typeof INTERNAL_READS;

// Every answer: the read's result, or the EspnError code it failed with (or a fixed code).
export const internalReadAnswerSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), result: z.unknown() }),
  z.object({ ok: z.literal(false), code: z.string() }),
]);
export type InternalReadAnswer = z.infer<typeof internalReadAnswerSchema>;

// The worker's own status, beside the reads: not an ESPN read, so it isn't one of them.
export const WORKER_STATUS_PATH = "/internal/worker/status";
// never records each ESPN write, sending none; live sends to the real league; practice sends to the
// worker's practice copy of ESPN (ESPN_MODE=practice). A write client's own send mode is never or
// live: a practice worker's sends live, to its fake.
export const workerStatusSchema = z.object({ sendMode: z.enum(["never", "live", "practice"]) });
export type WorkerStatus = z.infer<typeof workerStatusSchema>;
export type WorkerSendMode = WorkerStatus["sendMode"];

export type InternalReadClient = Pick<EspnReadClient, InternalReadName> & {
  getWorkerStatus(): Promise<WorkerStatus>;
};

// Longer than the worker's 10 s read deadline, so a slow ESPN read fails as ESPN's, not as this.
const DEFAULT_PROXY_TIMEOUT_MS = 12_000;
// Longer than the game states' own 3 s deadline, and far shorter than a read's: the board asks for
// them after the team's week.
const DEFAULT_GAME_STATES_TIMEOUT_MS = 5_000;
// Every signed-in page asks for the status to draw its bar: one that doesn't answer in 2 s means no
// bar, never a page held back.
const DEFAULT_STATUS_TIMEOUT_MS = 2_000;

// The web's ESPN reads: each asks the worker over its internal API. A worker that can't be
// reached, refuses the token, or answers something else fails as worker_unreachable; an ESPN
// failure keeps its code.
export function createInternalReadClient(options: {
  baseUrl: string;
  token: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  gameStatesTimeoutMs?: number;
  statusTimeoutMs?: number;
}): InternalReadClient {
  const ask = (name: InternalReadName, args: unknown, timeoutMs = options.timeoutMs) =>
    askWorker({ ...options, timeoutMs }, { name, path: INTERNAL_READS[name].path }, args);
  return {
    // The worker sends the read's own result, so it is the read's type.
    getTeamWeek: async (teamId) => (await ask("getTeamWeek", { teamId })) as TeamWeekRead,
    checkLeagueRules: async () => (await ask("checkLeagueRules", {})) as LeagueRulesRead,
    getGameStates: async (scoringPeriodId) =>
      (await ask(
        "getGameStates",
        { scoringPeriodId },
        options.gameStatesTimeoutMs ?? DEFAULT_GAME_STATES_TIMEOUT_MS
      )) as GameStatesRead,
    // A new shape rather than a read's own result, so it is checked: an older worker has no such
    // path, and a status that isn't one is no status.
    getWorkerStatus: async () => {
      const asked = { name: "the worker's status", path: WORKER_STATUS_PATH };
      const timeoutMs = options.statusTimeoutMs ?? DEFAULT_STATUS_TIMEOUT_MS;
      const status = workerStatusSchema.safeParse(
        await askWorker({ ...options, timeoutMs }, asked, {})
      );
      if (status.success) return status.data;
      throw new EspnError("worker_unreachable", "the worker answered a status it doesn't have");
    },
  };
}

async function askWorker(
  options: Parameters<typeof createInternalReadClient>[0],
  { name, path }: { name: string; path: string },
  args: unknown
): Promise<unknown> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const unreachable = (detail: string, cause?: Error) =>
    new EspnError("worker_unreachable", `the worker ${detail} (reading ${name})`, { cause });
  let body: unknown;
  try {
    const response = await doFetch(new URL(path, options.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${options.token}` },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_PROXY_TIMEOUT_MS),
    });
    body = await response.json();
  } catch (error) {
    if (!isUnanswered(error)) throw error;
    throw unreachable("didn't answer", error);
  }
  const answer = internalReadAnswerSchema.safeParse(body);
  if (!answer.success) throw unreachable("answered something unrecognized");
  if (answer.data.ok) return answer.data.result;
  const { code } = answer.data;
  if (!isEspnErrorCode(code)) throw unreachable(`refused the read (${code})`);
  throw new EspnError(code, `the worker's read failed with ${code} (reading ${name})`);
}

// fetch fails with a TypeError when it can't connect, a TimeoutError past the deadline; a body
// that isn't JSON fails with a SyntaxError.
function isUnanswered(error: unknown): error is Error {
  if (error instanceof TypeError || error instanceof SyntaxError) return true;
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}
