import { PostHog } from 'posthog-node';

export const posthog = new PostHog(process.env.POSTHOG_API_KEY!, { host: process.env.POSTHOG_HOST });

export function identifyUser(userId: string, props: { city?: string; signup_source?: string }) {
  posthog.identify({ distinctId: userId, properties: props });
}
