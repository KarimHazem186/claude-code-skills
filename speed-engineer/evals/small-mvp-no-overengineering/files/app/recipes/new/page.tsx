'use client'
import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default function NewRecipePage() {
  const [title, setTitle] = useState('')
  const [steps, setSteps] = useState('')

  async function save() {
    await supabase.from('recipes').insert({ title, steps })
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <textarea value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Steps" />
      <button type="submit">Save</button>
    </form>
  )
}
