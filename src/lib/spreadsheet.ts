/**
 * Spreadsheet formula-injection guard for Excel exports.
 *
 * Text cells whose content begins with =, +, -, @, tab or CR can be
 * interpreted as formulas/DDE by some spreadsheet applications when a
 * workbook is opened or re-imported. Prefixing a single quote forces
 * text interpretation (OWASP spreadsheet-injection guidance).
 */
const FORMULA_LEADING_CHARS = ['=', '+', '-', '@', '\t', '\r']

export function neutralizeSpreadsheetFormula(value: string): string {
  if (value.length > 0 && FORMULA_LEADING_CHARS.includes(value[0])) return `'${value}`
  return value
}
