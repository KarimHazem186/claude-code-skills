import { supabase } from '@/lib/supabase'

export default async function Dashboard() {
  const { data: contacts } = await supabase.from('contacts').select('*').order('created_at', { ascending: false }).limit(10)
  const { data: deals } = await supabase.from('deals').select('*').eq('stage', 'open').limit(10)
  const { data: tasks } = await supabase.from('tasks').select('*').eq('done', false).limit(10)
  const { data: notes } = await supabase.from('notes').select('*').order('created_at', { ascending: false }).limit(5)

  return (
    <main>
      <section><h2>Recent contacts</h2>{contacts?.map((c) => <p key={c.id}>{c.name}</p>)}</section>
      <section><h2>Open deals</h2>{deals?.map((d) => <p key={d.id}>{d.title}</p>)}</section>
      <section><h2>Tasks</h2>{tasks?.map((t) => <p key={t.id}>{t.title}</p>)}</section>
      <section><h2>Notes</h2>{notes?.map((n) => <p key={n.id}>{n.body}</p>)}</section>
    </main>
  )
}
