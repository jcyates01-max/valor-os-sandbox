import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { AuthGate } from "@/components/AuthGate";

export const Route = createFileRoute("/settings")({
  component: () => (
    <AuthGate>
      <SettingsLayout />
    </AuthGate>
  ),
});

function SettingsLayout() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1
        className="mb-4 font-display text-2xl font-bold"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        Settings
      </h1>
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-border pb-3">
        <Link
          to="/settings/vendors"
          className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-accent"
          activeProps={{
            className:
              "rounded-full border border-transparent bg-primary px-3 py-1 text-xs font-medium text-primary-foreground",
          }}
        >
          Vendors
        </Link>
      </nav>
      <Outlet />
    </main>
  );
}
