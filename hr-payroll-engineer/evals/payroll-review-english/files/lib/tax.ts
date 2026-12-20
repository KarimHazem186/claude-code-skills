// Annual income tax brackets (EGP). Update every January.
export const TAX_BRACKETS: [number, number][] = [
  [35000, 0],
  [65000, 0.1],
  [100000, 0.15],
  [250000, 0.2],
  [Infinity, 0.25],
];

export function annualTax(income: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of TAX_BRACKETS) {
    if (income > lower) tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}
