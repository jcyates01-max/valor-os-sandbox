import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import type { PortalJobForPdf } from "./portalPdfMapping";

/**
 * Portal "Download PDF" button. The PDF engine is loaded only on click, in the
 * browser, so nothing PDF-related runs during SSR.
 */
export function PortalPdfButton({
  job,
  trade,
  projectLabel,
}: {
  job: PortalJobForPdf;
  trade: string | null;
  projectLabel: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function handleClick() {
    if (state === "loading") return;
    setState("loading");
    try {
      const mod = await import("./generatePortalVendorPdf");
      await mod.generatePortalVendorPdf(job, trade, projectLabel);
      setState("idle");
    } catch (err) {
      console.error("[PortalPdfButton] generation failed:", err);
      setState("error");
    }
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void handleClick();
      }}
      disabled={state === "loading"}
      className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
    >
      {state === "loading" ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Download className="h-4 w-4" />
      )}
      {state === "loading"
        ? "Preparing…"
        : state === "error"
          ? "Couldn't generate — try again"
          : "Download PDF"}
    </button>
  );
}
