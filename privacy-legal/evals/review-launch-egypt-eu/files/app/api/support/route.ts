import OpenAI from 'openai';
import { getSessionUser } from '../../../lib/session';

const openai = new OpenAI();

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response('Unauthorized', { status: 401 });
  const { question } = await req.json();

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'You are Tadreeb support. Be friendly.' },
      { role: 'user', content: `Student: ${user.fullName}, email ${user.email}, phone ${user.phone}, city ${user.city}. Question: ${question}` },
    ],
  });
  return Response.json({ answer: completion.choices[0].message.content });
}
