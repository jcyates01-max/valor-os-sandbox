import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import "./pdfFonts";
import { PdfBrandHeader, BRAND_HEADER_HEIGHT } from "./PdfBrandHeader";
import type { PdfCustomer, PdfLine } from "./InternalDocument";
import {
  filterForVendor,
  gasTypeSummary,
  graniteDimensionSummary,
  vendorLineLabel,
  VENDOR_LABELS,
  type AppliancesById,
  type VendorKey,
} from "./vendorFilters";

const DASH = "—";

const styles = StyleSheet.create({
  page: {
    paddingTop: BRAND_HEADER_HEIGHT + 18,
    paddingBottom: 40,
    paddingHorizontal: 36,
    fontSize: 9,
    fontFamily: "DM Sans",
    color: "#111",
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  brand: { fontSize: 16, fontFamily: "Plus Jakarta Sans", fontWeight: 700 },
  jobName: { fontSize: 11, fontFamily: "Plus Jakarta Sans", fontWeight: 700, marginTop: 2 },
  meta: { fontSize: 9, textAlign: "right" },
  hr: { borderBottomWidth: 1, borderBottomColor: "#111", marginVertical: 8 },
  partyBlock: { marginBottom: 4 },
  partyLabel: {
    fontSize: 7,
    letterSpacing: 1,
    color: "#666",
    marginBottom: 2,
    textTransform: "uppercase",
    fontFamily: "DM Sans",
    fontWeight: 500,
  },
  partyName: { fontSize: 10, fontFamily: "DM Sans", fontWeight: 700 },
  callout: {
    marginTop: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: "#111",
    backgroundColor: "#f7f7f7",
  },
  calloutTitle: { fontSize: 9, fontFamily: "DM Sans", fontWeight: 700, textTransform: "uppercase" },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#111",
    color: "#fff",
    paddingVertical: 4,
    paddingHorizontal: 4,
    marginTop: 10,
  },
  th: { fontFamily: "DM Sans", fontWeight: 700, fontSize: 8, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#ccc",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  cell: { fontSize: 9 },
  right: { textAlign: "right" },
  colDesc: { flex: 3 },
  colQty: { flex: 1.2 },
  colUC: { flex: 1.2 },
  colEC: { flex: 1.4 },
  subtotalRow: {
    flexDirection: "row",
    paddingVertical: 4,
    paddingHorizontal: 4,
    backgroundColor: "#f2f2f2",
  },
  subLabel: {
    fontFamily: "DM Sans",
    fontWeight: 700,
    fontSize: 8,
    textTransform: "uppercase",
    textAlign: "right",
  },
  noteBox: { marginTop: 14, padding: 8, borderTopWidth: 1, borderTopColor: "#111" },
  noteLabel: { fontSize: 8, fontFamily: "DM Sans", fontWeight: 700, textTransform: "uppercase" },
  noteBody: { marginTop: 4 },
});

export type VendorDocExtra = { title: string; items: string[] };

export function VendorDocument({
  vendor,
  estimateName,
  customer,
  lines,
  appliances,
  vendorNote,
  date,
  vendorLabel,
  rowsOverride,
  extras,
}: {
  vendor: VendorKey;
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNote: string | null;
  date: Date;
  /** Optional display label (e.g. for trades outside the four vendor keys). */
  vendorLabel?: string;
  /** Optional pre-filtered rows, bypassing the vendor line filter. */
  rowsOverride?: PdfLine[];
  /** Optional extra callout blocks (facts, selections). */
  extras?: VendorDocExtra[];
}) {
  const rows = rowsOverride ?? filterForVendor(vendor, lines, appliances);
  const label = vendorLabel ?? VENDOR_LABELS[vendor];

  const cityLine = customer
    ? [customer.city, [customer.state, customer.postal_code].filter(Boolean).join(" ")]
        .filter((s) => s && String(s).trim().length > 0)
        .join(", ")
    : "";

  const dims = vendor === "granite" ? graniteDimensionSummary(rows) : null;
  const gasKind = vendor === "gas" ? gasTypeSummary(appliances) : null;


  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <PdfBrandHeader />
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.jobName}>{estimateName}</Text>
          </View>
          <View>
            <Text style={styles.meta}>{label} — Vendor Copy</Text>
            <Text style={styles.meta}>
              {date.toLocaleDateString("en-US", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </Text>
          </View>
        </View>
        <View style={styles.hr} />

        <View style={styles.partyBlock}>
          <Text style={styles.partyLabel}>Job Site</Text>
          {customer?.full_name && <Text style={styles.partyName}>{customer.full_name}</Text>}
          {customer?.address_line1 && <Text>{customer.address_line1}</Text>}
          {customer?.address_line2 && <Text>{customer.address_line2}</Text>}
          {cityLine && <Text>{cityLine}</Text>}
        </View>

        {dims && (
          <View style={styles.callout}>
            <Text style={styles.calloutTitle}>Fabrication Dimensions</Text>
            <View style={{ marginTop: 4, flexDirection: "row", gap: 16 }}>
              <Text>Tops: {dims.tops} SF</Text>
              <Text>Riser: {dims.riser} SF</Text>
              <Text>Backsplash: {dims.backsplash} SF</Text>
            </View>
          </View>
        )}

        {gasKind && (
          <View style={styles.callout}>
            <Text style={styles.calloutTitle}>Gas Type</Text>
            <View style={{ marginTop: 4 }}>
              <Text>{gasKind}</Text>
            </View>
          </View>
        )}

        {(extras ?? [])
          .filter((e) => e.items.length > 0)
          .map((e) => (
            <View key={e.title} style={styles.callout}>
              <Text style={styles.calloutTitle}>{e.title}</Text>
              <View style={{ marginTop: 4 }}>
                {e.items.map((it, i) => (
                  <Text key={i}>{it}</Text>
                ))}
              </View>
            </View>
          ))}

        <View style={styles.tableHeader}>
          <Text style={[styles.th, styles.colDesc]}>Description</Text>
          <Text style={[styles.th, styles.colQty, styles.right]}>Qty / Unit</Text>
        </View>
        {rows.map((r) => {
          const rowLabel = vendorLineLabel(r, vendor);
          const qtyText =
            r.quantity == null
              ? DASH
              : `${Number(r.quantity)}${r.unit ? ` ${r.unit}` : ""}`;
          return (
            <View key={r.id} style={styles.row}>
              <Text style={[styles.cell, styles.colDesc]}>{rowLabel}</Text>
              <Text style={[styles.cell, styles.colQty, styles.right]}>{qtyText}</Text>
            </View>
          );
        })}

        {vendorNote && vendorNote.trim().length > 0 && (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>{label} Note</Text>
            <Text style={styles.noteBody}>{vendorNote}</Text>
          </View>
        )}

      </Page>
    </Document>
  );
}
