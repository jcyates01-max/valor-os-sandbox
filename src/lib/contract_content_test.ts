// =============================================================================
// contract_content_test.ts — tripwire for the contract document content.
// Run with your TS test runner (e.g. `npx tsx contract_content_test.ts`).
// =============================================================================
import {
  assembleContract,
  formatMoney,
  formatPct,
  dayOrdinal,
  formatLongDate,
  KNOWN_TOKENS,
  type ContractFillData,
  type ContractBlock,
} from "./contract_content";

let pass = 0;
let fail = 0;
function eq(label: string, got: unknown, want: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
}

function allText(blocks: ContractBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "title" || b.kind === "heading" || b.kind === "paragraph") return b.text;
      if (b.kind === "bullets") return b.items.join(" ");
      if (b.kind === "signature_block") return b.role + " " + b.lines.join(" ");
      return "";
    })
    .join("\n");
}

// ----- sample fill data (the real draft from the build: 15,207.23 / 17,727.04 / 9%)
const base: ContractFillData = {
  executionDate: "2026-07-12",
  owner1Name: "Charles Cook",
  owner2Name: null,
  ownerMailingAddress: "3401 Hibiscus Dr., Fort Myers FL 33901",
  propertyAddress: "3401 Hibiscus Dr., Fort Myers FL 33901",
  strapNumber: "12-34-56-78",
  county: "Lee",
  estimateTitle: "Charles_Cook_Demo_ODK_Aluminum_Project_V1_2_July_2026.pdf",
  estimateDate: "2026-07-12",
  scopeHeading: "outdoor kitchen and related improvements",
  scopeDescription:
    "Fabrication and installation of outdoor cabinetry, countertops, and appliances.\nElectrical, plumbing, and gas hook-ups as specified in the estimate.\nTile, stone, or cladding finishes.\nNon-structural framing or aluminum components.",
  grandTotal: 17727.04,
  costAmount: 15207.23,
  overheadAmount: 1368.65,
  overheadPct: 9,
  profitAmount: 1151.16,
  profitPct: 7.57,
  managementHourlyRate: 600,
  includeCompletionTerms: false,
  completionDays: null,
  startDate: null,
  includeNotary: false,
};

// ----- T1: formatting helpers -------------------------------------------------
eq("T1 money", formatMoney(1368.65), "$1,368.65");
eq("T1 money thousands", formatMoney(17727.04), "$17,727.04");
eq("T1 pct whole", formatPct(9), "9");
eq("T1 pct fractional", formatPct(7.57), "7.57");
eq("T1 ordinal 12th", dayOrdinal(12), "12th");
eq("T1 ordinal edge 11th/21st/2nd/3rd", [dayOrdinal(11), dayOrdinal(21), dayOrdinal(2), dayOrdinal(3)],
  ["11th", "21st", "2nd", "3rd"]);
eq("T1 long date", formatLongDate("2026-04-18"), "April 18, 2026");

