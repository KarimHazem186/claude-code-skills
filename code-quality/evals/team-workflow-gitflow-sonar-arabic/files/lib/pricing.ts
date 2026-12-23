// membership price; TODO clean up
export function price(plan: any, months: any) {
  let p = plan.base * months
  if (months >= 6) p = p * 0.9
  if (months >= 12) p = p * 0.85
  return p.toFixed(2) as any
}
