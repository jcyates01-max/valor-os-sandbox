// Shared customer-stage derivation.
// Single source of truth for the label shown on the customer list and overview.

export type EstimateStageInput = { status: string | null | undefined };

const RANK: Record<string, number> = {
  draft: 1,
  sent: 2,
  approved: 3,
  scheduled: 4,
  completed: 5,
};

export const ESTIMATE_STATUS_LABEL: Record<string, string> = {
  draft: "Initial Estimate",
  sent: "Sent to Customer",
  approved: "Approved / Customer Signed",
  scheduled: "Scheduled",
  completed: "Install Complete",
  archived: "Archived",
  lost: "Lost",
};

const LABEL = ESTIMATE_STATUS_LABEL;

const INACTIVE = new Set(["archived", "lost"]);

export function estimateStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return ESTIMATE_STATUS_LABEL[String(status).toLowerCase()] ?? String(status);
}

export function deriveCustomerStage(
  estimates: ReadonlyArray<EstimateStageInput> | null | undefined,
): string {
  if (!estimates || estimates.length === 0) return "No estimate";

  const active = estimates.filter(
    (e) => e.status != null && !INACTIVE.has(String(e.status).toLowerCase()),
  );
  if (active.length === 0) return "Inactive";

  let bestRank = 0;
  let bestStatus = "";
  for (const e of active) {
    const s = String(e.status).toLowerCase();
    const r = RANK[s] ?? 0;
    if (r > bestRank) {
      bestRank = r;
      bestStatus = s;
    }
  }

  return LABEL[bestStatus] ?? "Initial Estimate";
}

// High-level pipeline stage shown on the customer list and overview badge.
// Derived from the same "most-advanced active estimate" logic.
export function deriveCustomerPipelineStage(
  estimates: ReadonlyArray<EstimateStageInput> | null | undefined,
): string {
  if (!estimates || estimates.length === 0) return "New Lead";

  const active = estimates.filter(
    (e) => e.status != null && !INACTIVE.has(String(e.status).toLowerCase()),
  );
  if (active.length === 0) return "Archived";

  let bestRank = 0;
  let bestStatus = "";
  for (const e of active) {
    const s = String(e.status).toLowerCase();
    const r = RANK[s] ?? 0;
    if (r > bestRank) {
      bestRank = r;
      bestStatus = s;
    }
  }

  switch (bestStatus) {
    case "draft":
    case "sent":
      return "Design Process";
    case "approved":
    case "scheduled":
      return "Signed Job";
    case "completed":
      return "Active Job";
    default:
      return "Design Process";
  }
}
