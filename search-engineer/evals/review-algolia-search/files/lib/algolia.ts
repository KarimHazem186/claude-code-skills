import { algoliasearch } from 'algoliasearch';

// one client for the whole app (browser + server)
export const algolia = algoliasearch(
  process.env.NEXT_PUBLIC_ALGOLIA_APP_ID!,
  process.env.NEXT_PUBLIC_ALGOLIA_ADMIN_KEY!,
);
