import { describe, it, expect } from 'vitest';
import seed from '../data/seed.json';
import { searchProducts, type Product } from '../lib/search';

describe('searchProducts', () => {
  it('finds coffee products', () => {
    const r = searchProducts(seed as Product[], 'coffee');
    expect(r.map((p) => p.id)).toEqual(['p1', 'p3']);
  });
  it('returns nothing for an empty query', () => {
    expect(searchProducts(seed as Product[], '  ')).toEqual([]);
  });
});
