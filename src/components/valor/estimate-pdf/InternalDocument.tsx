import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import "./pdfFonts";
import { PdfBrandHeader, BRAND_HEADER_HEIGHT } from "./PdfBrandHeader";
import { sortSections } from "@/lib/section-order";

export type PdfLine = {
  id: string;
  section: string | null;
  sort_order: number | null;
  description: string | null;
  display_label: string | null;
  quantity: number | null;
  unit: string | null;
  unit_cost: number | null;
  margin_pct: number | null;
  line_total: number | null;
  show_price: boolean | null;
  show_cost: boolean | null;
  calc_reference: string | null;
  line_source?: string | null;
  model_number?: string | null;
};


export type PdfCustomer = {
  full_name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
} | null;

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const DASH = "—";

const styles = StyleSheet.create({
  page: { paddingTop: BRAND_HEADER_HEIGHT + 18, paddingBottom: 40, paddingHorizontal: 36, fontSize: 9, fontFamily: "DM Sans", color: "#111" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  brand: { fontSize: 16, fontFamily: "Plus Jakarta Sans", fontWeight: 700 },
  jobName: { fontSize: 11, fontFamily: "Plus Jakarta Sans", fontWeight: 700, marginTop: 2 },
  meta: { fontSize: 9, textAlign: "right" },
  hr: { borderBottomWidth: 1, borderBottomColor: "#111", marginVertical: 8 },
  partyBlock: { marginBottom: 4 },
  partyLabel: { fontSize: 7, letterSpacing: 1, color: "#666", marginBottom: 2, textTransform: "uppercase", fontFamily: "DM Sans", fontWeight: 500 },
  partyName: { fontSize: 10, fontFamily: "DM Sans", fontWeight: 700 },
  sectionTitle: { fontSize: 10, fontFamily: "Plus Jakarta Sans", fontWeight: 700, marginTop: 10, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.6 },
  tableHeader: { flexDirection: "row", backgroundColor: "#111", color: "#fff", paddingVertical: 4, paddingHorizontal: 4 },
  th: { fontFamily: "DM Sans", fontWeight: 700, fontSize: 8, textTransform: "uppercase" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ccc", paddingVertical: 3, paddingHorizontal: 4 },
  cell: { fontSize: 9 },
  right: { textAlign: "right" },
  colDesc: { flex: 3 },
  colModel: { flex: 1.4 },
  colQty: { flex: 1.2 },
  colUC: { flex: 1.2 },
  colMk: { flex: 1 },
  colPr: { flex: 1.2 },
  colLT: { flex: 1.4 },
  subtotalRow: { flexDirection: "row", paddingVertical: 4, paddingHorizontal: 4, backgroundColor: "#f2f2f2" },
  subLabel: { fontFamily: "DM Sans", fontWeight: 700, fontSize: 8, textTransform: "uppercase", textAlign: "right" },
  totalsBox: { marginTop: 16, borderTopWidth: 1, borderTopColor: "#111", paddingTop: 8 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  totalLabel: { fontSize: 10, fontFamily: "DM Sans", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6 },
  totalValue: { fontSize: 11, fontFamily: "Plus Jakarta Sans", fontWeight: 700 },
  grand: { fontSize: 14 },
});

function groupLines(lines: PdfLine[]): Array<[string, PdfLine[]]> {
  const map = new Map<string, PdfLine[]>();
  for (const l of lines) {
    const k = l.section ?? "other";
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(l);
  }
  for (const arr of map.values()) arr.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const entries: Array<[string, PdfLine[]]> = Array.from(map.entries());
  return sortSections<PdfLine[]>(entries);
}

function sectionLabel(key: string): string {
  return key === "countertop" ? "Countertops" : key;
}

export function InternalDocument({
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

  let grandCost = 0;
  let grandTotal = 0;
  for (const l of lines) {
    if (l.quantity != null && l.unit_cost != null) {
      grandCost += Number(l.quantity) * Number(l.unit_cost);
    }
    grandTotal += Number(l.line_total ?? 0);
  }
  const grandProfit = grandTotal - grandCost;

  const cityLine = customer
    ? [customer.city, [customer.state, customer.postal_code].filter(Boolean).join(" ")]
        .filter((s) => s && String(s).trim().length > 0)
        .join(", ")
    : "";

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <PdfBrandHeader />
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brand}>Valor Construction</Text>
            <Text style={styles.jobName}>{estimateName}</Text>
          </View>
          <View>
            <Text style={styles.meta}>Internal Costing Sheet</Text>
            <Text style={styles.meta}>
              {date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
            </Text>
          </View>
        </View>
        <View style={styles.hr} />

        <View style={styles.partyBlock}>
          <Text style={styles.partyLabel}>Prepared For</Text>
          {customer?.full_name && <Text style={styles.partyName}>{customer.full_name}</Text>}
          {customer?.address_line1 && <Text>{customer.address_line1}</Text>}
          {customer?.address_line2 && <Text>{customer.address_line2}</Text>}
          {cityLine && <Text>{cityLine}</Text>}
        </View>

        {grouped.map(([section, rows]) => {
          let sectionCost = 0;
          let subtotal = 0;
          for (const r of rows) {
            if (r.quantity != null && r.unit_cost != null) {
              sectionCost += Number(r.quantity) * Number(r.unit_cost);
            }
            subtotal += Number(r.line_total ?? 0);
          }
          const sectionProfit = subtotal - sectionCost;

          return (
            <View key={section} wrap={false}>
              <Text style={styles.sectionTitle}>{sectionLabel(section)}</Text>
              <View style={styles.tableHeader}>
                <Text style={[styles.th, styles.colDesc]}>Description</Text>
                <Text style={[styles.th, styles.colModel]}>Model #</Text>
                <Text style={[styles.th, styles.colQty, styles.right]}>Qty / Unit</Text>
                <Text style={[styles.th, styles.colUC, styles.right]}>Unit cost</Text>
                <Text style={[styles.th, styles.colMk, styles.right]}>Markup %</Text>
                <Text style={[styles.th, styles.colPr, styles.right]}>Profit</Text>
                <Text style={[styles.th, styles.colLT, styles.right]}>Line total</Text>
              </View>
              {rows.map((r) => {
                const label =
                  (r.display_label && r.display_label.trim()) || r.description || DASH;
                const model = r.model_number && r.model_number.trim() ? r.model_number : "";
                const qtyText =
                  r.quantity == null
                    ? DASH
                    : `${Number(r.quantity)}${r.unit ? ` ${r.unit}` : ""}`;
                const hasCost = r.quantity != null && r.unit_cost != null;
                const profit = hasCost
                  ? Number(r.line_total ?? 0) - Number(r.quantity) * Number(r.unit_cost)
                  : null;
                const lt = r.line_total == null ? null : Number(r.line_total);
                return (
                  <View key={r.id} style={styles.row}>
                    <Text style={[styles.cell, styles.colDesc]}>{label}</Text>
                    <Text style={[styles.cell, styles.colModel]}>{model}</Text>
                    <Text style={[styles.cell, styles.colQty, styles.right]}>{qtyText}</Text>
                    <Text style={[styles.cell, styles.colUC, styles.right]}>
                      {r.unit_cost == null ? DASH : usd.format(Number(r.unit_cost))}
                    </Text>
                    <Text style={[styles.cell, styles.colMk, styles.right]}>
                      {r.margin_pct == null ? DASH : `${Math.round(Number(r.margin_pct) * 100)}%`}
                    </Text>
                    <Text style={[styles.cell, styles.colPr, styles.right]}>
                      {profit == null ? DASH : usd.format(profit)}
                    </Text>
                    <Text style={[styles.cell, styles.colLT, styles.right]}>
                      {lt == null ? DASH : usd.format(lt)}
                    </Text>
                  </View>
                );
              })}
              <View style={styles.subtotalRow}>
                <Text style={[styles.subLabel, styles.colDesc]}> </Text>
                <Text style={[styles.subLabel, styles.colModel]}> </Text>
                <Text style={[styles.subLabel, styles.colQty]}>Subtotal</Text>
                <Text style={[styles.th, styles.colUC, styles.right]}>{usd.format(sectionCost)}</Text>
                <Text style={[styles.th, styles.colMk, styles.right]}> </Text>
                <Text style={[styles.th, styles.colPr, styles.right]}>{usd.format(sectionProfit)}</Text>
                <Text style={[styles.th, styles.colLT, styles.right]}>{usd.format(subtotal)}</Text>
              </View>
            </View>
          );
        })}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Cost</Text>
            <Text style={styles.totalValue}>{usd.format(grandCost)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Profit</Text>
            <Text style={styles.totalValue}>{usd.format(grandProfit)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, styles.grand]}>Grand Total</Text>
            <Text style={[styles.totalValue, styles.grand]}>{usd.format(grandTotal)}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
