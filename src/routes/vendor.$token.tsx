import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BrandHeader } from "@/components/valor/estimate-pdf/BrandHeader";

export const Route = createFileRoute("/vendor/$token")({
  head: () => ({
    meta: [
      { title: "Vendor Portal — Valor Construction" },
      { name: "description", content: "Active project details for Valor Construction vendor partners." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Vendor Portal — Valor Construction" },
      { property: "og:description", content: "Active project details for Valor Construction vendor partners." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VendorPortalPage,
});

type Slice =
  | {
      kind: "lines";
      lines: Array<{
        section: string | null;
        name: string | null;
        quantity: number | null;
        unit: string | null;
        sortOrder: number | null;
      }>;
    }
  | {
      kind: "hdpe";
      color: string | null;
      doorStyle: string | null;
      handle: string | null;
    };

type Job = {
  estimateId: string;
  projectLabel: string | null;
  jobType: string | null;
  customer: {
    name: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  };
  note: string | null;
  dates: {
    requestedDeliveryDate: string | null;
    templateDate: string | null;
    installDate: string | null;
  };
  lastSentAt: string | null;
  updatedSinceLastVisit: boolean;
  slice: Slice;
  thread?: ThreadEntry[];
  lastActivityAt?: string | null;
};

type ThreadEntry = {
  body: string | null;
  authorKind: string | null;
  createdAt: string | null;
};

type Payload = {
  vendor: { name: string | null; trade: string | null };
  generatedAt: string;
  jobs: Job[];
};

const TRADE_LABEL: Record<string, string> = {
  granite: "Granite",
  hdpe: "HDPE Cabinetry",
  plumbing: "Plumbing",
  electric: "Electric",
  gas: "Gas",
};

const SECTION_LABEL: Record<string, string> = {
  countertop: "Countertops",
  backsplash: "Backsplash",
};

function formatTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatMetaStamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
}



function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

type State =
  | { kind: "loading" }
  | { kind: "ok"; data: Payload }
  | { kind: "invalid" }
  | { kind: "expired" }
  | { kind: "error" };

function VendorPortalPage() {
  const { token } = Route.useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
    const url = `${supabaseUrl}/functions/v1/vendor-portal?token=${encodeURIComponent(token)}`;
    fetch(url)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404) {
          setState({ kind: "invalid" });
          return;
        }
        if (res.status === 410) {
          setState({ kind: "expired" });
          return;
        }
        if (!res.ok) {
          setState({ kind: "error" });
          return;
        }
        const data = (await res.json()) as Payload;
        if (!cancelled) setState({ kind: "ok", data });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <BrandHeader />

        {state.kind === "loading" && (
          <div className="flex items-center justify-center py-16">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
          </div>
        )}

        {state.kind === "invalid" && (
          <FullPageMessage
            title="Link not valid"
            body="This link isn't valid — contact Valor Construction for a current link."
          />
        )}

        {state.kind === "expired" && (
          <FullPageMessage
            title="Link expired"
            body="This link has expired — contact Valor Construction for a fresh one."
          />
        )}

        {state.kind === "error" && (
          <div className="py-16 text-center">
            <p className="text-sm text-muted-foreground">
              Something went wrong loading this page.
            </p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Try again
            </button>
          </div>
        )}

        {state.kind === "ok" && (
          <VendorPortalContent
            data={state.data}
            openId={openId}
            onToggle={(id) => setOpenId((prev) => (prev === id ? null : id))}
          />
        )}
      </div>
    </div>
  );
}

function FullPageMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold text-foreground">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function VendorPortalContent({
  data,
  openId,
  onToggle,
}: {
  data: Payload;
  openId: string | null;
  onToggle: (id: string) => void;
}) {
  const tradeLabel = data.vendor.trade
    ? TRADE_LABEL[data.vendor.trade] ?? data.vendor.trade
    : null;

  return (
    <div>
      <header className="mb-6">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Vendor Portal
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-foreground">
          {data.vendor.name ?? "Vendor"}
        </h1>
        {tradeLabel && (
          <p className="mt-1 text-sm text-muted-foreground">{tradeLabel}</p>
        )}
      </header>

      {data.jobs.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No active projects right now.
        </p>
      ) : (
        <ul className="space-y-3">
          {data.jobs.map((job) => (
            <li key={job.estimateId}>
              <JobCard
                job={job}
                vendorName={data.vendor.name}
                open={openId === job.estimateId}
                onToggle={() => onToggle(job.estimateId)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function JobCard({
  job,
  vendorName,
  open,
  onToggle,
}: {
  job: Job;
  vendorName: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const thread = (job.thread ?? []).filter((t) => t.body && t.body.trim());
  const latest = thread.length > 0 ? thread[thread.length - 1] : null;
  const addressBrief = [job.customer.addressLine1, job.customer.city]
    .filter(Boolean)
    .join(", ");

  const chips: Array<{ label: string; value: string }> = [];
  const req = formatDate(job.dates.requestedDeliveryDate);
  const tmpl = formatDate(job.dates.templateDate);
  const inst = formatDate(job.dates.installDate);
  if (req) chips.push({ label: "Requested delivery", value: req });
  if (tmpl) chips.push({ label: "Template", value: tmpl });
  if (inst) chips.push({ label: "Install", value: inst });

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-col gap-2 px-4 py-4 text-left transition-colors hover:bg-accent/40 sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-foreground">
            {job.projectLabel ?? "Project"}
          </span>
          {job.updatedSinceLastVisit && (
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              Updated
            </span>
          )}
        </div>
        <div className="text-sm text-foreground">
          {job.customer.name ?? "—"}
        </div>
        {addressBrief && (
          <div className="text-sm text-muted-foreground">{addressBrief}</div>
        )}
        {job.jobType && (
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            {job.jobType}
          </div>
        )}
        {chips.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span
                key={c.label}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs text-foreground"
              >
                <span className="text-muted-foreground">{c.label}:</span>
                <span>{c.value}</span>
              </span>
            ))}
          </div>
        )}
        {latest?.body && (
          <div className="mt-1 w-full truncate text-xs text-muted-foreground">
            {[formatShortDate(latest.createdAt), latest.body]
              .filter(Boolean)
              .join(" · ")}
          </div>
        )}
      </button>

      {open && (
        <div className="border-t border-border px-4 py-4 sm:px-5">
          <ExpandedJob job={job} chips={chips} thread={thread} vendorName={vendorName} />
        </div>
      )}
    </div>
  );
}

function ExpandedJob({
  job,
  chips,
  thread,
  vendorName,
}: {
  job: Job;
  chips: Array<{ label: string; value: string }>;
  thread: ThreadEntry[];
  vendorName: string | null;
}) {
  const fullAddress = [
    job.customer.addressLine1,
    job.customer.addressLine2,
    [job.customer.city, job.customer.state].filter(Boolean).join(", "),
    job.customer.postalCode,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-4">
      {fullAddress && (
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Address
          </div>
          <div className="mt-1 text-sm text-foreground">{fullAddress}</div>
        </div>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <span
              key={c.label}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs text-foreground"
            >
              <span className="text-muted-foreground">{c.label}:</span>
              <span>{c.value}</span>
            </span>
          ))}
        </div>
      )}

      {(job.note || thread.length > 0) && (
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Notes &amp; updates
          </div>
          <div className="mt-2 space-y-4">
            {job.note && (
              <div className="rounded-md bg-muted/50 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  From estimate
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm italic text-muted-foreground">
                  {job.note}
                </p>
              </div>
            )}
            {thread.map((entry, i) => {
              const ts = formatMetaStamp(entry.createdAt);
              const author =
                entry.authorKind === "valor"
                  ? "Valor Construction"
                  : entry.authorKind === "vendor"
                    ? vendorName ?? "Vendor"
                    : null;
              return (
                <div key={i} className="border-l-2 border-teal pl-3">
                  {(ts || author) && (
                    <div className="text-[11px] uppercase tracking-wide">
                      {ts && <span className="font-semibold text-foreground">{ts}</span>}
                      {ts && author && <span className="text-muted-foreground"> · </span>}
                      {author && <span className="text-muted-foreground">{author}</span>}
                    </div>
                  )}
                  <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-foreground">
                    {entry.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <SliceView slice={job.slice} />
    </div>
  );
}

function SliceView({ slice }: { slice: Slice }) {
  if (slice.kind === "hdpe") {
    return (
      <dl className="grid grid-cols-1 gap-3 rounded-md border border-border bg-background p-4 sm:grid-cols-3">
        <Field label="Color" value={slice.color} />
        <Field label="Door style" value={slice.doorStyle} />
        <Field label="Handle" value={slice.handle} />
      </dl>
    );
  }

  const lines = slice.lines;
  const sections = new Map<string, typeof lines>();
  for (const line of lines) {
    const key = line.section ?? "";
    const arr = sections.get(key) ?? [];
    arr.push(line);
    sections.set(key, arr);
  }
  const showHeadings = sections.size > 1;

  return (
    <div className="space-y-4">
      {Array.from(sections.entries()).map(([section, group]) => (
        <div key={section || "_"}>
          {showHeadings && (
            <h3 className="mb-2 text-sm font-semibold text-foreground">
              {SECTION_LABEL[section] ?? section ?? "Items"}
            </h3>
          )}
          <div className="overflow-hidden rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Name</th>
                  <th className="px-3 py-2 text-right font-medium">Qty</th>
                  <th className="px-3 py-2 text-left font-medium">Unit</th>
                </tr>
              </thead>
              <tbody>
                {group.map((line, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-3 py-2 text-foreground">
                      {line.name ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-foreground">
                      {line.quantity ?? ""}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {line.unit ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-foreground">{value ?? "—"}</dd>
    </div>
  );
}
