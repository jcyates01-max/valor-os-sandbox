import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  computeContractFees,
  seedFiftyFifty,
  validateDraws,
  type DrawRow as MathDrawRow,
} from "@/lib/contract";
import { evaluateFormula } from "@/lib/formula";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import type { ContractType } from "@/components/valor/ContractPanel";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inputCls =
  "w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-2 py-1.5 text-[13px] text-[#111] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent,#111)]";

// ---------- Fee Lines ---------------------------------------------------------

export function FeeLines({
  contractType,
  costAmount,
  grandTotal,
  overheadPct,
  managementHourlyRate,
}: {
  contractType: ContractType;
  costAmount: number | null;
  grandTotal: number | null;
  overheadPct: number | null;
  managementHourlyRate: number | null;
}) {
  if (contractType === "lump_sum") return null;

  const canCompute =
    costAmount != null &&
    Number(costAmount) > 0 &&
    grandTotal != null &&
    overheadPct != null;

  if (!canCompute) {
    return (
      <div className="rounded-[4px] border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
        Fee lines unavailable — cost missing
      </div>
    );
  }

  let fees;
  try {
    fees = computeContractFees({
      costAmount: Number(costAmount),
      grandTotal: Number(grandTotal),
      overheadPct: Number(overheadPct),
    });
  } catch (e) {
    return (
      <div className="rounded-[4px] border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
        Fee lines unavailable — {(e as { message?: string }).message ?? "invalid inputs"}
      </div>
    );
  }

  const isCPM = contractType === "cost_plus_management";
  const profitLabel = isCPM ? "Profit Fee" : "Profit & Management Fee";

  return (
    <div className="rounded-[6px] border border-[var(--brand-border)] bg-white overflow-hidden">
      <table className="w-full text-[13px]">
        <tbody>
          <tr className="border-b border-[var(--brand-border)]">
            <td className="px-4 py-2.5 text-[#111]">Overhead Fee</td>
            <td className="px-4 py-2.5 text-right tabular-nums text-[var(--brand-muted)]">
              {overheadPct}%
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#111]">
              {usd.format(fees.overheadAmount)}
            </td>
          </tr>
          <tr className={isCPM ? "border-b border-[var(--brand-border)]" : ""}>
            <td className="px-4 py-2.5 text-[#111]">
              {profitLabel}
              {fees.profitIsNegative && (
                <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                  below cost
                </span>
              )}
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums text-[var(--brand-muted)]">
              {fees.profitPct}%
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#111]">
              {usd.format(fees.profitAmount)}
            </td>
          </tr>
          {isCPM && (
            <tr>
              <td className="px-4 py-2.5 text-[#111]">Management Fee</td>
              <td className="px-4 py-2.5" />
              <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">
                {managementHourlyRate != null
                  ? `${usd.format(Number(managementHourlyRate))}/hr, billed as incurred`
                  : "—"}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Draw Schedule -----------------------------------------------------

type DrawRow = {
  id: string;
  label: string;
  amount: number | null;
  sort_order: number;
};

function ValidationBar({
  rows,
  grandTotal,
}: {
  rows: DrawRow[];
  grandTotal: number | null;
}) {
  const gt = grandTotal ?? 0;
  const mathRows: MathDrawRow[] = rows.map((r) => ({ label: r.label, amount: r.amount }));
  const v = validateDraws(mathRows, gt);
  const balancedCls = v.isBalanced
    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
    : "border-amber-300 bg-amber-50 text-amber-900";
  return (
    <div className={`rounded-[4px] border px-3 py-2 text-[13px] ${balancedCls}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>
          <span className="font-semibold">Draws sum:</span> {usd.format(v.drawSum)}
        </span>
        {v.isBalanced ? (
          <span className="font-semibold">Balanced</span>
        ) : (
          <span>
            Draws differ from contract total by {usd.format(Math.abs(v.difference))}
            {v.difference > 0 ? " (under)" : " (over)"}
          </span>
        )}
        {v.emptyAmountCount > 0 && (
          <span>
            · {v.emptyAmountCount} row(s) missing an amount
          </span>
        )}
      </div>
    </div>
  );
}

export function DrawSchedule({
  contractId,
  grandTotal,
  editable,
}: {
  contractId: string;
  grandTotal: number | null;
  editable: boolean;
}) {
  const [rows, setRows] = useState<DrawRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    const res = await supabase
      .from("contract_draws")
      .select("id, label, amount, sort_order")
      .eq("contract_id", contractId)
      .order("sort_order", { ascending: true });
    if (res.error) {
      setError(res.error.message);
    } else {
      const data = (res.data ?? []) as Array<{
        id: string;
        label: string | null;
        amount: number | null;
        sort_order: number | null;
      }>;
      setRows(
        data.map((r, i) => ({
          id: r.id,
          label: r.label ?? "",
          amount: r.amount == null ? null : Number(r.amount),
          sort_order: r.sort_order ?? i,
        })),
      );
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId]);

  async function addRow() {
    if (busy) return;
    setBusy(true);
    const nextOrder = rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.sort_order)) + 1;
    const ins = await supabase
      .from("contract_draws")
      .insert({ contract_id: contractId, label: "", amount: null, sort_order: nextOrder })
      .select("id, label, amount, sort_order")
      .single();
    setBusy(false);
    if (ins.error) {
      setError(ins.error.message);
      return;
    }
    const r = ins.data as { id: string; label: string | null; amount: number | null; sort_order: number | null };
    setRows((cur) => [
      ...cur,
      {
        id: r.id,
        label: r.label ?? "",
        amount: r.amount == null ? null : Number(r.amount),
        sort_order: r.sort_order ?? nextOrder,
      },
    ]);
  }

  async function deleteRow(id: string) {
    if (busy) return;
    setBusy(true);
    const del = await supabase.from("contract_draws").delete().eq("id", id);
    setBusy(false);
    if (del.error) {
      setError(del.error.message);
      return;
    }
    setRows((cur) => cur.filter((r) => r.id !== id));
  }

  async function persistLabel(id: string, label: string) {
    const upd = await supabase.from("contract_draws").update({ label }).eq("id", id);
    if (upd.error) setError(upd.error.message);
  }

  async function persistAmount(id: string, amount: number | null) {
    const upd = await supabase.from("contract_draws").update({ amount }).eq("id", id);
    if (upd.error) setError(upd.error.message);
  }

  async function move(id: string, dir: -1 | 1) {
    const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order);
    const idx = sorted.findIndex((r) => r.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const a = sorted[idx];
    const b = sorted[swapIdx];
    // Optimistic swap.
    setRows((cur) =>
      cur.map((r) => {
        if (r.id === a.id) return { ...r, sort_order: b.sort_order };
        if (r.id === b.id) return { ...r, sort_order: a.sort_order };
        return r;
      }),
    );
    const u1 = await supabase
      .from("contract_draws")
      .update({ sort_order: b.sort_order })
      .eq("id", a.id);
    const u2 = await supabase
      .from("contract_draws")
      .update({ sort_order: a.sort_order })
      .eq("id", b.id);
    if (u1.error || u2.error) {
      setError((u1.error ?? u2.error)?.message ?? "reorder failed");
      await load();
    }
  }

  async function seed(replace: boolean) {
    if (busy) return;
    if (replace) {
      const ok = window.confirm("Replaces all current rows. Continue?");
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      if (replace && rows.length > 0) {
        const del = await supabase.from("contract_draws").delete().eq("contract_id", contractId);
        if (del.error) throw new Error(del.error.message);
      }
      const seeded = seedFiftyFifty(grandTotal ?? 0);
      const payload = seeded.map((s, i) => ({
        contract_id: contractId,
        label: s.label,
        amount: s.amount,
        sort_order: i,
      }));
      const ins = await supabase.from("contract_draws").insert(payload);
      if (ins.error) throw new Error(ins.error.message);
      await load();
    } catch (e) {
      setError((e as { message?: string }).message ?? "Seed failed.");
    } finally {
      setBusy(false);
    }
  }

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => a.sort_order - b.sort_order),
    [rows],
  );

  const gt = grandTotal == null ? 0 : Number(grandTotal);

  if (loading) return <p className="text-[13px] text-muted-foreground">Loading draws…</p>;

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
          {error}
        </p>
      )}
      {sortedRows.length === 0 ? (
        <p className="text-[13px] text-[var(--brand-muted)]">No draws yet.</p>
      ) : (
        <div className="overflow-hidden rounded-[6px] border border-[var(--brand-border)] bg-white">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-black text-white">
                <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2">Label</th>
                <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[140px]">Amount</th>
                <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[90px]">% of total</th>
                {editable && <th className="px-3 py-2 w-[140px]" />}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((r, i) => {
                const pct =
                  r.amount != null && gt > 0
                    ? `${((Number(r.amount) / gt) * 100).toFixed(1)}%`
                    : "—";
                return (
                  <tr key={r.id} className="border-t border-[var(--brand-border)]">
                    <td className="px-3 py-2">
                      {editable ? (
                        <DrawLabelInput
                          value={r.label}
                          onCommit={(v) => {
                            setRows((cur) => cur.map((x) => (x.id === r.id ? { ...x, label: v } : x)));
                            void persistLabel(r.id, v);
                          }}
                        />
                      ) : (
                        <span className="text-[#111]">{r.label || "—"}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {editable ? (
                        <DrawAmountInput
                          value={r.amount}
                          onCommit={(v) => {
                            setRows((cur) => cur.map((x) => (x.id === r.id ? { ...x, amount: v } : x)));
                            void persistAmount(r.id, v);
                          }}
                        />
                      ) : (
                        <span className="tabular-nums text-[#111] font-semibold">
                          {r.amount == null ? "—" : usd.format(Number(r.amount))}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--brand-muted)]">
                      {editable ? (
                        <DrawPctInput
                          amount={r.amount}
                          grandTotal={gt}
                          onCommit={(newAmount) => {
                            setRows((cur) => cur.map((x) => (x.id === r.id ? { ...x, amount: newAmount } : x)));
                            void persistAmount(r.id, newAmount);
                          }}
                        />
                      ) : (
                        pct
                      )}
                    </td>
                    {editable && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            title="Move up"
                            disabled={i === 0 || busy}
                            onClick={() => void move(r.id, -1)}
                            className="rounded border border-[var(--brand-border)] p-1 disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Move down"
                            disabled={i === sortedRows.length - 1 || busy}
                            onClick={() => void move(r.id, 1)}
                            className="rounded border border-[var(--brand-border)] p-1 disabled:opacity-40"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            disabled={busy}
                            onClick={() => void deleteRow(r.id)}
                            className="rounded border border-[var(--brand-border)] p-1 text-red-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ValidationBar rows={sortedRows} grandTotal={grandTotal} />

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void addRow()}
            className={actionButtonClasses("secondary")}
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            Add row
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void seed(sortedRows.length > 0)}
            className={actionButtonClasses("secondary")}
          >
            {sortedRows.length > 0 ? "Re-seed 50/50" : "Seed 50/50 default"}
          </button>
        </div>
      )}
    </div>
  );
}

function DrawLabelInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      type="text"
      className={inputCls}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        if (v !== value) onCommit(v);
      }}
    />
  );
}

function DrawAmountInput({
  value,
  onCommit,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
}) {
  const [v, setV] = useState<string>(value == null ? "" : String(value));
  useEffect(() => setV(value == null ? "" : String(value)), [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`${inputCls} text-right tabular-nums`}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        const result = evaluateFormula(v);
        if (!result.ok) {
          setV(value == null ? "" : String(value));
          return;
        }
        const raw = result.value;
        const parsed =
          raw == null ? null : Math.round(Number(raw) * 100) / 100;
        const cur = value == null ? null : Number(value);
        if (parsed === cur) {
          setV(parsed == null ? "" : String(parsed));
          return;
        }
        setV(parsed == null ? "" : String(parsed));
        onCommit(parsed);
      }}
    />
  );
}

function DrawPctInput({
  amount,
  grandTotal,
  onCommit,
}: {
  amount: number | null;
  grandTotal: number;
  onCommit: (newAmount: number | null) => void;
}) {
  const disabled = !(grandTotal > 0);
  const derived =
    amount != null && grandTotal > 0
      ? ((Number(amount) / grandTotal) * 100).toFixed(2)
      : "";
  const [v, setV] = useState<string>(derived);
  useEffect(() => setV(derived), [derived]);
  if (disabled) {
    return (
      <span title="No contract total yet" className="text-[var(--brand-muted)]">
        —
      </span>
    );
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`${inputCls} text-right tabular-nums`}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        if (v.trim() === "") {
          if (amount != null) onCommit(null);
          return;
        }
        const result = evaluateFormula(v);
        if (!result.ok) {
          setV(derived);
          return;
        }
        const pct = result.value;
        if (pct == null) {
          if (amount != null) onCommit(null);
          return;
        }
        const newAmount = Math.round((Number(pct) / 100) * grandTotal * 100) / 100;
        const cur = amount == null ? null : Number(amount);
        if (newAmount === cur) {
          setV(derived);
          return;
        }
        onCommit(newAmount);
      }}
    />
  );
}
