import { redirect } from "next/navigation";
import { commissionerWord } from "../../../components/board/board-copy";
import { BoardView } from "../../../components/board/board-view";
import { pickedStarter } from "../../../components/board/starter-pick-state";
import { AddressStatusNotice } from "../../../components/board/status-notice";
import { DatabaseDown } from "../../../components/shell/full-state";
import { Shell } from "../../../components/shell/shell";
import {
  deviceZoneOf,
  getCurrentAuthenticatedSession,
  signInLocation,
} from "../../../lib/server/auth";
import { loadTeamBoard } from "../../../lib/server/board";
import { loadTeamHistory } from "../../../lib/server/request-view";
import { loadShell } from "../../../lib/server/shell";

type TeamPageSearchParams = { starter?: string; status?: string };

export default async function TeamPage(props: { searchParams: Promise<TeamPageSearchParams> }) {
  const params = await props.searchParams;
  const session = await getCurrentAuthenticatedSession();
  if (!session) redirect(signInLocation("/app", { starter: params.starter }));
  const { user } = session;
  if (user.teamId === null && user.role === "commissioner") redirect("/commish/requests");

  const [board, history] =
    user.teamId === null
      ? [{ status: "no_team" } as const, null]
      : await Promise.all([
          loadTeamBoard({ teamId: user.teamId }),
          loadTeamHistory({ teamId: user.teamId }),
        ]);
  if (board.status === "database_down") return <DatabaseDown />;
  const shell = await loadShell(session);
  const name = commissionerWord(user.displayName);
  return (
    <Shell shell={shell} current="team" arrives>
      <BoardView
        board={board}
        history={history}
        zone={deviceZoneOf(session)}
        now={new Date()}
        commissionerName={shell.commissionerName}
        title={board.status === "board" ? board.teamName : (shell.account.team ?? "Your team")}
        subtitle={user.role === "commissioner" ? `${name} · commissioner` : name}
        picked={
          board.status === "board"
            ? pickedStarter(
                new URLSearchParams({ starter: params.starter ?? "" }).toString(),
                board.starters.map((each) => each.playerId)
              )
            : null
        }
        notice={<AddressStatusNotice status={params.status} />}
      />
    </Shell>
  );
}
