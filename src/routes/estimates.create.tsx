import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Check, Home } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CreateEstimateProvider, useCreateEstimate } from "./-create-estimate/context";
import { exitEstimatorToCustomer, resolveEstimatorCustomerId } from "./-create-estimate/exit";
import { PrimaryButton, SecondaryButton, TertiaryButton } from "@/components/valor/buttons";

function EstimatorErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    console.error("[create-estimate] error boundary caught:", error);
    let cancelled = false;
    (async () => {
      const customerId = await resolveEstimatorCustomerId(null);
      if (cancelled) return;
      if (customerId) {
        navigate({ to: "/customers/$customerId", params: { customerId }, replace: true });
      } else {
        navigate({ to: "/", replace: true });
      }
      reset();
    })();
    return () => {
      cancelled = true;
    };
  }, [error, navigate, reset]);
  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <p className="text-sm text-muted-foreground">Something went wrong. Returning to the customer…</p>
    </main>
  );
}

export const Route = createFileRoute("/estimates/create")({
  head: () => ({ meta: [{ title: "New Estimate — Valor" }] }),
  component: CreateEstimateLayout,
  errorComponent: EstimatorErrorFallback,
});

const STEPS = [
  { key: "setup", label: "Setup", path: "/estimates/create/setup" },
  { key: "details", label: "Details", path: "/estimates/create/details" },
  { key: "review", label: "Review", path: "/estimates/create/review" },
] as const;

function CreateEstimateLayout() {
  return (
    <CreateEstimateProvider>
      <LayoutInner />
    </CreateEstimateProvider>
  );
}

function LayoutInner() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { runSave, estimateId } = useCreateEstimate();
  const [busy, setBusy] = useState(false);

  let activeIndex = STEPS.findIndex((s) => pathname.startsWith(s.path));
  if (activeIndex === -1) activeIndex = 0;

  const goTo = (i: number) => {
    const target = STEPS[i];
    if (target) navigate({ to: target.path });
  };

  const isLastStep = activeIndex === STEPS.length - 1;
  const onContinue = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await runSave();
      if (ok && isLastStep) {
        if (estimateId) {
          navigate({ to: "/estimates/$estimateId", params: { estimateId } });
        } else {
          toast.error("No estimate to review yet.");
        }
      } else if (ok && activeIndex < STEPS.length - 1) {
        goTo(activeIndex + 1);
      } else if (!ok) toast.error("Save failed — see the error banner above.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[create-estimate] Continue save failed:", e);
      toast.error(`Save failed: ${msg}`);
    } finally {
      setBusy(false);
    }
  };
  const onBack = () => {
    if (activeIndex > 0) goTo(activeIndex - 1);
  };
  const onSaveExit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await runSave();
      if (ok) {
        let resolvedEstimateId = estimateId;
        if (!resolvedEstimateId && typeof window !== "undefined") {
          resolvedEstimateId = new URL(window.location.href).searchParams.get("id");
        }
        let customerId: string | null = null;
        if (resolvedEstimateId) {
          const { data } = await supabase
            .from("estimates")
            .select("customer_id")
            .eq("id", resolvedEstimateId)
            .maybeSingle();
          customerId = (data?.customer_id as string | null) ?? null;
        }
        if (customerId) {
          navigate({ to: "/customers/$customerId", params: { customerId } });
        } else {
          navigate({ to: "/estimates" });
        }
      } else toast.error("Save failed — see the error banner above.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[create-estimate] Save & exit failed:", e);
      toast.error(`Save failed: ${msg}`);
    } finally {
      setBusy(false);
    }
  };
  const onCancel = async () => {
    if (busy) return;
    // Do NOT save. Resolve destination customer without creating anything.
    let customerId: string | null = null;
    try {
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        customerId = url.searchParams.get("customerId");
        if (!customerId) {
          const existingId = estimateId ?? url.searchParams.get("id");
          if (existingId) {
            const { data } = await supabase
              .from("estimates")
              .select("customer_id")
              .eq("id", existingId)
              .maybeSingle();
            customerId = (data?.customer_id as string | null) ?? null;
          }
        }
      }
    } catch {
      // ignore — fall through to default
    }
    if (customerId) {
      navigate({ to: "/customers/$customerId", params: { customerId } });
    } else {
      navigate({ to: "/estimates" });
    }
  };

  const isLast = activeIndex === STEPS.length - 1;
  const isFirst = activeIndex === 0;

  const fillPct = STEPS.length > 1 ? (activeIndex / (STEPS.length - 1)) * 100 : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--brand-bg)]">
      {/* Top bar */}
      <header className="w-full bg-black text-white">
        <div className="mx-auto max-w-6xl px-6 h-12 flex items-center gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
          >
            <Home className="h-4 w-4" />
            Home
          </Link>
          <span className="font-display font-bold tracking-[0.08em] text-[16px]">VALOR</span>
        </div>
      </header>

      {/* Stepper */}
      <div className="w-full bg-white border-b border-[var(--brand-border)]">
        <div className="mx-auto max-w-6xl px-6 py-5">
          <Stepper activeIndex={activeIndex} fillPct={fillPct} />
        </div>
      </div>

      {/* Step content */}
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-10">
          <Outlet />
        </div>
      </main>

      {/* Footer button row */}
      <footer className="w-full bg-white border-t border-[var(--brand-border)]">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <TertiaryButton type="button" onClick={onCancel} disabled={busy}>
              Cancel
            </TertiaryButton>
            <TertiaryButton type="button" onClick={onSaveExit} disabled={busy}>
              Save &amp; exit
            </TertiaryButton>
          </div>
          <div className="flex items-center gap-3">
            <SecondaryButton type="button" onClick={onBack} disabled={isFirst || busy}>
              Back
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={onContinue}
              disabled={busy}
              trailingArrow={!isLast}
            >
              {busy ? "Saving…" : isLast ? "Final Review" : "Continue"}
            </PrimaryButton>

          </div>
        </div>
      </footer>
    </div>
  );
}

function Stepper({ activeIndex, fillPct }: { activeIndex: number; fillPct: number }) {
  return (
    <div className="relative">
      {/* Track line */}
      <div className="absolute left-0 right-0 top-[14px] h-[2px] bg-[var(--brand-border)]" aria-hidden>
        <div
          className="h-full bg-[#04bcbc] transition-[width] duration-200 ease-out"
          style={{ width: `${fillPct}%` }}
        />
      </div>

      <ol className="relative grid grid-cols-3">
        {STEPS.map((step, i) => {
          const isComplete = i < activeIndex;
          const isActive = i === activeIndex;
          const dotColor = isActive || isComplete ? "bg-[#04bcbc] text-white" : "bg-white text-[#8a9090] border border-[var(--brand-border)]";
          const labelColor = isActive ? "text-[#04bcbc]" : isComplete ? "text-[#111]" : "text-[#8a9090]";
          const align = i === 0 ? "items-start" : i === STEPS.length - 1 ? "items-end" : "items-center";
          return (
            <li key={step.key} className={`flex flex-col ${align} gap-2`}>
              <span
                className={`relative z-10 inline-flex h-[28px] w-[28px] items-center justify-center rounded-full text-[12px] font-sans font-semibold transition-colors duration-200 ${dotColor}`}
              >
                {isComplete ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span
                className={`font-sans font-semibold uppercase tracking-[0.5px] text-[12px] transition-colors duration-200 ${labelColor}`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
