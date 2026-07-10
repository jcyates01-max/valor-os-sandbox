import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { ActionLink, actionButtonClasses } from "@/components/valor/ActionButton";
import {
  CONTRACT_TYPES,
  createContractForCustomer,
  type ContractType,
} from "@/components/valor/ContractPanel";

export const Route = createFileRoute("/customers/$customerId/contracts/new")({
  head: () => ({ meta: [{ title: "New Contract — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <NewContractPage />
    </AuthGate>
  ),
});

type EstimateOption = { id: string; name: string | null };

function NewContractPage() {
  const { customerId } = Route.useParams();
  const navigate = useNavigate();
  const [estimates, setEstimates] = useState<EstimateOption[] | null>(null);
  const [type, setType] = useState<ContractType>("lump_sum");
  const [estimateId, setEstimateId] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await supabase
        .from("estimates")
        .select("id, name, created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (res.error) setError(res.error.message);
      else {
        const rows = (res.data ?? []) as EstimateOption[];
        setEstimates(rows);
        if (rows.length > 0) setEstimateId(rows[0].id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  async function submit() {
    if (!estimateId) return;
    setCreating(true);
    setError(null);
    try {
      const row = await createContractForCustomer({
        customerId,
        estimateId,
        contractType: type,
      });
      navigate({
        to: "/customers/$customerId/contracts/$contractId/edit",
        params: { customerId, contractId: row.id },
      });
    } catch (e) {
      setError((e as { message?: string }).message ?? "Failed to create contract.");
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-4">
        <ActionLink
          to="/customers/$customerId"
          params={{ customerId }}
          variant="secondary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back to customer
        </ActionLink>
      </div>

      <h1
        className="mb-6 text-center font-display text-3xl font-bold"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        New Contract
      </h1>

      <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)] space-y-5">
        <div>
          <label className="text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-2 block">
            Contract type
          </label>
          <div className="space-y-2">
            {CONTRACT_TYPES.map((t) => (
              <label key={t.value} className="flex items-center gap-2 text-[13px] text-[#111]">
                <input
                  type="radio"
                  name="contract-type"
                  value={t.value}
                  checked={type === t.value}
                  onChange={() => setType(t.value)}
                />
                {t.label}
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-2 block">
            Estimate
          </label>
          {estimates === null ? (
            <p className="text-sm text-muted-foreground">Loading estimates…</p>
          ) : estimates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This customer has no estimates. Create one first.{" "}
              <Link
                to="/customers/$customerId"
                params={{ customerId }}
                className="text-primary hover:underline"
              >
                Back
              </Link>
            </p>
          ) : (
            <select
              className="w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[13px] text-[#111]"
              value={estimateId}
              onChange={(e) => setEstimateId(e.target.value)}
            >
              {estimates.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name ?? "Untitled estimate"}
                </option>
              ))}
            </select>
          )}
        </div>

        {error && <p className="text-[13px] text-red-600">{error}</p>}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={creating || !estimateId}
            onClick={submit}
            className={actionButtonClasses("primary")}
          >
            {creating ? "Creating…" : "Create Contract"}
          </button>
        </div>
      </section>
    </main>
  );
}
