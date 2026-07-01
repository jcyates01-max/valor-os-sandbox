import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { JOB_TYPES, DEFAULT_JOB_TYPE, type JobType } from "@/lib/job-type";
import { AuthGate } from "@/components/AuthGate";

export const Route = createFileRoute("/estimates/new")({
  head: () => ({ meta: [{ title: "New Estimate — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <NewEstimate />
    </AuthGate>
  ),
});

type CustomerOption = { id: string; full_name: string | null; company: string | null };

function NewEstimate() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<CustomerOption[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [jobType, setJobType] = useState<JobType>(DEFAULT_JOB_TYPE);
  const [homeModel, setHomeModel] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("id, full_name, company")
        .order("full_name");
      if (cancelled) return;
      if (error) setLoadError(error.message);
      else setCustomers((data ?? []) as CustomerOption[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!customerId) {
      setError("Please choose a customer.");
      return;
    }
    if (!name.trim()) {
      setError("Estimate name is required.");
      return;
    }

    setSubmitting(true);
    const payload = {
      customer_id: customerId,
      name: name.trim(),
      job_type: jobType,
      home_model: homeModel.trim() ? homeModel.trim() : null,
      notes: notes.trim() ? notes.trim() : null,
    };
    const { error } = await supabase.from("estimates").insert(payload);
    setSubmitting(false);
    if (error) {
      setError(error.message);
      return;
    }
    navigate({ to: "/estimates" });
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">New Estimate</h1>
        <Link to="/estimates" className="text-sm text-muted-foreground hover:underline">
          ← Back
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-md border border-border p-6">
        <div className="space-y-2">
          <label className="text-sm font-medium">Customer *</label>
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          <select
            required
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            disabled={!customers}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">{customers ? "Select a customer…" : "Loading…"}</option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>
                {(c.full_name ?? "—") + (c.company ? ` (${c.company})` : "")}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Estimate name *</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Job type *</label>
          <select
            required
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="framed_finished">Framed &amp; finished</option>
            <option value="hdpe_composite">HDPE / composite cabinetry</option>
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Home model</label>
          <input
            value={homeModel}
            onChange={(e) => setHomeModel(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>

        {error && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Save Estimate"}
          </button>
          <Link to="/estimates" className="text-sm text-muted-foreground hover:underline">
            Cancel
          </Link>
        </div>
      </form>
    </main>
  );
}
