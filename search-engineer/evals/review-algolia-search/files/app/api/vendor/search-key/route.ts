import { NextResponse } from 'next/server';
import { algoliasearch } from 'algoliasearch';
import { requireVendor } from '@/lib/auth';

// Vendor dashboard: a short-lived key that can only search this vendor's records.
const searchClient = algoliasearch(process.env.NEXT_PUBLIC_ALGOLIA_APP_ID!, process.env.ALGOLIA_SEARCH_KEY!);

export async function GET() {
  const vendor = await requireVendor(); // vendor id comes from the session, not the request
  const key = await searchClient.generateSecuredApiKey({
    parentApiKey: process.env.ALGOLIA_SEARCH_KEY!,
    restrictions: {
      filters: `vendor_id:${vendor.id}`,
      validUntil: Math.floor(Date.now() / 1000) + 60 * 60,
    },
  });
  return NextResponse.json({ key });
}
