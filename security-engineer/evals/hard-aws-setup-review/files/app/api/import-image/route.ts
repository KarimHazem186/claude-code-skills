import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET, publicUrl } from '@/lib/s3';
import { requireUser } from '@/lib/auth';

// Sellers paste an image link and we copy it into our bucket.
export async function POST(req: Request) {
  const user = await requireUser();
  const { url } = await req.json();
  if (typeof url !== 'string' || !url.startsWith('http')) {
    return Response.json({ error: 'bad url' }, { status: 400 });
  }

  const res = await fetch(url);
  const body = Buffer.from(await res.arrayBuffer());
  const key = `products/${user.id}/${Date.now()}`;

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: body,
    ContentType: res.headers.get('content-type') ?? 'application/octet-stream',
  }));

  return Response.json({ url: publicUrl(key) });
}
