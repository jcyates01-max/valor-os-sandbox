import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Valor Estimator" },
      { name: "description", content: "Internal estimating tool — setup in progress." },
      { property: "og:title", content: "Valor Estimator" },
      { property: "og:description", content: "Internal estimating tool — setup in progress." },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Valor Estimator
        </h1>
        <p className="mt-4 text-base text-muted-foreground">
          Internal estimating tool — setup in progress.
        </p>
      </div>
    </main>
  );
}
