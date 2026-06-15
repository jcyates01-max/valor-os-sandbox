import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/estimates/create/setup")({
  component: SetupStep,
});

function SetupStep() {
  return (
    <section className="mx-auto max-w-2xl rounded-[6px] border border-[var(--brand-border)] bg-white p-10 text-center shadow-[var(--shadow-card)]">
      <h1 className="font-display font-bold text-[28px] text-[#111]">Setup</h1>
      <p className="mt-3 text-[14px] text-[var(--brand-muted)]">
        Setup form — coming soon.
      </p>
    </section>
  );
}
