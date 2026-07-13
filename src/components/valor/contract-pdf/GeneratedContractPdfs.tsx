import { useEffect, useState } from "react";
import { FileText, Trash2, Download, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  deleteCustomerFile,
  getCustomerFileUrl,
} from "@/lib/customerFiles";

export type GeneratedPdfRow = {
  id: string;
  file_name: string | null;
  storage_path: string;
  created_at: string;
};

export function GeneratedContractPdfs({
  contractId,
  refreshKey,
  onPreview,
}: {
  contractId: string;
  refreshKey: number;
  onPreview: (row: GeneratedPdfRow) => void;
}) {
  const [rows, setRows] = useState<GeneratedPdfRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await supabase
      .from("customer_files")
      .select("id, file_name, storage_path, created_at")
      .eq("contract_id", contractId)
      .eq("file_type", "contract")
      .order("created_at", { ascending: false });
    if (res.error) {
      setError(res.error.message);
      setRows([]);
    } else {
      setError(null);
      setRows((res.data ?? []) as GeneratedPdfRow[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId, refreshKey]);

  async function handleDownload(row: GeneratedPdfRow) {
    try {
      const url = await getCustomerFileUrl(row.storage_path);
      const a = document.createElement("a");
      a.href = url;
      a.download = row.file_name ?? "contract.pdf";
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      setError((e as { message?: string }).message ?? "Download failed");
    }
  }

  async function handleDelete(row: GeneratedPdfRow) {
    if (!confirm(`Delete ${row.file_name ?? "this PDF"}?`)) return;
    try {
      await deleteCustomerFile({ id: row.id, storagePath: row.storage_path });
      await load();
    } catch (e) {
      setError((e as { message?: string }).message ?? "Delete failed");
    }
  }

  if (loading) {
    return (
      <p className="text-[12px] text-[var(--brand-muted)]">Loading…</p>
    );
  }
  if (rows.length === 0) {
    return (
      <p className="text-[12px] text-[var(--brand-muted)]">
        No generated PDFs yet.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {error && (
        <div className="rounded-[4px] border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-900">
          {error}
        </div>
      )}
      <ul className="divide-y divide-border rounded-md border border-border bg-card">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex items-center gap-3 px-4 py-2.5 text-left"
          >
            <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
            <button
              type="button"
              onClick={() => onPreview(r)}
              className="flex-1 truncate text-[13px] text-[#111] hover:underline text-left"
            >
              {r.file_name ?? r.storage_path.split("/").pop()}
            </button>
            <span className="text-[11px] text-[var(--brand-muted)] shrink-0">
              {new Date(r.created_at).toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => onPreview(r)}
              className="rounded p-1 text-muted-foreground hover:bg-muted"
              aria-label="Preview"
            >
              <Eye className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDownload(r)}
              className="rounded p-1 text-muted-foreground hover:bg-muted"
              aria-label="Download"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(r)}
              className="rounded p-1 text-red-600 hover:bg-red-50"
              aria-label="Delete"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
