import { formatRecentMoment } from "@injurysub/domain";
import {
  Button,
  cn,
  FreshnessNote,
  Icon,
  Note,
  Notice,
  PlayerFace,
  teamStyle,
} from "@injurysub/ui";
import type { BoardStarter, ReadyRoute } from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import { FreshTime } from "../shell/fresh-time";
import {
  commissionerWord,
  forfeitText,
  type NoTeamStatus,
  noOptionLines,
  noTeamCopy,
} from "./board-copy";
import { keepingSentence, surname } from "./option-copy";
import { OptionGroups, OptionRowFor } from "./option-groups";

export type ChooseViewProps =
  | {
      // The starter's options were read: fresh, so they can be offered.
      state: "found";
      starter: BoardStarter;
      route: ReadyRoute;
      readAt: string;
      zone: string;
      now: Date;
      commissionerName: string | null;
    }
  | {
      // They couldn't be: ESPN or InjurySub's own service unreachable, or its access refused.
      state: "unread";
      // Why, worded as the team page words it, so InjurySub's own outage never reads as ESPN's.
      reason: NoTeamStatus;
      injuredId: number;
      commissionerName: string | null;
    };

const backToTeam = (
  <nav className="backbar">
    <Button asChild variant="ghost" back>
      <a href="/app">Team</a>
    </Button>
  </nav>
);

// Choose: one starter's bench, by how each option would go.
export function ChooseView(props: ChooseViewProps) {
  if (props.state === "unread") return <ChooseUnread {...props} />;
  const { starter, zone } = props;
  const commissioner = commissionerWord(props.commissionerName);
  const keeping = keepingSentence(starter.keeping);
  const notValid = starter.options.filter((each) => each.status === "not_valid");
  const offered = starter.options.length - notValid.length;
  return (
    <div className="page single flow">
      {backToTeam}
      <ChooseHead starter={starter} />
      {offered > 0 && keeping !== null && (
        <p className="keeping">
          <span className="worth-key" aria-hidden="true" />
          {keeping}
        </p>
      )}
      {offered === 0 && (
        <section className="stack-12">
          <Note kind="stop">{noOptionLines(surname(starter.name), commissioner)[0]}</Note>
          <p className="text-[14px] text-text-2">
            {noOptionLines(surname(starter.name), commissioner)[1]}
          </p>
        </section>
      )}
      <OptionGroups
        injuredId={starter.playerId}
        options={starter.options}
        keeping={starter.keeping}
        route={props.route}
        commissioner={commissioner}
        zone={zone}
      />
      {notValid.length > 0 && (
        <details aria-label="Not valid">
          <summary className="disclosure">
            <span>
              <span className="t-label">{`Not valid · ${notValid.length}`}</span>
              <span className="when-closed">Show why</span>
              <span className="when-open">Hide</span>
            </span>
            <Icon name="chevron-down" size={18} className="ico" />
          </summary>
          <div className="stack-8 mt-(--space-10)">
            {notValid.map((option) => (
              <OptionRowFor
                key={option.playerId}
                option={option}
                bar={null}
                injuredId={starter.playerId}
                route={props.route}
                commissioner={commissioner}
                zone={zone}
              />
            ))}
          </div>
        </details>
      )}
      <FreshnessNote
        readAt={
          <FreshTime
            at={props.readAt}
            time={formatRecentMoment(new Date(props.readAt), zone, props.now)}
          />
        }
        refreshHref={`/app/requests/new?injured=${starter.playerId}`}
      />
    </div>
  );
}

// How his status shows beside his name: the stamp under his face, and his word in the line.
const STAMPS: Partial<Record<BoardStarter["designation"], { thumb: string; band: string }>> = {
  OUT: { thumb: "thumb", band: "OUT" },
  SUSPENSION: { thumb: "thumb is-susp", band: "SUSP" },
};
const STATUS_WORDS: Partial<Record<BoardStarter["designation"], string>> = {
  SUSPENSION: "suspended · ",
  DAY_TO_DAY: "day-to-day · ",
};

function ChooseHead({ starter }: { starter: BoardStarter }) {
  const suspended = starter.designation === "SUSPENSION";
  const stamp = STAMPS[starter.designation];
  return (
    <header className="choosehead">
      <div
        className={stamp?.thumb ?? "thumb is-playing"}
        style={stamp === undefined ? teamStyle(starter.proTeam) : undefined}
      >
        <PlayerFace image={faceImageProps(String(starter.playerId), 84, { eager: true })} />
        {stamp && <div className="band">{stamp.band}</div>}
      </div>
      <div>
        <h1 className="t-title">{`Replace ${starter.name}`}</h1>
        <div className="mt-(--space-4) text-[13px] text-text-meta">
          {`${starter.slot} slot · ${STATUS_WORDS[starter.designation] ?? ""}a swap forfeits `}
          <b className={cn("num", suspended ? "text-wait" : stamp && "text-out-strong")}>
            {forfeitText(starter.forfeitTenths)}
          </b>
        </div>
      </div>
    </header>
  );
}

function ChooseUnread(props: Extract<ChooseViewProps, { state: "unread" }>) {
  const commissioner = commissionerWord(props.commissionerName);
  const why = noTeamCopy(props.reason, props.commissionerName);
  const sentence =
    props.reason === "unavailable"
      ? `Can't reach ESPN right now, so your options can't be checked. Text ${commissioner}; they can file it with the time you asked.`
      : why.sentence === ""
        ? `${why.title}.`
        : `${why.title}. ${why.sentence}`;
  const retry = { label: "Try again", href: `/app/requests/new?injured=${props.injuredId}` };
  return (
    <div className="page single flow">
      {backToTeam}
      <Notice tone="info" action={why.retry ? retry : undefined}>
        {sentence}
      </Notice>
    </div>
  );
}
