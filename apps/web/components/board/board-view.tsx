import { formatRecentMoment, teamName } from "@injurysub/domain";
import {
  BoardRow,
  BoardRowGap,
  Button,
  FreshnessNote,
  HeadlineAnswer,
  MatchupScore,
  Note,
  Notice,
  OutCard,
  SectionHeader,
  StarterCard,
  StatusPill,
} from "@injurysub/ui";
import type { ReactNode } from "react";
import {
  type BoardRosterRow,
  type BoardStarter,
  isLoadedBoard,
  type TeamBoard,
} from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import type { TeamHistory } from "../../lib/server/request-view";
import { FreshTime } from "../shell/fresh-time";
import {
  AFTER_LAST_GAME,
  commissionerWord,
  dayChangeNote,
  forfeitText,
  gamesText,
  headlineSentence,
  nextGameLine,
  noOptionLines,
  noTeamCopy,
  optionCountLine,
  points,
  pointsOrDash,
  REQUESTS_UNREAD,
  requestPill,
  sideToday,
  signedPoints,
  staleNotice,
  starterDayCell,
  starterFacts,
  startingDayText,
  swapCost,
  uncountedText,
  weekLabel,
} from "./board-copy";
import { boardRowProps } from "./board-row-props";
import { surname } from "./option-copy";
import { OptionGroups } from "./option-groups";
import { RequestRows } from "./request-rows";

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
  // The answer to a request just made or refused, from the address.
  notice?: ReactNode;
};

type Context = { zone: string; now: Date; commissioner: string; name: string | null };

