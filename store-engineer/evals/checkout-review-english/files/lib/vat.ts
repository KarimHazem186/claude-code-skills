export const VAT_RATE = 0.14;

// total is in EGP (e.g. 1499.99)
export function computeVat(total: number): number {
  return parseFloat((total * VAT_RATE).toFixed(2));
}
