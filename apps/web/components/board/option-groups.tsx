import { Note, OptionRow, SectionHeader } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import { type ReadyRoute, readyGroupLabel } from "./board-copy";
import {
  alreadyScoredText,
  optionGames,
  optionLabel,
  optionMeta,
  optionNotes,
  projectionText,
} from "./option-copy";

// Confirm for one starter and one replacement.
export function confirmHref(injuredId: number, replacementId: number): string {
  return `/app/requests/new?injured=${injuredId}&replacement=${replacementId}`;
}

type GroupsProps = {
  injuredId: number;
  options: BoardOption[];
  keeping: number | null;
  route: ReadyRoute;
  commissioner: string;
  zone: string;
};

// One option as a row: Confirm for a Ready one; for a Not valid one only why, since he can't be
// picked whatever he projects to.
export function OptionRowFor(
  props: Omit<GroupsProps, "options" | "keeping"> & { option: BoardOption }
) {
  const { option, route, commissioner, zone } = props;
  const games = optionGames(option, zone);
  const notes = optionNotes(option);
  const notValid = option.status === "not_valid";
  return (
    <OptionRow
      name={option.name}
      team={option.proTeam}
      face={faceImageProps(String(option.playerId), 92)}
      meta={optionMeta(option)}
      games={games.text}
      live={games.live}
      alreadyScored={notValid ? null : alreadyScoredText(option)}
      projected={notValid ? null : projectionText(option.projected)}
      notes={
        notes.length === 0
          ? undefined
          : notes.map((note) => (
              <Note key={note.text} kind={note.kind}>
                {note.text}
              </Note>
            ))
      }
      href={notValid ? undefined : confirmHref(props.injuredId, option.playerId)}
      label={optionLabel(option, route, commissioner)}
    />
  );
}

// What keeping the starter projects to, then the Ready options under the league's route, best first.
// Not valid ones are the consumer's (Choose shows them behind a disclosure).
export function OptionGroups(props: GroupsProps) {
  const ready = props.options.filter((each) => each.status === "ready_now");
  if (ready.length === 0) return null;
  const label = readyGroupLabel(props.route, props.commissioner);
  const keeping = projectionText(props.keeping);
  return (
    <section aria-labelledby="h-ready" className="stack-8">
      {keeping !== null && (
        <p className="keeping">
          Keeping him projects to <b>{keeping}</b>
        </p>
      )}
      <SectionHeader id="h-ready" tone={props.route === "now" ? "ok" : "wait"}>
        {`${label} · ${ready.length}`}
      </SectionHeader>
      {ready.map((option) => (
        <OptionRowFor key={option.playerId} {...props} option={option} />
      ))}
    </section>
  );
}
