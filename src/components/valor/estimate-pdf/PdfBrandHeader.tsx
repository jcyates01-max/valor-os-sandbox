import { Image, Text, View, StyleSheet } from "@react-pdf/renderer";
import "./pdfFonts";

/**
 * Fixed react-pdf header rendered at the top of every page of every
 * estimate PDF. Kept visually in sync with BrandHeader (on-screen).
 *
 * Consumers must reserve space with `paddingTop: BRAND_HEADER_HEIGHT + gap`
 * on the <Page /> so page content does not sit under the header.
 */
export const BRAND_HEADER_HEIGHT = 60;

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 18,
    left: 36,
    right: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#111",
    paddingBottom: 6,
  },
  logo: { height: 40, width: 120, objectFit: "contain" },
  right: { textAlign: "right" },
  name: { fontSize: 11, fontFamily: "Plus Jakarta Sans", fontWeight: 700 },
  addr: { fontSize: 9, fontFamily: "DM Sans", fontWeight: 400 },
});

export function PdfBrandHeader() {
  return (
    <View style={styles.wrap} fixed>
      <Image src="/valor-logo.png" style={styles.logo} />
      <View style={styles.right}>
        <Text style={styles.name}>Valor Construction LLC</Text>
        <Text style={styles.addr}>12404 Country Day Cir.</Text>
        <Text style={styles.addr}>Fort Myers, FL 33913</Text>
      </View>
    </View>
  );
}
