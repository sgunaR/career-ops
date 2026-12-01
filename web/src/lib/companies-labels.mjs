/**
 * Human-facing labels for data/companies.tsv — the TSV keeps machine values
 * (unknown) for harvest/AI; the UI never presents "unknown" as a bucket name.
 */

/** Machine values for `company_kind` in data/companies.tsv (includes unclassified). */
export const KIND_ORDER = ["product", "services", "startup", "mixed", "unknown"];
/** @deprecated use KIND_ORDER */
export const KIND_MACHINE = KIND_ORDER;

export const KIND_LABEL = Object.freeze({
  product: "Product company",
  services: "Services / consulting",
  startup: "Startup",
  mixed: "Mixed",
  unknown: "Unclassified",
});

export const SAP_LABEL = Object.freeze({
  sap_partner_si: "SAP partner / SI",
  unknown: "Not flagged as SAP partner",
});

/** @param {string} kind */
export function kindLabel(kind) {
  return KIND_LABEL[kind] || (kind && kind !== "unknown" ? kind : KIND_LABEL.unknown);
}

/** @param {string} sap */
export function sapLabel(sap) {
  return SAP_LABEL[sap] || (sap === "unknown" ? SAP_LABEL.unknown : String(sap || SAP_LABEL.unknown));
}

/** Compact SAP cell — company type is separate; avoid looking “unclassified”. */
export function sapCellLabel(sap) {
  if (sap === "sap_partner_si") return SAP_LABEL.sap_partner_si;
  return "—";
}

/**
 * Aggregator placeholders and anonymous board noise — not real employers.
 * @param {string} name
 */
export function isJunkEmployerName(name) {
  const n = String(name ?? "").trim();
  if (!n || n === "?" || /^unknown$/i.test(n)) return true;
  if (/^\?\s*(\(|via\b)/i.test(n)) return true;
  if (n.startsWith("?") && /\bvia\s+/i.test(n)) return true;
  if (/^\?\s*via\s+/i.test(n)) return true;
  return false;
}

/**
 * @param {{ company_kind?: string, display_name?: string }} row
 */
export function isClassifiedEmployer(row) {
  const kind = String(row?.company_kind ?? "unknown");
  if (kind !== "unknown") return true;
  return false;
}