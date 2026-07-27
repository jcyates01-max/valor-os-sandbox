import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

import type { Session } from "@supabase/supabase-js";

export function AuthGate({ children }: { children: ReactNode }) {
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

  if (!session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6">
        <LoginForm />
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="relative mx-auto flex max-w-5xl items-center justify-between px-6 py-3 text-sm">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-foreground hover:text-primary transition-colors"
            >
              <img src="/valor-icon.png" alt="" className="h-5 w-auto" />
              Home
            </Link>
            <Link
              to="/settings/vendors"
              className="text-foreground hover:text-primary transition-colors"
            >
              Settings
            </Link>
            <ReturnToCustomerButton />
          </div>


          <img
            src="/valor-logo.png"
            alt="Valor"
            className="pointer-events-none absolute left-1/2 top-1/2 h-7 w-auto -translate-x-1/2 -translate-y-1/2"
          />
          <div className="flex items-center gap-3">
            <span className="text-muted-foreground">{session.user.email}</span>
            <button
              onClick={() => supabase.auth.signOut()}
              className="rounded-md border border-input px-3 py-1 text-xs hover:bg-accent"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}

function ReturnToCustomerButton() {
  const { pathname, search } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      search: s.location.search as Record<string, unknown>,
    }),
  });
  const [customerId, setCustomerId] = useState<string | null>(null);

  // Resolve from route params via pathname
  const paramCustomerId = (() => {
    const m = pathname.match(/^\/customers\/([^/]+)(?:\/(.*))?$/);
    if (!m) return null;
    const rest = m[2] ?? "";
    // Hide on customer detail (no trailing segment) and on /customers/new.
    if (m[1] === "new") return null;
    if (rest === "") return null; // customer detail page itself
    return m[1];
  })();

  const estimateIdFromPath = (() => {
    const m = pathname.match(/^\/estimates\/([^/]+)$/);
    if (!m) return null;
    if (m[1] === "create" || m[1] === "new") return null;
    return m[1];
  })();

  const searchCustomerId = typeof search?.customerId === "string" ? (search.customerId as string) : null;
  const searchEstimateId = typeof search?.id === "string" ? (search.id as string) : null;

  const isEstimatorWizard = pathname.startsWith("/estimates/create");

  useEffect(() => {
    let cancelled = false;
    setCustomerId(null);
    if (paramCustomerId) {
      setCustomerId(paramCustomerId);
      return;
    }
    if (isEstimatorWizard && searchCustomerId) {
      setCustomerId(searchCustomerId);
      return;
    }
    const eid = estimateIdFromPath ?? (isEstimatorWizard ? searchEstimateId : null);
    if (!eid) return;
    (async () => {
      const { data } = await supabase
        .from("estimates")
        .select("customer_id")
        .eq("id", eid)
        .maybeSingle();
      if (cancelled) return;
      const cid = (data?.customer_id as string | null) ?? null;
      if (cid) setCustomerId(cid);
    })();
    return () => {
      cancelled = true;
    };
  }, [paramCustomerId, estimateIdFromPath, isEstimatorWizard, searchCustomerId, searchEstimateId]);

  if (!customerId) return null;

  return (
    <Link
      to="/customers/$customerId"
      params={{ customerId }}
      className="inline-flex items-center gap-1.5 text-foreground hover:text-primary transition-colors"
    >
      ← Return to Customer
    </Link>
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
      className="w-full max-w-sm space-y-4 rounded-md border border-border p-6"
    >
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Sign in
      </h2>
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm">Email</label>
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
        <label htmlFor="password" className="text-sm">Password</label>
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
