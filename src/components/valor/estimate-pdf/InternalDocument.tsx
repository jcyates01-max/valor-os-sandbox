import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";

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

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 40, paddingHorizontal: 36, fontSize: 9, fontFamily: "Helvetica", color: "#111" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  brand: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  jobName: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 2 },
  meta: { fontSize: 9, textAlign: "right" },
  hr: { borderBottomWidth: 1, borderBottomColor: "#111", marginVertical: 8 },
  partyBlock: { marginBottom: 4 },
  partyLabel: { fontSize: 7, letterSpacing: 1, color: "#666", marginBottom: 2, textTransform: "uppercase" },
  partyName: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  sectionTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 10, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.6 },
  tableHeader: { flexDirection: "row", backgroundColor: "#111", color: "#fff", paddingVertical: 4, paddingHorizontal: 4 },
  th: { fontFamily: "Helvetica-Bold", fontSize: 8, textTransform: "uppercase" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ccc", paddingVertical: 3, paddingHorizontal: 4 },
  cell: { fontSize: 9 },
  right: { textAlign: "right" },
  colDesc: { flex: 3 },
  colQty: { flex: 1 },
  colUC: { flex: 1.2 },
  colEC: { flex: 1.3 },
  colMg: { flex: 0.9 },
  colLP: { flex: 1.4 },
  subtotalRow: { flexDirection: "row", paddingVertical: 4, paddingHorizontal: 4, backgroundColor: "#f2f2f2" },
  subLabel: { flex: 3, fontFamily: "Helvetica-Bold", fontSize: 8, textTransform: "uppercase" },
  totalsBox: { marginTop: 16, borderTopWidth: 1, borderTopColor: "#111", paddingTop: 8 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  totalLabel: { fontSize: 10, fontFamily: "Helvetica-Bold", textTransform: "uppercase", letterSpacing: 0.6 },
  totalValue: { fontSize: 11, fontFamily: "Helvetica-Bold" },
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

  let totalCost = 0;
  let totalPrice = 0;
  for (const l of lines) {
    const qty = Number(l.quantity ?? 0);
    const uc = Number(l.unit_cost ?? 0);
    totalCost += qty * uc;
    totalPrice += Number(l.line_total ?? 0);
  }
  const totalProfit = totalPrice - totalCost;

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

        {grouped.map(([section, rows]) => (
          <View key={section} wrap={false}>
            <Text style={styles.sectionTitle}>{sectionLabel(section)}</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.th, styles.colDesc]}>Description</Text>
              <Text style={[styles.th, styles.colQty, styles.right]}>Qty</Text>
              <Text style={[styles.th, styles.colUC, styles.right]}>Unit Cost</Text>
              <Text style={[styles.th, styles.colEC, styles.right]}>Ext. Cost</Text>
              <Text style={[styles.th, styles.colMg, styles.right]}>Margin</Text>
              <Text style={[styles.th, styles.colLP, styles.right]}>Line Price</Text>
            </View>
            {rows.map((r) => {
              const qty = Number(r.quantity ?? 0);
              const uc = Number(r.unit_cost ?? 0);
              const ext = qty * uc;
              const lp = Number(r.line_total ?? 0);
              const label = (r.display_label && r.display_label.trim()) || r.description || "—";
              const qtyText = r.quantity == null ? "—" : `${qty}${r.unit ? ` ${r.unit}` : ""}`;
              return (
                <View key={r.id} style={styles.row}>
                  <Text style={[styles.cell, styles.colDesc]}>{label}</Text>
                  <Text style={[styles.cell, styles.colQty, styles.right]}>{qtyText}</Text>
                  <Text style={[styles.cell, styles.colUC, styles.right]}>{r.unit_cost == null ? "—" : usd.format(uc)}</Text>
                  <Text style={[styles.cell, styles.colEC, styles.right]}>{usd.format(ext)}</Text>
                  <Text style={[styles.cell, styles.colMg, styles.right]}>
                    {r.margin_pct == null ? "—" : `${Math.round(Number(r.margin_pct) * 100)}%`}
                  </Text>
                  <Text style={[styles.cell, styles.colLP, styles.right]}>{usd.format(lp)}</Text>
                </View>
              );
            })}
            {(() => {
              let sc = 0;
              let sp = 0;
              for (const r of rows) {
                sc += Number(r.quantity ?? 0) * Number(r.unit_cost ?? 0);
                sp += Number(r.line_total ?? 0);
              }
              return (
                <View style={styles.subtotalRow}>
                  <Text style={styles.subLabel}>Subtotal</Text>
                  <Text style={[styles.th, styles.colQty, styles.right]}> </Text>
                  <Text style={[styles.th, styles.colUC, styles.right]}> </Text>
                  <Text style={[styles.th, styles.colEC, styles.right]}>{usd.format(sc)}</Text>
                  <Text style={[styles.th, styles.colMg, styles.right]}> </Text>
                  <Text style={[styles.th, styles.colLP, styles.right]}>{usd.format(sp)}</Text>
                </View>
              );
            })()}
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Cost</Text>
            <Text style={styles.totalValue}>{usd.format(totalCost)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Profit</Text>
            <Text style={styles.totalValue}>{usd.format(totalProfit)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, styles.grand]}>Grand Total</Text>
            <Text style={[styles.totalValue, styles.grand]}>{usd.format(totalPrice)}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
