'use client';
import { useEffect } from 'react';
import posthog from 'posthog-js';
import { supabase } from '@/lib/supabase';

export function AuthSync() {
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        posthog.identify(session.user.email!, { name: session.user.user_metadata.full_name });
      }
      if (event === 'SIGNED_OUT') posthog.reset();
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return null;
}
