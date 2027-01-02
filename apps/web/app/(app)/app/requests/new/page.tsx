import { redirect } from "next/navigation";
import { ConfirmUnread } from "../../../../../components/board/confirm-unread";
import { ConfirmView } from "../../../../../components/board/confirm-view";
import { confirmHref } from "../../../../../components/board/option-groups";
import { teamHref } from "../../../../../components/board/starter-pick-state";
import { AddressStatusNotice } from "../../../../../components/board/status-notice";
import { Shell } from "../../../../../components/shell/shell";
import {
  deviceZoneOf,
  getCurrentAuthenticatedSession,
  signInLocation,
} from "../../../../../lib/server/auth";
import { loadConfirmation } from "../../../../../lib/server/requests";
import { loadShell } from "../../../../../lib/server/shell";

type ConfirmSearchParams = {
  injured?: string;
  replacement?: string;
  status?: string;
  was?: string;
};

function playerId(value: string | undefined): number | null {
  return value !== undefined && /^\d{1,12}$/.test(value) ? Number(value) : null;
}

// The summary before Confirm (behaviors R1-R3): leaving it records nothing.
export default async function ConfirmRequestPage(props: {
  searchParams: Promise<ConfirmSearchParams>;
}) {
  const params = await props.searchParams;
  const session = await getCurrentAuthenticatedSession();
  if (!session) {
    const asked = { injured: params.injured, replacement: params.replacement };
    redirect(signInLocation("/app/requests/new", asked));
  }
  const { teamId } = session.user;
  if (teamId === null) redirect("/app");
  const injuredId = playerId(params.injured);
  const replacementId = playerId(params.replacement);
  if (injuredId === null) redirect("/app?status=invalid_form");
  if (params.replacement === undefined) redirect(teamHref(injuredId));
  if (replacementId === null) redirect("/app?status=invalid_form");

  const editWas = params.status === "edit_changed" ? params.was : undefined;
  const view = await loadConfirmation({ teamId, injuredId, replacementId, editWas });
  if (view.status === "already_requested") redirect(`/app/requests/${view.requestId}`);
  if (view.status === "not_offered") redirect(teamHref(injuredId));
  const shell = await loadShell(session);
  return (
    <Shell shell={shell} current="team" tabs={false} arrives>
      {view.status === "confirm" ? (
        <ConfirmView
          view={view}
          zone={deviceZoneOf(session)}
          now={new Date()}
          commissionerName={shell.commissionerName}
          notice={
            <AddressStatusNotice
              status={params.status}
              retry={confirmHref(injuredId, replacementId)}
            />
          }
        />
      ) : (
        <ConfirmUnread
          reason={view.status}
          retry={confirmHref(injuredId, replacementId)}
          commissionerName={shell.commissionerName}
        />
      )}
    </Shell>
  );
}
