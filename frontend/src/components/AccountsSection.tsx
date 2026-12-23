import { useEffect, useState } from 'react';
import { api, send, type Account, type AccountKind, errorText } from '../api';
import { Icon, type IconName } from '../icons';
import { confirmAction } from './Confirm';
import { ErrorAlert } from './ErrorAlert';
import { Field } from './Field';

type Draft = {
  id?: number;
  kind: AccountKind;
  label: string;
  preset: string;
  settings: Record<string, string>;
  secret: string;
};

const kinds: { kind: AccountKind; title: string; icon: IconName }[] = [
  { kind: 'mail', title: 'Mejl', icon: 'mail' },
  { kind: 'calendar', title: 'Kalender', icon: 'calendar' },
  { kind: 'home', title: 'Home Assistant', icon: 'home' },
  { kind: 'spotify', title: 'Spotify', icon: 'music' },
];

function blank(kind: AccountKind): Draft {
  switch (kind) {
    case 'mail':
      return {
        kind,
        label: '',
        preset: 'loopia',
        secret: '',
        settings: {
          address: '',
          imapHost: 'mailcluster.loopia.se',
          imapPort: '993',
          smtpHost: 'mailcluster.loopia.se',
          smtpPort: '465',
        },
      };
    case 'calendar':
      return {
        kind,
        label: '',
        preset: 'icloud',
        secret: '',
        settings: { url: 'https://caldav.icloud.com', username: '' },
      };
    case 'spotify':
      return { kind, label: 'Spotify', preset: 'spotify', secret: '', settings: { clientId: '' } };
    default:
      return {
        kind,
        label: 'Hemma',
        preset: 'home',
        secret: '',
        settings: { url: 'http://homeassistant.local:8123' },
      };
  }
}

function summary(account: Account) {
  const s = account.settings;
  if (account.kind === 'mail') {
    return String(s.address ?? '');
  }
  if (account.kind === 'calendar') {
    return String(s.username || s.url || '');
  }
  if (account.kind === 'spotify') {
    return s.user ? `Ansluten som ${s.user}` : 'Ansluten';
  }
  return String(s.url ?? '');
}

