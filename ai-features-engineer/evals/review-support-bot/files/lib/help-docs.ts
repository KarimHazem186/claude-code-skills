import fs from 'node:fs/promises';
import path from 'node:path';

// Help articles are markdown files; organizers can also submit FAQ text for their event pages,
// which is saved into content/help as well.
export async function findHelpDocs(question: string) {
  const dir = path.join(process.cwd(), 'content/help');
  const files = await fs.readdir(dir);
  const words = question.toLowerCase().split(/\s+/);
  const docs = await Promise.all(files.map(async (f) => ({ name: f, text: await fs.readFile(path.join(dir, f), 'utf8') })));
  return docs.filter((d) => words.some((w) => w.length > 3 && d.text.toLowerCase().includes(w))).slice(0, 3);
}
