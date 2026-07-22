import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import "../estimate-pdf/pdfFonts";
import {
  PdfBrandHeader,
  BRAND_HEADER_HEIGHT,
} from "../estimate-pdf/PdfBrandHeader";
import type { ContractBlock } from "@/lib/contract_content";

export type ContractDrawLine = {
  label: string;
  amount: number | null;
  sort_order: number;
};

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const styles = StyleSheet.create({
  page: {
    paddingTop: BRAND_HEADER_HEIGHT + 18,
    paddingBottom: 48,
    paddingHorizontal: 54,
    fontSize: 10,
    fontFamily: "DM Sans",
    color: "#111",
    lineHeight: 1.4,
  },
  title: {
    fontSize: 16,
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 700,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 14,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heading: {
    fontSize: 11,
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 700,
    marginTop: 12,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  paragraph: { marginBottom: 6 },
  bulletRow: { flexDirection: "row", marginBottom: 3, paddingLeft: 6 },
  bulletDot: { width: 10 },
  bulletText: { flex: 1 },
  spacer: { height: 10 },
  sigBlock: { marginTop: 10, marginBottom: 6 },
  sigRole: {
    fontSize: 10,
    fontFamily: "DM Sans",
    fontWeight: 700,
    marginBottom: 3,
  },
  sigLine: { marginBottom: 2 },
  table: {
    marginTop: 4,
    marginBottom: 8,
    borderTopWidth: 0.5,
    borderTopColor: "#111",
    borderLeftWidth: 0.5,
    borderLeftColor: "#111",
    borderRightWidth: 0.5,
    borderRightColor: "#111",
  },
  th: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#111",
    backgroundColor: "#f2f2f2",
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#ccc",
  },
  trTotal: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#111",
    backgroundColor: "#f7f7f7",
  },
  cellLabel: { flex: 3, padding: 5 },
  cellAmt: { flex: 1.4, padding: 5, textAlign: "right" },
  cellPct: { flex: 1, padding: 5, textAlign: "right" },
  cellLabelBold: {
    flex: 3,
    padding: 5,
    fontFamily: "DM Sans",
    fontWeight: 700,
  },
  cellAmtBold: {
    flex: 1.4,
    padding: 5,
    textAlign: "right",
    fontFamily: "DM Sans",
    fontWeight: 700,
  },
  cellPctBold: {
    flex: 1,
    padding: 5,
    textAlign: "right",
    fontFamily: "DM Sans",
    fontWeight: 700,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 54,
    right: 54,
    textAlign: "center",
    fontSize: 8,
    color: "#666",
  },
  signLine: {
    position: "absolute",
    bottom: 36,
    right: 54,
    width: 170,
    borderTopWidth: 0.75,
    borderTopColor: "#111",
  },
});

function DrawTable({
  draws,
  grandTotal,
}: {
  draws: ContractDrawLine[];
  grandTotal: number;
}) {
  const sorted = [...draws].sort((a, b) => a.sort_order - b.sort_order);
  const total = sorted.reduce(
    (s, r) => s + (r.amount == null ? 0 : Number(r.amount)),
    0,
  );
  const fmtPct = (amt: number | null) => {
    if (amt == null) return "";
    if (!grandTotal || grandTotal <= 0) return "";
    const p = (Number(amt) / grandTotal) * 100;
    const r = Math.round(p * 100) / 100;
    return (Number.isInteger(r) ? String(r) : r.toFixed(2)) + "%";
  };
  return (
    <View style={styles.table} wrap={false}>
      <View style={styles.th}>
        <Text style={styles.cellLabelBold}>Label</Text>
        <Text style={styles.cellAmtBold}>Amount</Text>
        <Text style={styles.cellPctBold}>% of total</Text>
      </View>
      {sorted.map((r, i) => (
        <View key={i} style={styles.tr}>
          <Text style={styles.cellLabel}>{r.label || ""}</Text>
          <Text style={styles.cellAmt}>
            {r.amount == null ? "" : usd.format(Number(r.amount))}
          </Text>
          <Text style={styles.cellPct}>{fmtPct(r.amount)}</Text>
        </View>
      ))}
      <View style={styles.trTotal}>
        <Text style={styles.cellLabelBold}>Total Draws</Text>
        <Text style={styles.cellAmtBold}>{usd.format(total)}</Text>
        <Text style={styles.cellPctBold}>{fmtPct(total)}</Text>
      </View>
    </View>
  );
}

export function ContractDocument({
  blocks,
  draws,
  grandTotal,
}: {
  blocks: ContractBlock[];
  draws: ContractDrawLine[];
  grandTotal: number;
}) {
  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <PdfBrandHeader />
        {blocks.map((b, i) => {
          switch (b.kind) {
            case "title":
              return (
                <Text key={i} style={styles.title}>
                  {b.text}
                </Text>
              );
            case "heading":
              return (
                <Text key={i} style={styles.heading}>
                  {b.text}
                </Text>
              );
            case "paragraph":
              return (
                <Text key={i} style={styles.paragraph}>
                  {b.text}
                </Text>
              );
            case "bullets":
              return (
                <View key={i} style={{ marginBottom: 6 }}>
                  {b.items.map((it, j) => (
                    <View key={j} style={styles.bulletRow}>
                      <Text style={styles.bulletDot}>•</Text>
                      <Text style={styles.bulletText}>{it}</Text>
                    </View>
                  ))}
                </View>
              );
            case "draw_schedule":
              return (
                <DrawTable key={i} draws={draws} grandTotal={grandTotal} />
              );
            case "signature_block":
              return (
                <View key={i} style={styles.sigBlock} wrap={false}>
                  <Text style={styles.sigRole}>{b.role}</Text>
                  {b.lines.map((ln, j) => (
                    <Text key={j} style={styles.sigLine}>
                      {ln}
                    </Text>
                  ))}
                </View>
              );
            case "spacer":
              return <View key={i} style={styles.spacer} />;
            default:
              return null;
          }
        })}
        <View style={styles.signLine} fixed />
        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `Page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}
