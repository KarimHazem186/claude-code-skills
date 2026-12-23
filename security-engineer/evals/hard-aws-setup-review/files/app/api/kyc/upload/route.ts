import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET, publicUrl } from '@/lib/s3';
import { requireUser } from '@/lib/auth';

// Customers upload the front of their national ID card for verification.
export async function POST(req: Request) {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get('file') as File;
  const key = `kyc/${user.id}/national-id.jpg`;

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: Buffer.from(await file.arrayBuffer()),
    ContentType: file.type,
  }));

  return Response.json({ url: publicUrl(key) });
}
