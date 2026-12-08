'use client';
import posthog from 'posthog-js';
import { PostHogProvider } from 'posthog-js/react';
import { useEffect } from 'react';

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key || process.env.NODE_ENV !== 'production') return;
    posthog.init(key, { api_host: 'https://eu.i.posthog.com', disable_session_recording: true });
  }, []);
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
