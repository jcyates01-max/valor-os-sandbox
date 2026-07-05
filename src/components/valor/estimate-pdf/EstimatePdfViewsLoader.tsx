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
    <button
      type="button"
      disabled
      className={actionButtonClasses("primary")}
      aria-label={label}
    >
      <Download className="h-4 w-4" />
      {label}
    </button>
  );
}

function Unavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className={actionButtonClasses("secondary")}
      title="PDF generation failed. Click to try again."
    >
      <Download className="h-4 w-4" />
      Download unavailable — try again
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
        <Unavailable
          onRetry={() => {
            this.setState({ hasError: false });
            this.props.onReset();
          }}
        />
      );
    }
    return this.props.children;
  }
}

export function EstimatePdfDownloadLoader(props: LoaderProps) {
  const [mounted, setMounted] = useState(false);
  const [Comp, setComp] = useState<ComponentType<Props> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  // Two-step gate: first commit sets mounted=true, next effect loads react-pdf.
  // Ensures nothing PDF-related runs during SSR or the initial hydration pass.
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    setLoadError(false);
    import("./EstimatePdfViews")
      .then((m) => {
        if (!cancelled) setComp(() => m.EstimatePdfDownload);
      })
      .catch((err) => {
        console.error("[EstimatePdfDownload] import failed:", err);
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mounted, retryKey]);

  if (!mounted) return <Placeholder label="Download PDF" />;
  if (loadError) return <Unavailable onRetry={() => setRetryKey((k) => k + 1)} />;
  if (!Comp) return <Placeholder label="Preparing…" />;

  return (
    <PdfErrorBoundary
      fallbackKey={retryKey}
      onReset={() => setRetryKey((k) => k + 1)}
    >
      <Comp {...props} />
    </PdfErrorBoundary>
  );
}
