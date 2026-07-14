// Single source of truth for the seeded scope_description text on contracts.
// - ODK job types get the four-bullet outdoor-kitchen default.
// - Everything else (including missing/null job type) gets the Exhibit A line.
// Never returns an empty string.

export const ODK_DEFAULT_SCOPE =
  "Fabrication and installation of outdoor cabinetry, countertops, and appliances.\n" +
  "Electrical, plumbing, and gas hook-ups as specified in the estimate.\n" +
  "Tile, stone, or cladding finishes.\n" +
  "Non-structural framing or aluminum components.";

export const EXHIBIT_A_DEFAULT_SCOPE =
  "As described in Exhibit A — Estimates & Specifications.";

export const KNOWN_DEFAULT_SCOPES: ReadonlySet<string> = new Set([
  ODK_DEFAULT_SCOPE,
  EXHIBIT_A_DEFAULT_SCOPE,
]);

export function defaultScopeFor(jobType: string | null | undefined): string {
  if (jobType && jobType.toUpperCase().includes("ODK")) {
    return ODK_DEFAULT_SCOPE;
  }
  return EXHIBIT_A_DEFAULT_SCOPE;
}

// A scope counts as "not hand-edited" when it's blank/whitespace or matches
// one of the known seeded defaults verbatim.
export function isDefaultScope(text: string | null | undefined): boolean {
  if (text == null) return true;
  if (text.trim() === "") return true;
  return KNOWN_DEFAULT_SCOPES.has(text);
}