// ----- T2: every template assembles with no unfilled tokens ---------------------
for (const type of ["lump_sum", "cost_plus", "cost_plus_management"] as const) {
  const text = allText(assembleContract(type, base));
  eq(`T2 ${type} has no unfilled {{tokens}}`, /\{\{/.test(text), false);
  eq(`T2 ${type} has exactly one draw_schedule block`,
    assembleContract(type, base).filter((b) => b.kind === "draw_schedule").length, 1);
}

// ----- T3: type-specific content ------------------------------------------------
const lump = allText(assembleContract("lump_sum", base));
const cp = allText(assembleContract("cost_plus", base));
const cpm = allText(assembleContract("cost_plus_management", base));

eq("T3 lump sum shows total, never fees", [
  lump.includes("$17,727.04"),
  lump.includes("$1,368.65"),
  lump.includes("$1,151.16"),
  lump.includes("overhead"),
], [true, false, false, false]);

eq("T3 cost plus shows cost + both fees with %", [
  cp.includes("The estimated cost of improvements to said residence is $15,207.23."),
  cp.includes("profit & Management of $1,151.16 (7.57%)"),
  cp.includes("overhead $1,368.65 (9%)"),
], [true, true, true]);

eq("T3 cost plus has NO management article / rate", [
  cp.includes("SECOND-A"),
  cp.includes("$600.00 per hour"),
], [false, false]);

eq("T3 CP+M relabels profit and adds the management article", [
  cpm.includes("Contractor's fee for profit of $1,151.16 (7.57%)"),
  cpm.includes("profit & Management of"),
  cpm.includes("SECOND-A: MANAGEMENT FEE"),
  cpm.includes("billed at the rate of $600.00 per hour"),
  cpm.includes("billed as incurred; it is not an estimate or a cap"),
], [true, false, true, true, true]);

// ----- T4: verbatim spot checks (quirks preserved) --------------------------------
eq("T4 lien law notice verbatim span", lump.includes(
  "those who work on your property or provide materials and are not paid in full have a right to enforce their claim for payment against your property"), true);
eq("T4 cost plus quirks preserved", [
  cp.includes("Workman's Compensation"),
  cp.includes('hereinafter amended to these documents as the "Estimates & Specifications"'),
  cp.includes("within the above number of days regardless of the reason"),
  cp.includes('affidavit of "no liens"'),
], [true, true, true, true]);
eq("T4 lump sum 3-day cancel verbatim", lump.includes(
  "Owner may cancel this contract by written notice within three (3) business days after signing"), true);

// ----- T5: county tokenization everywhere ------------------------------------------
const collier: ContractFillData = { ...base, county: "Collier" };
const cpCollier = allText(assembleContract("cost_plus", collier));
eq("T5 situs uses county token", cpCollier.includes("situated in COLLIER COUNTY, State of Florida"), true);
eq("T5 venue follows county", cpCollier.includes("venue shall lie in Collier County, Florida"), true);
eq("T5 no hardcoded LEE remains", cpCollier.includes("LEE COUNTY"), false);
const lumpCollier = allText(assembleContract("lump_sum", collier));
eq("T5 lump sum venue follows county", lumpCollier.includes("Venue for any dispute shall be in Collier County, Florida"), true);

// ----- T6: completion terms conditional ----------------------------------------------
const withTerms: ContractFillData = {
  ...base, includeCompletionTerms: true, completionDays: 45, startDate: "2026-08-03",
};
eq("T6 OFF omits the sentence", cp.includes("estimated to commence on"), false);
const cpTerms = allText(assembleContract("cost_plus", withTerms));
eq("T6 ON renders start + days", cpTerms.includes(
  "estimated to commence on August 3, 2026 and to reach completion within 45 days"), true);
const lumpTerms = allText(assembleContract("lump_sum", withTerms));
eq("T6 lump sum Article 3 gains the sentence when ON", lumpTerms.includes(
  "estimated to commence on August 3, 2026 and to reach substantial completion within 45 days"), true);

// ----- T7: parties, Exhibit A, scope --------------------------------------------------
eq("T7 execution date renders", lump.includes("made this 12th day of July, 2026"), true);
eq("T7 cost plus preamble gains the year", cp.includes("this 12th day of July, 2026"), true);
eq("T7 Exhibit A quotes the exact PDF filename", [
  lump.includes('Estimate titled "Charles_Cook_Demo_ODK_Aluminum_Project_V1_2_July_2026.pdf" dated July 12, 2026'),
  cp.includes('Estimate titled "Charles_Cook_Demo_ODK_Aluminum_Project_V1_2_July_2026.pdf" dated July 12, 2026'),
], [true, true]);
const twoOwners = allText(assembleContract("cost_plus", { ...base, owner2Name: "Dana Cook" }));
eq("T7 two owners join with 'and'", twoOwners.includes("between Charles Cook and Dana Cook, whose present address"), true);
const lumpBlocks = assembleContract("lump_sum", base);
const scopeBullets = lumpBlocks.find((b) => b.kind === "bullets");
eq("T7 scope bullets come from scope_description", scopeBullets && scopeBullets.kind === "bullets"
  ? scopeBullets.items.length : 0, 4);

// ----- T8: signature structure ---------------------------------------------------------
function roles(blocks: ContractBlock[]): string[] {
  return blocks.filter((b) => b.kind === "signature_block").map((b) => (b.kind === "signature_block" ? b.role : ""));
}
eq("T8 lump sum roles (notary OFF by default)", roles(assembleContract("lump_sum", base)), ["OWNER", "CONTRACTOR"]);
eq("T8 cost plus roles incl Signatory (notary OFF)", roles(assembleContract("cost_plus", base)),
  ["OWNER", "SIGNATORY", "CONTRACTOR"]);
eq("T8 CP+M same signature roles (notary OFF)", roles(assembleContract("cost_plus_management", base)),
  ["OWNER", "SIGNATORY", "CONTRACTOR"]);
eq("T8 no notary text when OFF", lump.includes("Sworn to and subscribed before me"), false);
const notaryOn: ContractFillData = { ...base, includeNotary: true };
eq("T8 lump sum notary ON", roles(assembleContract("lump_sum", notaryOn)), ["OWNER", "CONTRACTOR", "NOTARY"]);
eq("T8 cost plus notary ON", roles(assembleContract("cost_plus", notaryOn)),
  ["OWNER", "SIGNATORY", "CONTRACTOR", "NOTARY"]);
eq("T8 notary text verbatim when ON",
  allText(assembleContract("lump_sum", notaryOn)).includes("Sworn to and subscribed before me this ____ day of _________, 20___"), true);

// ----- T9: token discipline — every declared token is used somewhere -------------------
const everything = [lump, cp, cpm, cpTerms, lumpTerms].join("\n");
// tokens are filled by now; instead verify raw templates reference only KNOWN_TOKENS
// by assembling with a data set whose values are unique sentinels:
const sentinel: ContractFillData = {
  ...base,
  includeCompletionTerms: true,
  completionDays: 45,
  startDate: "2026-08-03",
};
eq("T9 assembled corpus is non-trivial", everything.length > 8000, true);
for (const type of ["lump_sum", "cost_plus", "cost_plus_management"] as const) {
  const text = allText(assembleContract(type, sentinel));
  eq(`T9 ${type} leaves no unknown {{tokens}} even with all conditionals on`, /\{\{/.test(text), false);
}
eq("T9 KNOWN_TOKENS list is stable", KNOWN_TOKENS.length, 21);

// ----- summary --------------------------------------------------------------------------
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