function TextField(props: {
  id: string;
  label: string;
  value: string;
  type?: string;
  hint?: string;
  placeholder?: string;
  autoComplete?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={props.id} label={props.label} hint={props.hint}>
      <input
        id={props.id}
        type={props.type ?? 'text'}
        value={props.value}
        placeholder={props.placeholder}
        autoComplete={props.autoComplete ?? 'off'}
        aria-describedby={props.hint ? `${props.id}-hint` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Field>
  );
}

// Mail, calendar and Home Assistant accounts. Several of each are fine, for example yours and your partner's.
export function AccountsSection({
  open,
  canSendSecrets,
}: {
  open: boolean;
  canSendSecrets: boolean;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [redirectUris, setRedirectUris] = useState<string[]>([]);

  useEffect(() => {
    if (draft?.kind === 'spotify' && !redirectUris.length) {
      api<{ redirectUris: string[] }>('/spotify/setup')
        .then((setup) => setRedirectUris(setup.redirectUris))
        .catch((e) => setError(errorText(e)));
    }
  }, [draft?.kind]);

  // Spotify signs in on its own page and sends the browser back to Leona.
  async function connectSpotify() {
    if (!draft) {
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { url } = await send<{ url: string }>('/spotify/connect', 'POST', {
        label: draft.label,
        clientId: draft.settings.clientId,
      });
      window.location.assign(url);
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  async function load() {
    setAccounts(await api<Account[]>('/accounts'));
  }

  useEffect(() => {
    if (open) {
      setDraft(null);
      setError('');
      load().catch((e) => setError(errorText(e)));
    }
  }, [open]);

  function setting(key: string, value: string) {
    setDraft((d) => (d ? { ...d, settings: { ...d.settings, [key]: value } } : d));
  }

  function edit(account: Account) {
    const base = blank(account.kind);
    setDraft({
      ...base,
      id: account.id,
      label: account.label,
      preset: account.kind === 'calendar' && !account.hasSecret ? 'feed' : base.preset,
      settings: Object.fromEntries(
        Object.entries({ ...base.settings, ...account.settings }).map(([k, v]) => [k, String(v)]),
      ),
    });
  }

  async function save() {
    if (!draft) {
      return;
    }
    setSaving(true);
    setError('');
    const settings: Record<string, string | number> = { ...draft.settings };
    for (const key of ['imapPort', 'smtpPort']) {
      if (key in settings) {
        settings[key] = Number(settings[key]);
      }
    }
    try {
      await send(draft.id ? `/accounts/${draft.id}` : '/accounts', draft.id ? 'PUT' : 'POST', {
        kind: draft.kind,
        label: draft.label,
        settings,
        secret: draft.secret || null,
      });
      setDraft(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function test(account: Account) {
    setStatus((s) => ({ ...s, [account.id]: 'Testar …' }));
    try {
      const result = await send<{ message: string }>(`/accounts/${account.id}/test`, 'POST');
      setStatus((s) => ({ ...s, [account.id]: result.message }));
    } catch (e) {
      setStatus((s) => ({ ...s, [account.id]: errorText(e) }));
    }
  }

  async function remove(account: Account) {
    if (
      !(await confirmAction({
        title: `Ta bort ${account.label}?`,
        text: 'Leona glömmer det sparade lösenordet.',
        action: 'Ta bort',
      }))
    ) {
      return;
    }
    await send(`/accounts/${account.id}`, 'DELETE').catch((e) => setError(errorText(e)));
    await load();
  }

  return (
    <section className="settings-section" aria-labelledby="accounts-heading">
      <h3 id="accounts-heading">Konton</h3>
      <p className="hint">
        Används när Personligt är på. Leona läser fritt, men frågar alltid innan den skickar mejl,
        lägger till händelser eller styr enheter. Lösenorden är krypterade på datorn.
      </p>
      {kinds.map(({ kind, title, icon }) => {
        const list = accounts.filter((a) => a.kind === kind);
        return (
          <div key={kind} className="account-group">
            <div className="account-group-head">
              <Icon name={icon} size={16} />
              <span>{title}</span>
              <button
                type="button"
                className="link-button"
                disabled={!canSendSecrets && kind !== 'calendar'}
                onClick={() => setDraft(blank(kind))}
              >
                Lägg till
              </button>
            </div>
            {list.length > 0 && (
              <ul className="settings-list">
                {list.map((account) => (
                  <li key={account.id} className="account-row">
                    <span className="list-text">
                      <b>{account.label}</b>
                      <small>{summary(account)}</small>
                      {status[account.id] && <small role="status">{status[account.id]}</small>}
                    </span>
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => void test(account)}
                    >
                      Testa
                    </button>
                    <button
                      type="button"
                      className="message-action"
                      aria-label={`Ändra ${account.label}`}
                      onClick={() => edit(account)}
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                    <button
                      type="button"
                      className="message-action"
                      aria-label={`Ta bort ${account.label}`}
                      onClick={() => void remove(account)}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <p className="hint">
        Kvitton du ber Leona spara hamnar i{' '}
        <a href="/api/expenses.csv" download="expenses.csv">
          ditt kalkylark med utgifter (CSV)
        </a>
        .
      </p>
      {!canSendSecrets && (
        <p className="hint">
          Lösenord går bara att ange på datorn eller via HTTPS (Tailscale), inte över vanligt wifi.
        </p>
      )}
      {draft && (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault();
            void (draft.kind === 'spotify' ? connectSpotify() : save());
          }}
        >
          <h4>
            {draft.id ? 'Ändra' : 'Lägg till'}{' '}
            {/* Product names such as Spotify keep their capital letter. */}
            {draft.kind === 'mail' || draft.kind === 'calendar'
              ? kinds.find((k) => k.kind === draft.kind)?.title.toLowerCase()
              : kinds.find((k) => k.kind === draft.kind)?.title}
          </h4>
          <TextField
            id="account-label"
            label="Namn"
            value={draft.label}
            placeholder="Till exempel Adam eller Sambo"
            onChange={(label) => setDraft({ ...draft, label })}
          />
          {draft.kind === 'mail' && (
            <>
              <TextField
                id="mail-address"
                label="Mejladress"
                type="email"
                autoComplete="username"
                value={draft.settings.address}
                onChange={(v) => setting('address', v)}
              />
              <TextField
                id="mail-password"
                label="Lösenord"
                type="password"
                autoComplete="new-password"
                value={draft.secret}
                hint={
                  draft.id
                    ? 'Lämna tomt för att behålla det sparade lösenordet.'
                    : 'Brevlådans lösenord.'
                }
                onChange={(secret) => setDraft({ ...draft, secret })}
              />
              <details className="account-advanced">
                <summary>Servrar (Loopia som standard)</summary>
                <div className="field-grid">
                  <TextField
                    id="imap-host"
                    label="IMAP-server"
                    value={draft.settings.imapHost}
                    onChange={(v) => setting('imapHost', v)}
                  />
                  <TextField
                    id="imap-port"
                    label="IMAP-port"
                    value={draft.settings.imapPort}
                    onChange={(v) => setting('imapPort', v)}
                  />
                  <TextField
                    id="smtp-host"
                    label="SMTP-server"
                    value={draft.settings.smtpHost}
                    onChange={(v) => setting('smtpHost', v)}
                  />
                  <TextField
                    id="smtp-port"
                    label="SMTP-port"
                    value={draft.settings.smtpPort}
                    onChange={(v) => setting('smtpPort', v)}
                  />
                </div>
              </details>
            </>
          )}
          {draft.kind === 'calendar' && (
            <>
              <div className="field">
                <label htmlFor="calendar-preset">Typ</label>
                <select
                  id="calendar-preset"
                  value={draft.preset}
                  onChange={(e) => {
                    const preset = e.target.value;
                    setDraft({
                      ...draft,
                      preset,
                      settings: {
                        url: preset === 'icloud' ? 'https://caldav.icloud.com' : '',
                        username: draft.settings.username,
                      },
                    });
                  }}
                >
                  <option value="icloud">Apple Kalender (iCloud)</option>
                  <option value="feed">Kalenderlänk (.ics, bara läsa)</option>
                  <option value="caldav">Annan CalDAV-server</option>
                </select>
              </div>
              {draft.preset !== 'icloud' && (
                <TextField
                  id="calendar-url"
                  label={draft.preset === 'feed' ? 'Kalenderlänk' : 'CalDAV-adress'}
                  value={draft.settings.url}
                  placeholder={
                    draft.preset === 'feed' ? 'webcal://… eller https://….ics' : 'https://…'
                  }
                  onChange={(v) => setting('url', v)}
                />
              )}
              {draft.preset !== 'feed' && (
                <>
                  <TextField
                    id="calendar-user"
                    label={draft.preset === 'icloud' ? 'Apple ID' : 'Användarnamn'}
                    type="email"
                    autoComplete="username"
                    value={draft.settings.username}
                    onChange={(v) => setting('username', v)}
                  />
                  <TextField
                    id="calendar-password"
                    label="Appspecifikt lösenord"
                    type="password"
                    autoComplete="new-password"
                    value={draft.secret}
                    hint={
                      draft.preset === 'icloud'
                        ? 'Skapa ett på account.apple.com › Inloggning och säkerhet › Appspecifika lösenord. Ditt vanliga lösenord fungerar inte här.'
                        : draft.id
                          ? 'Lämna tomt för att behålla det sparade lösenordet.'
                          : undefined
                    }
                    onChange={(secret) => setDraft({ ...draft, secret })}
                  />
                </>
              )}
            </>
          )}
          {draft.kind === 'spotify' && (
            <>
              <ol className="setup-steps">
                <li>
                  Öppna{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                  >
                    developer.spotify.com/dashboard
                  </a>{' '}
                  och skapa en app (Spotify Premium krävs). Välj Web API.
                </li>
                <li>
                  Lägg till dessa omdirigeringsadresser exakt:
                  {redirectUris.map((uri) => (
                    <code key={uri} className="setup-uri">
                      {uri}
                    </code>
                  ))}
                </li>
                <li>
                  För en person till: lägg till deras Spotify-mejl under User Management i appen.
                </li>
                <li>Kopiera appens Client ID hit och anslut.</li>
              </ol>
              <TextField
                id="spotify-client"
                label="Client ID"
                value={draft.settings.clientId}
                placeholder="32 bokstäver och siffror"
                onChange={(v) => setting('clientId', v.trim())}
              />
            </>
          )}
          {draft.kind === 'home' && (
            <>
              <TextField
                id="home-url"
                label="Adress till Home Assistant"
                value={draft.settings.url}
                onChange={(v) => setting('url', v)}
              />
              <TextField
                id="home-token"
                label="Långlivad åtkomsttoken"
                type="password"
                autoComplete="off"
                value={draft.secret}
                hint="Home Assistant › din profil › Säkerhet › Långlivade åtkomsttoken."
                onChange={(secret) => setDraft({ ...draft, secret })}
              />
            </>
          )}
          <ErrorAlert error={error} />
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              Avbryt
            </button>
            <button className="primary" disabled={saving}>
              {draft.kind === 'spotify' ? 'Anslut Spotify' : 'Spara konto'}
            </button>
          </div>
        </form>
      )}
      {!draft && <ErrorAlert error={error} />}
    </section>
  );
}
