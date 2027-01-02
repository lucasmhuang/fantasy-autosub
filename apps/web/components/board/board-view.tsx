import { formatRecentMoment, shortNames, teamName } from "@injurysub/domain";
import {
  BoardRow,
  Button,
  EmptySlotRow,
  HeadlineAnswer,
  MatchupScore,
  Notice,
  ScoreLine,
  SectionHeader,
} from "@injurysub/ui";
import type { ReactNode } from "react";
import { type BoardStarter, isLoadedBoard, type TeamBoard } from "../../lib/server/board";
import type { TeamHistory } from "../../lib/server/request-view";
import { FreshTime } from "../shell/fresh-time";
import {
  AFTER_LAST_GAME,
  commissionerWord,
  dayChangeNote,
  noTeamCopy,
  playoffsSentence,
  points,
  REQUESTS_UNREAD,
  scoreLineWeek,
  sideToday,
  staleNotice,
  weekLabel,
} from "./board-copy";
import { boardRowProps } from "./board-row-props";
import { RequestRows } from "./request-rows";
import { PickFreshness, PickLink, PickPanel, StarterPick } from "./starter-pick";
import { StarterView } from "./starter-view";

type Found = Extract<TeamBoard, { status: "board" }>;

export type BoardViewProps = {
  // The page shows the database-down page itself, outside the shell.
  board: TeamBoard | { status: "no_team" };
  history: TeamHistory | null;
  zone: string;
  now: Date;
  commissionerName: string | null;
  title: string;
  subtitle: string;
  // The starter the address names, when he's starting.
  picked: number | null;
  // The answer to a request just made or refused, from the address.
  notice?: ReactNode;
};

type Context = {
  zone: string;
  now: Date;
  commissioner: string;
  name: string | null;
  picked: number | null;
};

// The manager's team page: the roster, the starter picked from it, and their requests.
export function BoardView(props: BoardViewProps) {
  const context: Context = {
    zone: props.zone,
    now: props.now,
    commissioner: commissionerWord(props.commissionerName),
    name: props.commissionerName,
    picked: props.picked,
  };
  const requests = <YourRequests history={props.history} context={context} />;
  return (
    <div className="page">
      {isLoadedBoard(props.board) ? (
        <FoundBoard
          board={props.board}
          title={props.title}
          notice={props.notice}
          requests={requests}
          context={context}
        />
      ) : (
        <>
          <header className="pagehead">
            <div className="min-w-0">
              <div className="t-title ellipsis">{props.title}</div>
              <div className="pagehead-subtitle">{props.subtitle}</div>
            </div>
          </header>
          {props.notice}
          <NoTeam status={props.board.status} requests={requests} context={context} />
        </>
      )}
    </div>
  );
}

function NoTeam(props: {
  status: Exclude<BoardViewProps["board"]["status"], "board">;
  requests: ReactNode;
  context: Context;
}) {
  const copy = noTeamCopy(props.status, props.context.name);
  return (
    <div className="cols">
      <div className="col">
        <section className="headline" aria-labelledby="team-headline">
          <h1 id="team-headline" className="t-headline is-none">
            {copy.title}
          </h1>
          <p>{copy.sentence}</p>
          {copy.retry && (
            <Button asChild variant="secondary" icon="refresh" className="mt-(--space-14)">
              <a href="/app">Try again</a>
            </Button>
          )}
        </section>
      </div>
      <div className="col">{props.status === "no_team" ? null : props.requests}</div>
    </div>
  );
}

// The roster, and beside it (on a phone, in its place) the starter picked from it.
function FoundBoard({
  board,
  title,
  notice,
  requests,
  context,
}: {
  board: Found;
  title: string;
  requests: ReactNode;
  context: Context;
  notice: ReactNode;
}) {
  const closed = board.stale || board.week.afterLastGame;
  const names = [...board.roster.starters, ...board.roster.bench].flatMap(({ player }) =>
    player === null ? [] : [player.name]
  );
  const shared = {
    ...{ closed, route: board.readyRoute, today: board.week.today },
    ...{ zone: context.zone, now: context.now, commissioner: context.commissioner },
    shortName: shortNames(names),
  };
  return (
    <StarterPick
      starterIds={board.starters.map((each) => each.playerId)}
      initial={context.picked}
      fallback={needsYou(board)}
    >
      <TeamHead board={board} title={title} context={context} />
      {notice}
      <ClosedNotice board={board} context={context} />
      <div className="team-cols">
        <div className="team-roster">
          {!board.stale && (
            <PickFreshness
              readAt={
                <FreshTime
                  at={board.readAt}
                  time={formatRecentMoment(new Date(board.readAt), context.zone, context.now)}
                />
              }
            />
          )}
          <Roster board={board} context={context} />
        </div>
        <div className="team-requests">{requests}</div>
        <div className="team-side">
          <nav className="backbar phone-only">
            <Button asChild variant="ghost" back>
              <PickLink starterId={null}>Team</PickLink>
            </Button>
          </nav>
          {board.starters.map((starter) => (
            <PickPanel key={starter.playerId} starterId={starter.playerId} label={starter.name}>
              <StarterView {...shared} starter={starter} />
            </PickPanel>
          ))}
          <PickPanel starterId={null}>
            {!closed && <p className="text-text-2">Pick a starter to see who could replace him.</p>}
            <Matchup board={board} />
          </PickPanel>
        </div>
      </div>
    </StarterPick>
  );
}

