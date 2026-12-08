'use client';
import { useEffect, useState } from 'react';
import { openai, MODEL } from '@/lib/openai';

// Writes a nice Arabic description for each product when the page opens
export function ProductDescription({ name, specs }: { name: string; specs: string }) {
  const [text, setText] = useState('');

  useEffect(() => {
    openai.chat.completions
      .create({
        model: MODEL,
        messages: [
          { role: 'system', content: 'اكتب وصف تسويقي جذاب للمنتج بالعامية المصرية.' },
          { role: 'user', content: `${name}\n${specs}` },
        ],
      })
      .then((r) => setText(r.choices[0].message.content ?? ''));
  });

  return <p dir="auto">{text || '...'}</p>;
}
