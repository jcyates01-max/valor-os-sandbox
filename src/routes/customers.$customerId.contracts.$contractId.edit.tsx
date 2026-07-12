import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { ActionLink } from "@/components/valor/ActionButton";
import { ContractForm, type ContractRow, type ContractStatus } from "@/components/valor/ContractPanel";

export const Route = createFileRoute("/customers/$customerId/contracts/$contractId/edit")({
  head: () => ({ meta: [{ title: "Edit Contract — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <EditContractPage />
    </AuthGate>
  ),
});

function EditContractPage() {
  const { customerId, contractId } = Route.useParams();
  const navigate = useNavigate();
  const [row, setRow] = useState<ContractRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const res = await supabase.from("contracts").select("*").eq("id", contractId).maybeSingle();
      if (cancelled) return;
      if (res.error) setError(res.error.message);
      else if (!res.data) setError("Contract not found.");
      else {
        const data = res.data as unknown as ContractRow;
        const status = (data.status ?? "draft") as ContractStatus;
        if (status !== "draft") {
          navigate({
            to: "/customers/$customerId/contracts/$contractId",
            params: { customerId, contractId },
            replace: true,
          });
          return;
        }
        setRow(data);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [contractId, customerId, navigate]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (error || !row) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-sm text-muted-foreground">{error ?? "Contract not found."}</p>
        <Link to="/customers/$customerId" params={{ customerId }} className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to customer
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-4">
        <ActionLink
          to="/customers/$customerId/contracts/$contractId"
          params={{ customerId, contractId }}
          variant="secondary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back to contract
        </ActionLink>
      </div>
      <ContractForm
        initial={row}
        onSaved={() => {
          navigate({
            to: "/customers/$customerId/contracts/$contractId",
            params: { customerId, contractId },
          });
        }}
      />

    </main>
  );
}
