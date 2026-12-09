// Rebuilds the products index from the database. Run manually: npm run reindex
import { algoliasearch } from 'algoliasearch';
import { createClient } from '@supabase/supabase-js';

const algolia = algoliasearch(process.env.NEXT_PUBLIC_ALGOLIA_APP_ID!, process.env.ALGOLIA_ADMIN_WRITE_KEY!);
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

type Row = { id: number; vendor_id: string; title: string; description: string | null; price_cents: number; image_url: string | null };

const toPublicDoc = (r: Row) => ({
  objectID: String(r.id),
  vendor_id: r.vendor_id,
  title: r.title,
  description: r.description ?? '',
  price_cents: r.price_cents,
  image_url: r.image_url,
});

async function main() {
  const docs: ReturnType<typeof toPublicDoc>[] = [];
  let lastId = 0;
  for (;;) {
    const { data, error } = await db
      .from('products')
      .select('id, vendor_id, title, description, price_cents, image_url')
      .eq('is_published', true)
      .gt('id', lastId)
      .order('id')
      .limit(1000);
    if (error) throw error;
    if (!data.length) break;
    docs.push(...data.map(toPublicDoc));
    lastId = data[data.length - 1].id;
  }
  // replaces the whole index atomically, so stale records disappear too
  await algolia.replaceAllObjects({ indexName: 'products', objects: docs });
  console.log(`reindexed ${docs.length} products`);
}

main().catch((e) => { console.error(e); process.exit(1); });
