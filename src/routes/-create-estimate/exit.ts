import type { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/**
 * Resolve the customer id we should return to when exiting the estimator flow.
 * Prefers URL params (survive crashes / lost component state), then falls back
 * to a DB lookup by estimate id. Returns null if nothing is resolvable.
 */
export async function resolveEstimatorCustomerId(estimateId?: string | null): Promise<string | null> {
  let urlCustomerId: string | null = null;
  let urlEstimateId: string | null = null;
  if (typeof window !== "undefined") {
    const url = new URL(window.location.href);
    urlCustomerId = url.searchParams.get("customerId");
    urlEstimateId = url.searchParams.get("id");
  }
  if (urlCustomerId) return urlCustomerId;

  const eid = estimateId ?? urlEstimateId;
  if (!eid) return null;
  try {
    const { data } = await supabase
      .from("estimates")
      .select("customer_id")
      .eq("id", eid)
      .maybeSingle();
    return (data?.customer_id as string | null) ?? null;
  } catch {
    return null;
  }
}

type Navigate = ReturnType<typeof useNavigate>;

/**
 * Navigate out of the estimator flow, always toward the customer detail page
 * when possible. Never routes to /estimates. Falls back to "/" only when no
 * customer id can be resolved from URL or DB.
 */
export async function exitEstimatorToCustomer(
  navigate: Navigate,
  estimateId?: string | null,
): Promise<void> {
  const customerId = await resolveEstimatorCustomerId(estimateId);
  if (customerId) {
    navigate({ to: "/customers/$customerId", params: { customerId } });
  } else {
    navigate({ to: "/" });
  }
}
