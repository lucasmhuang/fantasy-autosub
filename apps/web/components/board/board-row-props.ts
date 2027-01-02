import type { BoardRowProps } from "@injurysub/ui";
import type { BoardRosterPlayer } from "../../lib/server/board";
import { faceImageProps, logoImageProps } from "../../lib/server/images";
import { gameText, playerStatus, pointsOrDash } from "./board-copy";

// One rostered player as a board row: the team page's roster and the filing form's pick rows.
export function boardRowProps(
  player: BoardRosterPlayer,
  slot: string,
  options: { bench: boolean; stale: boolean; zone: string }
): BoardRowProps {
  const game = gameText(player, options.zone);
  return {
    slot: options.bench ? "BN" : slot,
    name: player.name,
    team: player.proTeam,
    logo: logoImageProps(player.proTeam, 42),
    face: faceImageProps(String(player.playerId), 72),
    meta: `${player.proTeam} · ${game.text}`,
    live: game.live && !options.stale,
    status: playerStatus(player.designation),
    bench: options.bench,
    weekPoints: pointsOrDash(player.weekPoints),
    gamesPlayed: player.gamesPlayed,
    gamesLeft: player.gamesLeft,
  };
}
