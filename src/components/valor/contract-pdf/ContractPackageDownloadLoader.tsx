import { useEffect, useState, type ComponentType } from "react";
import { Package } from "lucide-react";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import type { ContractPackageInputs } from "./ContractPackageDownload";

export function ContractPackageDownloadLoader(props: ContractPackageInputs) {
  const [mounted, setMounted] = useState(false);
  const [Comp, setComp] =
    useState<ComponentType<ContractPackageInputs> | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    import("./ContractPackageDownload")
      .then((m) => {
        if (!cancelled) setComp(() => m.ContractPackageDownload);
      })
      .catch((err) => {
        console.error("[ContractPackageDownload] import failed:", err);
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
        className={actionButtonClasses("secondary")}
      >
        <Package className="h-4 w-4" />
        Download Package (.zip)
      </button>
    );
  }

  return <Comp {...props} />;
}
