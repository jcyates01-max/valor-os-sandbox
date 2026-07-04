import { Font } from "@react-pdf/renderer";

/**
 * Register Valor brand fonts for react-pdf documents.
 * Files must exist at public/fonts/* (served at /fonts/*).
 *
 * Explicit family + weight mapping — do NOT rely on the fonts' internal names.
 */
let registered = false;

export function registerPdfFonts() {
  if (registered) return;
  registered = true;

  Font.register({
    family: "Plus Jakarta Sans",
    fonts: [{ src: "/fonts/PlusJakartaSans-Bold.ttf", fontWeight: 700 }],
  });

  Font.register({
    family: "DM Sans",
    fonts: [
      { src: "/fonts/DMSans-Regular.ttf", fontWeight: 400 },
      { src: "/fonts/DMSans-Medium.ttf", fontWeight: 500 },
      { src: "/fonts/DMSans-Bold.ttf", fontWeight: 700 },
    ],
  });
}

registerPdfFonts();
