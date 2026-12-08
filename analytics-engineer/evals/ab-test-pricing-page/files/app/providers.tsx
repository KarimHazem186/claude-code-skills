'use client';
import posthog from 'posthog-js';
import { PostHogProvider } from 'posthog-js/react';
import { useEffect } from 'react';

export function Providers({ children, userId }: { children: React.ReactNode; userId: string | null }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key || process.env.NODE_ENV !== 'production') return;
    if (!posthog.__loaded) posthog.init(key, { api_host: 'https://eu.i.posthog.com', ui_host: 'https://eu.posthog.com' });
    if (userId) posthog.identify(userId);
    else posthog.reset();
  }, [userId]);
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
