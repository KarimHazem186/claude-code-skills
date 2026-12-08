'use client';
import { useState } from 'react';

export default function HelpPage() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');

  async function ask() {
    const companyId = localStorage.getItem('companyId');
    const r = await fetch('/api/ask', { method: 'POST', body: JSON.stringify({ question, companyId }) });
    setAnswer((await r.json()).answer);
  }

  return (
    <main>
      <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="اسأل عن أي سياسة..." />
      <button onClick={ask}>Ask</button>
      <p dir="auto">{answer}</p>
    </main>
  );
}
