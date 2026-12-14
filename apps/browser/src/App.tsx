import { useEffect, useRef, useState } from 'react';
import { api, logout } from './api/client';
import { useSession } from './auth/Session';
import Login from './pages/Login';
import ScopeForm from './pages/ScopeForm';
import Runs from './pages/Runs';
import Report from './pages/Report';
import ChatPanel from './components/ChatPanel';

export default function App() {
  const { me, loading } = useSession();
  const [scopeHash, setScopeHash] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    api<{ scope_hash: string }>('/scopes/current')
      .then((scope) => {
        if (!submitting.current) setScopeHash(scope.scope_hash);
      })
      .catch(() => undefined);
  }, []);

  function onApproved(hash: string) {
    submitting.current = hash === '';
    setScopeHash(hash);
  }

  if (loading) return <p>Loading…</p>;
  if (!me) return <Login onLogin={() => window.location.reload()} />;

  return (
    <main>
      <header>
        <strong>Penetration Testing</strong> — {me.display_name} ({me.slug})
        <button
          onClick={() => {
            void logout().then(() => window.location.reload());
          }}
        >
          Sign out
        </button>
      </header>
      <ScopeForm onApproved={onApproved} />
      {scopeHash && <p className="muted">Approved scope: {scopeHash.slice(0, 12)}…</p>}
      <Runs scopeHash={scopeHash} />
      <Report />
      <ChatPanel />
    </main>
  );
}
