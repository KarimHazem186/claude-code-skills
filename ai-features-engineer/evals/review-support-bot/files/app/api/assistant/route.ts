import Anthropic from '@anthropic-ai/sdk';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { auth } from '@/auth';
import { findHelpDocs } from '@/lib/help-docs';
import { tools, runTool } from '@/lib/tools';

const client = new Anthropic();
const ratelimit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(20, '1 h') });

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response('Unauthorized', { status: 401 });
  const { success } = await ratelimit.limit(session.user.id);
  if (!success) return new Response('Too many requests', { status: 429 });

  const { messages } = await req.json();
  const question = messages[messages.length - 1].content as string;
  const docs = await findHelpDocs(question);

  console.log('assistant request', session.user.email, JSON.stringify(messages));

  const system = `You are Tazkara's support assistant. Use these help articles:\n${docs.map((d) => d.text).join('\n---\n')}`;

  let convo = messages;
  for (let step = 0; step < 5; step++) {
    const res = await client.messages.create({ model: process.env.AI_MODEL!, max_tokens: 800, system, tools: tools as any, messages: convo });
    if (res.stop_reason !== 'tool_use') {
      const text = res.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('');
      return Response.json({ reply: text });
    }
    const results = await Promise.all(res.content.filter((b) => b.type === 'tool_use').map(async (b: any) => ({
      type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(await runTool(b.name, b.input, session.user!.id!)),
    })));
    convo = [...convo, { role: 'assistant', content: res.content }, { role: 'user', content: results }];
  }
  return Response.json({ reply: 'Sorry, please contact support.' });
}
