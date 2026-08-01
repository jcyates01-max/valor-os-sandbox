import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { getCustomerFileUrl } from "@/lib/customerFiles";

export type ShareableFile = {
  id: string;
  file_name: string | null;
  storage_path: string;
  file_type: string;
};

function Thumb({
  file,
  shared,
  disabled,
  onToggle,
}: {
  file: ShareableFile;
  shared: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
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
  }, [file.storage_path]);

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={file.file_name ?? "File"}
      aria-pressed={shared}
      className={
        "relative h-16 w-16 shrink-0 overflow-hidden rounded-[4px] border transition-colors " +
        (shared ? "border-primary ring-2 ring-primary/40" : "border-border opacity-70")
      }
    >
      {url && !broken ? (
        <img
          src={url}
          alt={file.file_name ?? "File"}
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-muted text-[9px] text-muted-foreground">
          {file.file_name ?? "file"}
        </span>
      )}
      {shared && (
        <span className="absolute right-0.5 top-0.5 rounded-full bg-primary p-0.5 text-primary-foreground">
          <Check className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}

export function VendorPhotoStrip({
  files,
  sharedIds,
  disabled,
  onToggle,
}: {
  files: ShareableFile[];
  sharedIds: Set<string>;
  disabled?: boolean;
  onToggle: (file: ShareableFile, next: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Photos &amp; renders
        </p>
        {files.length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Shared: {files.filter((f) => sharedIds.has(f.id)).length} of {files.length}
          </p>
        )}
      </div>
      {files.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No site photos or renders uploaded yet.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {files.map((f) => (
            <Thumb
              key={f.id}
              file={f}
              shared={sharedIds.has(f.id)}
              disabled={disabled}
              onToggle={() => onToggle(f, !sharedIds.has(f.id))}
            />
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        Shared items appear on this trade&apos;s portal immediately — sharing is
        separate from sending.
      </p>
    </div>
  );
}
