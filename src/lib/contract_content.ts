// =============================================================================
// contract_content.ts — Valor contract DOCUMENT CONTENT (VENDORED, read-only)
// -----------------------------------------------------------------------------
// The verbatim legal text of the three contract templates, plus the token-fill
// and assembly helpers. Treat like a frozen module: chat-authored, tested
// (contract_content_test.ts), vendored to Lovable READ-ONLY. Lovable renders
// the assembled blocks with react-pdf; it must NEVER edit, paraphrase, add, or
// drop text here. Zero dependencies. This file does NO math — fee figures are
// computed by frozen contract.ts and passed in already-computed.
//
// SOURCES (owner's AI-drafted, Florida-law-referenced templates):
//   lump_sum             <- "OUTDOOR LIVING CONSTRUCTION AGREEMENT.docx"
//   cost_plus            <- "CONSTRUCTION CONTRACT template 2_12_24.docx"
//   cost_plus_management <- cost_plus + a new SECOND-A MANAGEMENT FEE article
//                           (NEW LANGUAGE — flagged for owner/attorney review)
//
// DELIBERATE DEVIATIONS from the source docs (everything else is verbatim,
// including quirks like "Workman's Compensation" and "hereinafter amended"):
//   1. Hardcoded payment schedules replaced by a {draw_schedule} block rendered
//      from contract_draws (owner decision: free-form draws).
//   2. "LEE COUNTY" situs and venue references -> {{county_upper}} token
//      (owner decision: default Lee, adjustable to any FL county).
//   3. Cost Plus preamble "this DAY of MONTH," lacked a year -> year token added.
//   4. Cost Plus SECOND now names the estimate: title + date inserted where the
//      "detailed estimates" are referenced (owner decision: quote Exhibit A).
//   5. Lump Sum Article 1's bold phrase "outdoor kitchen and related
//      improvements" -> {{scope_heading}} (fireplaces use Lump Sum too), and its
//      scope bullet list renders from the contract's scope_description lines.
//   6. Optional completion-terms sentence (owner decision: per-contract toggle);
//      when OFF, the original text — orphaned "above number of days" phrase and
//      all — renders verbatim (owner: "leave it, not worth removing").
//   7. Inline bold/italic emphasis is not preserved (text is identical; heading
//      weight is applied by the layout). ALL-CAPS passages are kept as written.
//   8. Notary blocks are OPTIONAL per contract (owner decision, Build #4
//      close-out): default OFF — Josh rarely notarizes; kept for larger
//      projects via the includeNotary flag. The source docs always included
//      them; when ON, the block renders verbatim as before.
// =============================================================================

export type ContractType = "lump_sum" | "cost_plus" | "cost_plus_management";

// ----- Block model (what the PDF layout consumes) ------------------------------

export type ContractBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }        // article headings
  | { kind: "paragraph"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "draw_schedule" }                 // layout renders the draws table here
  | { kind: "signature_block"; role: string; lines: string[] }
  | { kind: "spacer" };

// Internal authoring model: token text + conditional flags
type Seg =
  | { kind: "paragraph"; text: string; onlyIfCompletionTerms?: boolean }
  | { kind: "bullets"; items?: string[]; fromScopeDescription?: boolean }
  | { kind: "draw_schedule" };

interface Article {
  heading: string;
  segments: Seg[];
}

// ----- Fill data ----------------------------------------------------------------

export interface DrawLine {
  label: string;
  amount: number | null;
}

/** Everything the templates can merge. The app builds this from the contracts
 *  row + frozen contract.ts fee output. All money in dollars; percents are
 *  whole numbers (9 = 9%); dates are ISO strings (YYYY-MM-DD). */
