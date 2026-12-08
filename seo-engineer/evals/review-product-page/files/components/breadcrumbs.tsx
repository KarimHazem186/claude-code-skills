'use client';
import { useRouter } from 'next/navigation';

export function Breadcrumbs({ trail }: { trail: { name: string; path: string }[] }) {
  const router = useRouter();
  return (
    <nav className="text-sm">
      {trail.map((t) => (
        <span key={t.path} className="cursor-pointer hover:underline" onClick={() => router.push(t.path)}>
          {t.name} /{' '}
        </span>
      ))}
    </nav>
  );
}
