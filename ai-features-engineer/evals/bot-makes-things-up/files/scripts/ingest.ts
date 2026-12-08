import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { embed } from '../lib/ai';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function main() {
  const md = fs.readFileSync('content/faq.md', 'utf8');
  const sections = md.split(/^# /m).filter(Boolean).map((s) => {
    const [title, ...rest] = s.split('\n');
    return { title: title.trim(), content: rest.join('\n').trim() };
  });
  await supabase.from('faq_chunks').delete().neq('id', 0);
  for (const s of sections) {
    const embedding = await embed(s.title);
    await supabase.from('faq_chunks').insert({ title: s.title, content: s.content, embedding });
  }
  console.log(`ingested ${sections.length} sections`);
}
main();
