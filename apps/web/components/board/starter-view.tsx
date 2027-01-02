import { formatRecentMoment, type ShortName, swapName } from "@injurysub/domain";
import { Icon, Note, StarterCard, StatusPill } from "@injurysub/ui";
import type { BoardStarter, ReadyRoute } from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import {
  EARLIER_SWAP_UNKNOWN,
  forfeitText,
  keepFrom,
  noOptionLines,
  playerStatus,
  requestPill,
  signedPoints,
  starterDayCell,
  uncountedText,
} from "./board-copy";
import { projectionText } from "./option-copy";
import { OptionGroup, OptionRowFor } from "./option-groups";

export type StarterViewProps = {
  starter: BoardStarter;
  // No request can be made now: the read is an old one, or the week's last game has ended.
  closed: boolean;
  today: number;
  route: ReadyRoute;
  zone: string;
  now: Date;
  commissioner: string;
  shortName: ShortName;
};

// The starter picked from the roster: his card, then who could come in for him, best first.
export function StarterView(props: StarterViewProps) {
  const { starter, closed, today, shortName } = props;
  const unknown = starter.forfeitTenths === null;
  const open = !closed && starter.request === null;
  const projected = projectionText(starter.keeping);
  return (
    <>
      <StarterCard
        name={starter.name}
        slot={starter.slot}
        team={starter.proTeam}
        face={faceImageProps(String(starter.playerId), 256)}
        teamLine={`${starter.proTeam} · ${starter.position}`}
        status={playerStatus(starter.designation)}
        forfeit={forfeitText(starter.forfeitTenths)}
        days={starter.days.map((day) => starterDayCell(day, { today, unknown }))}
        note={unknown ? EARLIER_SWAP_UNKNOWN : uncountedText(starter)}
        keep={
          open && starter.options.length > 0 && projected !== null
            ? { name: shortName(starter.name), from: keepFrom(starter, today), projected }
            : null
        }
      >
        {closed ? null : <StandsInTheWay {...props} />}
      </StarterCard>
      {open && <Replacements {...props} />}
    </>
  );
}

// On his card: the request he already has, or that no one fits.
function StandsInTheWay({ starter, commissioner, shortName, zone, now }: StarterViewProps) {
  const { request } = starter;
  if (request !== null) {
    const pill = requestPill(request.status, commissioner);
    return (
      <a className="reqrow card-request" href={`/app/requests/${request.requestId}`}>
        <div className="title ellipsis">{swapName(request)}</div>
        <div className="t-amount">{signedPoints(request.amountTenths)}</div>
        <div className="when">{`Asked ${formatRecentMoment(request.filedAt, zone, now)}`}</div>
        <div className="pillcell">
          <StatusPill kind={pill.kind}>{pill.word}</StatusPill>
        </div>
      </a>
    );
  }
  if (starter.options.some((each) => each.status === "ready_now")) return null;
  const [why, fallback] = noOptionLines(shortName(starter.name), commissioner);
  return (
    <>
      <Note kind="stop">{why}</Note>
      <p className="text-[13px] text-text-2">{fallback}</p>
    </>
  );
}

function Replacements(props: StarterViewProps) {
  const { starter, route, commissioner, zone, shortName } = props;
  const shared = { injuredId: starter.playerId, route, commissioner, zone, shortName };
  const notValid = starter.options.filter((each) => each.status === "not_valid");
  return (
    <>
      <OptionGroup {...shared} options={starter.options} />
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
              <OptionRowFor key={option.playerId} {...shared} option={option} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
