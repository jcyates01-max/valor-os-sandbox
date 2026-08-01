import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Download, File, Trash2, Upload, X } from "lucide-react";
import {
  deleteCustomerFile,
  getCustomerFileUrl,
  listCustomerFiles,
  uploadCustomerFile,
  type CustomerFileType,
} from "@/lib/customerFiles";
import { ActionButton, actionButtonClasses } from "./ActionButton";
import { TradeShareChips, fetchFileShares } from "./TradeShareChips";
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

export const ESTIMATES_TAB = "__estimates__" as const;
export const CONTRACTS_TAB = "__contracts__" as const;
export type TabKey = CustomerFileType | typeof ESTIMATES_TAB | typeof CONTRACTS_TAB;
type Tab = { key: TabKey; label: string };

const TABS: Tab[] = [
  { key: "site_picture", label: "Site Pictures" },
  { key: "frameplan", label: "Frameplan" },
  { key: ESTIMATES_TAB, label: "Estimates" },
  { key: "render", label: "Renders" },
  { key: CONTRACTS_TAB, label: "Contracts" },
  { key: "final_esign", label: "Final E-Sign" },
];

type UploadTabKey = "site_picture" | "frameplan" | "render" | "final_esign";

const TAB_ACCEPT_CONFIG: Record<UploadTabKey, string[]> = {
  site_picture: [".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".heif"],
  frameplan: [".pln", ".pdf"],
  render: [".png", ".jpg", ".jpeg", ".webp", ".skb"],
  final_esign: [".pdf"],
};

type FileRow = {
  id: string;
  file_name: string | null;
  storage_path: string;
  file_type: string;
  created_at: string | null;
};

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function getIsImage(file: FileRow): boolean {
  const ext = file.file_name ? getExtension(file.file_name) : "";
  return IMAGE_EXTENSIONS.includes(ext);
}

function FileThumbnail({ file, onClick }: { file: FileRow; onClick?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);

  const isImage = getIsImage(file);

  useEffect(() => {
    if (!isImage) return;
    let cancelled = false;
    getCustomerFileUrl(file.storage_path)
      .then((u) => {
        if (!cancelled) setUrl(u);
      })
      .catch(() => {
        if (!cancelled) setBroken(true);
      });
    return () => {
      cancelled = true;
    };
  }, [file.storage_path, isImage]);

  const thumb = (() => {
    if (!isImage || broken) {
      return <File className="h-8 w-8 text-muted-foreground" />;
    }
    if (!url) {
      return <div className="h-8 w-8 rounded bg-muted" />;
    }
    return (
      <img
        src={url}
        alt={file.file_name ?? "File"}
        className="h-8 w-8 rounded object-cover"
        onError={() => setBroken(true)}
      />
    );
  })();

  if (onClick && isImage) {
    return (
      <button type="button" onClick={onClick} className="cursor-pointer">
        {thumb}
      </button>
    );
  }
  return thumb;
}

export function CustomerFiles({
  customerId,
  estimatesSlot,
  estimatesAction,
  contractsSlot,
  contractsAction,
  activeTab,
  onActiveChange,
  hideTabs,
  hideHeader,
  onUploaded,
}: {
  customerId: string;
  estimatesSlot?: ReactNode;
  estimatesAction?: ReactNode;
  contractsSlot?: ReactNode;
  contractsAction?: ReactNode;
  activeTab?: TabKey;
  onActiveChange?: (k: TabKey) => void;
  hideTabs?: boolean;
  hideHeader?: boolean;
  onUploaded?: (fileType: CustomerFileType) => void;
}) {
  const [internalActive, setInternalActive] = useState<TabKey>("site_picture");
  const active = activeTab ?? internalActive;
  const setActive = (k: TabKey) => {
    if (onActiveChange) onActiveChange(k);
    else setInternalActive(k);
  };
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<FileRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileRow | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isEstimates = active === ESTIMATES_TAB;
  const isContracts = active === CONTRACTS_TAB;
  const isVirtualTab = isEstimates || isContracts;

  const refresh = useCallback(async () => {
    if (isVirtualTab) return;
    setFiles(null);
    setError(null);
    try {
      const rows = await listCustomerFiles(customerId, active as CustomerFileType);
      setFiles(rows as FileRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setFiles([]);
    }
  }, [customerId, active, isVirtualTab]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const showShareChips = active === "site_picture" || active === "render";
  const [shares, setShares] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!showShareChips || !files || files.length === 0) {
      setShares({});
      return;
    }
    let cancelled = false;
    fetchFileShares(files.map((f) => f.id))
      .then((m) => {
        if (!cancelled) setShares(m);
      })
      .catch(() => {
        if (!cancelled) setShares({});
      });
    return () => {
      cancelled = true;
    };
  }, [showShareChips, files]);


  useEffect(() => {
    setWarning(null);
  }, [active]);

  useEffect(() => {
    if (!previewFile) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    getCustomerFileUrl(previewFile.storage_path)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewFile]);

  useEffect(() => {
    if (!previewFile) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPreviewFile(null);
        setPreviewUrl(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewFile]);

  async function handleFileChosen(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file || isVirtualTab) return;
    const ext = getExtension(file.name);
    const expected = TAB_ACCEPT_CONFIG[active as UploadTabKey];
    if (expected && !expected.includes(ext)) {
      const label = TABS.find((t) => t.key === active)?.label ?? "this type of";
      setWarning(`This doesn't look like a ${label} file — uploading anyway.`);
    } else {
      setWarning(null);
    }
    setUploading(true);
    setError(null);
    try {
      await uploadCustomerFile({ customerId, fileType: active as CustomerFileType, file });
      setWarning(null);
      await refresh();
      onUploaded?.(active as CustomerFileType);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(f: FileRow) {
    try {
      const url = await getCustomerFileUrl(f.storage_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteCustomerFile({
        id: pendingDelete.id,
        storagePath: pendingDelete.storage_path,
      });
      setPendingDelete(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="mt-6 space-y-4 rounded-md border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          {isEstimates
            ? "Estimates"
            : isContracts
              ? "Contracts"
              : hideTabs
                ? (TABS.find((t) => t.key === active)?.label ?? "Customer Files")
                : "Customer Files"}
        </h2>
        {isEstimates ? (
          estimatesAction ?? null
        ) : isContracts ? (
          contractsAction ?? null
        ) : (
          <div>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              accept={
                TAB_ACCEPT_CONFIG[active as UploadTabKey].join(",")
              }
              onChange={handleFileChosen}
            />
            <ActionButton
              type="button"
              variant="primary"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              {uploading ? "Uploading…" : "Upload"}
            </ActionButton>
          </div>
        )}
      </div>

      {!hideTabs && (
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => {
            const selected = t.key === active;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActive(t.key)}
                className={actionButtonClasses(selected ? "primary" : "secondary")}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}


      {warning && !isVirtualTab && (
        <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
          {warning}
        </p>
      )}

      {error && !isVirtualTab && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {isEstimates ? (
        estimatesSlot ?? null
      ) : isContracts ? (
        contractsSlot ?? null
      ) : files === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : files.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No files yet.
        </p>
      ) : (
        <>
          {showShareChips && (
            <p className="text-xs text-muted-foreground">
              Shared files appear on that trade's vendor portal for this
              customer's distributed jobs.
            </p>
          )}
          <ul className="divide-y divide-border">
            {files.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 py-2">
                <div className="flex items-center gap-3">
                  <FileThumbnail
                    file={f}
                    onClick={getIsImage(f) ? () => setPreviewFile(f) : undefined}
                  />
                  <span className="flex-1 truncate text-sm text-foreground">
                    {f.file_name ?? f.storage_path.split("/").pop()}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Download ${f.file_name ?? "file"}`}
                      onClick={() => void handleDownload(f)}
                      className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${f.file_name ?? "file"}`}
                      onClick={() => setPendingDelete(f)}
                      className="rounded p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {showShareChips && (
                  <div className="pl-[3.25rem]">
                    <TradeShareChips
                      fileId={f.id}
                      trades={shares[f.id] ?? []}
                      onChange={(id, next) =>
                        setShares((prev) => ({ ...prev, [id]: next }))
                      }
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}


      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewFile(null);
              setPreviewUrl(null);
            }
          }}
        >
          <button
            type="button"
            onClick={() => {
              setPreviewFile(null);
              setPreviewUrl(null);
            }}
            className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
          >
            <X className="h-5 w-5" />
          </button>
          {previewLoading || !previewUrl ? (
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/30 border-t-white" />
          ) : (
            <img
              src={previewUrl}
              alt={previewFile.file_name ?? "Preview"}
              className="max-h-full max-w-full rounded object-contain"
            />
          )}
        </div>
      )}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete "{pendingDelete?.file_name ?? "file"}"?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the file and can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(ev) => {
                ev.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
