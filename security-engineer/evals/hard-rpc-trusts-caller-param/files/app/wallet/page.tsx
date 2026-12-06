import { createClient } from '@/lib/supabase/server'

export default async function WalletPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: wallet } = await supabase.from('wallets').select('balance').eq('user_id', user!.id).single()
  return <main><h1>Your balance: {wallet?.balance ?? 0} credits</h1></main>
}
