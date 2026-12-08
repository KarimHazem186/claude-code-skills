import OpenAI from 'openai';
export const openai = new OpenAI();
export async function embed(text: string) {
  const r = await openai.embeddings.create({ model: process.env.AI_EMBED_MODEL!, input: text });
  return r.data[0].embedding;
}