export interface ContractFillData {
  executionDate: string;            // -> day / month name / year tokens
  owner1Name: string;
  owner2Name?: string | null;
  ownerMailingAddress: string;
  propertyAddress: string;
  strapNumber?: string | null;
  county: string;                   // e.g. "Lee"
  estimateTitle: string;            // the EXACT customer-PDF filename
  estimateDate: string;             // ISO
  scopeHeading?: string | null;     // e.g. "outdoor kitchen and related improvements"
  scopeDescription?: string | null; // newline-separated -> Article 1 bullets (lump sum)
  grandTotal: number;
  costAmount?: number | null;               // cost plus / CP+M
  overheadAmount?: number | null;           // from contract.ts computeContractFees
  overheadPct?: number | null;
  profitAmount?: number | null;
  profitPct?: number | null;
  managementHourlyRate?: number | null;     // CP+M only
  includeCompletionTerms: boolean;
  completionDays?: number | null;
  startDate?: string | null;                // ISO
  includeNotary: boolean;                   // deviation 8: default OFF; renders the NOTARY block when true
}

// ----- Formatting helpers ---------------------------------------------------------

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatMoney(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Whole-number percents print bare ("9", "18"); fractional keep 2dp ("7.57"). */
export function formatPct(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map((s) => parseInt(s, 10));
  return { y, m, d };
}

export function formatLongDate(iso: string): string {
  const { y, m, d } = parseIso(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function dayOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1: return `${day}st`;
    case 2: return `${day}nd`;
    case 3: return `${day}rd`;
    default: return `${day}th`;
  }
}

// ----- Token filling ---------------------------------------------------------------

export const KNOWN_TOKENS = [
  "execution_day", "execution_month", "execution_year",
  "owner_names", "owner_mailing_address", "property_address",
  "strap_number", "county", "county_upper",
  "estimate_title", "estimate_date",
  "scope_heading",
  "grand_total", "cost_amount",
  "overhead_amount", "overhead_pct", "profit_amount", "profit_pct",
  "management_hourly_rate",
  "completion_days", "start_date",
] as const;

type TokenMap = Record<(typeof KNOWN_TOKENS)[number], string>;

function buildTokenMap(d: ContractFillData): TokenMap {
  const exec = parseIso(d.executionDate);
  const owners = d.owner2Name && d.owner2Name.trim().length > 0
    ? `${d.owner1Name} and ${d.owner2Name}`
    : d.owner1Name;
  const blank = "____________";
  return {
    execution_day: dayOrdinal(exec.d),
    execution_month: MONTHS[exec.m - 1],
    execution_year: String(exec.y),
    owner_names: owners,
    owner_mailing_address: d.ownerMailingAddress,
    property_address: d.propertyAddress,
    strap_number: d.strapNumber && d.strapNumber.trim() ? d.strapNumber : blank,
    county: d.county,
    county_upper: d.county.toUpperCase(),
    estimate_title: d.estimateTitle,
    estimate_date: formatLongDate(d.estimateDate),
    scope_heading: d.scopeHeading && d.scopeHeading.trim()
      ? d.scopeHeading
      : "improvements described in Exhibit A",
    grand_total: formatMoney(d.grandTotal),
    cost_amount: d.costAmount != null ? formatMoney(d.costAmount) : blank,
    overhead_amount: d.overheadAmount != null ? formatMoney(d.overheadAmount) : blank,
    overhead_pct: d.overheadPct != null ? formatPct(d.overheadPct) : blank,
    profit_amount: d.profitAmount != null ? formatMoney(d.profitAmount) : blank,
    profit_pct: d.profitPct != null ? formatPct(d.profitPct) : blank,
    management_hourly_rate: d.managementHourlyRate != null ? formatMoney(d.managementHourlyRate) : blank,
    completion_days: d.completionDays != null ? String(d.completionDays) : blank,
    start_date: d.startDate ? formatLongDate(d.startDate) : blank,
  };
}

export function fillTokens(text: string, map: TokenMap): string {
  return text.replace(/\{\{([a-z_]+)\}\}/g, (whole, name: string) =>
    name in map ? map[name as keyof TokenMap] : whole,
  );
}

// =============================================================================
// LUMP SUM — "OUTDOOR LIVING CONSTRUCTION AGREEMENT (FLORIDA)"
// =============================================================================

const LUMP_SUM_TITLE = "OUTDOOR LIVING CONSTRUCTION AGREEMENT (FLORIDA)";

const LUMP_SUM_PREAMBLE: Seg[] = [
  {
    kind: "paragraph",
    text:
      'This Construction Agreement ("Agreement") is made this {{execution_day}} day of {{execution_month}}, {{execution_year}}, by and between:',
  },
  { kind: "paragraph", text: "Owner: {{owner_names}}" },
  { kind: "paragraph", text: "Address: {{owner_mailing_address}}" },
  { kind: "paragraph", text: "and" },
  {
    kind: "paragraph",
    text:
      'Contractor: Valor Construction, LLC ("Contractor") Florida License No: CBC1266999. Address: 12404 Country Day Circle, Fort Myers, FL 33913. Phone: (239) 322-9789. Email: info@thevalorconstruction.com',
  },
];

const LUMP_SUM_ARTICLES: Article[] = [
  {
    heading: "ARTICLE 1 — PROJECT SCOPE AND LOCATION",
    segments: [
      {
        kind: "paragraph",
        text:
          "Contractor agrees to furnish all labor, materials, and supervision necessary to complete the {{scope_heading}} on the property located at:",
      },
      { kind: "paragraph", text: "Address / STRAP #: {{property_address}} / {{strap_number}}" },
      { kind: "paragraph", text: "County: {{county}}" },
      { kind: "paragraph", text: "State of Florida" },
      { kind: "paragraph", text: "Project scope may include, but is not limited to:" },
      { kind: "bullets", fromScopeDescription: true },
      {
        kind: "paragraph",
        text:
          "Structural work, roofing, screen enclosures, or foundation work are expressly excluded unless listed in Exhibit A — Estimates & Specifications.",
      },
    ],
  },
  {
    heading: "ARTICLE 2 — CONTRACT SUM AND PAYMENT TERMS",
    segments: [
      {
        kind: "paragraph",
        text:
          'The estimated total contract price is {{grand_total}}, based upon the attached Estimate titled "{{estimate_title}}" dated {{estimate_date}}, which is incorporated herein as Exhibit A — Estimates & Specifications.',
      },
      { kind: "paragraph", text: "Payment Schedule:" },
      { kind: "draw_schedule" },
      {
        kind: "paragraph",
        text:
          "All payments shall be made payable to Valor Construction, LLC. Change Orders must be approved in writing and paid in full at the time of authorization.",
      },
      {
        kind: "paragraph",
        text:
          "Unpaid balances over ten (10) days shall accrue interest at 1.5% per month (18% per annum) until paid in full.",
      },
    ],
  },
  {
    heading: "ARTICLE 3 — TIME OF PERFORMANCE",
    segments: [
      {
        kind: "paragraph",
        onlyIfCompletionTerms: true,
        text:
          "Construction is estimated to commence on {{start_date}} and to reach substantial completion within {{completion_days}} days thereafter, subject to the conditions of this Article.",
      },
      {
        kind: "paragraph",
        text:
          "Work will commence upon receipt of deposit, permit approval (if applicable), and confirmation of material lead times. Completion is dependent on weather, inspections, material availability, and third-party delays. Contractor is not responsible for delays beyond its control.",
      },
    ],
  },
  {
    heading: "ARTICLE 4 — SITE CONDITIONS AND UTILITIES",
    segments: [
      {
        kind: "paragraph",
        text:
          "Owner shall provide clear access to the work area, including removal of personal items or obstructions prior to commencement. Contractor is not responsible for concealed site conditions such as underground utilities, irrigation, or drainage lines not shown or disclosed by Owner. If discovered, additional costs shall be handled through a Change Order.",
      },
    ],
  },
  {
    heading: "ARTICLE 5 — INSURANCE",
    segments: [
      {
        kind: "paragraph",
        text:
          "Contractor maintains General Liability and Workers' Compensation insurance as required by Florida law. Owner agrees to maintain property insurance covering the existing structure and all new improvements during the construction period.",
      },
    ],
  },
  {
    heading: "ARTICLE 6 — MATERIALS AND WARRANTIES",
    segments: [
      {
        kind: "paragraph",
        text:
          "Contractor warrants workmanship and materials supplied by Contractor for one (1) year from substantial completion. Manufacturer warranties shall apply to appliances, fixtures, cabinets, and finishes (e.g., granite, porcelain, stainless steel).",
      },
      { kind: "paragraph", text: "This limited warranty does not cover:" },
      {
        kind: "bullets",
        items: [
          "Normal wear, fading, or patina of materials exposed to outdoor environments.",
          "Cracks, efflorescence, or surface variation in natural stone or tile.",
          "Damage from misuse, neglect, impact, or improper cleaning.",
          "Moisture or salt-air corrosion common to coastal environments.",
        ],
      },
      {
        kind: "paragraph",
        text:
          "All manufacturer warranties will be transferred to Owner where possible. There are no other warranties, express or implied, including any implied warranty of merchantability or fitness for a particular purpose.",
      },
    ],
  },
  {
    heading: "ARTICLE 7 — MOLD, WEATHER, AND ENVIRONMENTAL CONDITIONS",
    segments: [
      {
        kind: "paragraph",
        text:
          "Owner acknowledges that Southwest Florida experiences high humidity, UV exposure, and frequent rain events. Contractor will take normal precautions but is not liable for expansion, fading, mildew, or weather-related wear inherent to outdoor construction.",
      },
    ],
  },
  {
    heading: "ARTICLE 8 — CHANGE ORDERS",
    segments: [
      {
        kind: "paragraph",
        text:
          "Any deviation from the approved estimate involving additional cost must be executed via written Change Order signed by both parties. Verbal changes are not valid or enforceable.",
      },
    ],
  },
  {
    heading: "ARTICLE 9 — OCCUPANCY AND USE",
    segments: [
      {
        kind: "paragraph",
        text:
          "Owner may not use or operate the outdoor kitchen until Contractor has been paid in full and utilities have been connected and tested. Early use without full payment constitutes acceptance of all work performed to that date.",
      },
    ],
  },
  {
    heading: "ARTICLE 10 — CLEANUP AND DAMAGE",
    segments: [
      {
        kind: "paragraph",
        text:
          "Contractor will remove construction debris and leave the job site broom-clean upon completion. Contractor is not responsible for damage to landscaping, pavers, or irrigation lines due to normal equipment access unless caused by gross negligence.",
      },
    ],
  },
  {
    heading: "ARTICLE 11 — LIEN LAW NOTICE (Florida Statute §713.015)",
    segments: [
      {
        kind: "paragraph",
        text:
          "NOTICE TO OWNER: According to Florida's Construction Lien Law (§713.001–713.37, Florida Statutes), those who work on your property or provide materials and are not paid in full have a right to enforce their claim for payment against your property. This is called a construction lien. To protect yourself, you should request a list of all subcontractors and suppliers that your contractor uses. If you pay your contractor directly, you may ask for a release of lien from those parties each time you make a payment.",
      },
    ],
  },
  {
    heading: "ARTICLE 12 — RIGHT TO CANCEL",
    segments: [
      {
        kind: "paragraph",
        text:
          "Pursuant to Florida law, Owner may cancel this contract by written notice within three (3) business days after signing. Cancellation notice must be delivered by certified mail or confirmed email to Contractor's business address listed above.",
      },
    ],
  },
  {
    heading: "ARTICLE 13 — ATTORNEY'S FEES AND VENUE",
    segments: [
      {
        kind: "paragraph",
        text:
          "In the event of any legal action to enforce this Agreement, the prevailing party shall recover reasonable attorney's fees and costs. Venue for any dispute shall be in {{county}} County, Florida.",
      },
    ],
  },
  {
    heading: "ARTICLE 14 — ENTIRE AGREEMENT",
    segments: [
      {
        kind: "paragraph",
        text:
          "This Agreement, together with its attached exhibits, represents the entire understanding between the parties. No verbal representations or prior agreements shall modify this contract. Amendments must be in writing and signed by both Owner and Contractor.",
      },
    ],
  },
];

const LUMP_SUM_SIGNATURES: ContractBlock[] = [
  { kind: "heading", text: "SIGNATURES" },
  {
    kind: "signature_block",
    role: "OWNER",
    lines: [
      "Signature: ____________________________ Date: ____________",
      "Printed Name: _________________________",
    ],
  },
  {
    kind: "signature_block",
    role: "CONTRACTOR",
    lines: [
      "Valor Construction, LLC",
      "By: Joshua Yates",
      "Title: Manager",
      "Date: ____________",
    ],
  },
  {
    kind: "signature_block",
    role: "NOTARY",
    lines: [
      "State of Florida  County of ____________________",
      "Sworn to and subscribed before me this ____ day of _________, 20___ by _______________________________.",
      "Notary Public: ____________________________",
      "My Commission Expires: ____________________",
    ],
  },
];

// =============================================================================
// COST PLUS — "CONSTRUCTION AGREEMENT" (template 2_12_24)
// =============================================================================

const COST_PLUS_TITLE = "CONSTRUCTION AGREEMENT";

const COST_PLUS_PREAMBLE: Seg[] = [
  {
    kind: "paragraph",
    text:
      "Articles of Agreement made and entered into this {{execution_day}} day of {{execution_month}}, {{execution_year}}, by and between {{owner_names}}, whose present address is: {{owner_mailing_address}} and Valor Construction, LLC, as Contractor.",
  },
];

// The SECOND article's fee sentence differs between cost_plus and CP+M; both
// variants are defined verbatim-adjacent and selected at assembly.
const FEE_SENTENCE_COST_PLUS =
  "Owner shall pay Contractor for the improvements of said property a sum equal to the actual cost of construction and Contractor's fee for profit & Management of {{profit_amount}} ({{profit_pct}}%) and Contractor's fee for overhead {{overhead_amount}} ({{overhead_pct}}%).";

const FEE_SENTENCE_CPM =
  "Owner shall pay Contractor for the improvements of said property a sum equal to the actual cost of construction, Contractor's fee for profit of {{profit_amount}} ({{profit_pct}}%), Contractor's fee for overhead of {{overhead_amount}} ({{overhead_pct}}%), and Contractor's fee for project management billed at the hourly rate of {{management_hourly_rate}} per hour as set forth in Article SECOND-A below.";

function costPlusArticles(variant: "cost_plus" | "cost_plus_management"): Article[] {
  const feeSentence = variant === "cost_plus" ? FEE_SENTENCE_COST_PLUS : FEE_SENTENCE_CPM;

  const articles: Article[] = [
    {
      heading: "FIRST",
      segments: [
        {
          kind: "paragraph",
          text:
            "The Contractor promises and agrees to the Owners that he will for the consideration hereinafter mentioned finish and deliver improvements to a residence on land known as {{strap_number}} ({{property_address}}) situated in {{county_upper}} COUNTY, State of Florida Owned by {{owner_names}}.",
        },
      ],
    },
    {
      heading: "SECOND",
      segments: [
        {
          kind: "paragraph",
          text:
            'That the Owners promise and agree to and with the Contractor that they will and shall in consideration of the agreements being executed and performed by the Contractor as specified, pay or cause to be paid to the Contractor per the detailed estimates (Estimate titled "{{estimate_title}}" dated {{estimate_date}}), hereinafter amended to these documents as the "Estimates & Specifications".',
        },
        {
          kind: "paragraph",
          text: "The estimated cost of improvements to said residence is {{cost_amount}}.",
        },
        {
          kind: "paragraph",
          text:
            feeSentence +
            ' Cost is estimated in Exhibit A. Each item in Exhibit A is an estimate and is not to be construed as an exact cost. This cost estimate is based upon yet to be chosen finish materials and allowances have been included herein. Owner and Contractor acknowledge that current market conditions pricing and lead times are fluctuating. For the purpose of this agreement "cost" shall mean all material, labor, reasonable Contractor overhead, subcontractor fees, government fees and utility charges related to the improvements of said property and any provider of labor, material or services that can record a lien under the Florida construction lien Law.',
        },
        { kind: "paragraph", text: "Owner will pay according to the following schedule:" },
        { kind: "draw_schedule" },
        {
          kind: "paragraph",
          onlyIfCompletionTerms: true,
          text:
            "Construction is estimated to commence on {{start_date}} and to reach completion within {{completion_days}} days thereafter, subject to the conditions of this agreement.",
        },
        {
          kind: "paragraph",
          text:
            "In addition, the Owner agrees to pay any and all change orders made during the construction process in full at the time the change is made. Furthermore, the Owner and Contractor agree to full disclosure of all hard costs of the project. The start date of construction will be the first day work is performed by Contractor. However, the Contractor cannot and will not be responsible for any damages or inconveniences caused to the Owners for failure to complete the residence specified herein within the above number of days regardless of the reason for such delay. Possession of the premises shall not be delivered to the Owners until the residence has been fully improved and the full contract prices have been paid to the Contractor. It is agreed that the Contractor will deliver a final bill to the Owners upon completion of the improvements, and that the Owners shall, within ten (10) days after receipt of said notice and completion of punch list, make final payment to the Contractor. If final payment is not paid to the Contractor after the 10th day, the final billing has been delivered to the Owners and punch list is complete, the full amount of the final payment will be charged an interest rate of 18% per annum until full payment has been paid to the Contractor. At the time of such final settlement an affidavit of \"no liens\" covering all materials and labor will be presented to the Owners by the Contractor. It is expressly understood and agreed that the Owners are not to occupy or otherwise take possession of the premises being improved pursuant to this contract prior to such final settlement unless written consent of such occupancy prior to settlement is granted to the Owners by the Contractor, and the Owners, prior to such occupancy, have paid in full contract price to the Contractor. In the event of a dispute under this contract, Attorney's fees and costs shall be awarded to the prevailing party, venue shall lie in {{county}} County, Florida.",
        },
      ],
    },
  ];

  if (variant === "cost_plus_management") {
    articles.push({
      heading: "SECOND-A: MANAGEMENT FEE",
      segments: [
        {
          kind: "paragraph",
          text:
            "In addition to the fees for profit and overhead stated above, Owner agrees to pay Contractor a management fee for the supervision, coordination, and administration of the improvements, billed at the rate of {{management_hourly_rate}} per hour for time actually incurred by Contractor's principals or project managers in the management of the project. Management time shall be documented and included in Contractor's periodic billings, and shall be payable on the same terms as other amounts due under this agreement. The management fee is billed as incurred; it is not an estimate or a cap, and total management charges will depend on the actual time required to manage the project.",
        },
      ],
    });
  }

  articles.push(
    {
      heading: "THIRD",
      segments: [
        {
          kind: "paragraph",
          text:
            "The contractor maintains a General Liability Insurance Policy. Owners will provide homeowners insurance to cover the existing structure. Contractor will furnish or cause subcontractors to have in place Workman's Compensation and General Liability Insurance.",
        },
      ],
    },
    {
      heading: "FOURTH",
      segments: [
        {
          kind: "paragraph",
          text:
            "MORTGAGE PURCHASE: If the Owners are financing the construction the Owner agrees to make application with an approved bonafide lending institution and to execute all necessary papers for a mortgage loan on the above-described property in an amount necessary to close. The Owners agree to pay the balance of the down payment over and above the mortgage amount upon notification by the Contractor. The Owners further agree to pay all loan cost including the cost of survey certificates, abstract or title insurance premium together with the amount owing the seller at the time of the closing. Intangible Tax with Documentary Stamps on the mortgage, all recording fees, and credit report and appraisal fees and loan charges made by the lending institution, including prepaid interest and interest during construction.",
        },
      ],
    },
    {
      heading: "FIFTH",
      segments: [
        {
          kind: "paragraph",
          text:
            "The Contractor guarantees all workmanship and material. Contractor does not warrant appliances and fixtures such as but not limited to refrigerators, washer/dryer, faucets, and lighting which are warrantied directly by the manufacturer. Contractor does not warrant any labor or materials supplied or paid for by owner. This guarantee is in exclusion of and in lieu of all other guarantees or warranties, and liability herein terminates one year from date of delivery only. All manufactures' warranties shall continue in force and effect according to their titles and will be assigned to Owners by Contractor to the extent possible. Purchaser may not assign this contract without the prior written consent to the Contractor. THERE ARE NO OTHER WARRANTIES, EXPRESSED OR IMPLIED, INCLUDING ANY IMPLIED WARRANTY OF MERCHANTABILITY, OF FITNESS FOR A PARTICULAR PURPOSE, OR OF HABITABILITY, EXCEPT AS MAY BE EXPRESSLY PROVIDED IN THE BUILDER'S LIMITED WARRANTY. NOTHING HEREIN SHALL BE DEEMED TO LIMIT ANY WARRANTY REQUIRED BY STATE OR FEDERAL LAW. It is an express condition precedent to the delivery, provision and enforcement of any warranties, express or implied, under this contract that Contractor has been paid the full contract price. If Contractor has not been paid the full contract price there are no warranties provided, and if Contractor is paid the full contract price at a time later than provided by the terms of this agreement, the warranties will be provided and take effect as of the date Contractor was to be paid the full contract price pursuant to the terms of this agreement.",
        },
      ],
    },
    {
      heading: "SIXTH",
      segments: [
        {
          kind: "paragraph",
          text:
            "OWNER ACKNOWLEDGES AND AGREES THAT BUILDER IS NOT AN INSURER OF OWNER'S PROPERTY OR THE PROPERTY OF OWNER'S GUESTS, LICENSEES, INVITEES, OR TENANTS, AND THAT THE BUILDER DOES NOT MAKE ANY GUARANTEE OR WARRANTY WHATSOEVER, NOR IS THERE ANY GUARANTEE OR WARRANTY INCLUDING, BUT NOT LIMITED TO, ANY IMPLIED WARRANTY OF MERCHANTABILITY OR FITNESS FOR A PARTICULAR PURPOSE FOR ANY SYSTEM INSTALLED IN THE RESIDENCE EXCEPT FOR THE WARRANTIES EXPRESSLY PROVIDED IN THIS CONTRACT, OR PROVIDED BY MATERIAL SUPPLIERS, APPLIANCE MANUFACTURERS AND SUBCONTRACTORS.",
        },
      ],
    },
    {
      heading: "SEVENTH",
      segments: [
        {
          kind: "paragraph",
          text:
            'IF THE IMPROVEMENTS CONSTRUCTED UNDER THIS CONTRACT INCLUDE A SWIMMING POOL, OWNER EXPRESSLY ACKNOWLEDGES THAT POOL MARCITE, DIAMOND BRITE, PEBBLE TEC AND OTHER POOL INTERIOR MATERIALS ARE NATURAL PRODUCTS AND UNIFORMITY OF COLOR AN APPEARANCE CANNOT BE GUARANTEED. SURFACES MAY APPEAR MOTTLED, "WAVY" OR UNEVEN UNDER DIFFERENT LIGHT SOURCES, PARTICULARLY AFTER THE POOL IS FILLED WITH WATER. THESE ARE NORMAL CONDITIONS AND ARE NOT A DEFECT.',
        },
      ],
    },
    {
      heading: "EIGHTH",
      segments: [
        {
          kind: "paragraph",
          text:
            "Owner acknowledges that Southwest Florida is an area of high humidity and high mold count. Mildew and mold are naturally occurring and are carried in the air. Contractor shall exercise reasonable and normal care to ensure that materials provided by suppliers that are incorporated into the premises are not visibly contaminated with mold or mildew and shall provide normal protection to the premises while under construction to safeguard from water and weather conditions. Contractor has no control over the manufacturing and storage practices of material suppliers and subcontractors, and Contractor expressly disclaims any liability for mold or mildew arising from air conditioning systems, materials supplied by material suppliers and subcontractors and normal exposure to the elements that are common in Southwest Florida.",
        },
      ],
    },
    {
      heading: "NINTH",
      segments: [
        {
          kind: "paragraph",
          text:
            "This is the entire agreement between the parties, and prior agreements, both oral and written, are void and of no effect. This agreement may only be modified in writing, signed by all parties. Such a writing would be a change order, a contract addendum, or a replacement contract.",
        },
      ],
    },
  );

  return articles;
}

const COST_PLUS_SIGNATURES: ContractBlock[] = [
  {
    kind: "paragraph",
    text:
      "IN WITNESS WHEREOF, the said parties to these present have hereunto set their hands and seals the day and year written above.",
  },
  {
    kind: "signature_block",
    role: "OWNER",
    lines: [
      "Signature: ______________________________ Date: __________",
      "Printed Name: __________________________________",
      "Signature: ______________________________ Date: __________",
      "Print: __________________________________",
    ],
  },
  {
    kind: "signature_block",
    role: "SIGNATORY",
    lines: [
      "Signature: ______________________________ Date: __________",
      "Printed Name: __________________________________",
    ],
  },
  {
    kind: "signature_block",
    role: "CONTRACTOR",
    lines: [
      "Valor Construction, LLC",
      "By: _____________________________________ Date: __________",
      "Printed Name: ______________________________",
    ],
  },
  {
    kind: "signature_block",
    role: "NOTARY",
    lines: [
      "State of Florida  County of ____________________",
      "Sworn to and subscribed before me this ____ day of _________, 20___ by _______________________________.",
      "Notary Public: ____________________________",
      "My Commission Expires: ____________________",
    ],
  },
  { kind: "spacer" },
  { kind: "paragraph", text: "Valor Construction, LLC" },
  { kind: "paragraph", text: "12404 Country Day Cir." },
  { kind: "paragraph", text: "Fort Myers, FL 33913" },
  { kind: "paragraph", text: "239-322-9789" },
];

// =============================================================================
// ASSEMBLY — templates + fill data -> render-ready blocks
// =============================================================================

function templateFor(type: ContractType): {
  title: string;
  preamble: Seg[];
  articles: Article[];
  signatures: ContractBlock[];
} {
  if (type === "lump_sum") {
    return {
      title: LUMP_SUM_TITLE,
      preamble: LUMP_SUM_PREAMBLE,
      articles: LUMP_SUM_ARTICLES,
      signatures: LUMP_SUM_SIGNATURES,
    };
  }
  return {
    title: COST_PLUS_TITLE,
    preamble: COST_PLUS_PREAMBLE,
    articles: costPlusArticles(type),
    signatures: COST_PLUS_SIGNATURES,
  };
}

function scopeItems(d: ContractFillData): string[] {
  const raw = (d.scopeDescription ?? "").split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
  return raw.length > 0 ? raw : ["As described in Exhibit A — Estimates & Specifications."];
}

function segToBlocks(seg: Seg, d: ContractFillData, map: TokenMap): ContractBlock[] {
  if (seg.kind === "draw_schedule") return [{ kind: "draw_schedule" }];
  if (seg.kind === "bullets") {
    const items = seg.fromScopeDescription ? scopeItems(d) : (seg.items ?? []);
    return [{ kind: "bullets", items: items.map((i) => fillTokens(i, map)) }];
  }
  // paragraph
  if (seg.onlyIfCompletionTerms && !d.includeCompletionTerms) return [];
  return [{ kind: "paragraph", text: fillTokens(seg.text, map) }];
}

/** Build the final, render-ready block list for a contract. NOTE for the layout:
 *  the notary blocks are rendered on all types per the owner's play-it-safe rule;
 *  the {draw_schedule} block renders the contract_draws rows (label | amount |
 *  % of total) with a Total Draws row. */
export function assembleContract(type: ContractType, d: ContractFillData): ContractBlock[] {
  const t = templateFor(type);
  const map = buildTokenMap(d);
  const blocks: ContractBlock[] = [{ kind: "title", text: t.title }];

  for (const seg of t.preamble) blocks.push(...segToBlocks(seg, d, map));

  for (const article of t.articles) {
    blocks.push({ kind: "heading", text: article.heading });
    for (const seg of article.segments) blocks.push(...segToBlocks(seg, d, map));
  }

  for (const block of t.signatures) {
    if (block.kind === "signature_block" && block.role === "NOTARY" && !d.includeNotary) {
      continue; // deviation 8: notary renders only when the contract opts in
    }
    if (block.kind === "paragraph") {
      blocks.push({ kind: "paragraph", text: fillTokens(block.text, map) });
    } else {
      blocks.push(block);
    }
  }
  return blocks;
}
