import { createFileRoute } from "@tanstack/react-router";
import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { BrandHeader } from "@/components/valor/estimate-pdf/BrandHeader";
import { PortalEstimateRow } from "@/components/valor/vendor-portal/PortalEstimateRow";
import {
  ImageLightbox,
  PdfViewerOverlay,
} from "@/components/valor/vendor-portal/PortalOverlays";
import { downloadUrl } from "@/components/valor/vendor-portal/portalDownload";

/** At most one decimal, trailing zeros dropped (42.099 → 42.1; 16 → 16). */
function formatQty(q: number | null): string {
  if (q == null || !isFinite(q)) return "";
  return String(Math.round(q * 10) / 10);
}



/**
 * Portal-scoped error view. The vendor has no account and no home page, so the
 * only affordance is retrying the same tokenized URL. This does not touch the
 * app's shared error boundary.
 */
function VendorPortalError({ error }: { error: Error }) {
  console.error(error);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <BrandHeader />
        <h1 className="mt-6 text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your project details couldn't be loaded just now. Please try again — your
          link is still valid.
        </p>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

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
  errorComponent: VendorPortalError,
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

type SelectionItem = { label: string; value: string | null };

type Selections = { complete: boolean; items: SelectionItem[] };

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
    roughInDate?: string | null;
    finalDate?: string | null;
  };
  selections?: Selections | null;
  lastSentAt: string | null;
  updatedSinceLastVisit: boolean;
  slice: Slice;
  thread?: ThreadEntry[];
  lastActivityAt?: string | null;
  changed?: Changed | null;
  files?: JobFiles | null;
};

type PortalFile = { name: string; url: string };

type JobFiles = {
  frameplans?: PortalFile[] | null;
  sitePhotos?: PortalFile[] | null;
  renders?: PortalFile[] | null;
};


