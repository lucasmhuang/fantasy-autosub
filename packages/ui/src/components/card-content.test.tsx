import { describe, expect, it } from "vitest";
import { renderMarkup } from "../test-support";
import { BoardRow } from "./board-row";
import { CardStage } from "./card-stage";
import { OptionRow } from "./option-row";
import { PlayerCard } from "./player-card";
import { StarterCard } from "./starter-card";

// The owner's rule (FS-BOARD-19): no card shows a lineup lock or a derived rating.
describe("the cards", () => {
  it("show no lineup lock and no rating anywhere", () => {
    const face = { src: "/faces/reid.png" };
    const markup = [
      <BoardRow
        key="row"
        slot="C"
        name="Naz Reid"
        team="MIN"
        logo="/l.png"
        face={face}
        meta="MIN · next Thu"
        weekPoints="1.0"
        gamesPlayed={1}
        gamesLeft={2}
        live
      />,
      <StarterCard
        key="starter"
        name="Joel Embiid"
        slot="C"
        team="PHI"
        face={face}
        teamLine="PHI · C"
        status="out"
        forfeit="82.1"
        days={[{ day: "Mon", text: "46.5", kind: "counted" }]}
        keep={{ name: "Embiid", from: "82.1 so far, OUT", projected: "82" }}
      />,
      <OptionRow
        key="option"
        name="Naz Reid"
        team="MIN"
        face={face}
        meta="MIN · C"
        stats={{
          ...{ seasonAverage: "31.2", gamesLeft: "1", gameDays: "Wed" },
          ...{ wontCount: "38.7", projected: "34" },
        }}
        href="/c"
        label="Naz Reid, ready now"
      />,
      <PlayerCard
        key="card"
        size="m"
        surname="Reid"
        team="MIN"
        logo="/l.png"
        face={face}
        number="31.2"
        numberLabel="Season avg"
        fact="C · MIN"
      />,
      <CardStage
        key="stage"
        incoming={{
          name: "Naz Reid",
          surname: "Reid",
          slot: "C",
          team: "MIN",
          face,
          average: "31.2",
        }}
        outgoing={{ name: "Joel Embiid", surname: "Embiid", team: "PHI", face }}
        done
      />,
    ]
      .map((element) => renderMarkup(element))
      .join("");

    expect(markup.length).toBeGreaterThan(2000);
    expect(markup).not.toMatch(/lock|rating/i);
  });
});
