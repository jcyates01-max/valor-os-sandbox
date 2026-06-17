import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";

export const Route = createFileRoute("/customers/$customerId/edit")({
  head: () => ({ meta: [{ title: "Edit Customer — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <EditCustomer />
    </AuthGate>
  ),
});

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
  notes: string | null;
};

const emptyForm = {
  full_name: "",
  company: "",
  email: "",
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  postal_code: "",
  notes: "",
};

function EditCustomer() {
  const { customerId } = Route.useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [notFound, setNotFound] = useState(false);

  const backToOverview = () =>
    navigate({ to: "/customers/$customerId", params: { customerId } });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from("customers")
        .select(
          "id, full_name, company, email, phone, address_line1, address_line2, city, state, postal_code, notes",
        )
        .eq("id", customerId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setError(error.message);
      } else if (!data) {
        setNotFound(true);
      } else {
        const c = data as Customer;
        setForm({
          full_name: c.full_name ?? "",
          company: c.company ?? "",
          email: c.email ?? "",
          phone: c.phone ?? "",
          address_line1: c.address_line1 ?? "",
          address_line2: c.address_line2 ?? "",
          city: c.city ?? "",
          state: c.state ?? "",
          postal_code: c.postal_code ?? "",
          notes: c.notes ?? "",
        });
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!form.full_name.trim()) {
      setError("Full name is required.");
      return;
    }

    const clean = (s: string) => {
      const t = s.trim();
      return t === "" ? null : t;
    };

    const payload = {
      full_name: form.full_name.trim(),
      company: clean(form.company),
      email: clean(form.email),
      phone: clean(form.phone),
      address_line1: clean(form.address_line1),
      address_line2: clean(form.address_line2),
      city: clean(form.city),
      state: clean(form.state),
      postal_code: clean(form.postal_code),
      notes: clean(form.notes),
    };

    setSaving(true);
    const { error } = await supabase.from("customers").update(payload).eq("id", customerId);
    setSaving(false);

    if (error) {
      setError(error.message);
      return;
    }
    setNotice("Saved.");
    backToOverview();
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Customer not found.</p>
        <Link to="/" className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to customers
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Edit Customer</h1>
        <Link
          to="/customers/$customerId"
          params={{ customerId }}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Back to overview
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4 rounded-md border border-border bg-card p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Contact
          </h2>
          <Field label="Full name *" id="full_name">
            <input
              id="full_name"
              required
              value={form.full_name}
              onChange={(e) => set("full_name", e.target.value)}
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Company" id="company">
              <input id="company" value={form.company} onChange={(e) => set("company", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Email" id="email">
              <input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Phone" id="phone">
              <input id="phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} />
            </Field>
          </div>
        </section>

        <section className="space-y-4 rounded-md border border-border bg-card p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Address
          </h2>
          <Field label="Address line 1" id="a1">
            <input id="a1" value={form.address_line1} onChange={(e) => set("address_line1", e.target.value)} className={inputCls} />
          </Field>
          <Field label="Address line 2" id="a2">
            <input id="a2" value={form.address_line2} onChange={(e) => set("address_line2", e.target.value)} className={inputCls} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="City" id="city">
              <input id="city" value={form.city} onChange={(e) => set("city", e.target.value)} className={inputCls} />
            </Field>
            <Field label="State" id="state">
              <input id="state" value={form.state} onChange={(e) => set("state", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Postal code" id="postal">
              <input id="postal" value={form.postal_code} onChange={(e) => set("postal_code", e.target.value)} className={inputCls} />
            </Field>
          </div>
        </section>

        <section className="space-y-4 rounded-md border border-border bg-card p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Notes
          </h2>
          <Field label="Notes" id="notes">
            <textarea
              id="notes"
              rows={5}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              className={inputCls}
            />
          </Field>
        </section>

        {error && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-md border border-success/40 bg-success/10 p-3 text-sm text-success">
            {notice}
          </p>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            onClick={backToOverview}
            className="text-sm text-muted-foreground hover:underline"
          >
            Cancel
          </button>
        </div>
      </form>
    </main>
  );
}

const inputCls =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  );
}
