// Explicit construction-order sequence used to display estimate sections
// across the Review table and all estimate views (Internal / Customer /
// vendor). Ordering only — line values, totals, and within-section line
// order are unchanged elsewhere.
//
// Match is case-insensitive and covers both computed-section keys
// (materials, countertop, backsplash, electric, plumbing, gas, appliances,
// labor) and user-named categories (Demo, Soffit, Paver Repair, Ventilation
// Hood). Any section not listed here keeps its original relative position
// (by sort_order) and appears AFTER the listed ones.

const SECTION_ORDER: readonly string[] = [
  "demo",
  "materials",           // Framing / Structure (HDPE cabinetry lives here)
  "soffit",
  "paver repair",
  "electric",
  "plumbing",
  "countertop",
  "backsplash",
  "appliances",
  "gas",
  "ventilation hood",    // also matches "Ventilation / Hood"
  "labor",
];

function normalize(key: string): string {
  return key
    .toLowerCase()
    .replace(/[\/_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rankFor(key: string): number {
  const n = normalize(key);
  const idx = SECTION_ORDER.indexOf(n);
  if (idx !== -1) return idx;
  // Aliases / fuzzy matches for user-named categories.
  if (n.includes("ventilation") || n === "hood") {
    return SECTION_ORDER.indexOf("ventilation hood");
  }
  if (n.includes("framing") || n.includes("structure")) {
    return SECTION_ORDER.indexOf("materials");
  }
  return -1;
}

/**
 * Sort section entries in construction order. Preserves the original relative
 * order (stable) for any sections not present in the explicit list, and puts
 * unlisted sections AFTER listed ones.
 */
export function sortSections<T>(entries: Array<[string, T]>): Array<[string, T]> {
  const indexed = entries.map((e, i) => ({ e, i, r: rankFor(e[0]) }));
  indexed.sort((a, b) => {
    const aListed = a.r !== -1;
    const bListed = b.r !== -1;
    if (aListed && bListed) return a.r - b.r;
    if (aListed) return -1;
    if (bListed) return 1;
    return a.i - b.i;
  });
  return indexed.map((x) => x.e);
}
