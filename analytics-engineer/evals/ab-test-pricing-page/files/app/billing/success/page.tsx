'use client';
import { useEffect } from 'react';
import posthog from 'posthog-js';
import { useSearchParams } from 'next/navigation';

export default function BillingSuccess() {
  const params = useSearchParams();
  useEffect(() => {
    posthog.capture('subscription_started', { plan: params.get('plan') });
  }, [params]);
  return <p>شكراً! اشتراكك بيتفعّل.</p>;
}
