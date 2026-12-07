import { createClient } from '@supabase/supabase-js';
// used by the booking page to read all appointments quickly
export const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!);