// The manager's team page: their OUT starters first, the matchup, the roster and their requests.
export function BoardView(props: BoardViewProps) {
  const context: Context = {
    zone: props.zone,
    now: props.now,
    commissioner: commissionerWord(props.commissionerName),
    name: props.commissionerName,
  };
  const requests = <YourRequests history={props.history} context={context} />;
  return (
    <div className="page">
      <header className="pagehead">
        <div className="min-w-0">
          <div className="t-title ellipsis">{props.title}</div>
          <div className="pagehead-subtitle">{props.subtitle}</div>
        </div>
      </header>
      {props.notice}
      {isLoadedBoard(props.board) ? (
        <FoundBoard board={props.board} requests={requests} context={context} />
      ) : (
        <NoTeam status={props.board.status} requests={requests} context={context} />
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

function FoundBoard({
  board,
  requests,
  context,
}: {
  board: Found;
  requests: ReactNode;
  context: Context;
}) {
  const cards = cardedStarters(board);
  const matchup = <Matchup board={board} context={context} />;
  const notices = (
    <>
      {board.week.afterLastGame && <Notice tone="wait">{AFTER_LAST_GAME}</Notice>}
      {board.stale && (
        <Notice tone="info" action={{ label: "Try again", href: "/app" }}>
          <StaleNotice board={board} context={context} />
        </Notice>
      )}
    </>
  );
  const after = (
    <>
      {board.stale ? null : (
        <FreshnessNote
          readAt={
            <FreshTime
              at={board.readAt}
              time={formatRecentMoment(new Date(board.readAt), context.zone, context.now)}
            />
          }
          refreshHref="/app"
        />
      )}
      <Roster board={board} context={context} />
      {requests}
    </>
  );
  if (cards.length === 0) {
    return (
      <div className="cols">
        <div className="col">
          {notices}
          {matchup}
          <Headline board={board} context={context} />
        </div>
        <div className="col">{after}</div>
      </div>
    );
  }
  return (
    <div className="cols">
      <div className="col">
        {notices}
        <Headline board={board} context={context} />
        {cards.map((starter) => (
          <OutStarterCard
            key={starter.playerId}
            board={board}
            starter={starter}
            context={context}
          />
        ))}
        <DeskOptions board={board} context={context} />
      </div>
      <div className="col">
        {matchup}
        {after}
      </div>
    </div>
  );
}

function listedAs(board: Found, designation: "OUT" | "SUSPENSION"): BoardStarter[] {
  return board.starters.filter((each) => each.designation === designation);
}

// The starters whose cards stand above the list: the OUT, then the suspended.
function cardedStarters(board: Found): BoardStarter[] {
  return [...listedAs(board, "OUT"), ...listedAs(board, "SUSPENSION")];
}

function Headline({ board, context }: { board: Found; context: Context }) {
  const out = listedAs(board, "OUT");
  const suspended = listedAs(board, "SUSPENSION");
  const only = out.length === 1 ? out[0] : undefined;
  const sentence = headlineSentence(
    {
      closed: board.stale || board.week.afterLastGame,
      outCount: out.length,
      playoffs: board.week.playoffs,
      beforeFirstGame:
        only !== undefined && only.startingDays.length === 0 && board.week.beforeFirstGame,
      onlyStarterHasRequest: only?.request != null,
    },
    context.commissioner
  );
  return <HeadlineAnswer out={out.length} suspended={suspended.length} sentence={sentence} />;
}

function Matchup({ board, context }: { board: Found; context: Context }) {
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
      note={week.afterLastGame ? dayChangeNote(context.now, context.zone) : undefined}
    />
  );
}

// The one OUT starter's options beside his card at 1280; on a phone, Choose has them.
function DeskOptions({ board, context }: { board: Found; context: Context }) {
  const starter = deskStarter(board);
  if (starter === null) return null;
  return (
    <div className="desk-only">
      <div className="stack-12">
        <OptionGroups
          injuredId={starter.playerId}
          options={starter.options}
          keeping={starter.keeping}
          route={board.readyRoute}
          commissioner={context.commissioner}
          zone={context.zone}
        />
      </div>
    </div>
  );
}

function deskStarter(board: Found): BoardStarter | null {
  const cards = cardedStarters(board);
  const [only] = cards;
  if (cards.length !== 1 || only === undefined || !canChoose(board, only)) return null;
  return only;
}

function canChoose(board: Found, starter: BoardStarter): boolean {
  return (
    !board.stale &&
    !board.week.afterLastGame &&
    starter.request === null &&
    starter.optionCounts.readyNow > 0
  );
}

function OutStarterCard({
  board,
  starter,
  context,
}: {
  board: Found;
  starter: BoardStarter;
  context: Context;
}) {
  const suspended = starter.designation === "SUSPENSION";
  const games = starter.startingDays.length;
  return (
    <OutCard
      name={starter.name}
      slot={starter.slot}
      face={faceImageProps(String(starter.playerId), 256, { eager: true })}
      teamLine={`${starter.proTeam} · ${starter.position}`}
      nextGame={nextGameLine(starter.nextGame, games === 0, context.zone)}
      forfeit={forfeitText(starter.forfeitTenths)}
      days={starter.startingDays.map(startingDayText)}
      games={gamesText(games)}
      stats={statLine(starter)}
      suspended={suspended}
    >
      <CardAction board={board} starter={starter} context={context} />
    </OutCard>
  );
}

function statLine({ weekToDate: line }: BoardStarter) {
  return [
    { label: "PTS", value: String(line.points) },
    { label: "REB", value: String(line.rebounds) },
    { label: "AST", value: String(line.assists) },
    { label: "STL", value: String(line.steals) },
    { label: "BLK", value: String(line.blocks) },
    { label: "TO", value: String(line.turnovers) },
  ];
}

// The card's end: his request, why no one fits, or Choose with its count.
function CardAction({
  board,
  starter,
  context,
}: {
  board: Found;
  starter: BoardStarter;
  context: Context;
}) {
  if (board.stale || board.week.afterLastGame) return null;
  if (starter.request !== null) return <CardRequest starter={starter} context={context} />;
  if (!canChoose(board, starter)) {
    return (
      <>
        <Note kind="stop">{noOptionLines(surname(starter.name), context.commissioner)[0]}</Note>
        <p className="text-[13px] text-text-2">
          {noOptionLines(surname(starter.name), context.commissioner)[1]}
        </p>
      </>
    );
  }
  return (
    <div className={deskStarter(board) === null ? "stack-6" : "phone-only stack-6"}>
      <ChooseButton playerId={starter.playerId} />
      <div className="text-center text-[12px] text-text-meta">
        {optionCountLine(starter.optionCounts, board.readyRoute, context.commissioner)}
      </div>
    </div>
  );
}

function CardRequest({ starter, context }: { starter: BoardStarter; context: Context }) {
  const request = starter.request;
  if (request === null) return null;
  const pill = requestPill(request.status, context.commissioner);
  return (
    <a className="reqrow card-request" href={`/app/requests/${request.requestId}`}>
      <div className="title ellipsis">{`${surname(request.replacementName)} in for ${surname(request.injuredName)}`}</div>
      <div className="t-amount">{signedPoints(request.amountTenths)}</div>
      <div className="when">{`Asked ${formatRecentMoment(request.filedAt, context.zone, context.now)}`}</div>
      <div className="pillcell">
        <StatusPill kind={pill.kind}>{pill.word}</StatusPill>
      </div>
    </a>
  );
}

function Roster({ board, context }: { board: Found; context: Context }) {
  const carded = new Set(cardedStarters(board).map((each) => each.playerId));
  const starters = new Map(board.starters.map((each) => [each.playerId, each]));
  return (
    <>
      <section aria-labelledby="h-starters" className="stack-8">
        <SectionHeader id="h-starters" caps aside="Points this week">
          Starters
        </SectionHeader>
        <div className="rows">
          {board.roster.starters.map((row, index) => (
            <StarterRow
              key={`${row.slot}-${index}`}
              row={row}
              starter={starters.get(row.player?.playerId ?? 0)}
              carded={carded.has(row.player?.playerId ?? 0)}
              board={board}
              context={context}
            />
          ))}
        </div>
      </section>
      <section aria-labelledby="h-bench" className="stack-8">
        <SectionHeader id="h-bench" caps aside="Points this week">
          Bench
        </SectionHeader>
        <div className="rows">
          {board.roster.bench.map((row, index) =>
            row.player === null ? (
              <BoardRowGap
                key={`${row.slot}-${index}`}
                slot={row.slot}
                name="Empty"
                weekPoints=""
                empty
              />
            ) : (
              <BoardRow
                key={`${row.slot}-${index}`}
                {...boardRowProps(row.player, row.slot, {
                  bench: true,
                  stale: board.stale,
                  zone: context.zone,
                  pill: true,
                })}
              />
            )
          )}
        </div>
      </section>
    </>
  );
}

// A starting slot: empty, held open while his card stands above the list, or his row, which opens
// his card.
function StarterRow(props: {
  row: BoardRosterRow;
  starter: BoardStarter | undefined;
  carded: boolean;
  board: Found;
  context: Context;
}) {
  const { row, starter, board, context } = props;
  const { player } = row;
  if (player === null || starter === undefined) {
    return <BoardRowGap slot={row.slot} name="Empty" weekPoints="" empty />;
  }
  if (props.carded) {
    return (
      <BoardRowGap
        slot={row.slot}
        name={player.name}
        weekPoints={pointsOrDash(player.weekPoints)}
        suspended={player.designation === "SUSPENSION"}
      />
    );
  }
  const unknown = starter.forfeitTenths === null;
  const note = uncountedText(starter);
  return (
    <StarterCard
      row={boardRowProps(player, row.slot, {
        bench: false,
        stale: board.stale,
        zone: context.zone,
        pill: false,
      })}
      face={faceImageProps(String(starter.playerId), 236)}
      teamLine={`${starter.proTeam} · ${starter.position}`}
      points={forfeitText(starter.forfeitTenths)}
      pointsLabel={note === null ? "points this week" : "counted this week"}
      note={note}
      days={starter.days.map((day) => starterDayCell(day, { today: board.week.today, unknown }))}
      facts={starterFacts(starter)}
    >
      <StarterAction board={board} starter={starter} context={context} />
    </StarterCard>
  );
}

// The end of a row's card: Choose and what it costs, or what stands in its way.
function StarterAction(props: { board: Found; starter: BoardStarter; context: Context }) {
  const { board, starter } = props;
  if (!canChoose(board, starter)) return <CardAction {...props} />;
  return (
    <>
      <ChooseButton playerId={starter.playerId} />
      <p className="starter-cost">{swapCost(starter)}</p>
    </>
  );
}

function ChooseButton({ playerId }: { playerId: number }) {
  return (
    <Button asChild variant="primary" next>
      <a href={`/app/requests/new?injured=${playerId}`}>Choose a replacement</a>
    </Button>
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
