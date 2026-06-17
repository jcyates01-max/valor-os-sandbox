import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Pencil, NotebookPen, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { deriveCustomerStage, estimateStatusLabel } from "@/lib/customer-stage";
import { StagePill } from "@/components/valor/StagePill";

export const Route = createFileRoute("/customers/$customerId/")({
  head: () => ({ meta: [{ title: "Customer — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <CustomerOverview />
    </AuthGate>
  ),
});

type EstimateRow = {
  id: string;
  name: string | null;
  status: string | null;
  job_type: string | null;
  created_at: string | null;
  updated_at: string | null;
  jobs: { is_current_version: boolean | null; line_items: { line_total: number | null }[] | null }[] | null;
};

type Customer = {
  id: string;
  full_name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  estimates: EstimateRow[] | null;
};

const JOB_TYPE_LABEL: Record<string, string> = {
  framed_finished: "Framed / Finished",
  hdpe_composite: "HDPE / Composite",
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function estimateGrandTotal(e: EstimateRow): number | null {
  const current = e.jobs?.find((j) => j.is_current_version === true);
  if (!current || !current.line_items || current.line_items.length === 0) return null;
  let sum = 0;
  let any = false;
  for (const li of current.line_items) {
    if (li.line_total != null && Number.isFinite(Number(li.line_total))) {
      sum += Number(li.line_total);
      any = true;
    }
  }
  return any ? sum : null;
}

function fmtDate(s: string | null): string {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function CustomerOverview() {
  const { customerId } = Route.useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from("customers")
        .select(
          "id, full_name, company, email, phone, address_line1, address_line2, city, state, postal_code, estimates(id, name, status, job_type, created_at, updated_at, jobs!jobs_estimate_id_fkey(is_current_version, line_items(line_total)))",
        )
        .eq("estimates.jobs!jobs_estimate_id_fkey.is_current_version", true)
        .eq("id", customerId)
        .maybeSingle();
      if (cancelled) return;
      if (error) setError(error.message);
      else if (!data) setNotFound(true);
      else setCustomer(data as Customer);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (notFound || !customer) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">
          {error ?? "Customer not found."}
        </p>
        <Link to="/" className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to customers
        </Link>
      </main>
    );
  }

  const cityState = [customer.city, customer.state].filter(Boolean).join(", ");
  const addressLine3 = [cityState, customer.postal_code].filter(Boolean).join(" ");
  const addressLines = [customer.address_line1, customer.address_line2, addressLine3].filter(
    (s) => s && s.trim().length > 0,
  ) as string[];

  const sortedEstimates: EstimateRow[] = useMemo(() => {
    const list = customer.estimates ?? [];
    return [...list].sort((a, b) => {
      const at = a.updated_at ?? a.created_at ?? "";
      const bt = b.updated_at ?? b.created_at ?? "";
      return bt.localeCompare(at);
    });
  }, [customer.estimates]);

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">
          {customer.full_name ?? "Customer"}
        </h1>
        <Link to="/" className="text-sm text-muted-foreground hover:underline">
          ← Back to customers
        </Link>
      </div>

      <section className="relative space-y-4 rounded-md border border-border bg-card p-5">
        <Link
          to="/customers/$customerId/edit"
          params={{ customerId }}
          aria-label="Edit customer"
          title="Edit customer"
          className="absolute left-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
        </Link>
        <Link
          to="/customers/$customerId/notes"
          params={{ customerId }}
          aria-label="Notes & activity"
          title="Notes & activity"
          className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <NotebookPen className="h-4 w-4" />
        </Link>

        <div className="flex items-center gap-3 pl-9">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Customer Info
          </h2>
          <StagePill label={deriveCustomerStage(customer.estimates)} />
        </div>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr] sm:gap-y-3">
          <Row label="Full name" value={customer.full_name} />
          <Row label="Company" value={customer.company} />
          <Row label="Email" value={customer.email} />
          <Row label="Phone" value={customer.phone} />
          <Row
            label="Address"
            value={
              addressLines.length === 0 ? null : (
                <span className="whitespace-pre-line">{addressLines.join("\n")}</span>
              )
            }
          />
        </dl>
      </section>

      <section className="mt-6 space-y-4 rounded-md border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Estimates
          </h2>
          <Link
            to="/estimates/create/setup"
            search={{ customerId } as never}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New estimate for this customer
          </Link>
        </div>

        {!sortedEstimates || sortedEstimates.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No estimates yet.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {sortedEstimates.map((e) => {
              const total = estimateGrandTotal(e);
              const jobTypeLabel = e.job_type
                ? JOB_TYPE_LABEL[e.job_type] ?? e.job_type
                : "—";
              return (
                <li key={e.id} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[1fr_auto]">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {e.name ?? "Untitled estimate"}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>{jobTypeLabel}</span>
                      <span>•</span>
                      <span>{estimateStatusLabel(e.status)}</span>
                      <span>•</span>
                      <span>Created {fmtDate(e.created_at)}</span>
                      <span>•</span>
                      <span>Updated {fmtDate(e.updated_at)}</span>
                    </div>
                  </div>
                  <div className="text-right text-sm font-semibold tabular-nums text-foreground sm:self-center">
                    {total == null ? "—" : usd.format(total)}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <>
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className={`text-sm ${empty ? "text-muted-foreground/60" : "text-foreground"}`}>
        {empty ? "—" : value}
      </dd>
    </>
  );
}