type Changed = {
  requestedDeliveryDate?: boolean;
  templateDate?: boolean;
  installDate?: boolean;
  roughInDate?: boolean;
  finalDate?: boolean;
  materialSelection?: boolean;
  latestUpdate?: boolean;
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

type DateCol = { key: "template" | "install" | "delivery" | "roughIn" | "final"; label: string };

function dateColumnsFor(trade: string | null): DateCol[] {
  if (trade === "granite")
    return [
      { key: "template", label: "Template" },
      { key: "install", label: "Install" },
    ];
  if (trade === "hdpe") return [{ key: "delivery", label: "Delivery" }];
  return [
    { key: "roughIn", label: "Rough-in" },
    { key: "final", label: "Final" },
  ];
}

function dateValue(job: Job, key: DateCol["key"]): string | null {
  switch (key) {
    case "template":
      return job.dates.templateDate;
    case "install":
      return job.dates.installDate;
    case "delivery":
      return job.dates.requestedDeliveryDate;
    case "roughIn":
      return job.dates.roughInDate ?? null;
    case "final":
      return job.dates.finalDate ?? null;
  }
}

function dateChanged(job: Job, key: DateCol["key"]): boolean {
  const c = job.changed;
  if (!c) return false;
  switch (key) {
    case "template":
      return c.templateDate === true;
    case "install":
      return c.installDate === true;
    case "delivery":
      return c.requestedDeliveryDate === true;
    case "roughIn":
      return c.roughInDate === true;
    case "final":
      return c.finalDate === true;
  }
}

const CELL_BASE =
  "inline-flex max-w-full items-center rounded-md border px-2 py-1 text-sm";
const CELL_NEUTRAL = "border-border bg-muted/60 text-foreground";
const CELL_MUTED = "border-border bg-muted/60 text-muted-foreground";
const CELL_TEAL = "border-primary bg-primary/10 text-primary";






function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatCellDate(iso: string | null | undefined): string | null {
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

function formatMetaStamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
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
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10 lg:max-w-5xl">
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
  const trade = data.vendor.trade;
  const tradeLabel = trade ? TRADE_LABEL[trade] ?? trade : null;
  const cols = useMemo(() => dateColumnsFor(trade), [trade]);
  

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
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-lg border border-border bg-card sm:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Project</th>
                  <th className="px-4 py-2.5 text-left font-medium">Selections</th>
                  {cols.map((c) => (
                    <th key={c.key} className="px-4 py-2.5 text-left font-medium">
                      {c.label}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 text-left font-medium">Latest update</th>
                </tr>
              </thead>
              <tbody>
                {data.jobs.map((job) => {
                  const open = openId === job.estimateId;
                  const thread = (job.thread ?? []).filter((t) => t.body && t.body.trim());
                  const latest = thread.length > 0 ? thread[thread.length - 1] : null;
                  return (
                    <Fragment key={job.estimateId}>
                      <tr
                        onClick={() => onToggle(job.estimateId)}
                        aria-expanded={open}
                        className="cursor-pointer border-t border-border transition-colors hover:bg-accent/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {job.projectLabel ?? "Project"}
                            </span>
                            {job.updatedSinceLastVisit && (
                              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                Updated
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <SelectionsChip
                            selections={job.selections ?? null}
                            changed={job.changed?.materialSelection === true}
                          />
                        </td>
                        {cols.map((c) => (
                          <td key={c.key} className="px-4 py-3">
                            <DateCell
                              iso={dateValue(job, c.key)}
                              changed={dateChanged(job, c.key)}
                            />
                          </td>
                        ))}
                        <td className="max-w-[18rem] px-4 py-3">
                          <LatestUpdate
                            entry={latest}
                            changed={job.changed?.latestUpdate === true}
                          />
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-t border-border">
                          <td colSpan={3 + cols.length} className="bg-background px-4 py-4">
                            <ExpandedJob
                              job={job}
                              thread={thread}
                              vendorName={data.vendor.name}
                              trade={trade}
                              projectLabel={job.projectLabel ?? "Project"}
                            />

                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <ul className="space-y-3 sm:hidden">
            {data.jobs.map((job) => {
              const open = openId === job.estimateId;
              const thread = (job.thread ?? []).filter((t) => t.body && t.body.trim());
              const latest = thread.length > 0 ? thread[thread.length - 1] : null;
              return (
                <li
                  key={job.estimateId}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  <button
                    type="button"
                    onClick={() => onToggle(job.estimateId)}
                    aria-expanded={open}
                    className="flex w-full flex-col gap-2 px-4 py-4 text-left transition-colors hover:bg-accent/40"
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
                    <SelectionsChip
                      selections={job.selections ?? null}
                      changed={job.changed?.materialSelection === true}
                    />
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {cols.map((c) => (
                        <span key={c.key} className="inline-flex items-center gap-1">
                          <span className="text-muted-foreground">{c.label}:</span>
                          <DateCell
                            iso={dateValue(job, c.key)}
                            changed={dateChanged(job, c.key)}
                          />
                        </span>
                      ))}
                    </div>
                    <div className="w-full">
                      <LatestUpdate
                        entry={latest}
                        changed={job.changed?.latestUpdate === true}
                      />
                    </div>
                  </button>
                  {open && (
                    <div className="border-t border-border px-4 py-4">
                      <ExpandedJob
                        job={job}
                        thread={thread}
                        vendorName={data.vendor.name}
                        trade={trade}
                        projectLabel={job.projectLabel ?? "Project"}
                      />

                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function SelectionsChip({
  selections,
  changed,
}: {
  selections: Selections | null;
  changed?: boolean;
}) {
  const ring = changed ? " ring-1 ring-primary" : "";
  if (!selections)
    return (
      <span className={`${CELL_BASE} ${CELL_MUTED} text-xs${ring}`}>—</span>
    );
  if (selections.complete) {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800${ring}`}
      >
        Complete
      </span>
    );
  }
  const missing = selections.items
    .filter((i) => i.value == null || String(i.value).trim() === "")
    .map((i) => i.label.toLowerCase());
  return (
    <span
      className={`inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900${ring}`}
    >
      Pending: {missing.join(", ")}
    </span>
  );
}

function ValueCell({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: "neutral" | "muted" | "teal";
  className?: string;
}) {
  const toneClass =
    tone === "teal" ? CELL_TEAL : tone === "muted" ? CELL_MUTED : CELL_NEUTRAL;
  return <span className={`${CELL_BASE} ${toneClass} ${className}`}>{children}</span>;
}

function DateCell({
  iso,
  changed,
}: {
  iso: string | null | undefined;
  changed?: boolean;
}) {
  const v = formatCellDate(iso);
  if (!v) return <ValueCell tone="muted">—</ValueCell>;
  return <ValueCell tone={changed ? "teal" : "neutral"}>{v}</ValueCell>;
}

function LatestUpdate({
  entry,
  changed,
}: {
  entry: ThreadEntry | null;
  changed?: boolean;
}) {
  if (!entry?.body) return <ValueCell tone="muted">—</ValueCell>;
  const d = formatShortDate(entry.createdAt);
  return (
    <ValueCell tone={changed ? "teal" : "neutral"} className="w-full">
      <span className="block truncate text-xs">
        {d && <span className="opacity-70">{d} · </span>}
        <span className="font-medium">{entry.body}</span>
      </span>
    </ValueCell>
  );
}


function selectionsForPanel(
  trade: string | null,
  selections: Selections | null,
): SelectionItem[] {
  if (!selections) return [];
  if (trade === "plumbing" || trade === "electric") return [];
  const match = (label: string) => {
    const l = label.toLowerCase();
    if (trade === "granite") return /slab|color/.test(l);
    if (trade === "gas") return /gas/.test(l);
    if (trade === "hdpe") return /color|door|handle/.test(l);
    return false;
  };
  return selections.items.filter((i) => match(i.label));
}

function ExpandedJob({
  job,
  thread,
  vendorName,
  trade,
  projectLabel,
}: {
  job: Job;
  thread: ThreadEntry[];
  vendorName: string | null;
  trade: string | null;
  projectLabel: string;
}) {
  const fullAddress = [
    job.customer.addressLine1,
    job.customer.addressLine2,
    [job.customer.city, job.customer.state].filter(Boolean).join(", "),
    job.customer.postalCode,
  ]
    .filter(Boolean)
    .join(" · ");

  const panelSelections = selectionsForPanel(trade, job.selections ?? null);

  return (
    <div className="space-y-6">
      <SectionCard title="Details">
        <dl className="grid grid-cols-1 gap-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Address
            </dt>
            <dd className="mt-1">
              {fullAddress ? (
                <ValueCell>{fullAddress}</ValueCell>
              ) : (
                <ValueCell tone="muted">—</ValueCell>
              )}
            </dd>
          </div>
        </dl>
      </SectionCard>

      {panelSelections.length > 0 && (
        <SectionCard title="Selections">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {panelSelections.map((item) => {
              const missing = item.value == null || String(item.value).trim() === "";
              const isSlab = /slab|color/i.test(item.label);
              const teal =
                !missing && isSlab && job.changed?.materialSelection === true;
              return (
                <div key={item.label}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {item.label}
                  </dt>
                  <dd className="mt-1">
                    {missing ? (
                      <ValueCell tone="muted" className="font-medium text-amber-700">
                        Pending
                      </ValueCell>
                    ) : (
                      <ValueCell tone={teal ? "teal" : "neutral"}>
                        {item.value}
                      </ValueCell>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </SectionCard>
      )}

      <SectionCard title="Scope">
        <SliceView slice={job.slice} />
      </SectionCard>

      <FilesSection
        files={job.files ?? null}
        job={job}
        trade={trade}
        projectLabel={projectLabel}
        tradeLabel={(trade && TRADE_LABEL[trade]) || "Vendor"}
      />

      {(job.note || thread.length > 0) && (
        <SectionCard title="Notes & updates">
          <div className="space-y-4">
            {job.note && (
              <div className="rounded-md bg-muted/50 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  From estimate
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm font-normal not-italic text-muted-foreground">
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
        </SectionCard>
      )}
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
                      {formatQty(line.quantity)}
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

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="h-4 w-[3px] shrink-0 rounded-full bg-teal" />
      <h2 className="text-xs font-semibold uppercase tracking-widest text-foreground">
        {children}
      </h2>
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <SectionHeading>{title}</SectionHeading>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function FilesSection({
  files,
  job,
  trade,
  projectLabel,
  tradeLabel,
}: {
  files: JobFiles | null;
  job: Job;
  trade: string | null;
  projectLabel: string;
  tradeLabel: string;
}) {
  const frameplans = files?.frameplans ?? [];
  const sitePhotos = files?.sitePhotos ?? [];
  const renders = files?.renders ?? [];
  const [pdfPreview, setPdfPreview] = useState<PortalFile | null>(null);
  const [lightbox, setLightbox] = useState<PortalFile | null>(null);

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <SectionHeading>Files</SectionHeading>
      <div className="mt-3 space-y-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Documents
          </p>
          <ul className="mt-2 divide-y divide-border overflow-hidden rounded-md border border-border">
            {frameplans.map((f, i) => (
              <li key={`${f.url}-${i}`}>
                <button
                  type="button"
                  onClick={() => setPdfPreview(f)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent/40"
                >
                  <FileIcon />
                  <span className="truncate">{f.name}</span>
                </button>
              </li>
            ))}
            <li>
              <PortalEstimateRow
                job={job}
                trade={trade}
                projectLabel={projectLabel}
                tradeLabel={tradeLabel}
                icon={<FileIcon />}
              />
            </li>
          </ul>
        </div>

        <ThumbnailGrid label="Site photos" items={sitePhotos} onOpen={setLightbox} />
        <ThumbnailGrid label="Renders" items={renders} onOpen={setLightbox} />

        <p className="text-xs text-muted-foreground">
          Links refresh each time you open this page.
        </p>
      </div>

      {pdfPreview && (
        <PdfViewerOverlay
          title={pdfPreview.name}
          file={pdfPreview.url}
          onDownload={() => {
            void downloadUrl(pdfPreview.url, pdfPreview.name).catch((err) =>
              console.error("[VendorPortal] download failed:", err),
            );
          }}
          onClose={() => setPdfPreview(null)}
          onLoadFailure={() => {
            window.open(pdfPreview.url, "_blank", "noopener,noreferrer");
            setPdfPreview(null);
          }}
        />
      )}

      {lightbox && (
        <ImageLightbox
          name={lightbox.name}
          url={lightbox.url}
          onClose={() => setLightbox(null)}
        />
      )}
    </section>
  );
}

function ThumbnailGrid({
  label,
  items,
  onOpen,
}: {
  label: string;
  items: PortalFile[];
  onOpen: (f: PortalFile) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {items.map((f, i) => (
          <button
            key={`${f.url}-${i}`}
            type="button"
            onClick={() => onOpen(f)}
            className="block overflow-hidden rounded-md border border-border bg-muted/60"
          >
            <img
              src={f.url}
              alt={f.name}
              loading="lazy"
              className="h-24 w-full object-cover"
            />
          </button>
        ))}
      </div>
    </div>
  );
}


function FileIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 shrink-0 text-muted-foreground"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}
