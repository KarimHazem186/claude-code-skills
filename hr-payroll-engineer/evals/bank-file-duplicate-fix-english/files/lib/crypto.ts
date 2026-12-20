import { createDecipheriv } from 'node:crypto';

// v1:iv:tag:ciphertext (AES-256-GCM), key from env
export function decrypt(value: string): string {
  const [, iv, tag, data] = value.split(':');
  const key = Buffer.from(process.env.FIELD_KEY ?? '', 'base64');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}
