import { useState } from 'react';
import { api } from '../api/client';

export default function ChatPanel() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<string[]>([]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    try {
      const result = await api<{ message?: string }>('/chat', {
        method: 'POST',
        body: JSON.stringify({ query, response_mode: 'blocking' })
      });
      setMessages((current) => [...current, `> ${query}`, result.message ?? 'sent']);
      setQuery('');
    } catch (err) {
      setMessages((current) => [...current, `error: ${(err as Error).message}`]);
    }
  }

  return (
    <section>
      <h2>Assistant</h2>
      <ul>
        {messages.map((message, index) => (
          <li key={index}>{message}</li>
        ))}
      </ul>
      <form onSubmit={send}>
        <input aria-label="Chat message" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit">Send</button>
      </form>
    </section>
  );
}
