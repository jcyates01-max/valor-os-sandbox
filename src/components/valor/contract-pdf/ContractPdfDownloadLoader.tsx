import { useEffect, useState, type ComponentType } from "react";
import { FileDown } from "lucide-react";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import type { ContractGenerateInputs } from "./ContractPdfDownload";

export type LoaderProps = ContractGenerateInputs & {
  onGenerated?: () => void;
};

export function ContractPdfDownloadLoader(props: LoaderProps) {
  const [mounted, setMounted] = useState(false);
  const [Comp, setComp] =
    useState<ComponentType<LoaderProps> | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    import("./ContractPdfDownload")
      .then((m) => {
        if (!cancelled) setComp(() => m.ContractPdfDownload);
      })
      .catch((err) => {
        console.error("[ContractPdfDownload] import failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  if (!mounted || !Comp) {
    return (
      <button
        type="button"
        disabled
        className={actionButtonClasses("primary")}
      >
        <FileDown className="h-4 w-4" />
        Generate PDF
      </button>
    );
  }

  return <Comp {...props} />;
}
