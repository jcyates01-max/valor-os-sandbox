// Estimate status labels — used across estimate UIs.

export const ESTIMATE_STATUS_LABEL: Record<string, string> = {
  draft: "Initial Estimate",
  sent: "Sent to Customer",
  approved: "Approved / Customer Signed",
  scheduled: "Scheduled",
  completed: "Install Complete",
  archived: "Archived",
  lost: "Lost",
};

export function estimateStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return ESTIMATE_STATUS_LABEL[String(status).toLowerCase()] ?? String(status);
}
