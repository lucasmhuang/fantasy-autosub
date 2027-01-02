import { Button, Notice } from "@injurysub/ui";
import { commissionerWord, type NoTeamStatus, noTeamCopy } from "./board-copy";

// Confirm when the swap couldn't be checked: ESPN or InjurySub's own service unreachable, or its
// access refused. Worded as the team page words it, so InjurySub's own outage never reads as ESPN's.
export function ConfirmUnread(props: {
  reason: NoTeamStatus;
  retry: string;
  commissionerName: string | null;
}) {
  const commissioner = commissionerWord(props.commissionerName);
  const why = noTeamCopy(props.reason, props.commissionerName);
  const sentence =
    props.reason === "unavailable"
      ? `Can't reach ESPN right now, so this swap can't be checked. Text ${commissioner}; they can file it with the time you asked.`
      : why.sentence === ""
        ? `${why.title}.`
        : `${why.title}. ${why.sentence}`;
  return (
    <div className="page single flow">
      <nav className="backbar">
        <Button asChild variant="ghost" back>
          <a href="/app">Team</a>
        </Button>
      </nav>
      <Notice
        tone="info"
        action={why.retry ? { label: "Try again", href: props.retry } : undefined}
      >
        {sentence}
      </Notice>
    </div>
  );
}
