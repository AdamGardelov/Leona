import { useEffect, useState } from 'react';
import {
  api,
  send,
  type DocumentStatus,
  type Folder,
  type MemoryItem,
  type TrustedSite,
} from '../api';
import { Icon } from '../icons';
import { useSection } from '../useSection';
import { CopyButton } from './CodeBlock';
import { confirmAction } from './Confirm';
import { ErrorAlert } from './ErrorAlert';

type JobEmployer = { id: string; name: string; url: string; system: string };

const systemNames: Record<string, string> = {
  teamtailor: 'Teamtailor',
  lever: 'Lever',
  greenhouse: 'Greenhouse',
  ashby: 'Ashby',
  workable: 'Workable',
  recruitee: 'Recruitee',
  smartrecruiters: 'SmartRecruiters',
  varbi: 'Varbi',
  workday: 'Workday',
  name: 'På namn, i Platsbanken',
};

function RemoveButton({
  label,
  title = 'Ta bort',
  onClick,
}: {
  label: string;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="message-action"
      aria-label={label}
      title={title}
      onClick={onClick}
    >
      <Icon name="trash" size={15} />
    </button>
  );
}

// A one-field form that adds an item to a section's list.
function InlineAdd({
  id,
  label,
  placeholder,
  value,
  onChange,
  onAdd,
  button,
  address = false,
  disabled = false,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onAdd: () => void;
  button: string;
  // Web addresses get the URL keyboard and no autocorrection.
  address?: boolean;
  disabled?: boolean;
}) {
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd();
      }}
    >
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <input
        id={id}
        placeholder={placeholder}
        inputMode={address ? 'url' : undefined}
        autoCapitalize={address ? 'none' : undefined}
        autoCorrect={address ? 'off' : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button className="secondary" disabled={!value.trim() || disabled}>
        {button}
      </button>
    </form>
  );
}

// Employers the job radar watches: their own career pages are read directly, next to Platsbanken.
export function JobRadarSection({ open }: { open: boolean }) {
  const [employers, setEmployers] = useState<JobEmployer[]>([]);
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const { error, run } = useSection(open, async () => {
    setEmployers(await api<JobEmployer[]>('/jobs/employers'));
  });

  async function add() {
    setAdding(true);
    if (await run(() => send('/jobs/employers', 'POST', { url }))) {
      setUrl('');
    }
    setAdding(false);
  }

  return (
    <section className="settings-section" aria-labelledby="jobs-heading">
      <h3 id="jobs-heading">Jobbradar</h3>
      <p className="hint">
        Arbetsgivare vars egna karriärsidor jobbradarn läser, utöver Platsbanken. Klistra in
        adressen till en karriärsida: Teamtailor, Lever, Greenhouse, Ashby, Workable, Recruitee,
        SmartRecruiters, Varbi och Workday känns igen, även på företagets egen domän. Andra sidor,
        eller bara ett företagsnamn, bevakas på namn: i Platsbanken och i annonser från rekryterare.
      </p>
      {employers.length > 0 && (
        <ul className="settings-list">
          {employers.map((employer) => (
            <li key={employer.id}>
              <span className="list-name">{employer.name}</span>
              <span className="list-path">{systemNames[employer.system] ?? employer.system}</span>
              <RemoveButton
                label={`Sluta bevaka ${employer.name}`}
                onClick={() => void run(() => send(`/jobs/employers/${employer.id}`, 'DELETE'))}
              />
            </li>
          ))}
        </ul>
      )}
      <InlineAdd
        id="job-employer"
        label="Karriärsidans adress eller företagets namn"
        placeholder="Karriärsidans adress eller företagets namn"
        value={url}
        onChange={setUrl}
        onAdd={() => void add()}
        button={adding ? 'Kollar …' : 'Lägg till'}
        address
        disabled={adding}
      />
      <ErrorAlert error={error} />
    </section>
  );
}

type SiriKey = { id: number; name: string; createdAt: string };

