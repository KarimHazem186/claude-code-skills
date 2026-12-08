import { createClient } from '@supabase/supabase-js';

// used by the admin tab to approve sellers and remove listings
export const adminClient = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!,
);

export async function approveSeller(sellerId: string) {
  return adminClient.from('sellers').update({ approved: true }).eq('id', sellerId);
}

export async function removeListing(listingId: string) {
  return adminClient.from('listings').delete().eq('id', listingId);
}