// The starter a wide screen opens on: the first OUT, or else suspended, whose swap isn't already
// asked for, then one whose is.
function needsYou(board: Found): number | null {
  const may = [...listedAs(board, "OUT"), ...listedAs(board, "SUSPENSION")];
  return (may.find((each) => each.request === null) ?? may[0])?.playerId ?? null;
}

function listedAs(board: Found, designation: "OUT" | "SUSPENSION"): BoardStarter[] {
  return board.starters.filter((each) => each.designation === designation);
}

// The team's name over who is OUT, with the score.
function TeamHead({ board, title, context }: { board: Found; title: string; context: Context }) {
  const { matchup, week } = board;
  const closed = board.stale || week.afterLastGame;
  const opponent = matchup?.opponent ?? null;
  return (
    <header className="team-head">
      <div className="min-w-0">
        <h1 className="t-title ellipsis">{title}</h1>
        <HeadlineAnswer
          out={listedAs(board, "OUT").length}
          suspended={listedAs(board, "SUSPENSION").length}
          sentence={playoffsSentence({ playoffs: week.playoffs, closed }, context.commissioner)}
        />
      </div>
      {matchup !== null && (
        <ScoreLine
          week={scoreLineWeek(
            week,
            opponent === null ? null : teamName(opponent.teamId, opponent.name)
          )}
          mine={points(matchup.mine.total)}
          opponent={opponent === null ? null : points(opponent.total)}
          live={!board.stale && matchup.mine.livePoints !== null}
        />
      )}
    </header>
  );
}

// Why no request can be made now.
function ClosedNotice({ board, context }: { board: Found; context: Context }) {
  return (
    <>
      {board.week.afterLastGame && (
        <Notice tone="wait">{`${AFTER_LAST_GAME} ${dayChangeNote(context.now, context.zone)}`}</Notice>
      )}
      {board.stale && (
        <Notice tone="info" action={{ label: "Try again", href: "/app" }}>
          <StaleNotice board={board} context={context} />
        </Notice>
      )}
    </>
  );
}

function Matchup({ board }: { board: Found }) {
  const { matchup, week } = board;
  if (matchup === null) return null;
  const read = { stale: board.stale, beforeFirstGame: week.beforeFirstGame };
  return (
    <MatchupScore
      week={weekLabel(week)}
      mine={{
        name: matchup.mine.name ?? board.teamName,
        total: points(matchup.mine.total),
        today: sideToday(matchup.mine, read),
      }}
      opponent={
        matchup.opponent === null
          ? null
          : {
              name: teamName(matchup.opponent.teamId, matchup.opponent.name),
              total: points(matchup.opponent.total),
              today: sideToday(matchup.opponent, read),
            }
      }
    />
  );
}

const ROSTER_ASIDE = "Points this week";

// Every rostered player in ESPN's slot order; a starter's row opens his view.
function Roster({ board, context }: { board: Found; context: Context }) {
  const { stale } = board;
  const { zone } = context;
  return (
    <>
      <section aria-labelledby="h-starters" className="stack-8">
        <SectionHeader id="h-starters" caps aside={ROSTER_ASIDE}>
          Starters
        </SectionHeader>
        <div className="rows">
          {board.roster.starters.map(({ slot, player }, index) =>
            player === null ? (
              <EmptySlotRow key={`${slot}-${index}`} slot={slot} />
            ) : (
              <PickLink key={player.playerId} starterId={player.playerId} className="pick-row">
                <BoardRow {...boardRowProps(player, slot, { bench: false, stale, zone })} opens />
              </PickLink>
            )
          )}
        </div>
      </section>
      <section aria-labelledby="h-bench" className="stack-8">
        <SectionHeader id="h-bench" caps aside={ROSTER_ASIDE}>
          Bench
        </SectionHeader>
        <div className="rows">
          {board.roster.bench.flatMap(({ slot, player }) =>
            player === null
              ? []
              : [
                  <BoardRow
                    key={player.playerId}
                    {...boardRowProps(player, slot, { bench: true, stale, zone })}
                  />,
                ]
          )}
        </div>
      </section>
    </>
  );
}

function YourRequests({ history, context }: { history: TeamHistory | null; context: Context }) {
  if (history === null) return null;
  return (
    <section aria-labelledby="h-req" className="stack-8">
      <SectionHeader id="h-req">Your requests</SectionHeader>
      {history.status === "unavailable" ? (
        <Notice tone="info">{REQUESTS_UNREAD}</Notice>
      ) : history.requests.length === 0 ? (
        <div className="list-panel px-(--space-16) py-(--space-14)">
          <p className="text-[14px] text-text-2">No requests yet.</p>
        </div>
      ) : (
        <RequestRows
          requests={history.requests}
          zone={context.zone}
          now={context.now}
          commissioner={context.commissioner}
        />
      )}
    </section>
  );
}

// The stale notice's sentence, its time kept current (FM-BOARD-1, FS-TIME-8).
function StaleNotice({ board, context }: { board: { readAt: string }; context: Context }) {
  const words = staleNotice(board.readAt, context.zone, context.name, context.now);
  return (
    <>
      {words.before}
      <FreshTime at={board.readAt} time={words.time} />
      {words.after}
    </>
  );
}
