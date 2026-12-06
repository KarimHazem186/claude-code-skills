import { createClient } from '@/lib/supabase/server'

export default async function NotesPage() {
  const supabase = await createClient()
  const { data: notes } = await supabase.from('notes').select('id, body, created_at').order('created_at', { ascending: false }).limit(50)
  return <ul>{notes?.map((n) => <li key={n.id}>{n.body}</li>)}</ul>
}
