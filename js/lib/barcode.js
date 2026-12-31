/** Barcode helpers. */

/**
 * Expand an 8-digit UPC-E code to its 12-digit UPC-A form.
 *
 * Product databases list products by UPC-A/EAN-13, so a scanned UPC-E
 * must be expanded before lookup. EAN-8 codes are also 8 digits, so only
 * call this when the scanner reported the UPC-E format.
 *
 * @param code - Eight digits: number system, six data digits, check digit.
 * @returns The UPC-A code, or null if the input isn't a UPC-E code.
 */
export function upcEToUpcA(code) {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const d = code.split('');
  const [ns, d1, d2, d3, d4, d5, d6, check] = d;
  let body;
  if (d6 <= '2') body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  return `${ns}${body}${check}`;
}
