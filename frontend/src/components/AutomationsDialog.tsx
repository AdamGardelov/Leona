import { useEffect, useRef, useState } from 'react';
import { api, send, type ScheduledTask, type Settings, type Watch, errorText } from '../api';
import { Icon } from '../icons';
import { modelLabel, modelOption } from '../models';
import { scheduleText } from '../serverText';
import { confirmAction } from './Confirm';
import { Dialog } from './Dialog';
import { ErrorAlert } from './ErrorAlert';
import { weekdayTime } from '../format';

const dayNames = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
const dayLabels = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
const intervals = [15, 30, 60, 180, 720, 1440];

type TaskDraft = {
  id?: number;
  name: string;
  prompt: string;
  time: string;
  days: number;
  // Empty follows the default model from Settings.
  model: string;
  web: boolean;
  files: boolean;
  accounts: boolean;
  enabled: boolean;
};

const emptyTask: TaskDraft = {
  name: '',
  prompt: '',
  time: '07:00',
  days: 31,
  model: '',
  web: true,
  files: false,
  accounts: true,
  enabled: true,
};

function when(value?: string | null) {
  return value ? weekdayTime(value) : '—';
}

function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="inline-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch" aria-hidden="true" />
    </button>
  );
}

// Scheduled prompts (like the morning brief) and page watches, each with a notification when there is news.
export function AutomationsDialog({
  open,
  onClose,
  onOpenConversation,
}: {
  open: boolean;
  onClose: () => void;
  onOpenConversation: (id: number) => void;
}) {
  const [tab, setTab] = useState<'tasks' | 'watches'>('tasks');
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [watches, setWatches] = useState<Watch[]>([]);
  const [task, setTask] = useState<TaskDraft | null>(null);
  const [watch, setWatch] = useState<{
    url: string;
    find: string;
    below: string;
    interval: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [defaultModel, setDefaultModel] = useState('');
  // "Run now" answers on the card that was pressed: starting, running, done or why it could not run.
  const [starting, setStarting] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, { text: string; failed?: boolean }>>({});
  const running = useRef(new Set<number>());

  async function load() {
    const [t, w, m, s] = await Promise.all([
      api<ScheduledTask[]>('/tasks'),
      api<Watch[]>('/watches'),
      api<string[]>('/models').catch(() => [] as string[]),
      api<Settings>('/settings').catch(() => null),
    ]);
    setTasks(t);
    setWatches(w);
    // A run that was going when the list was last read and has ended since is reported on its card.
    const finished = t.filter((task) => running.current.has(task.id) && !task.runStatus);
    if (finished.length) {
      setNotes((previous) => ({
        ...previous,
        ...Object.fromEntries(
          finished.map((task) => [task.id, { text: 'Klart. Öppna resultatet för att se svaret.' }]),
        ),
      }));
    }
    running.current = new Set(t.filter((task) => task.runStatus).map((task) => task.id));
    setModels(m);
    // What "Default" means right now, as the scheduler resolves it.
    setDefaultModel(s?.defaultModel && m.includes(s.defaultModel) ? s.defaultModel : (m[0] ?? ''));
  }

  // The model a task runs with: its own while installed, else the default.
  function modelOf(t: ScheduledTask) {
    return t.model && models.includes(t.model) ? t.model : defaultModel;
  }

  useEffect(() => {
    if (open) {
      setError('');
      setNotice('');
      setNotes({});
      setTask(null);
      setWatch(null);
      load().catch((e) => setError(errorText(e)));
    }
  }, [open]);

  // While a task runs, the list is read again every few seconds so its card follows along.
  const anyRunning = tasks.some((t) => t.runStatus);
  useEffect(() => {
    if (!open || !anyRunning) {
      return;
    }
    const timer = window.setInterval(() => void load().catch(() => {}), 3000);
    return () => window.clearInterval(timer);
  }, [open, anyRunning]);

  async function runNow(t: ScheduledTask) {
    setStarting(t.id);
    setNotes((previous) => {
      const next = { ...previous };
      delete next[t.id];
      return next;
    });
    try {
      await send(`/tasks/${t.id}/run`, 'POST');
      await load();
    } catch (e) {
      setNotes((previous) => ({ ...previous, [t.id]: { text: errorText(e), failed: true } }));
    } finally {
      setStarting(null);
    }
  }

  const editing = task !== null;
  useEffect(() => {
    if (editing) {
      editorHeading.current?.focus();
      editorHeading.current?.scrollIntoView({ block: 'start' });
    } else {
      if (returnFocus.current) {
        document.getElementById(returnFocus.current)?.focus();
      }
    }
  }, [editing]);

  function editTask(draft: TaskDraft, button: HTMLButtonElement) {
    returnFocus.current = button.id;
    setError('');
    setNotice('');
    setTask(draft);
  }

  async function run(action: () => Promise<unknown>, message?: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      if (message) {
        setNotice(message);
      }
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function taskBody(t: TaskDraft | ScheduledTask) {
    return {
      name: t.name,
      prompt: t.prompt,
      time: t.time,
      days: t.days,
      model: t.model || null,
      web: t.web,
      files: t.files,
      accounts: t.accounts,
      enabled: t.enabled,
    };
  }

  return (
    <Dialog title="Automatiseringar" open={open} wide onClose={onClose}>
      {!task && (
        <div className="segmented" role="tablist" aria-label="Automatiseringar">
          <button role="tab" aria-selected={tab === 'tasks'} onClick={() => setTab('tasks')}>
            <Icon name="clock" size={15} />
            Schemalagt
          </button>
          <button role="tab" aria-selected={tab === 'watches'} onClick={() => setTab('watches')}>
            <Icon name="eye" size={15} />
            Bevakningar
          </button>
        </div>
      )}
      {notice && (
        <p className="notice-text" role="status">
          {notice}
        </p>
      )}
      <ErrorAlert error={error} />
      {tab === 'tasks' ? (
        <section className="automation-list" aria-label="Schemalagda uppgifter">
          {!task && (
            <p className="hint">
              Pausa ett schema för att stoppa kommande körningar. En körning som redan är igång blir
              klar ändå.
            </p>
          )}
          {!task &&
            tasks.map((t) => (
              <article key={t.id} className={`automation-card${t.enabled ? '' : ' is-paused'}`}>
                <div className="automation-head">
                  <div className="automation-title">
                    <b>{t.name}</b>
                    <small>
                      {scheduleText(t.days, t.time)}
                      {t.enabled ? ` · Nästa ${when(t.nextRun)}` : ' · Inget planerat'}
                      {modelOf(t) && ` · ${modelLabel(modelOf(t))}`}
                    </small>
                  </div>
                  <span className={`schedule-state${t.enabled ? '' : ' paused'}`}>
                    {t.enabled ? 'Aktiv' : 'Pausad'}
                  </span>
                </div>
                <p className="automation-prompt">{t.prompt}</p>
                {t.runStatus === 'awaiting_approval' ? (
                  <p className="automation-status waiting" role="status">
                    Väntar på ditt godkännande. Öppna för att svara.
                  </p>
                ) : t.runStatus ? (
                  <p className="automation-status" role="status">
                    <span className="pulse" />
                    Körs nu. Du får en avisering när det är klart.
                  </p>
                ) : (
                  notes[t.id] && (
                    <p
                      className={
                        notes[t.id].failed ? 'automation-status failed' : 'automation-status done'
                      }
                      role={notes[t.id].failed ? 'alert' : 'status'}
                    >
                      {notes[t.id].text}
                    </p>
                  )
                )}
                <div className="automation-actions">
                  <button
                    className="secondary small schedule-toggle"
                    disabled={busy}
                    aria-label={`${t.enabled ? 'Pausa' : 'Återuppta'} ${t.name}`}
                    onClick={() =>
                      void run(
                        () =>
                          send(`/tasks/${t.id}`, 'PUT', { ...taskBody(t), enabled: !t.enabled }),
                        `${t.name} är ${t.enabled ? 'pausad' : 'aktiv igen'}.`,
                      )
                    }
                  >
                    {t.enabled ? 'Pausa' : 'Återuppta'}
                  </button>
                  <button
                    className="secondary small"
                    disabled={starting === t.id || !!t.runStatus}
                    onClick={() => void runNow(t)}
                  >
                    <Icon name="play" size={14} />
                    {starting === t.id ? 'Startar …' : t.runStatus ? 'Körs …' : 'Kör nu'}
                  </button>
                  {t.conversationId && (
                    <button
                      className={t.runStatus ? 'primary small' : 'secondary small'}
                      onClick={() => onOpenConversation(t.conversationId!)}
                    >
                      {t.runStatus === 'awaiting_approval'
                        ? 'Öppna och svara'
                        : t.runStatus
                          ? 'Följ med'
                          : 'Öppna resultat'}
                    </button>
                  )}
                  <button
                    className="secondary small"
                    disabled={busy}
                    id={`edit-schedule-${t.id}`}
                    onClick={(e) => editTask({ ...t }, e.currentTarget)}
                  >
                    Ändra
                  </button>
                  <button
                    className="message-action"
                    disabled={busy}
                    aria-label={`Ta bort ${t.name}`}
                    onClick={() =>
                      void confirmAction({
                        title: `Ta bort ${t.name}?`,
                        text: 'Schemat tas bort. Chatten med resultaten finns kvar.',
                        action: 'Ta bort',
                      }).then((yes) =>
                        yes ? run(() => send(`/tasks/${t.id}`, 'DELETE')) : undefined,
                      )
                    }
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </article>
            ))}
          {!task && !tasks.length && <p className="hint">Inget är schemalagt än.</p>}
          {!task && (
            <div className="automation-add">
              {!tasks.some((t) => t.name === 'Morning brief') && (
                <button
                  className="primary"
                  onClick={() =>
                    void run(
                      () => send('/tasks/morning-brief', 'POST'),
                      'Morgonbrevet är tillagt: vardagar kl. 07:00.',
                    )
                  }
                >
                  Lägg till morgonbrev
                </button>
              )}
              {!tasks.some((t) => t.name === 'Konsertradar') && (
                <button
                  className="secondary"
                  onClick={() =>
                    void run(
                      () => send('/tasks/concert-radar', 'POST'),
                      'Konsertradarn är tillagd: måndagar kl. 09:00, bara när det finns något nytt.',
                    )
                  }
                >
                  <Icon name="music" size={15} />
                  Lägg till konsertradar
                </button>
              )}
              <button
                className="primary"
                disabled={busy}
                id="new-schedule"
                onClick={(e) => editTask({ ...emptyTask }, e.currentTarget)}
              >
                Nytt schema
              </button>
            </div>
          )}
          {task && (
            <form
              className="account-form schedule-editor"
              aria-labelledby="schedule-editor-title"
              aria-busy={busy}
              onSubmit={(e) => {
                e.preventDefault();
                if (busy) {
                  return;
                }
                void run(
                  async () => {
                    await send(
                      task.id ? `/tasks/${task.id}` : '/tasks',
                      task.id ? 'PUT' : 'POST',
                      taskBody(task),
                    );
                    setTask(null);
                  },
                  task.id ? 'Schemat är uppdaterat.' : 'Schemat är skapat.',
                );
              }}
            >
              <div className="schedule-editor-heading">
                <h3 id="schedule-editor-title" ref={editorHeading} tabIndex={-1}>
                  {task.id ? 'Ändra schema' : 'Nytt schema'}
                </h3>
                <p className="hint">{task.id ? task.name : 'Välj vad Leona ska göra och när.'}</p>
              </div>
              <fieldset className="schedule-fields" disabled={busy}>
                <div className="field">
                  <label htmlFor="task-name">Namn</label>
                  <input
                    id="task-name"
                    required
                    maxLength={60}
                    value={task.name}
                    onChange={(e) => setTask({ ...task, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="task-prompt">Vad Leona ska göra</label>
                  <textarea
                    id="task-prompt"
                    rows={5}
                    required
                    maxLength={4000}
                    value={task.prompt}
                    placeholder="Till exempel: Gå igenom mina olästa mejl och säg vad jag behöver svara på i dag."
                    onChange={(e) => setTask({ ...task, prompt: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="task-time">Tid</label>
                  <input
                    id="task-time"
                    type="time"
                    required
                    value={task.time}
                    onChange={(e) => setTask({ ...task, time: e.target.value })}
                  />
                </div>
                <p className="hint">Tiden följer datorn som kör Leona.</p>
                <fieldset className="day-picker">
                  <legend>Dagar</legend>
                  {dayNames.map((day, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={dayLabels[i]}
                      aria-pressed={(task.days & (1 << i)) !== 0}
                      onClick={() => setTask({ ...task, days: task.days ^ (1 << i) })}
                    >
                      {day}
                    </button>
                  ))}
                </fieldset>
                {!task.days && (
                  <p className="error-text" role="status">
                    Välj minst en dag.
                  </p>
                )}
                <div className="field">
                  <label htmlFor="task-model">Modell</label>
                  <select
                    id="task-model"
                    value={task.model}
                    onChange={(e) => setTask({ ...task, model: e.target.value })}
                  >
                    <option value="">
                      Standard{defaultModel ? ` (${modelLabel(defaultModel)})` : ''}
                    </option>
                    {task.model && !models.includes(task.model) && (
                      <option value={task.model}>
                        {modelOption(task.model)} (inte installerad)
                      </option>
                    )}
                    {models.map((name) => (
                      <option key={name} value={name}>
                        {modelOption(name)}
                      </option>
                    ))}
                  </select>
                </div>
                <fieldset className="tool-checks">
                  <legend>Verktyg</legend>
                  {(['web', 'accounts', 'files'] as const).map((key) => (
                    <label key={key} className="checkbox">
                      <input
                        type="checkbox"
                        checked={task[key]}
                        onChange={(e) => setTask({ ...task, [key]: e.target.checked })}
                      />
                      {key === 'accounts'
                        ? 'Personligt (mejl, kalender, hemmet)'
                        : key === 'web'
                          ? 'Webb'
                          : 'Filer'}
                    </label>
                  ))}
                </fieldset>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={task.enabled}
                    onChange={(e) => setTask({ ...task, enabled: e.target.checked })}
                  />
                  Schemat är aktivt
                </label>
                <p className="hint">
                  {task.enabled
                    ? 'Körs av sig självt de valda dagarna.'
                    : 'Pausat. Återuppta när du vill; Kör nu fungerar ändå.'}
                </p>
              </fieldset>
              <div className="dialog-actions schedule-editor-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setTask(null)}
                >
                  Avbryt
                </button>
                <button
                  className="primary"
                  disabled={
                    busy || !task.name.trim() || !task.prompt.trim() || !task.days || !task.time
                  }
                >
                  {busy ? 'Sparar …' : task.id ? 'Spara ändringar' : 'Skapa schema'}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <section className="automation-list" aria-label="Bevakningar">
          {watches.map((w) => (
            <article key={w.id} className="automation-card">
              <div className="automation-head">
                <div className="automation-title">
                  <b>{w.name}</b>
                  <small>
                    Var{' '}
                    {w.intervalMinutes < 60
                      ? `${w.intervalMinutes}:e minut`
                      : w.intervalMinutes === 60
                        ? 'timme'
                        : `${w.intervalMinutes / 60}:e timme`}
                    {w.below != null && ` · under ${w.below}`} · kollad {when(w.lastCheckedAt)}
                  </small>
                </div>
                <Switch
                  checked={w.enabled}
                  label={`${w.name} på`}
                  onChange={(enabled) =>
                    void run(() =>
                      send(`/watches/${w.id}`, 'PUT', {
                        name: w.name,
                        url: w.url,
                        find: w.find,
                        below: w.below,
                        intervalMinutes: w.intervalMinutes,
                        enabled,
                      }),
                    )
                  }
                />
              </div>
              <p className="automation-prompt">
                {w.lastError ? (
                  <span className="error-text">{w.lastError}</span>
                ) : (
                  (w.lastValue ?? 'Inte kollad än')
                )}
              </p>
              <div className="automation-actions">
                <button
                  className="secondary small"
                  onClick={() => void run(() => send(`/watches/${w.id}/check`, 'POST'))}
                >
                  Kolla nu
                </button>
                <a
                  className="secondary small"
                  href={w.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Öppna sidan
                </a>
                <button
                  className="message-action"
                  aria-label={`Ta bort ${w.name}`}
                  onClick={() =>
                    void confirmAction({
                      title: `Sluta bevaka ${w.name}?`,
                      action: 'Sluta bevaka',
                    }).then((yes) =>
                      yes ? run(() => send(`/watches/${w.id}`, 'DELETE')) : undefined,
                    )
                  }
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </article>
          ))}
          {!watches.length && (
            <p className="hint">
              Bevaka ett pris eller en sida och få en avisering när något ändras. Du kan också be
              Leona i en chatt med Personligt på.
            </p>
          )}
          {watch ? (
            <form
              className="account-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await send('/watches', 'POST', {
                    url: watch.url,
                    find: watch.find,
                    below: watch.below ? Number(watch.below.replace(',', '.')) : null,
                    intervalMinutes: watch.interval,
                  });
                  setWatch(null);
                });
              }}
            >
              <div className="field">
                <label htmlFor="watch-url">Sida</label>
                <input
                  id="watch-url"
                  type="url"
                  value={watch.url}
                  placeholder="https://…"
                  onChange={(e) => setWatch({ ...watch, url: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="watch-find">Texten före värdet</label>
                <input
                  id="watch-find"
                  value={watch.find}
                  placeholder="Till exempel Pris"
                  onChange={(e) => setWatch({ ...watch, find: e.target.value })}
                />
              </div>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="watch-below">Avisera under (valfritt)</label>
                  <input
                    id="watch-below"
                    inputMode="decimal"
                    value={watch.below}
                    onChange={(e) => setWatch({ ...watch, below: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="watch-interval">Kolla var</label>
                  <select
                    id="watch-interval"
                    value={watch.interval}
                    onChange={(e) => setWatch({ ...watch, interval: Number(e.target.value) })}
                  >
                    {intervals.map((m) => (
                      <option key={m} value={m}>
                        {m < 60 ? `${m}:e minut` : m === 60 ? 'timme' : `${m / 60}:e timme`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="dialog-actions">
                <button type="button" className="secondary" onClick={() => setWatch(null)}>
                  Avbryt
                </button>
                <button className="primary" disabled={!watch.url || !watch.find.trim()}>
                  Börja bevaka
                </button>
              </div>
            </form>
          ) : (
            <div className="automation-add">
              <button
                className="primary"
                onClick={() => setWatch({ url: '', find: '', below: '', interval: 60 })}
              >
                Ny bevakning
              </button>
            </div>
          )}
        </section>
      )}
    </Dialog>
  );
}
