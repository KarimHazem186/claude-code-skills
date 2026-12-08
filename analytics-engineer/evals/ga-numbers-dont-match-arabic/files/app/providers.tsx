'use client';
import { GoogleAnalytics } from '@next/third-parties/google';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID!} />
    </>
  );
}
