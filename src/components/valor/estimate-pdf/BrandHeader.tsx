/**
 * On-screen (HTML) company branding header used at the top of every
 * estimate view. Mirrors PdfBrandHeader so the on-screen and PDF
 * renderings match.
 */
export function BrandHeader() {
  return (
    <div className="mb-6 flex items-center justify-between gap-6 border-b border-border pb-4">
      <img
        src="/valor-logo.png"
        alt="Valor Construction"
        style={{ height: 44, width: "auto" }}
      />
      <div className="text-right" style={{ color: "#111111" }}>
        <p className="font-display font-bold text-[15px] leading-tight">
          Valor Construction LLC
        </p>
        <p className="text-[13px] leading-snug">12404 Country Day Cir.</p>
        <p className="text-[13px] leading-snug">Fort Myers, FL 33913</p>
      </div>
    </div>
  );
}
