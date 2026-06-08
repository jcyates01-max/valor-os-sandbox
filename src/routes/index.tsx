import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Suspense } from "react";
import { getTableCounts } from "@/lib/db-inspect.functions";

const tablesQuery = queryOptions({
  queryKey: ["db", "table-counts"],
  queryFn: () => getTableCounts(),
});

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Valor Estimator" },
      { name: "description", content: "Internal estimating tool — setup in progress." },
      { property: "og:title", content: "Valor Estimator" },
      { property: "og:description", content: "Internal estimating tool — setup in progress." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(tablesQuery),
  errorComponent: ({ error }) => (
    <main className="flex min-h-screen items-center justify-center px-6">
      <pre className="text-sm text-destructive">{error.message}</pre>
    </main>
  ),
  notFoundComponent: () => <div>Not found</div>,
  component: Index,
});

function Index() {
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
      <Suspense fallback={<p className="mt-10 text-sm text-muted-foreground">Loading tables…</p>}>
        <TableList />
      </Suspense>
    </main>
  );
}

function TableList() {
  const { data } = useSuspenseQuery(tablesQuery);
  if (data.error) {
    return <p className="mt-10 text-sm text-destructive">Error: {data.error}</p>;
  }
  return (
    <section className="mt-10 w-full max-w-xl">
      <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Database tables ({data.tables.length})
      </h2>
      <ul className="divide-y divide-border rounded-md border border-border text-sm">
        {data.tables.map((t) => (
          <li key={t.name} className="flex justify-between px-3 py-2">
            <span className="font-mono">{t.name}</span>
            <span className="text-muted-foreground">
              {t.error ? `err ${t.error}` : t.count === null ? "—" : `${t.count.toLocaleString()} rows`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        Counts reflect what the anon role can read via the Data API; RLS-restricted tables may show 0 or errors.
      </p>
    </section>
  );
}
