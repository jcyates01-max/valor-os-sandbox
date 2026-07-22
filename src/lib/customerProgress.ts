import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type ItemKey =
  | "customer_info"
  | "site_photos"
  | "frameplans"
  | "renders"
  | "estimates"
  | "contract"
  | "final_esign"
  | "project"
  | "schedule";

export type ItemState = "complete" | "required-incomplete" | "optional-empty" | "coming";
export type StageState = "complete" | "current" | "future";

export type StageKey = "new_lead" | "design_process" | "signed_job" | "active_project";

export type ProgressItem = {
  key: ItemKey;
  label: string;
  required: boolean;
  state: ItemState;
};

export type ProgressStage = {
  key: StageKey;
  label: string;
  state: StageState;
  items: ProgressItem[];
};

export type NextUp = { text: string; itemKey: ItemKey | null };

export type CustomerProgress = {
  stages: ProgressStage[];
  nextUp: NextUp;
  completedJob: boolean;
};

export type CustomerProgressInput = {
  customer: {
    full_name: string | null;
    email: string | null;
    phone: string | null;
    address_line1: string | null;
    city: string | null;
  };
  estimates: Array<{ id: string; status: string | null; job_type: string | null }>;
  contracts: Array<{ id: string; status: string | null }>;
  fileCounts: {
    site_picture: number;
    frameplan: number;
    render: number;
    final_esign: number;
  };
};

const FRAMEPLAN_JOB_TYPES = new Set([
  "ODK Aluminum",
  "ODK HDPE",
  "ODK Composite",
  "FP Gas",
  "FP Electric",
]);

const STAGE_DEFS: Array<{ key: StageKey; label: string; items: ItemKey[] }> = [
  { key: "new_lead", label: "New Lead", items: ["customer_info", "site_photos"] },
  { key: "design_process", label: "Design Process", items: ["frameplans", "renders", "estimates"] },
  { key: "signed_job", label: "Signed Job", items: ["contract", "final_esign"] },
  { key: "active_project", label: "Active Project", items: ["project", "schedule"] },
];

function nonEmpty(s: string | null | undefined): boolean {
  return !!s && s.trim().length > 0;
}

export function deriveCustomerProgress(input: CustomerProgressInput): CustomerProgress {
  const { customer, estimates, contracts, fileCounts } = input;

  const activeEstimates = estimates.filter(
    (e) => e.status !== "archived" && e.status !== "lost",
  );
  const frameplanRequired = activeEstimates.some(
    (e) => e.job_type != null && FRAMEPLAN_JOB_TYPES.has(e.job_type),
  );
  const hasApprovedContract = contracts.some((c) => c.status === "approved");
  const completedJob = activeEstimates.some((e) => e.status === "completed");

  const customerInfoDone =
    nonEmpty(customer.full_name) &&
    (nonEmpty(customer.email) || nonEmpty(customer.phone)) &&
    nonEmpty(customer.address_line1) &&
    nonEmpty(customer.city);

  const estimatesDone =
    activeEstimates.some(
      (e) => e.status === "approved" || e.status === "scheduled" || e.status === "completed",
    ) || hasApprovedContract;

  const itemDefs: Record<
    ItemKey,
    { label: string; required: boolean; done: boolean; placeholder?: boolean }
  > = {
    customer_info: { label: "Customer Info", required: true, done: customerInfoDone },
    site_photos: { label: "Site Photos", required: false, done: fileCounts.site_picture >= 1 },
    frameplans: {
      label: "Frameplans",
      required: frameplanRequired,
      done: fileCounts.frameplan >= 1,
    },
    renders: { label: "Renders", required: false, done: fileCounts.render >= 1 },
    estimates: { label: "Estimates", required: true, done: estimatesDone },
    contract: { label: "Contract", required: true, done: hasApprovedContract },
    final_esign: { label: "Final E-Sign", required: true, done: fileCounts.final_esign >= 1 },
    project: { label: "Project", required: false, done: false, placeholder: true },
    schedule: { label: "Schedule", required: false, done: false, placeholder: true },
  };

  function itemState(key: ItemKey): ItemState {
    const d = itemDefs[key];
    if (d.done) return "complete";
    if (d.placeholder) return "coming";
    if (d.required) return "required-incomplete";
    return "optional-empty";
  }

  const stageComplete: Record<StageKey, boolean> = {
    new_lead: false,
    design_process: false,
    signed_job: false,
    active_project: false,
  };

  for (const s of STAGE_DEFS) {
    if (s.key === "active_project") {
      stageComplete[s.key] = completedJob;
    } else {
      stageComplete[s.key] = s.items.every((k) => {
        const d = itemDefs[k];
        return !d.required || d.done;
      });
    }
  }

  let currentAssigned = false;
  const stages: ProgressStage[] = STAGE_DEFS.map((s) => {
    let state: StageState;
    if (stageComplete[s.key]) state = "complete";
    else if (!currentAssigned) {
      state = "current";
      currentAssigned = true;
    } else state = "future";
    return {
      key: s.key,
      label: s.label,
      state,
      items: s.items.map((k) => ({
        key: k,
        label: itemDefs[k].label,
        required: itemDefs[k].required,
        state: itemState(k),
      })),
    };
  });

  const nextUp = computeNextUp({
    itemDefs,
    frameplanRequired,
    activeEstimates,
    contracts,
    completedJob,
  });

  return { stages, nextUp, completedJob };
}

