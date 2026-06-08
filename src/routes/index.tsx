import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";

const TABLES = [
  "appliance_catalog",
  "brand_markup",
  "cabinetry_catalog",
  "category_markups",
  "countertop_levels",
  "customers",
  "electric_addons",
  "electric_tiers",
  "estimates",
  "gas_tiers",
  "hdpe_job_inputs",
  "job_appliances",
  "job_backsplashes",
  "job_backwalls",
  "job_cabinets",
  "job_columns",
  "job_countertop_selection",
  "job_electric",
  "job_electric_addons",
  "job_gas",
  "job_labor",
  "job_manual_inputs",
  "job_plumbing",
  "job_secondary_finishes",
  "jobs",
  "line_items",
  "material_prices",
  "materials",
  "stone_catalog",
  "takeoff_results",
] as const;

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Valor Estimator" },
      { name: "description", content: "Internal estimating tool — setup in progress." },
    ],
  }),
  component: Index,
});

function Index() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12">
      <div className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Valor Estimator
        </h1>
        <p className="mt-4 text-base text-muted-foreground">
          Internal estimating tool — setup in progress.
        </p>
      </div>
      {session ? <SignedIn email={session.user.email ?? ""} /> : <LoginForm />}
    </main>
  );
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) setError(error.message);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-10 w-full max-w-sm space-y-4 rounded-md border border-border p-6"
    >
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Sign in
      </h2>
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm text-foreground">Email</label>
        <input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="password" className="text-sm text-foreground">Password</label>
        <input
          id="password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {loading ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

function SignedIn({ email }: { email: string }) {
  return (
    <section className="mt-10 w-full max-w-xl">
      <div className="mb-4 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Signed in as {email}</span>
        <button
          onClick={() => supabase.auth.signOut()}
          className="rounded-md border border-input px-3 py-1 text-xs hover:bg-accent"
        >
          Sign out
        </button>
      </div>
      <TableCounts />
    </section>
  );
}

function TableCounts() {
  const [rows, setRows] = useState<{ name: string; count: number | null; error?: string }[]>(
    TABLES.map((name) => ({ name, count: null })),
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const results = await Promise.all(
        TABLES.map(async (name) => {
          const { count, error } = await supabase
            .from(name)
            .select("*", { count: "exact", head: true });
          return { name, count: count ?? null, error: error?.message };
        }),
      );
      if (!cancelled) setRows(results);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Database tables ({TABLES.length})
      </h2>
      <ul className="divide-y divide-border rounded-md border border-border text-sm">
        {rows.map((t) => (
          <li key={t.name} className="flex justify-between px-3 py-2">
            <span className="font-mono">{t.name}</span>
            <span className="text-muted-foreground">
              {t.error
                ? `err: ${t.error}`
                : t.count === null
                  ? "…"
                  : `${t.count.toLocaleString()} rows`}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
