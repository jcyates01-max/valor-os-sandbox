import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const SHARE_TRADES = [
  { key: "granite", label: "Granite" },
  { key: "hdpe", label: "HDPE" },
  { key: "plumbing", label: "Plumbing" },
  { key: "electric", label: "Electric" },
  { key: "gas", label: "Gas" },
] as const;

export type ShareTradeKey = (typeof SHARE_TRADES)[number]["key"];

export async function fetchFileShares(
  fileIds: string[],
): Promise<Record<string, string[]>> {
  if (fileIds.length === 0) return {};
  const { data, error } = await supabase
    .from("vendor_file_shares")
    .select("customer_file_id, trade")
    .in("customer_file_id", fileIds);
  if (error) throw new Error(error.message);
  const map: Record<string, string[]> = {};
  for (const r of (data ?? []) as Array<{
    customer_file_id: string;
    trade: string | null;
  }>) {
    (map[r.customer_file_id] ??= []).push((r.trade ?? "").toLowerCase());
  }
  return map;
}

export function TradeShareChips({
  fileId,
  trades,
  onChange,
}: {
  fileId: string;
  trades: string[];
  onChange: (fileId: string, next: string[]) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(trade: ShareTradeKey) {
    const on = trades.includes(trade);
    const prev = trades;
    const next = on ? trades.filter((t) => t !== trade) : [...trades, trade];
    onChange(fileId, next);
    setBusy(trade);
    try {
      if (on) {
        const { error } = await supabase
          .from("vendor_file_shares")
          .delete()
          .eq("customer_file_id", fileId)
          .eq("trade", trade);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase
          .from("vendor_file_shares")
          .insert({ customer_file_id: fileId, trade });
        if (error) throw new Error(error.message);
      }
    } catch (e) {
      onChange(fileId, prev);
      toast.error(`Could not update sharing: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-1">
      {SHARE_TRADES.map((t) => {
        const on = trades.includes(t.key);
        return (
          <button
            key={t.key}
            type="button"
            aria-pressed={on}
            disabled={busy === t.key}
            onClick={() => void toggle(t.key)}
            className={
              "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors disabled:opacity-50 " +
              (on
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:text-foreground")
            }
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
