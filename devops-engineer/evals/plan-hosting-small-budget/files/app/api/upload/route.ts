import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get('file') as File;
  const bytes = Buffer.from(await file.arrayBuffer());
  const name = `${crypto.randomUUID()}.jpg`;
  await writeFile(path.join(process.cwd(), 'public', 'uploads', name), bytes);
  return Response.json({ url: `/uploads/${name}` });
}
