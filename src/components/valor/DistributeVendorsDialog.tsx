import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { actionButtonClasses } from "@/components/valor/ActionButton";

type TradeKey = "granite" | "plumbing" | "electric" | "gas" | "hdpe";

const TRADE_LABEL: Record<TradeKey, string> = {
  granite: "Granite",
  plumbing: "Plumbing",
  electric: "Electric",
  gas: "Gas",
  hdpe: "HDPE Cabinetry",
};

const NOTE_COLUMN: Record<Exclude<TradeKey, "hdpe">, string> = {
  granite: "vendor_note_granite",
  plumbing: "vendor_note_plumbing",
  electric: "vendor_note_electric",
  gas: "vendor_note_gas",
};

type VendorRow = {
  id: string;
  name: string | null;
  email: string | null;
  trade: string | null;
};

type LineRow = {
  section: string | null;
  display_label: string | null;
  description: string | null;
};

type RowState = {
  trade: TradeKey;
  vendor: VendorRow;
  checked: boolean;
  note: string;
  originalNote: string;
  lastSent: string | null;
  templateDate: string;
  installDate: string;
  requestedDeliveryDate: string;
  error: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  contractId: string;
  estimateId: string;
};

function fmtDate(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Never" : d.toLocaleDateString();
}

function detectTrades(job_type: string | null, lines: LineRow[]): TradeKey[] {
  const trades: TradeKey[] = [];
  const sect = (l: LineRow) => (l.section ?? "").trim().toLowerCase();
  const hasGranite = lines.some(
    (l) =>
      sect(l) === "countertop" ||
      (sect(l) === "backsplash" &&
        ((l.display_label ?? "") + " " + (l.description ?? ""))
          .toLowerCase()
          .includes("granite")),
  );
  if (hasGranite) trades.push("granite");
  if (lines.some((l) => sect(l) === "plumbing")) trades.push("plumbing");
  if (lines.some((l) => sect(l) === "electric")) trades.push("electric");
  if (lines.some((l) => sect(l) === "gas")) trades.push("gas");
  if (job_type === "ODK HDPE" || job_type === "ODK Composite") trades.push("hdpe");
  return trades;
}


