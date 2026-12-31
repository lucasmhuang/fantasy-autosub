// One ESPN write attempt, as the executor records it: what it wrote, what ESPN answered, and what
// a read of ESPN showed afterwards. ESPN's answer is never proof; the readback's outcome is.
export const espnWriteKinds = ["lineup", "adjustment"] as const;
export type EspnWriteKind = (typeof espnWriteKinds)[number];

// sending: recorded, about to go out (a crash here leaves only this). answered: ESPN accepted it.
// failed: an error came back (its code says whether it may have applied). recorded_only: never
// sent, in rehearsal.
export const espnWriteStatuses = ["sending", "answered", "failed", "recorded_only"] as const;
export type EspnWriteStatus = (typeof espnWriteStatuses)[number];

export const espnWriteOutcomes = ["verified", "not_applied", "ambiguous"] as const;
export type EspnWriteOutcome = (typeof espnWriteOutcomes)[number];

// ESPN's answers that decline a write or never come back. Its readback may show the write untouched
// and it may still land later, so the request can run again (O6). A 200 or a refusal of the body is
// final.
const OPEN_ANSWERS: readonly string[] = [
  "espn_unavailable",
  "credentials_rejected",
  "outcome_unknown",
];

export function mayRunAgain(failureCode: string | null): boolean {
  return failureCode !== null && OPEN_ANSWERS.includes(failureCode);
}

type AdjustmentRecord = {
  writes: readonly { kind: EspnWriteKind; status: EspnWriteStatus; failureCode: string | null }[];
  events: readonly { eventType: string; payload: unknown }[];
};

// Whether ESPN may hold a request's adjustment though no readback confirmed it: one left and ESPN
// didn't refuse it outright, or the executor found the request's entry already there, entered by
// hand, say.
export function adjustmentMayBeOnEspn({ writes, events }: AdjustmentRecord): boolean {
  const review = events.findLast(({ eventType }) => eventType === "sent_to_review");
  const sent = writes.some(
    ({ kind, status, failureCode }) =>
      kind === "adjustment" &&
      status !== "recorded_only" &&
      (failureCode === null || mayRunAgain(failureCode))
  );
  return sent || foundUnclear(review?.payload);
}

function foundUnclear(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null || !("detail" in payload)) return false;
  return payload.detail === "adjustment_unclear";
}
