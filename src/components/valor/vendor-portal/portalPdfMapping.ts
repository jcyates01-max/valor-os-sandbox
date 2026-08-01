import type { PdfCustomer, PdfLine } from "@/components/valor/estimate-pdf/InternalDocument";
import type { VendorDocExtra } from "@/components/valor/estimate-pdf/VendorDocument";
import type { VendorKey } from "@/components/valor/estimate-pdf/vendorFilters";

/**
 * Thin payload → VendorDocument props mapping for the vendor portal.
 * The portal has no database access: everything below is derived from the
 * single Edge Function payload.
 */

export type PortalSlice =
  | {
      kind: "lines";
      lines: Array<{
        section: string | null;
        name: string | null;
        quantity: number | null;
        unit: string | null;
        sortOrder: number | null;
      }>;
    }
  | { kind: "hdpe"; color: string | null; doorStyle: string | null; handle: string | null };

export type PortalJobForPdf = {
  estimateId: string;
  customer: {
    name: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  };
  note: string | null;
  dates: {
    requestedDeliveryDate?: string | null;
    templateDate?: string | null;
    installDate?: string | null;
    roughInDate?: string | null;
    finalDate?: string | null;
  };
  selections?: { complete: boolean; items: Array<{ label: string; value: string | null }> } | null;
  slice: PortalSlice;
};

export type VendorDocProps = {
  vendor: VendorKey;
  vendorLabel: string;
  estimateName: string;
  customer: PdfCustomer;
  rowsOverride: PdfLine[];
  vendorNote: string | null;
  extras: VendorDocExtra[];
};

const TRADE_LABEL: Record<string, string> = {
  granite: "Granite",
  hdpe: "HDPE Cabinetry",
  plumbing: "Plumbing",
  electric: "Electric",
  gas: "Gas",
};

/** HDPE has no vendor-sheet key of its own; it borrows the layout and
 *  overrides both label and rows. */
function vendorKeyFor(trade: string | null): VendorKey {
  if (trade === "granite" || trade === "plumbing" || trade === "electric" || trade === "gas") {
    return trade;
  }
  return "plumbing";
}

function calcReferenceFor(section: string | null, name: string | null): string | null {
  const s = (section ?? "").trim().toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (s === "countertop") return /riser/.test(n) ? "countertop:riser" : "countertop:tops";
  return null;
}

function toPdfLine(
  line: {
    section: string | null;
    name: string | null;
    quantity: number | null;
    unit: string | null;
    sortOrder: number | null;
  },
  index: number,
): PdfLine {
  return {
    id: `portal-${index}`,
    section: line.section,
    sort_order: line.sortOrder,
    description: line.name,
    display_label: line.name,
    quantity: line.quantity,
    unit: line.unit,
    unit_cost: null,
    margin_pct: null,
    line_total: null,
    show_price: false,
    show_cost: false,
    calc_reference: calcReferenceFor(line.section, line.name),
  };
}

function specLine(id: string, label: string, value: string | null): PdfLine {
  return {
    id,
    section: "hdpe",
    sort_order: 0,
    description: `${label}: ${value ?? "—"}`,
    display_label: `${label}: ${value ?? "—"}`,
    quantity: null,
    unit: null,
    unit_cost: null,
    margin_pct: null,
    line_total: null,
    show_price: false,
    show_cost: false,
    calc_reference: null,
  };
}

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function factItems(trade: string | null, job: PortalJobForPdf): string[] {
  const pairs: Array<[string, string | null | undefined]> =
    trade === "granite"
      ? [
          ["Template", job.dates.templateDate],
          ["Install", job.dates.installDate],
        ]
      : trade === "hdpe"
        ? [["Delivery", job.dates.requestedDeliveryDate]]
        : [
            ["Rough-in", job.dates.roughInDate],
            ["Final", job.dates.finalDate],
          ];
  return pairs.map(([label, iso]) => `${label}: ${formatDate(iso) ?? "Not scheduled"}`);
}

function selectionItems(job: PortalJobForPdf): string[] {
  const sel = job.selections;
  if (!sel || sel.items.length === 0) return [];
  return sel.items.map((i) => {
    const v = i.value == null || String(i.value).trim() === "" ? "Pending" : String(i.value);
    return `${i.label}: ${v}`;
  });
}

export function mapJobToVendorDoc(
  job: PortalJobForPdf,
  trade: string | null,
  projectLabel: string,
): VendorDocProps {
  const rowsOverride: PdfLine[] =
    job.slice.kind === "hdpe"
      ? [
          specLine("hdpe-color", "Color", job.slice.color),
          specLine("hdpe-door", "Door style", job.slice.doorStyle),
          specLine("hdpe-handle", "Handle", job.slice.handle),
        ]
      : job.slice.lines
          .map(toPdfLine)
          .sort(
            (a, b) =>
              (a.section ?? "").localeCompare(b.section ?? "") ||
              (a.sort_order ?? 0) - (b.sort_order ?? 0),
          );

  const customer: PdfCustomer = {
    full_name: job.customer.name,
    address_line1: job.customer.addressLine1,
    address_line2: job.customer.addressLine2,
    city: job.customer.city,
    state: job.customer.state,
    postal_code: job.customer.postalCode,
  };

  return {
    vendor: vendorKeyFor(trade),
    vendorLabel: (trade && TRADE_LABEL[trade]) || "Vendor",
    estimateName: projectLabel,
    customer,
    rowsOverride,
    vendorNote: job.note,
    extras: [
      { title: "Schedule", items: factItems(trade, job) },
      { title: "Selections", items: selectionItems(job) },
    ],
  };
}

export function portalPdfFilename(projectLabel: string, vendorLabel: string): string {
  const clean = projectLabel.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Project";
  return `${clean} - ${vendorLabel}.pdf`;
}
