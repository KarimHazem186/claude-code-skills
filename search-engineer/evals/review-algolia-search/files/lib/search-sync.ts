import { algolia } from './algolia';

type Product = {
  id: number; vendor_id: string; title: string; description: string | null; price_cents: number;
  cost_cents: number; supplier_phone: string | null; is_published: boolean; image_url: string | null;
};
type Customer = { id: string; vendor_id: string; full_name: string; email: string; phone: string };

export async function syncProduct(p: Product) {
  await algolia.saveObject({
    indexName: 'products',
    body: {
      objectID: String(p.id),
      vendor_id: p.vendor_id,
      title: p.title,
      description: p.description,
      price_cents: p.price_cents,
      cost_cents: p.cost_cents,
      supplier_phone: p.supplier_phone,
      image_url: p.image_url,
    },
  });
}

export async function syncCustomer(c: Customer) {
  await algolia.saveObject({
    indexName: 'customers',
    body: { objectID: c.id, vendor_id: c.vendor_id, full_name: c.full_name, email: c.email, phone: c.phone },
  });
}
