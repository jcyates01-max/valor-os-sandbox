import { pdf, Font } from "@react-pdf/renderer";
import { VendorDocument } from "@/components/valor/estimate-pdf/VendorDocument";
import { registerPdfFonts } from "@/components/valor/estimate-pdf/pdfFonts";
import {
  mapJobToVendorDoc,
  portalPdfFilename,
  type PortalJobForPdf,
} from "./portalPdfMapping";

/** Client-only: builds and downloads this trade's vendor sheet from the payload. */
export async function generatePortalVendorPdf(
  job: PortalJobForPdf,
  trade: string | null,
  projectLabel: string,
): Promise<void> {
  registerPdfFonts();
  await Promise.all([
    Font.load({ fontFamily: "DM Sans" } as never).catch(() => undefined),
    Font.load({ fontFamily: "Plus Jakarta Sans" } as never).catch(() => undefined),
  ]);

  const props = mapJobToVendorDoc(job, trade, projectLabel);

  const blob = await pdf(
    <VendorDocument
      vendor={props.vendor}
      vendorLabel={props.vendorLabel}
      estimateName={props.estimateName}
      customer={props.customer}
      lines={[]}
      appliances={new Map()}
      rowsOverride={props.rowsOverride}
      extras={props.extras}
      vendorNote={props.vendorNote}
      date={new Date()}
    />,
  ).toBlob();

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = portalPdfFilename(props.estimateName, props.vendorLabel);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
