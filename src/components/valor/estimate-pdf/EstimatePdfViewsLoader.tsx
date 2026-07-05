import { Component, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Download } from "lucide-react";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import type { Props, ViewKey } from "./EstimatePdfViews";
import type { PdfCustomer, PdfLine } from "./InternalDocument";
import type { AppliancesById, VendorKey } from "./vendorFilters";

export type LoaderProps = {
  view: ViewKey;
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNotes: Record<VendorKey, string | null>;
};

function Placeholder({ label }: { label: string }) {
  return (
    <button type="button" disabled className={actionButtonClasses("primary")} aria-label={label}>
      <Download className="h-4 w-4" />
      {label}
    </button>
  );
}

class PdfErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void; fallbackKey: number },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[EstimatePdfDownload] failed:", error);
  }
  componentDidUpdate(prev: { fallbackKey: number }) {
    if (prev.fallbackKey !== this.props.fallbackKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <button
          type="button"
          className={actionButtonClasses("primary")}
          onClick={() => {
            this.setState({ hasError: false });
            this.props.onReset();
          }}
        >
          <Download className="h-4 w-4" />
          Couldn't generate — try again
        </button>
      );
    }
    return this.props.children;
  }
}

export function EstimatePdfDownloadLoader(props: LoaderProps) {
  const [mounted, setMounted] = useState(false);
  const [Comp, setComp] = useState<ComponentType<Props> | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    import("./EstimatePdfViews")
      .then((m) => {
        if (!cancelled) setComp(() => m.EstimatePdfDownload);
      })
      .catch((err) => {
        console.error("[EstimatePdfDownload] import failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [mounted, retryKey]);

  if (!mounted || !Comp) return <Placeholder label="Download" />;

  return (
    <PdfErrorBoundary fallbackKey={retryKey} onReset={() => setRetryKey((k) => k + 1)}>
      <Comp {...props} />
    </PdfErrorBoundary>
  );
}
