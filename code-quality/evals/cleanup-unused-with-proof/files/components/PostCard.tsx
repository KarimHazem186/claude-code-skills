import Link from 'next/link';
import { formatDate } from '@/lib/format';

export function PostCard({ id, title, publishedAt }: { id: string; title: string; publishedAt: string }) {
  return (
    <Link href={`/posts/${id}`} className="block border-b py-3">
      <h2 className="font-semibold">{title}</h2>
      <p className="text-sm text-gray-500">{formatDate(publishedAt)}</p>
    </Link>
  );
}