function computeNextUp(args: {
  itemDefs: Record<ItemKey, { done: boolean; required: boolean; placeholder?: boolean }>;
  frameplanRequired: boolean;
  activeEstimates: Array<{ status: string | null }>;
  contracts: Array<{ status: string | null }>;
  completedJob: boolean;
}): NextUp {
  const { itemDefs, frameplanRequired, activeEstimates, contracts, completedJob } = args;

  if (!itemDefs.customer_info.done) {
    return { text: "Next: complete customer info (email/phone + address)", itemKey: "customer_info" };
  }
  if (frameplanRequired && !itemDefs.frameplans.done) {
    return { text: "Next: upload a frameplan", itemKey: "frameplans" };
  }
  if (!itemDefs.estimates.done) {
    if (activeEstimates.length === 0)
      return { text: "Next: create an estimate", itemKey: "estimates" };
    const bestEst = bestEstimateStatus(activeEstimates.map((e) => e.status));
    if (bestEst === "draft")
      return { text: "Next: send the estimate", itemKey: "estimates" };
    if (bestEst === "sent")
      return { text: "Next: mark the estimate approved (or revise)", itemKey: "estimates" };
  }
  if (!itemDefs.contract.done) {
    if (contracts.length === 0)
      return { text: "Next: create the contract", itemKey: "contract" };
    const bestCon = bestContractStatus(contracts.map((c) => c.status));
    if (bestCon === "draft")
      return { text: "Next: generate & send the contract", itemKey: "contract" };
    if (bestCon === "sent")
      return { text: "Next: get it signed — then mark approved", itemKey: "contract" };
  }
  if (!itemDefs.final_esign.done) {
    return { text: "Next: upload the signed contract", itemKey: "final_esign" };
  }
  if (!completedJob) {
    return { text: "Project underway — Project Builder coming", itemKey: null };
  }
  return { text: "Job complete", itemKey: null };
}

const ESTIMATE_RANK = ["draft", "sent", "approved", "scheduled", "completed"];
function bestEstimateStatus(statuses: Array<string | null>): string | null {
  let best: string | null = null;
  let bestRank = -1;
  for (const s of statuses) {
    if (!s) continue;
    const r = ESTIMATE_RANK.indexOf(s);
    if (r > bestRank) {
      bestRank = r;
      best = s;
    }
  }
  return best;
}

const CONTRACT_RANK = ["draft", "sent", "approved"];
function bestContractStatus(statuses: Array<string | null>): string | null {
  let best: string | null = null;
  let bestRank = -1;
  for (const s of statuses) {
    if (!s) continue;
    const r = CONTRACT_RANK.indexOf(s);
    if (r > bestRank) {
      bestRank = r;
      best = s;
    }
  }
  return best;
}

export function useCustomerProgress(
  customerId: string | null | undefined,
  refreshNonce: number = 0,
): CustomerProgress | null {
  const [progress, setProgress] = useState<CustomerProgress | null>(null);

  useEffect(() => {
    if (!customerId) {
      setProgress(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [customerRes, estimatesRes, contractsRes, filesRes] = await Promise.all([
        supabase
          .from("customers")
          .select("full_name, email, phone, address_line1, city")
          .eq("id", customerId)
          .maybeSingle(),
        supabase
          .from("estimates")
          .select("id, status, job_type")
          .eq("customer_id", customerId),
        supabase
          .from("contracts")
          .select("id, status")
          .eq("customer_id", customerId),
        supabase
          .from("customer_files")
          .select("file_type")
          .eq("customer_id", customerId),
      ]);
      if (cancelled) return;
      if (!customerRes.data) {
        setProgress(null);
        return;
      }
      const fileCounts = { site_picture: 0, frameplan: 0, render: 0, final_esign: 0 };
      for (const row of (filesRes.data ?? []) as Array<{ file_type: string | null }>) {
        const ft = row.file_type;
        if (ft && ft in fileCounts) {
          (fileCounts as Record<string, number>)[ft]++;
        }
      }
      const result = deriveCustomerProgress({
        customer: customerRes.data as CustomerProgressInput["customer"],
        estimates: (estimatesRes.data ?? []) as CustomerProgressInput["estimates"],
        contracts: (contractsRes.data ?? []) as CustomerProgressInput["contracts"],
        fileCounts,
      });
      setProgress(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId, refreshNonce]);

  return progress;
}
