import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { StagePill } from "@/components/valor/StagePill";
import { ActionLink } from "@/components/valor/ActionButton";
import {
  bucketFromProgress,
  useCustomersProgress,
  type CustomerBucket,
} from "@/lib/customerBucket";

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
  address_line1: string | null;
  city: string | null;
  created_at: string | null;
  archived_at: string | null;
};

function CustomerList() {
  const [rows, setRows] = useState<Customer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CustomerBucket | "All">("All");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("customers")
        .select(
          "id, full_name, email, phone, address_line1, city, created_at, archived_at",
        )
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) setError(error.message);
      else setRows((data ?? []) as Customer[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const FILTERS: Array<CustomerBucket | "All"> = [
    "All",
    "New Lead",
    "Design Process",
    "Signed Job",
    "Active Project",
    "Completed",
    "Archive",
  ];

  const progressInputs = useMemo(
    () =>
      (rows ?? []).map((c) => ({
        id: c.id,
        full_name: c.full_name,
        email: c.email,
        phone: c.phone,
        address_line1: c.address_line1,
        city: c.city,
      })),
    [rows],
  );
  const progressMap = useCustomersProgress(progressInputs);

  const bucketFor = (c: Customer): CustomerBucket =>
    bucketFromProgress(progressMap.get(c.id) ?? null, c.archived_at != null);

  const visibleRows = (rows ?? []).filter((c) => {
    const bucket = bucketFor(c);
    if (filter === "All") return bucket !== "Archive";
    return bucket === filter;
  });


  async function toggleArchive(c: Customer) {
    const archiving = c.archived_at == null;
    const msg = archiving
      ? `Archive ${c.full_name ?? "this customer"}? They'll move to the Archive tab.`
      : `Unarchive ${c.full_name ?? "this customer"}?`;
    if (!window.confirm(msg)) return;
    setBusyId(c.id);
    const next = archiving ? new Date().toISOString() : null;
    const { error } = await supabase
      .from("customers")
      .update({ archived_at: next })
      .eq("id", c.id);
    setBusyId(null);
    if (error) {
      setError(error.message);
      return;
    }
    setRows((prev) =>
      (prev ?? []).map((r) => (r.id === c.id ? { ...r, archived_at: next } : r)),
    );
  }



  const pipelineCounts = useMemo(() => {
    const counts: Record<string, number> = {
      "New Lead": 0,
      "Design Process": 0,
      "Signed Job": 0,
      "Active Project": 0,
      Completed: 0,
    };
    for (const c of rows ?? []) {
      const b = bucketFor(c);
      if (b === "Archive") continue;
      counts[b] = (counts[b] ?? 0) + 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, progressMap]);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <PipelinePreview counts={pipelineCounts} />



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
        <section className="rounded-md border border-border bg-background p-5">
          <h2
            className="mb-4 font-display text-xl font-bold"
            style={{ color: "#111111", fontWeight: 700 }}
          >
            Customer List
          </h2>
          <div className="mb-4 flex flex-wrap gap-2">
            {FILTERS.map((f) => {
              const active = filter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                    (active
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent")
                  }
                >
                  {f}
                </button>
              );
            })}
          </div>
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
                {visibleRows.map((c) => (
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
                      <StagePill label={bucketFor(c)} />
                    </td>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => toggleArchive(c)}
                        className="rounded-md border border-input px-2 py-1 text-xs hover:bg-accent disabled:opacity-50"
                      >
                        {c.archived_at ? "Unarchive" : "Archive"}
                      </button>
                    </td>
                  </tr>
                ))}
                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-sm text-muted-foreground">
                      No customers match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

function PipelinePreview({ counts }: { counts: Record<string, number> }) {
  const stages: { name: string; count: number }[] = [
    { name: "New Lead", count: counts["New Lead"] ?? 0 },
    { name: "Design Process", count: counts["Design Process"] ?? 0 },
    { name: "Signed Job", count: counts["Signed Job"] ?? 0 },
    { name: "Active Project", count: counts["Active Project"] ?? 0 },
  ];
  const max = Math.max(1, ...stages.map((s) => s.count));


  return (
    <section
      aria-label="Pipeline preview"
      className="mb-8 rounded-md border border-dashed border-border bg-muted/30 p-5 opacity-90"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Pipeline Overview
        </h2>
        <span className="inline-flex items-center rounded-sm border border-border bg-background px-2 py-0.5 font-display text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Preview
        </span>
      </div>

      <div className="flex items-end justify-between gap-3 h-40 px-2">
        {stages.map((s) => {
          const h = Math.round((s.count / max) * 100);
          return (
            <div key={s.name} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex h-32 w-full items-end justify-center">
                <div
                  className="w-10 rounded-none"
                  style={{
                    height: `${h}%`,
                    backgroundColor: "#04bcbc",
                    opacity: 0.7,
                  }}
                  aria-hidden
                />
              </div>
              <div className="text-center">
                <div className="font-display text-xs font-semibold text-foreground/80">
                  {s.name}
                </div>
                <div className="text-xs tabular-nums text-muted-foreground">
                  {s.count}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 border-t border-border pt-4">
        <h3 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Completed Jobs
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {[
            { label: "Completed Jobs — YTD", value: "24" },
            { label: "Completed Jobs — MTD", value: "3" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-none border border-border bg-background p-4"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {stat.label}
              </div>
              <div
                className="mt-2 font-display text-4xl font-bold tabular-nums"
                style={{ color: "#111111", fontWeight: 700 }}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-3 text-xs italic text-muted-foreground">
        Preview — pipeline tracking and completed-job counts go live once the
        Email Engine and notes feed the app.
      </p>
    </section>
  );
}
