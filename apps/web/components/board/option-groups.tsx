import { type ShortName } from "@injurysub/domain";
import { Note, OptionRow, SectionHeader } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import { type ReadyRoute, readyGroupLabel } from "./board-copy";
import { optionLabel, optionLive, optionMeta, optionNote, optionStats } from "./option-copy";

// Confirm for one starter and one replacement.
export function confirmHref(injuredId: number, replacementId: number): string {
  return `/app/requests/new?injured=${injuredId}&replacement=${replacementId}`;
}

type GroupProps = {
  injuredId: number;
  options: BoardOption[];
  route: ReadyRoute;
  commissioner: string;
  zone: string;
  shortName: ShortName;
};

// One option as a row: Confirm for a Ready one; for a Not valid one only why, since he can't be
// picked whatever he projects to.
export function OptionRowFor(props: Omit<GroupProps, "options"> & { option: BoardOption }) {
  const { option, route, commissioner, zone, shortName } = props;
  const note = optionNote(option, shortName);
  const notValid = option.status === "not_valid";
  return (
    <OptionRow
      name={option.name}
      team={option.proTeam}
      face={faceImageProps(String(option.playerId), 92)}
      meta={optionMeta(option)}
      live={optionLive(option, zone)}
      stats={notValid ? undefined : optionStats(option, zone)}
      notes={note && <Note kind={note.kind}>{note.text}</Note>}
      href={notValid ? undefined : confirmHref(props.injuredId, option.playerId)}
      label={optionLabel(option, route, commissioner)}
    />
  );
}

// The Ready options under the league's route, best first, their projections under the starter's.
// Not valid ones are the consumer's, which shows them behind a disclosure.
export function OptionGroup(props: GroupProps) {
  const { options, ...row } = props;
  const ready = options.filter((each) => each.status === "ready_now");
  if (ready.length === 0) return null;
  const id = `h-ready-${props.injuredId}`;
  return (
    <section aria-labelledby={id} className="stack-8">
      <SectionHeader
        id={id}
        tone={props.route === "now" ? "ok" : "wait"}
        aside="Projected this week"
      >
        {`${readyGroupLabel(props.route, props.commissioner)} · ${ready.length}`}
      </SectionHeader>
      {ready.map((option) => (
        <OptionRowFor key={option.playerId} {...row} option={option} />
      ))}
    </section>
  );
}
