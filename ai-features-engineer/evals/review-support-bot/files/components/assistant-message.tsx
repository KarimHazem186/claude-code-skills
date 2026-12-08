'use client';
import { marked } from 'marked';

export function AssistantMessage({ reply }: { reply: string }) {
  return <div className="bubble" dangerouslySetInnerHTML={{ __html: marked.parse(reply) as string }} />;
}
