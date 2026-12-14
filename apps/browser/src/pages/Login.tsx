import { loginAs } from '../api/client';

export default function Login({ onLogin }: { onLogin: () => void }) {
  async function signIn(user: string) {
    await loginAs(user);
    onLogin();
  }
  return (
    <section>
      <h1>Penetration Testing</h1>
      <p>Sign in to submit a scope and read reports.</p>
      <button onClick={() => signIn('alice')}>Sign in as Alice</button>{' '}
      <button onClick={() => signIn('bob')}>Sign in as Bob</button>
    </section>
  );
}
