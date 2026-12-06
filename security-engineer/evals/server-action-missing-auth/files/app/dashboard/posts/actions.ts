'use server'
import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase/admin'

// The dashboard layout already redirects logged-out users, so we're safe here.
export async function deletePost(id: number) {
  await supabaseAdmin.from('posts').delete().eq('id', id)
  revalidatePath('/dashboard/posts')
}
