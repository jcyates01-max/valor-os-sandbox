// Polyfill Node globals (Buffer, process) in the browser before importing
// @react-pdf/renderer — this module is loaded only via a client-side dynamic
// import, so the polyfill never runs during SSR.
import "./pdfBrowserPolyfills";
import { useState } from "react";
import { Download } from "lucide-react";
import { pdf, Font } from "@react-pdf/renderer";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { InternalDocument, type PdfCustomer, type PdfLine } from "./InternalDocument";
import { CustomerDocument } from "./CustomerDocument";
import { VendorDocument } from "./VendorDocument";
import { VENDOR_LABELS, type AppliancesById, type VendorKey } from "./vendorFilters";
import { registerPdfFonts } from "./pdfFonts";

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate";
}

export type ViewKey = "internal" | "customer" | VendorKey;

export type Props = {
  view: ViewKey;
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNotes: Record<VendorKey, string | null>;
};

type BtnState = "idle" | "loading" | "error";

export function EstimatePdfDownload({
  view,
  estimateName,
  customer,
  lines,
  appliances,
  vendorNotes,
}: Props) {
  const [state, setState] = useState<BtnState>("idle");

  async function handleClick() {
    if (state === "loading") return;
    setState("loading");
    try {
      registerPdfFonts();
      // Ensure fonts are loaded before rendering to avoid a cold-start race.
      await Promise.all([
        Font.load({ fontFamily: "DM Sans" } as never).catch(() => undefined),
        Font.load({ fontFamily: "Plus Jakarta Sans" } as never).catch(() => undefined),
      ]);

      const date = new Date();
      let doc;
      let suffix: string;
      if (view === "customer") {
        doc = (
          <CustomerDocument
            estimateName={estimateName}
            customer={customer}
            lines={lines}
            date={date}
          />
        );
        suffix = "Customer";
      } else if (view === "internal") {
        doc = (
          <InternalDocument
            estimateName={estimateName}
            customer={customer}
            lines={lines}
            date={date}
          />
        );
        suffix = "Internal";
      } else {
        doc = (
          <VendorDocument
            vendor={view}
            estimateName={estimateName}
            customer={customer}
            lines={lines}
            appliances={appliances}
            vendorNote={vendorNotes[view] ?? null}
            date={date}
          />
        );
        suffix = VENDOR_LABELS[view];
      }

      const blob = await pdf(doc).toBlob();
      const filename = `${sanitize(estimateName)} - ${suffix}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState("idle");
    } catch (err) {
      console.error("[EstimatePdfDownload] generation failed:", err);
      setState("error");
    }
  }

  const label =
    state === "loading"
      ? "Preparing…"
      : state === "error"
        ? "Couldn't generate — try again"
        : "Download";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={state === "loading"}
      className={actionButtonClasses("primary")}
    >
      <Download className="h-4 w-4" />
      {label}
    </button>
  );
}
