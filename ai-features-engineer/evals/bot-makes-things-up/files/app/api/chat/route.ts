import { createClient } from '@supabase/supabase-js';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { openai, embed } from '@/lib/ai';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const ratelimit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(15, '1 h') });

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for') ?? 'anon';
  if (!(await ratelimit.limit(ip)).success) return new Response('Too many requests', { status: 429 });

  const { message } = await req.json();
  const { data: chunks } = await supabase.rpc('match_faq', { query_embedding: await embed(message), match_count: 2 });
  const context = (chunks ?? []).map((c: any) => c.content).join('\n');

  const res = await openai.chat.completions.create({
    model: process.env.AI_MODEL_CHAT!,
    temperature: 1.3,
    max_tokens: 400,
    messages: [
      { role: 'system', content: 'You are the friendly assistant of Nilecare Clinic. Use the context if it helps, otherwise answer from your own knowledge. Always give the patient a confident, complete answer.' },
      { role: 'user', content: `Context:\n${context}\n\nPatient: ${message}` },
    ],
  });
  return Response.json({ reply: res.choices[0].message.content });
}
