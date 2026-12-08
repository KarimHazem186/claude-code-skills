import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { toSlug } from '../lib/slug';

const env = z.object({ NEXT_PUBLIC_SUPABASE_URL: z.string().url(), SUPABASE_SERVICE_ROLE_KEY: z.string() }).parse(process.env);
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

async function main() {
  const title = 'Hello world';
  await supabase.from('posts').insert({ title, slug: toSlug(title), body: 'First post' });
  console.log('seeded');
}

main();
