import type { PdfLine } from "./InternalDocument";

export type VendorKey = "granite" | "plumbing" | "electric" | "gas";

export type ApplianceMeta = {
  gas_type: string | null;
  needs_plumbing: boolean | null;
  category: string | null;
  item_name: string | null;
};
export type AppliancesById = Map<string, ApplianceMeta>;

export const VENDOR_LABELS: Record<VendorKey, string> = {
  granite: "Granite",
  plumbing: "Plumbing",
  electric: "Electric",
  gas: "Gas",
};

const GRANITE_MANUAL_SECTIONS = new Set(["countertop", "backsplash"]);
const PLUMBING_MANUAL_SECTIONS = new Set(["plumbing"]);
const ELECTRIC_MANUAL_SECTIONS = new Set(["electric"]);
const GAS_MANUAL_SECTIONS = new Set(["gas"]);

function ref(l: PdfLine): string {
  return l.calc_reference ?? "";
}
function labelText(l: PdfLine): string {
  return ((l.display_label ?? "") + " " + (l.description ?? "")).toLowerCase();
}
function isManual(l: PdfLine): boolean {
  return (l as PdfLine & { line_source?: string | null }).line_source === "manual";
}

export function isGraniteLine(l: PdfLine): boolean {
  if (l.section === "countertop") return true;
  if (l.section === "backsplash" && labelText(l).includes("granite")) return true;
  if (isManual(l) && l.section && GRANITE_MANUAL_SECTIONS.has(l.section)) return true;
  return false;
}
export function isPlumbingLine(l: PdfLine): boolean {
  const r = ref(l);
  if (r === "trade:plumbing") return true;
  if (r.startsWith("plumbing:")) return true;
  if (isManual(l) && l.section && PLUMBING_MANUAL_SECTIONS.has(l.section)) return true;
  return false;
}
export function isElectricLine(l: PdfLine): boolean {
  const r = ref(l);
  if (r === "trade:electric") return true;
  if (r.startsWith("trade:electric_addon:")) return true;
  if (isManual(l) && l.section && ELECTRIC_MANUAL_SECTIONS.has(l.section)) return true;
  return false;
}
export function isGasLine(l: PdfLine, _appliances: AppliancesById): boolean {
  // Vendor sheets are SCOPE only — the Gas sheet is the gas trade line itself.
  // Appliances (grill etc.) are NEVER on any vendor sheet.
  const r = ref(l);
  if (r === "trade:gas") return true;
  if (isManual(l) && l.section && GAS_MANUAL_SECTIONS.has(l.section)) return true;
  return false;
}

export function filterForVendor(
  vendor: VendorKey,
  lines: PdfLine[],
  appliances: AppliancesById,
): PdfLine[] {
  const pred =
    vendor === "granite"
      ? isGraniteLine
      : vendor === "plumbing"
        ? isPlumbingLine
        : vendor === "electric"
          ? isElectricLine
          : (l: PdfLine) => isGasLine(l, appliances);
  const out = lines.filter(pred);
  out.sort(
    (a, b) =>
      (a.section ?? "").localeCompare(b.section ?? "") ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );
  return out;
}

export function vendorHasLines(
  vendor: VendorKey,
  lines: PdfLine[],
  appliances: AppliancesById,
): boolean {
  return filterForVendor(vendor, lines, appliances).length > 0;
}

/** Gas type for an appliance line, if any. */
export function gasTypeFor(l: PdfLine, appliances: AppliancesById): string | null {
  const r = ref(l);
  if (!r.startsWith("appliance:")) return null;
  const id = r.slice("appliance:".length);
  return appliances.get(id)?.gas_type ?? null;
}

/** Distinct gas types across appliances (e.g. "LP", "NG"), for the Gas
 *  vendor sheet header. Returns null if none. */
export function gasTypeSummary(appliances: AppliancesById): string | null {
  const set = new Set<string>();
  for (const a of appliances.values()) {
    const t = (a.gas_type ?? "").trim();
    if (t) set.add(t);
  }
  if (set.size === 0) return null;
  return Array.from(set).join(" / ");
}

/** Granite dimension summary derived from vendor lines (SF totals per bucket). */
export function graniteDimensionSummary(lines: PdfLine[]): {
  tops: number;
  riser: number;
  backsplash: number;
} {
  let tops = 0;
  let riser = 0;
  let backsplash = 0;
  for (const l of lines) {
    const qty = Number(l.quantity ?? 0) || 0;
    const r = ref(l);
    if (r === "countertop:tops") tops += qty;
    else if (r === "countertop:riser") riser += qty;
    else if (l.section === "backsplash" && labelText(l).includes("granite")) backsplash += qty;
    else if (l.section === "countertop") tops += qty;
  }
  return { tops, riser, backsplash };
}

/** Strip a trailing " - $NNN(.NN)" / " – $NNN" / " $NNN" price suffix that
 *  tier option labels carry (e.g. "Single Unit - $300" → "Single Unit"). */
function stripPriceSuffix(s: string): string {
  return s
    .replace(/\s*[-–—]\s*\$?\s*\d[\d,]*(?:\.\d+)?\s*$/, "")
    .replace(/\s*\$\s*\d[\d,]*(?:\.\d+)?\s*$/, "")
    .trim();
}

/** Display label for a line on a vendor sheet: no dollar amounts, and for
 *  tiered trade selections prefixed as "{Vendor} - {option}". */
export function vendorLineLabel(l: PdfLine, vendor: VendorKey): string {
  const raw = ((l.display_label && l.display_label.trim()) || l.description || "").trim();
  const clean = stripPriceSuffix(raw) || raw || "—";
  const r = ref(l);
  if (r === `trade:${vendor}`) {
    return `${VENDOR_LABELS[vendor]} - ${clean}`;
  }
  return clean;
}
