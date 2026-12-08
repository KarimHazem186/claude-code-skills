import Link from 'next/link';

// first version of the header, replaced by Header.tsx
export function OldHeader() {
  return (
    <div className="header">
      <Link href="/">Home</Link>
    </div>
  );
}