// "Hey Siri, ask Leona": a shortcut on the phone dictates the question, sends it with a Siri key and
// reads the answer aloud. A key can only ask questions; it cannot read chats or change settings.
export function SiriSection({ open }: { open: boolean }) {
  const [keys, setKeys] = useState<SiriKey[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const { error, run } = useSection(open, async () => {
    const data = await api<{ url: string | null; keys: SiriKey[] }>('/siri');
    setKeys(data.keys);
    setUrl(
      data.url ??
        (window.location.protocol === 'https:' ? `${window.location.origin}/api/ask` : null),
    );
  });

  useEffect(() => {
    if (open) {
      setCreated(null);
    }
  }, [open]);

  function create() {
    void run(async () => {
      const result = await send<{ key: string }>('/siri/keys', 'POST', { name: 'Siri' });
      setCreated(result.key);
    });
  }

  async function remove(key: SiriKey) {
    if (
      !(await confirmAction({
        title: 'Ta bort Siri-nyckeln?',
        text: 'Kortkommandot som använder den slutar fungera.',
        action: 'Ta bort',
      }))
    ) {
      return;
    }
    void run(() => send(`/siri/keys/${key.id}`, 'DELETE'));
  }

  return (
    <section className="settings-section" aria-labelledby="siri-heading">
      <h3 id="siri-heading">Siri</h3>
      <p className="hint">
        Säg ”Hej Siri, Leonafråga” så läses svaret upp. Ett kortkommando i iPhone skickar frågan med
        en Siri-nyckel, som bara kan ställa frågor. Tailscale måste vara på i telefonen.
      </p>
      {keys.length > 0 && (
        <ul className="settings-list">
          {keys.map((key) => (
            <li key={key.id}>
              <span className="mono list-name">{key.name}</span>
              <span className="list-path">
                Skapad {new Date(key.createdAt).toLocaleDateString('sv-SE')}
              </span>
              <RemoveButton
                label={`Ta bort Siri-nyckeln ${key.name}`}
                onClick={() => void remove(key)}
              />
            </li>
          ))}
        </ul>
      )}
      {created ? (
        <div className="siri-setup">
          <p>
            <b>Din Siri-nyckel.</b> Den visas bara nu; kopiera den till kortkommandot.
          </p>
          <div className="siri-value">
            <code>{created}</code>
            <CopyButton text={created} label="Kopiera Siri-nyckeln" showLabel />
          </div>
          {url ? (
            <div className="siri-value">
              <code>{url}</code>
              <CopyButton text={url} label="Kopiera adressen" showLabel />
            </div>
          ) : (
            <p className="hint">
              Konfigurera Tailscale Serve först; kortkommandot behöver dess https-adress.
            </p>
          )}
          <ol className="siri-steps">
            <li>
              Öppna <b>Kortkommandon</b> i iPhone, tryck på <b>+</b> och döp kortkommandot till{' '}
              <b>Leonafråga</b>. Undvik namn som ”Fråga Leona”: Siri tolkar ”Fråga …” som att skicka
              ett meddelande.
            </li>
            <li>
              Lägg till <b>Diktera text</b> och välj svenska.
            </li>
            <li>
              Lägg till <b>Hämta innehållet i URL</b> med adressen ovan. Öppna <b>Visa mer</b>:
              metod <b>POST</b>; under <b>Rubriker</b> lägg till <code>Authorization</code> med
              värdet <code>Bearer</code>, ett mellanslag och nyckeln; under <b>Begärans innehåll</b>{' '}
              välj <b>JSON</b> och lägg till fältet <code>text</code> med <b>Dikterad text</b>.
            </li>
            <li>
              Lägg till <b>Läs upp text</b> med <b>Innehållet i URL</b>.
            </li>
            <li>
              Säg <b>”Hej Siri, Leonafråga”</b> och ställ din fråga. Du kan också lägga
              kortkommandot på åtgärdsknappen eller på Tryck på baksidan.
            </li>
          </ol>
          <p className="hint">
            En följdfråga inom 15 minuter fortsätter i samma chatt. Svar som tar mer än ungefär 45
            sekunder, eller behöver ditt godkännande, kommer som en avisering.
          </p>
        </div>
      ) : (
        <button type="button" className="secondary" onClick={create}>
          Skapa en Siri-nyckel
        </button>
      )}
      <ErrorAlert error={error} />
    </section>
  );
}

// Sites Leona may open without asking, even after a chat has read mail or other web pages. Added here
// or with "Always allow" on an approval; removing one makes Leona ask again.
export function TrustedSitesSection({ open }: { open: boolean }) {
  const [sites, setSites] = useState<TrustedSite[]>([]);
  const [address, setAddress] = useState('');
  const { error, run } = useSection(open, async () => {
    setSites(await api<TrustedSite[]>('/trusted-sites'));
  });

  async function add() {
    if (await run(() => send('/trusted-sites', 'POST', { address }))) {
      setAddress('');
    }
  }

  return (
    <section className="settings-section" aria-labelledby="sites-heading">
      <h3 id="sites-heading">Betrodda webbplatser</h3>
      <p className="hint">
        Leona öppnar sidor på de här webbplatserna utan att fråga, även i schemalagda uppgifter.
        Underdomäner ingår. Kommandon, ändringar och det som skickas frågar den alltid om.
      </p>
      {sites.length > 0 && (
        <ul className="settings-list">
          {sites.map((site) => (
            <li key={site.id}>
              <span className="mono list-name">{site.host}</span>
              <RemoveButton
                label={`Sluta lita på ${site.host}`}
                onClick={() => void run(() => send(`/trusted-sites/${site.id}`, 'DELETE'))}
              />
            </li>
          ))}
        </ul>
      )}
      <InlineAdd
        id="trusted-site"
        label="Webbplats"
        placeholder="liseberg.se"
        value={address}
        onChange={setAddress}
        onAdd={() => void add()}
        button="Lägg till"
        address
      />
      <ErrorAlert error={error} />
    </section>
  );
}

// Folders are added and removed immediately; only the user can open a folder to the tools.
// Folders are listed everywhere, but only the computer itself can open them to the tools.
export function FoldersSection({ open, local }: { open: boolean; local: boolean }) {
  const [workspace, setWorkspace] = useState('');
  const [folders, setFolders] = useState<Folder[]>([]);
  const [path, setPath] = useState('');
  const { error, run } = useSection(open, async () => {
    const data = await api<{ workspace: string; folders: Folder[] }>('/folders');
    setWorkspace(data.workspace);
    setFolders(data.folders);
  });

  async function add() {
    if (await run(() => send('/folders', 'POST', { path }))) {
      setPath('');
    }
  }

  return (
    <section className="settings-section" aria-labelledby="folders-heading">
      <h3 id="folders-heading">Mappar</h3>
      <p className="hint">
        Filverktyg och kommandon arbetar i de här mapparna. Dolda filer som .env och .git läses
        aldrig.
        {!local &&
          ' Mappar läggs till och tas bort på själva datorn, så att en borttappad telefon inte kan öppna dina filer.'}
      </p>
      <ul className="settings-list">
        <li>
          <span className="mono list-name">arbetsmapp</span>
          <span className="list-path">{workspace}</span>
        </li>
        {folders.map((folder) => (
          <li key={folder.id}>
            <span className="mono list-name">{folder.name}</span>
            <span className="list-path">{folder.path}</span>
            {local && (
              <RemoveButton
                label={`Ta bort mappen ${folder.name}`}
                onClick={() => void run(() => send(`/folders/${folder.id}`, 'DELETE'))}
              />
            )}
          </li>
        ))}
      </ul>
      {local && (
        <InlineAdd
          id="folder-path"
          label="Mappens sökväg"
          placeholder="/home/du/projekt/app"
          value={path}
          onChange={setPath}
          onAdd={() => void add()}
          button="Lägg till"
        />
      )}
      <ErrorAlert error={error} />
    </section>
  );
}

export function MemorySection({ open }: { open: boolean }) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [query, setQuery] = useState('');
  const { error, run } = useSection(open, async () => {
    setMemories(await api<MemoryItem[]>('/memories'));
  });

  const filter = query.trim().toLowerCase();
  const visible = memories.filter((m) => m.text.toLowerCase().includes(filter));
  return (
    <section className="settings-section" aria-labelledby="memory-heading">
      <h3 id="memory-heading">Minnen ({memories.length})</h3>
      {memories.length > 0 && (
        <>
          <label htmlFor="memory-filter" className="visually-hidden">
            Filtrera minnen
          </label>
          <input
            id="memory-filter"
            className="filter-input"
            placeholder="Filtrera minnen"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </>
      )}
      {visible.length > 0 ? (
        <ul className="settings-list memories">
          {visible.map((memory) => (
            <li key={memory.id}>
              <span className="list-text">{memory.text}</span>
              <span className="list-path">
                {new Date(memory.createdAt).toLocaleDateString('sv-SE')}
              </span>
              <RemoveButton
                label={`Glöm: ${memory.text}`}
                title="Glöm"
                onClick={() => void run(() => send(`/memories/${memory.id}`, 'DELETE'))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">
          {memories.length ? 'Inga minnen matchar.' : 'Inget sparat än. Be Leona komma ihåg något.'}
        </p>
      )}
      <ErrorAlert error={error} />
    </section>
  );
}

// What document search covers and how far indexing has come. Everything is read and searched on this
// computer, with a small model next to the chat model.
export function DocumentsSection({ open }: { open: boolean }) {
  const [status, setStatus] = useState<DocumentStatus | null>(null);
  const { error, run } = useSection(open, async () => {
    setStatus(await api<DocumentStatus>('/documents'));
  });

  return (
    <section className="settings-section" aria-labelledby="documents-heading">
      <h3 id="documents-heading">Dokument</h3>
      <p className="hint">
        Leona söker i dina dokument efter innebörd: PDF, Word och textfiler i dina mappar, dokument
        du har bifogat och projektfiler. Nya och ändrade filer läses inom tio minuter.
      </p>
      {status && !status.installed && (
        <p className="hint">
          Installera sökmodellen en gång med <code>ollama pull {status.model}</code>.
        </p>
      )}
      {status?.installed && (
        <p className="document-status">
          {status.working
            ? 'Läser dokument …'
            : `${status.documents} dokument, ${status.passages} textstycken sökbara`}
        </p>
      )}
      {status && status.failed.length > 0 && (
        <ul className="settings-list">
          {status.failed.map((f) => (
            <li key={f.name}>
              <span className="list-name">{f.name}</span>
              <span className="list-path">{f.error}</span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="secondary"
        disabled={!status?.installed}
        onClick={() => void run(() => send('/documents/reindex', 'POST'))}
      >
        Leta efter nya dokument
      </button>
      <ErrorAlert error={error} />
    </section>
  );
}
