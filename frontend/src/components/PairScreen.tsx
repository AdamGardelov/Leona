import { useState } from 'react';
import { send, errorText } from '../api';
import { Mark } from '../icons';
import { ErrorAlert } from './ErrorAlert';

// Shown on other devices until they are paired with a code from the computer.
export function PairScreen() {
  const failedLink = new URLSearchParams(window.location.search).get('pairing') === 'failed';
  const [code, setCode] = useState('');
  const [error, setError] = useState(
    failedLink ? 'Länken har gått ut eller är redan använd. Skapa en ny kod.' : '',
  );
  const [busy, setBusy] = useState(false);

  async function pair() {
    setBusy(true);
    setError('');
    try {
      await send('/pair', 'POST', { code: code.trim() });
      window.location.replace('/');
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <main className="pair-screen">
      <Mark size={56} />
      <h1>Koppla den här enheten</h1>
      <p>
        Öppna Leona på datorn, gå till Inställningar › Mobilåtkomst och skapa en kod. Skriv den här,
        eller öppna länken som visas.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void pair();
        }}
      >
        <label htmlFor="pair-code">Kod</label>
        <input
          id="pair-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <button className="primary" disabled={busy || code.length !== 6}>
          Koppla
        </button>
      </form>
      <ErrorAlert error={error} />
    </main>
  );
}
