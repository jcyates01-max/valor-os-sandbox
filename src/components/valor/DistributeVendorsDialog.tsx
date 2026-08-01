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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";

import { Textarea } from "@/components/ui/textarea";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import {
  VendorPhotoStrip,
  type ShareableFile,
} from "@/components/valor/VendorPhotoStrip";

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
  is_favorite?: boolean | null;
};

type LineRow = {
  section: string | null;
  display_label: string | null;
  description: string | null;
};

type SendRow = {
  vendor_id: string;
  sent_at: string;
  status: string | null;
  rough_in_date: string | null;
  final_date: string | null;
  material_selection: string | null;
};

type ThreadNote = {
  id: string;
  body: string | null;
  created_at: string | null;
};

type Selection = { complete: boolean; missing: string[] } | null;

type RowState = {
  trade: TradeKey;
  vendor: VendorRow;
  vendorOptions: VendorRow[];
  sendByVendor: Record<string, SendRow>;
  checked: boolean;
  specNote: string;
  thread: ThreadNote[];
  earlierCount: number;
  draft: string;
  lastSent: string | null;
  lastSentFailed: boolean;
  templateDate: string;
  installDate: string;
  requestedDeliveryDate: string;
  roughInDate: string;
  finalDate: string;
  materialSelection: string;
  selection: Selection;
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
  return Number.isNaN(d.getTime())
    ? "Never"
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fmtStamp(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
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
  const [submitting, setSubmitting] = useState(false);
  const [shareFiles, setShareFiles] = useState<ShareableFile[]>([]);
  const [sharesByTrade, setSharesByTrade] = useState<Record<string, string[]>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingRemove, setPendingRemove] = useState<RowState | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [removing, setRemoving] = useState(false);


  // Photo/render sharing: trade-keyed, independent of vendor selection.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const filesRes = await supabase
          .from("customer_files")
          .select("id, file_name, storage_path, file_type, estimate_id")
          .eq("customer_id", customerId)
          .in("file_type", ["site_picture", "render"])
          .order("created_at", { ascending: false });
        if (filesRes.error) throw new Error(filesRes.error.message);
        const files = ((filesRes.data ?? []) as Array<
          ShareableFile & { estimate_id: string | null }
        >).filter((f) => f.estimate_id == null || f.estimate_id === estimateId);
        const ids = files.map((f) => f.id);
        const sharesRes = ids.length
          ? await supabase
              .from("vendor_file_shares")
              .select("customer_file_id, trade")
              .in("customer_file_id", ids)
          : { data: [], error: null };
        if (sharesRes.error) throw new Error(sharesRes.error.message);
        const map: Record<string, string[]> = {};
        for (const s of (sharesRes.data ?? []) as Array<{
          customer_file_id: string;
          trade: string | null;
        }>) {
          const key = (s.trade ?? "").toLowerCase();
          (map[key] ??= []).push(s.customer_file_id);
        }
        if (cancelled) return;
        setShareFiles(files.map(({ id, file_name, storage_path, file_type }) => ({
          id,
          file_name,
          storage_path,
          file_type,
        })));
        setSharesByTrade(map);
      } catch {
        if (!cancelled) {
          setShareFiles([]);
          setSharesByTrade({});
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, customerId, estimateId]);

  async function toggleShare(trade: TradeKey, file: ShareableFile, next: boolean) {
    const prev = sharesByTrade[trade] ?? [];
    setSharesByTrade((m) => ({
      ...m,
      [trade]: next
        ? [...(m[trade] ?? []), file.id]
        : (m[trade] ?? []).filter((id) => id !== file.id),
    }));
    try {
      if (next) {
        const { error } = await supabase
          .from("vendor_file_shares")
          .insert({ customer_file_id: file.id, trade });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase
          .from("vendor_file_shares")
          .delete()
          .eq("customer_file_id", file.id)
          .eq("trade", trade);
        if (error) throw new Error(error.message);
      }
    } catch (e) {
      setSharesByTrade((m) => ({ ...m, [trade]: prev }));
      toast.error(`Could not update sharing: ${(e as Error).message}`);
    }
  }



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

        // Pinned version: the contract's source_job_id, falling back to the
        // estimate's current version when null.
        const contractRes = await supabase
          .from("contracts")
          .select("source_job_id")
          .eq("id", contractId)
          .maybeSingle();
        if (contractRes.error) throw new Error(contractRes.error.message);
        const pinnedId =
          (contractRes.data as { source_job_id: string | null } | null)?.source_job_id ?? null;

        const jobSel =
          "id, vendor_note_granite, vendor_note_plumbing, vendor_note_electric, vendor_note_gas";
        const jobRes = pinnedId
          ? await supabase.from("jobs").select(jobSel).eq("id", pinnedId).maybeSingle()
          : await supabase
              .from("jobs")
              .select(jobSel)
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
        if (!job) throw new Error("Pinned estimate version not found");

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
          setRows([]);
          setLoading(false);
          return;
        }

        const vendorsRes = await supabase
          .from("vendors")
          .select("id, name, email, trade, is_favorite")
          .in("trade", trades);
        if (vendorsRes.error) throw new Error(vendorsRes.error.message);
        const vendors = (vendorsRes.data ?? []) as VendorRow[];

        const vendorIds = vendors.map((v) => v.id);
        const sendsRes = vendorIds.length
          ? await supabase
              .from("vendor_sends")
              .select(
                "vendor_id, sent_at, status, rough_in_date, final_date, material_selection",
              )
              .eq("estimate_id", estimateId)
              .in("vendor_id", vendorIds)
              .is("revoked_at", null)
              .order("sent_at", { ascending: false })
          : { data: [] as SendRow[], error: null };

        if (sendsRes.error) throw new Error(sendsRes.error.message);
        const lastByVendor = new Map<string, SendRow>();
        for (const s of (sendsRes.data ?? []) as SendRow[]) {
          if (!lastByVendor.has(s.vendor_id)) lastByVendor.set(s.vendor_id, s);
        }

        // Thread: vendor_notes for this estimate, per trade.
        const notesRes = await supabase
          .from("vendor_notes")
          .select("id, trade, body, created_at")
          .eq("estimate_id", estimateId)
          .in("trade", trades)
          .order("created_at", { ascending: true });
        if (notesRes.error) throw new Error(notesRes.error.message);
        const notesByTrade = new Map<string, ThreadNote[]>();
        for (const n of (notesRes.data ?? []) as Array<ThreadNote & { trade: string | null }>) {
          const key = (n.trade ?? "").toLowerCase();
          const arr = notesByTrade.get(key) ?? [];
          arr.push({ id: n.id, body: n.body, created_at: n.created_at });
          notesByTrade.set(key, arr);
        }


        // Per-trade customer selections, read from the PINNED version.
        const needPlumb = trades.includes("plumbing");
        const needElec = trades.includes("electric");
        const needGas = trades.includes("gas");
        const needHdpe = trades.includes("hdpe");
        const [plumbRes, elecRes, gasRes, hdpeRes] = await Promise.all([
          needPlumb
            ? supabase
                .from("job_plumbing")
                .select("sink_material_id, faucet_material_id")
                .eq("job_id", job.id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          needElec
            ? supabase
                .from("job_electric")
                .select("electric_tier_id")
                .eq("job_id", job.id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          needGas
            ? supabase.from("job_appliances").select("gas_type").eq("job_id", job.id)
            : Promise.resolve({ data: null, error: null }),
          needHdpe
            ? supabase
                .from("hdpe_job_inputs")
                .select("color, door_style, handle")
                .eq("job_id", job.id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);

        const missingOf = (pairs: Array<[string, unknown]>) =>
          pairs
            .filter(([, v]) => v == null || String(v).trim() === "" || String(v).trim().toLowerCase() === "none")
            .map(([k]) => k);

        const hasCountertopLine = lines.some(
          (l) => (l.section ?? "").trim().toLowerCase() === "countertop",
        );

        function selectionFor(trade: TradeKey, lastSend: SendRow | null): Selection {
          if (trade === "granite") {
            const slab = (lastSend?.material_selection ?? "").trim();
            const complete = hasCountertopLine && slab.length > 0;
            return { complete, missing: complete ? [] : ["slab / color"] };
          }
          if (trade === "plumbing") {
            const r = (plumbRes.data ?? null) as
              | { sink_material_id: string | null; faucet_material_id: string | null }
              | null;
            const missing = missingOf([
              ["sink", r?.sink_material_id ?? null],
              ["faucet", r?.faucet_material_id ?? null],
            ]);
            return { complete: missing.length === 0, missing };
          }
          if (trade === "electric") {
            const r = (elecRes.data ?? null) as { electric_tier_id: string | null } | null;
            const missing = missingOf([["tier", r?.electric_tier_id ?? null]]);
            return { complete: missing.length === 0, missing };
          }
          if (trade === "gas") {
            const rows = (gasRes.data ?? []) as Array<{ gas_type: string | null }>;
            const hasType = rows.some((a) => (a.gas_type ?? "").trim().length > 0);
            return { complete: hasType, missing: hasType ? [] : ["gas type"] };
          }
          const r = (hdpeRes.data ?? null) as
            | { color: string | null; door_style: string | null; handle: string | null }
            | null;
          const missing = missingOf([
            ["color", r?.color ?? null],
            ["door style", r?.door_style ?? null],
            ["handle", r?.handle ?? null],
          ]);
          return { complete: missing.length === 0, missing };
        }

        const orderedSends = (sendsRes.data ?? []) as SendRow[];

        const built: RowState[] = [];
        for (const trade of trades) {
          const options = vendors
            .filter((x) => x.trade === trade)
            .sort((a, b) => {
              const fa = a.is_favorite ? 0 : 1;
              const fb = b.is_favorite ? 0 : 1;
              if (fa !== fb) return fa - fb;
              return (a.name ?? "").localeCompare(b.name ?? "");
            });
          if (options.length === 0) continue;
          const optionIds = new Set(options.map((o) => o.id));
          const newestSend = orderedSends.find((s) => optionIds.has(s.vendor_id)) ?? null;
          const v =
            (newestSend ? options.find((o) => o.id === newestSend.vendor_id) : null) ??
            options.find((o) => o.is_favorite) ??
            options[0];
          const specNote =
            trade === "hdpe"
              ? ""
              : ((job[NOTE_COLUMN[trade] as keyof typeof job] as string | null) ?? "");
          const all = notesByTrade.get(trade) ?? [];
          const lastSend = lastByVendor.get(v.id) ?? null;
          const sendByVendor: Record<string, SendRow> = {};
          for (const o of options) {
            const s = lastByVendor.get(o.id);
            if (s) sendByVendor[o.id] = s;
          }
          built.push({
            trade,
            vendor: v,
            vendorOptions: options,
            sendByVendor,
            checked: false,
            specNote: specNote ?? "",
            thread: all.slice(-3),
            earlierCount: Math.max(0, all.length - 3),
            draft: "",
            lastSent: lastSend?.sent_at ?? null,
            lastSentFailed: (lastSend?.status ?? "") === "failed",
            templateDate: "",
            installDate: "",
            requestedDeliveryDate: "",
            roughInDate: newestSend?.rough_in_date ?? "",
            finalDate: newestSend?.final_date ?? "",
            materialSelection: newestSend?.material_selection ?? "",
            selection: selectionFor(trade, newestSend),
            error: null,
          });
        }


        if (cancelled) return;
        setProjectLabel(label);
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
  }, [open, estimateId, contractId, reloadKey]);

  const checkedCount = useMemo(() => rows.filter((r) => r.checked).length, [rows]);
  const draftCount = useMemo(
    () => rows.filter((r) => r.draft.trim().length > 0).length,
    [rows],
  );

  async function handleRemove() {
    if (!pendingRemove) return;
    setRemoving(true);
    try {
      const userRes = await supabase.auth.getUser();
      const userId = userRes.data.user?.id ?? null;
      const { error } = await supabase
        .from("vendor_sends")
        .update({ revoked_at: new Date().toISOString(), revoked_by: userId })
        .eq("vendor_id", pendingRemove.vendor.id)
        .eq("estimate_id", estimateId)
        .is("revoked_at", null);
      if (error) throw new Error(error.message);
      setPendingRemove(null);
      setReloadKey((k) => k + 1);
      toast.success(
        `Removed from ${pendingRemove.vendor.name ?? "vendor"}'s portal`,
      );
    } catch (e) {
      toast.error(`Could not remove: ${(e as Error).message}`);
    } finally {
      setRemoving(false);
    }
  }

  function update(idx: number, patch: Partial<RowState>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }


  async function handleConfirm() {
    if (checkedCount === 0 && draftCount === 0) return;
    setSubmitting(true);

    const userRes = await supabase.auth.getUser();
    const userId = userRes.data.user?.id ?? null;

    const results: Array<{
      idx: number;
      ok: boolean;
      message?: string;
      sendId?: string | null;
    }> = await Promise.all(
      rows.map(async (r, idx) => {
        const body = r.draft.trim();
        if (!r.checked && body.length === 0) return { idx, ok: true };
        try {
          if (body.length > 0) {
            const noteIns = await supabase.from("vendor_notes").insert({
              estimate_id: estimateId,
              trade: r.trade,
              body,
              created_by: userId,
            });
            if (noteIns.error) throw new Error(noteIns.error.message);
          }
          if (r.checked) {
            const insert: Record<string, unknown> = {
              vendor_id: r.vendor.id,
              customer_id: customerId,
              estimate_id: estimateId,
              contract_id: contractId,
              project_label: projectLabel,
              email_to: r.vendor.email,
              subject: null,
              note_snapshot: body.length > 0 ? body : null,
              template_date: r.templateDate || null,
              install_date: r.installDate || null,
              requested_delivery_date: r.requestedDeliveryDate || null,
              rough_in_date: r.roughInDate || null,
              final_date: r.finalDate || null,
              material_selection: r.materialSelection.trim() || null,
            };
            insert.status = "pending";
            const ins = await supabase
              .from("vendor_sends")
              .insert(insert)
              .select("id")
              .single();
            if (ins.error) throw new Error(ins.error.message);
            return {
              idx,
              ok: true,
              sendId: (ins.data as { id: string } | null)?.id ?? null,
            };
          }
          return { idx, ok: true };
        } catch (e) {
          return { idx, ok: false, message: (e as Error).message };
        }
      }),
    );

    const failures = results.filter((r) => !r.ok);
    if (failures.length > 0) {
      setSubmitting(false);
      setRows((prev) =>
        prev.map((row, i) => {
          const f = failures.find((x) => x.idx === i);
          return f ? { ...row, error: f.message ?? "Failed" } : row;
        }),
      );
      toast.error(`Failed for ${failures.length} vendor(s). See details below.`);
      return;
    }

    const sendIdByIdx = new Map<string, number>();
    const sendIds: string[] = [];
    for (const r of results) {
      if (r.sendId) {
        sendIds.push(r.sendId);
        sendIdByIdx.set(r.sendId, r.idx);
      }
    }

    if (sendIds.length > 0) {
      try {
        const { data, error } = await supabase.functions.invoke(
          "vendor-distribute",
          { body: { sendIds } },
        );
        if (error) throw error;
        const list = (
          Array.isArray(data)
            ? data
            : ((data as { results?: unknown } | null)?.results ?? [])
        ) as Array<{
          sendId?: string;
          id?: string;
          status?: string;
          error?: string;
        }>;
        for (const res of list) {
          const id = res.sendId ?? res.id ?? "";
          const idx = sendIdByIdx.get(id);
          const label =
            idx !== undefined
              ? `${TRADE_LABEL[rows[idx].trade]} — ${rows[idx].vendor.name ?? "Vendor"}`
              : "vendor";
          if (res.status === "sent") {
            toast.success(`Email sent to ${label}`);
          } else {
            toast.error(`${label}: ${res.error ?? res.status ?? "failed"}`, {
              duration: Infinity,
            });
          }
        }
      } catch {
        toast.error(
          "Distribution recorded, but emails could not be sent — the rows remain pending.",
          { duration: Infinity },
        );
        setSubmitting(false);
        onOpenChange(false);
        return;
      }
    }

    setSubmitting(false);
    if (checkedCount === 0) toast.success("Updates saved");
    onOpenChange(false);
  }

  const confirmLabel =
    checkedCount > 0
      ? `Send to ${checkedCount} vendor${checkedCount === 1 ? "" : "s"}`
      : "Save updates";
  const confirmDisabled = submitting || (checkedCount === 0 && draftCount === 0);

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
          <ul className="space-y-3">
            {rows.map((r, idx) => {
              const isOpen = expanded[r.trade] === true;
              const activeSend = r.sendByVendor[r.vendor.id] ?? null;
              return (
              <li
                key={r.trade}
                className="rounded-md border border-border bg-card p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Checkbox
                    id={`vendor-${r.vendor.id}`}
                    checked={r.checked}
                    onCheckedChange={(v) => update(idx, { checked: v === true })}
                    disabled={submitting}
                  />
                  <label
                    htmlFor={`vendor-${r.vendor.id}`}
                    className="cursor-pointer text-sm font-semibold text-foreground"
                  >
                    {TRADE_LABEL[r.trade]}
                  </label>
                  <select
                    value={r.vendor.id}
                    disabled={submitting}
                    onChange={(e) => {
                      const next = r.vendorOptions.find((o) => o.id === e.target.value);
                      if (!next) return;
                      const send = r.sendByVendor[next.id] ?? null;
                      update(idx, {
                        vendor: next,
                        lastSent: send?.sent_at ?? null,
                        lastSentFailed: (send?.status ?? "") === "failed",
                      });
                    }}
                    className="max-w-[12rem] rounded-[4px] border border-border bg-background px-2 py-1 text-sm text-foreground"
                  >
                    {r.vendorOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name ?? "Vendor"}
                      </option>
                    ))}
                  </select>
                  {activeSend ? (
                    <span className="inline-flex items-center rounded-full border border-primary bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Sent · {fmtDate(activeSend.sent_at)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      Not sent yet
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={isOpen ? "Collapse" : "Expand"}
                    onClick={() =>
                      setExpanded((prev) => ({ ...prev, [r.trade]: !isOpen }))
                    }
                    className="ml-auto rounded-[4px] p-1 text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </div>

                <VendorPhotoStrip
                  files={shareFiles}
                  sharedIds={new Set(sharesByTrade[r.trade] ?? [])}
                  disabled={submitting}
                  onToggle={(file, next) => void toggleShare(r.trade, file, next)}
                />

                {isOpen && (
                  <div className="space-y-3 border-t border-border pt-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-xs text-muted-foreground">
                    {r.vendor.email ?? "no email"}
                  </span>
                  {r.selection && (
                    <span
                      className={
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide " +
                        (r.selection.complete
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900")
                      }
                    >
                      {r.selection.complete
                        ? "Selections complete"
                        : `Pending: ${r.selection.missing.join(", ")}`}
                    </span>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">
                  Last sent: {fmtDate(r.lastSent)}
                  {r.lastSentFailed && (
                    <span className="text-destructive"> · email failed</span>
                  )}{" "}
                  · Last update:{" "}
                  {r.thread.length > 0
                    ? fmtStamp(r.thread[r.thread.length - 1].created_at) || "—"
                    : "—"}
                </p>

                {r.trade !== "hdpe" && r.specNote.trim().length > 0 && (
                  <div className="rounded-[4px] bg-muted/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      From estimate
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm font-normal not-italic text-muted-foreground">
                      {r.specNote}
                    </p>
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
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Slab / color
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Alaska White — leathered"
                        className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                        value={r.materialSelection}
                        onChange={(e) =>
                          update(idx, { materialSelection: e.target.value })
                        }
                        disabled={submitting}
                      />
                    </div>
                  </div>
                )}

                {(r.trade === "electric" ||
                  r.trade === "plumbing" ||
                  r.trade === "gas") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Rough-in date
                      </label>
                      <input
                        type="date"
                        className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                        value={r.roughInDate}
                        onChange={(e) => update(idx, { roughInDate: e.target.value })}
                        disabled={submitting}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Final date
                      </label>
                      <input
                        type="date"
                        className="mt-1 w-full rounded-[4px] border border-border bg-white px-2 py-1.5 text-sm"
                        value={r.finalDate}
                        onChange={(e) => update(idx, { finalDate: e.target.value })}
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

                {(r.thread.length > 0 || r.earlierCount > 0) && (
                  <div className="space-y-4">
                    {r.earlierCount > 0 && (
                      <p className="text-xs text-muted-foreground">
                        +{r.earlierCount} earlier
                      </p>
                    )}
                    {r.thread.map((n) => (
                      <div key={n.id} className="border-l-2 border-teal pl-3">
                        <p className="text-[11px] uppercase tracking-wide">
                          <span className="font-semibold text-foreground">
                            {fmtStamp(n.created_at)}
                          </span>
                          <span className="text-muted-foreground"> · Valor</span>
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-foreground">
                          {n.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Add an update…
                  </label>
                  <Textarea
                    rows={3}
                    value={r.draft}
                    placeholder="Add an update…"
                    onChange={(e) => update(idx, { draft: e.target.value })}
                    disabled={submitting}
                  />
                </div>

                {activeSend && (
                  <button
                    type="button"
                    disabled={submitting || removing}
                    onClick={() => setPendingRemove(r)}
                    className="text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-destructive disabled:opacity-50"
                  >
                    Remove from this vendor's portal…
                  </button>
                )}
                  </div>
                )}

                {r.error && <p className="text-xs text-destructive">{r.error}</p>}
              </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          Updates post to the vendor portal. Sending emails the selected
          vendors their update and portal link.
        </p>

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
            disabled={confirmDisabled}
          >
            {submitting ? "Saving…" : confirmLabel}
          </button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(o) => {
          if (!o && !removing) setPendingRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove from this vendor's portal?</AlertDialogTitle>
            <AlertDialogDescription>
              This hides {projectLabel} from {pendingRemove?.vendor.name ?? "this vendor"}'s
              portal and withdraws its communicated dates and facts from their view. Emails
              already sent cannot be recalled, and their portal link stays active for any
              other jobs. Sending again later re-lists the job.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(ev) => {
                ev.preventDefault();
                void handleRemove();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {removing ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>

  );
}
