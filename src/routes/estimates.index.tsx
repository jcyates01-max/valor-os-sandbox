import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";

export const Route = createFileRoute("/estimates/")({
  head: () => ({ meta: [{ title: "Estimates — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <EstimatesList />
    </AuthGate>
  ),
});

type CustomerRef = { full_name: string | null; company: string | null } | null;
type Estimate = {
  id: string;
  name: string | null;
  job_type: string | null;
  status: string | null;
  created_at: string | null;
  customers: CustomerRef;
};

function EstimatesList() {
  const [rows, setRows] = useState<Estimate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("estimates")
        .select("id, name, job_type, status, created_at, customers ( full_name, company )")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) setError(error.message);
      else setRows((data ?? []) as unknown as Estimate[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Estimates</h1>
        <Link
          to="/estimates/new"
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          New Estimate
        </Link>
      </div>

      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {rows === null && !error && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      {rows && rows.length === 0 && (
        <div className="rounded-md border border-dashed border-border p-10 text-center">
          <p className="text-sm text-muted-foreground">No estimates yet.</p>
          <Link
            to="/estimates/new"
            className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            New Estimate
          </Link>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Customer</th>
                <th className="px-3 py-2">Job type</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2">{e.name ?? "—"}</td>
                  <td className="px-3 py-2">{e.customers?.full_name ?? "—"}</td>
                  <td className="px-3 py-2">{e.job_type ?? "—"}</td>
                  <td className="px-3 py-2">{e.status ?? "—"}</td>
                  <td className="px-3 py-2">
                    {e.created_at ? new Date(e.created_at).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
