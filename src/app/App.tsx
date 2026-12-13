import { useEffect, useState } from 'react';
import { FormPage } from '../features/forms/FormPage';
import type { Screen } from '../features/forms/operations';

const clients = [
  { id: 'cliente-a', label: 'Client A' },
  { id: 'cliente-b', label: 'Client B' },
];

const screens: { id: Screen; label: string }[] = [
  { id: 'production-order', label: 'Production Order' },
  { id: 'quality-inspection', label: 'Quality Inspection' },
];

function clientFromUrl(): string {
  const requested = new URLSearchParams(window.location.search).get('client');
  return clients.find(({ id }) => id === requested)?.id ?? clients[0].id;
}

export function App() {
  const [screen, setScreen] = useState<Screen>('production-order');
  const [clientId, setClientId] = useState(clientFromUrl);

  useEffect(() => {
    function restoreClient() {
      setClientId(clientFromUrl());
    }
    window.addEventListener('popstate', restoreClient);
    return () => window.removeEventListener('popstate', restoreClient);
  }, []);

  function selectClient(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set('client', id);
    window.history.pushState(null, '', url);
    setClientId(id);
  }

  return (
    <div className="layout">
      <header className="shellbar">
        <img className="shellbar-logo" src="/brainr-logo.svg" alt="BRAINR" />
        <label className="client-picker">
          Client
          <select value={clientId} onChange={(event) => selectClient(event.target.value)}>
            {clients.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
      </header>

      <nav className="tabs" aria-label="Forms">
        {screens.map(({ id, label }) => (
          <button type="button" className={screen === id ? 'tab active' : 'tab'}
            aria-current={screen === id ? 'page' : undefined} onClick={() => setScreen(id)} key={id}>
            {label}
          </button>
        ))}
      </nav>

      <main className="content">
        <FormPage key={`${clientId}/${screen}`} clientId={clientId} screen={screen} />
      </main>
    </div>
  );
}
