import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { PdfBrandHeader, BRAND_HEADER_HEIGHT } from "./PdfBrandHeader";
import type { PdfCustomer, PdfLine } from "./InternalDocument";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const ALLOWANCE_FINISH_REFS = new Set([
  "stone_flats",
  "stone_corners",
  "tile_normal",
  "tile_large_format",
]);

type Mode = "price" | "cost" | "hidden";
function modeOf(r: PdfLine): Mode {
  if (r.show_cost) return "cost";
  if (r.show_price) return "price";
  return "hidden";
}
function isCountertopAllowance(r: PdfLine): boolean {
  return (r.section ?? "") === "countertop";
}
function isFinishAllowance(r: PdfLine): boolean {
  return !!r.calc_reference && ALLOWANCE_FINISH_REFS.has(r.calc_reference);
}
function isAllowance(r: PdfLine): boolean {
  return isCountertopAllowance(r) || isFinishAllowance(r);
}
function allowanceBasisText(r: PdfLine): string {
  const label = (r.display_label && r.display_label.trim()) || r.description || "Allowance";
  const qty = r.quantity == null ? "—" : String(Number(r.quantity));
  if (isFinishAllowance(r)) {
    const rate = r.unit_cost == null ? "—" : usd.format(Number(r.unit_cost));
    return `${label} ${rate}/SF allowance up to ${qty} SF`;
  }
  return `${label}, ${qty} SF`;
}
function customerAmountOf(r: PdfLine): number | null {
  const m = modeOf(r);
  if (m === "hidden") return null;
  if (m === "cost") {
    if (r.quantity == null || r.unit_cost == null) return null;
    const v = Number(r.quantity) * Number(r.unit_cost);
    return Number.isFinite(v) ? v : null;
  }
  return r.line_total == null ? null : Number(r.line_total);
}

function sectionLabel(key: string): string {
  return key === "countertop" ? "Countertops" : key;
}
function groupLines(lines: PdfLine[]): Array<[string, PdfLine[]]> {
  const map = new Map<string, PdfLine[]>();
  for (const l of lines) {
    const k = l.section ?? "other";
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(l);
  }
  for (const arr of map.values()) arr.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const entries = Array.from(map.entries());
  const ctIdx = entries.findIndex(([k]) => k === "countertop");
  if (ctIdx !== -1) {
    const [ct] = entries.splice(ctIdx, 1);
    const bsIdx = entries.findIndex(([k]) => k === "backsplash");
    if (bsIdx !== -1) entries.splice(bsIdx, 0, ct);
    else entries.push(ct);
  }
  return entries;
}

const styles = StyleSheet.create({
  page: { paddingTop: BRAND_HEADER_HEIGHT + 18, paddingBottom: 40, paddingHorizontal: 36, fontSize: 10, fontFamily: "Helvetica", color: "#111" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  brand: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  jobName: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 2 },
  meta: { fontSize: 9, textAlign: "right" },
  hr: { borderBottomWidth: 1, borderBottomColor: "#111", marginVertical: 8 },
  partyBlock: { marginBottom: 4 },
  partyLabel: { fontSize: 7, letterSpacing: 1, color: "#666", marginBottom: 2, textTransform: "uppercase" },
  partyName: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  sectionTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 12, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.6 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ddd", paddingVertical: 4, paddingHorizontal: 4 },
  descCell: { flex: 3, fontSize: 10 },
  amtCell: { flex: 1.2, fontSize: 10, textAlign: "right" },
  totalsBox: { marginTop: 20, borderTopWidth: 1, borderTopColor: "#111", paddingTop: 10, flexDirection: "row", justifyContent: "space-between" },
  totalLabel: { fontSize: 14, fontFamily: "Helvetica-Bold", textTransform: "uppercase", letterSpacing: 0.6 },
  totalValue: { fontSize: 16, fontFamily: "Helvetica-Bold" },
});

export function CustomerDocument({
  estimateName,
  customer,
  lines,
  date,
}: {
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  date: Date;
}) {
  const grouped = groupLines(lines);
  const grandTotal = lines.reduce((s, r) => s + (Number(r.line_total) || 0), 0);
  const cityLine = customer
    ? [customer.city, [customer.state, customer.postal_code].filter(Boolean).join(" ")]
        .filter((s) => s && String(s).trim().length > 0)
        .join(", ")
    : "";

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brand}>Valor Construction</Text>
            <Text style={styles.jobName}>{estimateName}</Text>
          </View>
          <View>
            <Text style={styles.meta}>
              {date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
            </Text>
          </View>
        </View>
        <View style={styles.hr} />

        <View style={styles.partyBlock}>
          <Text style={styles.partyLabel}>From</Text>
          <Text style={styles.partyName}>Valor Construction</Text>
          <Text>12404 Country Day Cir</Text>
          <Text>Fort Myers, FL 33913</Text>
        </View>
        <View style={styles.hr} />
        <View style={styles.partyBlock}>
          <Text style={styles.partyLabel}>Prepared For</Text>
          {customer?.full_name && <Text style={styles.partyName}>{customer.full_name}</Text>}
          {customer?.address_line1 && <Text>{customer.address_line1}</Text>}
          {customer?.address_line2 && <Text>{customer.address_line2}</Text>}
          {cityLine && <Text>{cityLine}</Text>}
        </View>

        {grouped.map(([section, rows]) => (
          <View key={section} wrap={false}>
            <Text style={styles.sectionTitle}>{sectionLabel(section)}</Text>
            {rows.map((r) => {
              const label =
                (r.display_label && r.display_label.trim()) || r.description || "—";
              if (isAllowance(r)) {
                return (
                  <View key={r.id} style={styles.row}>
                    <Text style={styles.descCell}>{allowanceBasisText(r)}</Text>
                    <Text style={styles.amtCell}> </Text>
                  </View>
                );
              }
              const amt = customerAmountOf(r);
              return (
                <View key={r.id} style={styles.row}>
                  <Text style={styles.descCell}>{label}</Text>
                  <Text style={styles.amtCell}>{amt == null ? " " : usd.format(amt)}</Text>
                </View>
              );
            })}
          </View>
        ))}

        <View style={styles.totalsBox}>
          <Text style={styles.totalLabel}>Grand Total</Text>
          <Text style={styles.totalValue}>{usd.format(grandTotal)}</Text>
        </View>
      </Page>
    </Document>
  );
}
