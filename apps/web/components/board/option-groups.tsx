import type { KeepingValue } from "@injurysub/domain";
import { Note, OptionRow, SectionHeader, type WorthBar } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { faceImageProps } from "../../lib/server/images";
import { type ReadyRoute, readyGroupLabel } from "./board-copy";
import {
  keepingSentence,
  optionGain,
  optionGames,
  optionLabel,
  optionMeta,
  optionNotes,
  worthBar,
} from "./option-copy";

// Confirm for one starter and one replacement.
export function confirmHref(injuredId: number, replacementId: number): string {
  return `/app/requests/new?injured=${injuredId}&replacement=${replacementId}`;
}

type GroupsProps = {
  injuredId: number;
  options: BoardOption[];
  keeping: KeepingValue | null;
  route: ReadyRoute;
  commissioner: string;
  zone: string;
};

// One option as a row: Confirm for a Ready one; for a Not valid one only why, since he can't be
// picked whatever he's worth.
export function OptionRowFor(
  props: Omit<GroupsProps, "options" | "keeping"> & { option: BoardOption; bar: WorthBar | null }
) {
  const { option, bar, route, commissioner, zone } = props;
  const games = optionGames(option, zone);
  const notes = optionNotes(option);
  const notValid = option.status === "not_valid";
  return (
    <OptionRow
      name={option.name}
      team={option.proTeam}
      face={faceImageProps(String(option.playerId), 92)}
      meta={optionMeta(option)}
      bar={bar}
      games={games.text}
      live={games.live}
      gain={notValid ? null : optionGain(option)}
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

// What keeping the starter is worth, then the Ready options under the league's route, best first; Not valid ones are the consumer's
// (Choose shows them behind a disclosure).
export function OptionGroups(props: GroupsProps) {
  const ready = props.options.filter((each) => each.status === "ready_now");
  if (ready.length === 0) return null;
  const label = readyGroupLabel(props.route, props.commissioner);
  const keeping = keepingSentence(props.keeping);
  return (
    <section aria-labelledby="h-ready" className="stack-8">
      {keeping !== null && (
        <p className="keeping">
          <span className="worth-key" aria-hidden="true" />
          {keeping}
        </p>
      )}
      <SectionHeader id="h-ready" tone={props.route === "now" ? "ok" : "wait"}>
        {`${label} · ${ready.length}`}
      </SectionHeader>
      {ready.map((option) => (
        <OptionRowFor
          key={option.playerId}
          {...props}
          option={option}
          bar={worthBar(option, ready, props.keeping)}
        />
      ))}
    </section>
  );
}
