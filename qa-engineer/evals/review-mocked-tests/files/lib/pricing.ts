// price per item in piastres; express service adds 50%
export function orderPrice(items: { price: number; qty: number }[], express: boolean) {
  const base = items.reduce((s, i) => s + i.price * i.qty, 0);
  return express ? base * 1.05 : base;
}
