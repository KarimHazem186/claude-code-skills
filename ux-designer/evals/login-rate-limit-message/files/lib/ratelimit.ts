// Shared store (Upstash Redis) so it works across serverless instances.
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
export const loginLimit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(5, '10 m'), prefix: 'login' });
