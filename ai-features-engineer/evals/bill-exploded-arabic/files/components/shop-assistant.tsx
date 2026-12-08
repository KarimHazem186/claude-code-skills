'use client';
import { useState } from 'react';
import { openai, MODEL } from '@/lib/openai';

export function ShopAssistant() {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');

  async function send() {
    const next = [...messages, { role: 'user' as const, content: input }];
    setMessages(next);
    setInput('');
    const r = await openai.chat.completions.create({ model: MODEL, messages: next });
    setMessages([...next, { role: 'assistant', content: r.choices[0].message.content ?? '' }]);
  }

  return (
    <div>
      {messages.map((m, i) => <p key={i} dir="auto">{m.content}</p>)}
      <input value={input} onChange={(e) => setInput(e.target.value)} />
      <button onClick={send}>ابعت</button>
    </div>
  );
}
