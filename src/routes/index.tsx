import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { deriveCustomerPipelineStage } from "@/lib/customer-stage";
import { StagePill } from "@/components/valor/StagePill";
import { ActionLink } from "@/components/valor/ActionButton";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Customers — Valor Estimator" }],
  }),
  component: () => (
    <AuthGate>
      <CustomerList />
    </AuthGate>
  ),
});

type Customer = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string | null;
  estimates: { status: string | null }[] | null;
};

function CustomerList() {
  const [rows, setRows] = useState<Customer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("id, full_name, email, phone, created_at, estimates(status)")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) setError(error.message);
      else setRows((data ?? []) as Customer[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1
        className="mt-8 mb-6 text-center font-display text-5xl font-bold tracking-[-0.01em]"
        style={{ color: "#111111", fontWeight: 700, letterSpacing: "0.01em" }}
      >
        Customers
      </h1>
      <hr className="mb-6 border-0 border-t border-border" />

      <PipelinePreview />


      <div className="mb-6 flex justify-end">
        <ActionLink to="/customers/new" variant="primary">
          <Plus className="h-4 w-4" />
          New Customer
        </ActionLink>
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
          <p className="text-sm text-muted-foreground">No customers yet.</p>
          <div className="mt-4 inline-flex">
            <ActionLink to="/customers/new" variant="primary">
              <Plus className="h-4 w-4" />
              New Customer
            </ActionLink>
          </div>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Phone</th>
                <th className="px-3 py-2">Stage</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((c) => (
                <tr
                  key={c.id}
                  className="cursor-pointer hover:bg-muted/40"
                  onClick={() => {
                    window.location.href = `/customers/${c.id}`;
                  }}
                >
                  <td className="px-3 py-2">
                    <Link
                      to="/customers/$customerId"
                      params={{ customerId: c.id }}
                      className="text-primary hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {c.full_name ?? "—"}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{c.email ?? "—"}</td>
                  <td className="px-3 py-2">{c.phone ?? "—"}</td>
                  <td className="px-3 py-2">
                    <StagePill label={deriveCustomerPipelineStage(c.estimates)} />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground/60">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
