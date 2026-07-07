import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { ActionButton, ActionLink } from "@/components/valor/ActionButton";
import { AddressAutocomplete } from "@/components/valor/AddressAutocomplete";

export const Route = createFileRoute("/customers/new")({
  head: () => ({ meta: [{ title: "New Customer — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <NewCustomer />
    </AuthGate>
  ),
});

function NewCustomer() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    postal_code: "",
  });

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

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
      email: clean(form.email),
      phone: clean(form.phone),
      address_line1: clean(form.address_line1),
      address_line2: clean(form.address_line2),
      city: clean(form.city),
      state: clean(form.state),
      postal_code: clean(form.postal_code),
    };

    setSaving(true);
    const { error } = await supabase.from("customers").insert(payload);
    setSaving(false);

    if (error) {
      setError(error.message);
      return;
    }
    navigate({ to: "/" });
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-4">
        <ActionLink to="/" variant="secondary">
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back
        </ActionLink>
      </div>
      <h1
        className="mt-6 mb-4 text-center font-display text-2xl tracking-[-0.01em]"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        New Customer
      </h1>
      <hr className="mb-8 border-0 border-t border-border" />

      <form onSubmit={handleSubmit} className="space-y-4">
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
          <Field label="Email" id="email">
            <input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={inputCls} />
          </Field>
          <Field label="Phone" id="phone">
            <input id="phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} />
          </Field>
        </div>

        <Field label="Address line 1" id="a1">
          <AddressAutocomplete
            id="a1"
            value={form.address_line1}
            onChange={(v) => set("address_line1", v)}
            onSelect={(s) =>
              setForm((f) => ({
                ...f,
                address_line1: s.address_line1 || f.address_line1,
                city: s.city || f.city,
                state: s.state || f.state,
                postal_code: s.postal_code || f.postal_code,
              }))
            }
            className={inputCls}
          />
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

        {error && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-2">
          <ActionLink to="/" variant="secondary">
            Cancel
          </ActionLink>
          <ActionButton type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving…" : "Save customer"}
          </ActionButton>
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
