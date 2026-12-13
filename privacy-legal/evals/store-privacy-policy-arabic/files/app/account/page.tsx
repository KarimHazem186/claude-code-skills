'use client';
import { useState } from 'react';
import { supabase } from '../../lib/supabase';

export default function Account() {
  const [birthDate, setBirthDate] = useState('');

  async function save() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('profiles').update({ birth_date: birthDate || null }).eq('id', user.id);
  }

  return (
    <section>
      <h2>حسابي</h2>
      <label>تاريخ الميلاد (اختياري)
        <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
      </label>
      <button onClick={save}>حفظ</button>
    </section>
  );
}
