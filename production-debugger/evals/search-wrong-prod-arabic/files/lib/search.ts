export type Product = {
  id: string;
  name_en: string | null;
  name_ar: string | null;
  category: string | null;
  price_piasters: number;
  active: boolean;
};

function score(p: Product, q: string): number {
  const query = q.toLowerCase().trim();
  let s = 0;
  if (p.name_en.toLowerCase().includes(query)) s += 2;
  if (p.name_ar.includes(query)) s += 2;
  if (p.category && p.category.toLowerCase().includes(query)) s += 1;
  return s;
}

export function searchProducts(products: Product[], q: string, limit = 20): Product[] {
  if (!q.trim()) return [];
  try {
    return products
      .filter((p) => p.active)
      .map((p) => ({ p, s: score(p, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map((x) => x.p);
  } catch {
    // never show an empty page
    return products.slice(0, limit);
  }
}
