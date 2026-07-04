import { Download } from "lucide-react";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { InternalDocument, type PdfCustomer, type PdfLine } from "./InternalDocument";

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate";
}

export function InternalPdfDownload({
  estimateName,
  customer,
  lines,
}: {
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
}) {
  const doc = (
    <InternalDocument
      estimateName={estimateName}
      customer={customer}
      lines={lines}
      date={new Date()}
    />
  );
  const filename = `${sanitize(estimateName)} - Internal.pdf`;
  return (
    <PDFDownloadLink
      document={doc}
      fileName={filename}
      className={actionButtonClasses("primary")}
    >
      {({ loading }) => (
        <>
          <Download className="h-4 w-4" />
          {loading ? "Preparing…" : "Download"}
        </>
      )}
    </PDFDownloadLink>
  );
}