export function DistributeVendorsDialog({
  open,
  onOpenChange,
  customerId,
  contractId,
  estimateId,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rows, setRows] = useState<RowState[]>([]);
  const [projectLabel, setProjectLabel] = useState<string>("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      setRows([]);
      try {
        const estRes = await supabase
          .from("estimates")
          .select("name, job_type")
          .eq("id", estimateId)
          .maybeSingle();
        if (estRes.error) throw new Error(estRes.error.message);
        const est = estRes.data as { name: string | null; job_type: string | null } | null;
        if (!est) throw new Error("Estimate not found");
        const label = est.name ?? "Estimate";

        const jobRes = await supabase
          .from("jobs")
          .select(
            "id, vendor_note_granite, vendor_note_plumbing, vendor_note_electric, vendor_note_gas",
          )
          .eq("estimate_id", estimateId)
          .eq("is_current_version", true)
          .maybeSingle();
        if (jobRes.error) throw new Error(jobRes.error.message);
        const job = jobRes.data as
          | {
              id: string;
              vendor_note_granite: string | null;
              vendor_note_plumbing: string | null;
              vendor_note_electric: string | null;
              vendor_note_gas: string | null;
            }
          | null;
        if (!job) throw new Error("Current estimate version not found");

        const linesRes = await supabase
          .from("line_items")
          .select("section, display_label, description")
          .eq("job_id", job.id);
        if (linesRes.error) throw new Error(linesRes.error.message);
        const lines = (linesRes.data ?? []) as LineRow[];

        const trades = detectTrades(est.job_type, lines);
        if (trades.length === 0) {
          if (cancelled) return;
          setProjectLabel(label);
          setJobId(job.id);
          setRows([]);
          setLoading(false);
          return;
        }

        const vendorsRes = await supabase
          .from("vendors")
          .select("id, name, email, trade")
          .in("trade", trades);
        if (vendorsRes.error) throw new Error(vendorsRes.error.message);
        const vendors = (vendorsRes.data ?? []) as VendorRow[];

        const vendorIds = vendors.map((v) => v.id);
        const sendsRes = vendorIds.length
          ? await supabase
              .from("vendor_sends")
              .select("vendor_id, sent_at")
              .eq("estimate_id", estimateId)
              .in("vendor_id", vendorIds)
              .order("sent_at", { ascending: false })
          : { data: [] as { vendor_id: string; sent_at: string }[], error: null };
        if (sendsRes.error) throw new Error(sendsRes.error.message);
        const lastByVendor = new Map<string, string>();
        for (const s of (sendsRes.data ?? []) as {
          vendor_id: string;
          sent_at: string;
        }[]) {
          if (!lastByVendor.has(s.vendor_id)) lastByVendor.set(s.vendor_id, s.sent_at);
        }

        const built: RowState[] = [];
        for (const trade of trades) {
          const v = vendors.find((x) => x.trade === trade);
          if (!v) continue;
          const note =
            trade === "hdpe"
              ? ""
              : (job[NOTE_COLUMN[trade] as keyof typeof job] as string | null) ?? "";
          built.push({
            trade,
            vendor: v,
            checked: false,
            note: note ?? "",
            originalNote: note ?? "",
            lastSent: lastByVendor.get(v.id) ?? null,
            templateDate: "",
            installDate: "",
            requestedDeliveryDate: "",
            error: null,
          });
        }

        if (cancelled) return;
        setProjectLabel(label);
        setJobId(job.id);
        setRows(built);
      } catch (e) {
        if (!cancelled) setLoadError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, estimateId]);

  const checkedCount = useMemo(() => rows.filter((r) => r.checked).length, [rows]);

  function update(idx: number, patch: Partial<RowState>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function handleConfirm() {
    if (checkedCount === 0 || !jobId) return;
    setSubmitting(true);
    const results = await Promise.all(
      rows.map(async (r, idx) => {
        if (!r.checked) return { idx, ok: true, skip: true };
        try {
          if (r.trade !== "hdpe" && r.note !== r.originalNote) {
            const col = NOTE_COLUMN[r.trade];
            const upd = await supabase
              .from("jobs")
              .update({ [col]: r.note })
              .eq("id", jobId);
            if (upd.error) throw new Error(upd.error.message);
          }
          const insert: Record<string, unknown> = {
            vendor_id: r.vendor.id,
            customer_id: customerId,
            estimate_id: estimateId,
            contract_id: contractId,
            project_label: projectLabel,
            email_to: r.vendor.email,
            subject: null,
            note_snapshot: r.note,
            template_date: r.templateDate || null,
            install_date: r.installDate || null,
            requested_delivery_date: r.requestedDeliveryDate || null,
          };
          const ins = await supabase.from("vendor_sends").insert(insert);
          if (ins.error) throw new Error(ins.error.message);
          return { idx, ok: true, skip: false };
        } catch (e) {
          return { idx, ok: false, skip: false, message: (e as Error).message };
        }
      }),
    );

    setSubmitting(false);
    const failures = results.filter((r) => !r.ok);
    if (failures.length > 0) {
      setRows((prev) =>
        prev.map((row, i) => {
          const f = failures.find((x) => x.idx === i);
          return f ? { ...row, error: f.message ?? "Failed" } : row;
        }),
      );
      toast.error(`Failed for ${failures.length} vendor(s). See details below.`);
      return;
    }
    toast.success("Distribution recorded — vendor portals updated");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !submitting && onOpenChange(o)}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Distribute to Vendors</DialogTitle>
          <DialogDescription>
            {projectLabel ? `Project: ${projectLabel}` : "Select vendors to record a distribution."}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-6 text-sm text-muted-foreground">Loading…</p>
        ) : loadError ? (
          <p className="py-6 text-sm text-destructive">{loadError}</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            No relevant vendors for this estimate.
          </p>
        ) : (
          <ul className="space-y-4">
            {rows.map((r, idx) => (
              <li
                key={r.vendor.id}
                className="rounded-md border border-border bg-card p-4 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <Checkbox
                    id={`vendor-${r.vendor.id}`}
                    checked={r.checked}
                    onCheckedChange={(v) => update(idx, { checked: v === true })}
                    disabled={submitting}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`vendor-${r.vendor.id}`}
                      className="flex flex-wrap items-baseline gap-2 cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-foreground">
                        {TRADE_LABEL[r.trade]} — {r.vendor.name ?? "Vendor"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {r.vendor.email ?? "no email"}
                      </span>
                    </label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Last sent: {fmtDate(r.lastSent)}
                    </p>
                  </div>
                </div>

                {r.trade !== "hdpe" && (
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Note
                    </label>
                    <Textarea
                      rows={3}
                      value={r.note}
                      onChange={(e) => update(idx, { note: e.target.value })}
                      disabled={submitting}
                    />
                  </div>
                )}

                {r.trade === "granite" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Template date
                      </label>
                      <input
                        type="date"
                        className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                        value={r.templateDate}
                        onChange={(e) => update(idx, { templateDate: e.target.value })}
                        disabled={submitting}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Install date
                      </label>
                      <input
                        type="date"
                        className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                        value={r.installDate}
                        onChange={(e) => update(idx, { installDate: e.target.value })}
                        disabled={submitting}
                      />
                    </div>
                  </div>
                )}

                {r.trade === "hdpe" && (
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Requested delivery date
                    </label>
                    <input
                      type="date"
                      className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                      value={r.requestedDeliveryDate}
                      onChange={(e) =>
                        update(idx, { requestedDeliveryDate: e.target.value })
                      }
                      disabled={submitting}
                    />
                  </div>
                )}

                {r.error && <p className="text-xs text-destructive">{r.error}</p>}
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <button
            type="button"
            className={actionButtonClasses("secondary")}
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className={actionButtonClasses("primary")}
            onClick={handleConfirm}
            disabled={submitting || checkedCount === 0 || !jobId}
          >
            {submitting ? "Recording…" : `Record distribution (${checkedCount})`}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
