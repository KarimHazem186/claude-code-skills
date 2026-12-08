import Link from 'next/link';
import clsx from 'clsx';

export function Header() {
  return (
    <header className={clsx('border-b p-4')}>
      <Link href="/">Blog</Link> · <Link href="/about">About</Link>
    </header>
  );
}
