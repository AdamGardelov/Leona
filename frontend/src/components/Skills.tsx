import { useEffect, useState } from 'react';
import { api, send, type Skill, type SkillInput, errorText } from '../api';
import { Icon } from '../icons';
import { confirmAction } from './Confirm';
import { Dialog } from './Dialog';
import { ErrorAlert } from './ErrorAlert';
import { Field } from './Field';

const empty: SkillInput = { name: '', whenToUse: '', steps: '' };

function SkillFields({
  value,
  onChange,
}: {
  value: SkillInput;
  onChange: (value: SkillInput) => void;
}) {
  return (
    <>
      <Field id="skill-name" label="Namn">
        <input
          id="skill-name"
          maxLength={60}
          value={value.name}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </Field>
      <Field
        id="skill-when"
        label="När den ska användas"
        hint="Leona använder färdigheten när din fråga delar ord med namnet och den här meningen."
      >
        <input
          id="skill-when"
          maxLength={300}
          aria-describedby="skill-when-hint"
          value={value.whenToUse}
          placeholder="Till exempel: När jag ber om min veckorapport"
          onChange={(e) => onChange({ ...value, whenToUse: e.target.value })}
        />
      </Field>
      <Field id="skill-steps" label="Steg">
        <textarea
          id="skill-steps"
          rows={7}
          maxLength={4000}
          value={value.steps}
          onChange={(e) => onChange({ ...value, steps: e.target.value })}
        />
      </Field>
    </>
  );
}

function complete(value: SkillInput) {
  return !!value.name.trim() && !!value.whenToUse.trim() && !!value.steps.trim();
}

// Opened from an answer: the model drafts a skill from the conversation and you edit it before saving.
export function SkillDialog({
  open,
  conversationId,
  model,
  onClose,
}: {
  open: boolean;
  conversationId: number | null;
  model: string;
  onClose: (saved: boolean) => void;
}) {
  const [value, setValue] = useState<SkillInput>(empty);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || conversationId === null) {
      return;
    }
    setValue(empty);
    setError('');
    setDrafting(true);
    send<SkillInput>('/skills/draft', 'POST', { conversationId, model })
      .then(setValue)
      .catch((e) => setError(errorText(e)))
      .finally(() => setDrafting(false));
  }, [open, conversationId]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      await send('/skills', 'POST', value);
      onClose(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title="Spara som färdighet" open={open} onClose={() => onClose(false)}>
      <p className="hint">
        En färdighet är ett arbetssätt som Leona följer nästa gång du ber om något liknande. Håll
        stegen allmänna, inte om just den här chatten.
      </p>
      {drafting ? (
        <p className="dialog-loading" role="status">
          Leona skriver ett första förslag …
        </p>
      ) : (
        <form
          id="skill-form"
          className="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <SkillFields value={value} onChange={setValue} />
        </form>
      )}
      <ErrorAlert error={error} />
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={() => onClose(false)}>
          Avbryt
        </button>
        <button
          className="primary"
          form="skill-form"
          disabled={drafting || saving || !complete(value)}
        >
          Spara färdighet
        </button>
      </div>
    </Dialog>
  );
}

// Settings: the profile's skills with how often each was used.
export function SkillsSection({ open }: { open: boolean }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [editing, setEditing] = useState<(SkillInput & { id?: number }) | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setSkills(await api<Skill[]>('/skills'));
  }

  useEffect(() => {
    if (open) {
      setEditing(null);
      setError('');
      load().catch((e) => setError(errorText(e)));
    }
  }, [open]);

  async function save() {
    if (!editing) {
      return;
    }
    setError('');
    try {
      await send(editing.id ? `/skills/${editing.id}` : '/skills', editing.id ? 'PUT' : 'POST', {
        name: editing.name,
        whenToUse: editing.whenToUse,
        steps: editing.steps,
      });
      setEditing(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(skill: Skill) {
    if (
      !(await confirmAction({ title: 'Ta bort färdigheten?', text: skill.name, action: 'Ta bort' }))
    ) {
      return;
    }
    try {
      await send(`/skills/${skill.id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <section className="settings-section" aria-labelledby="skills-heading">
      <h3 id="skills-heading">Färdigheter ({skills.length})</h3>
      <p className="hint">
        Arbetssätt som Leona återanvänder för liknande frågor. Spara ett från menyn under ett svar,
        eller be Leona komma ihåg hur du vill ha något gjort.
      </p>
      {skills.length > 0 && (
        <ul className="settings-list">
          {skills.map((skill) => (
            <li key={skill.id} className="account-row">
              <span className="list-text">
                <b>{skill.name}</b>
                <small>
                  {skill.whenToUse} · använd {skill.uses} {skill.uses === 1 ? 'gång' : 'gånger'}
                </small>
              </span>
              <button
                type="button"
                className="message-action"
                aria-label={`Ändra ${skill.name}`}
                onClick={() => setEditing({ ...skill })}
              >
                <Icon name="pencil" size={15} />
              </button>
              <button
                type="button"
                className="message-action"
                aria-label={`Ta bort ${skill.name}`}
                onClick={() => void remove(skill)}
              >
                <Icon name="trash" size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h4>{editing.id ? 'Ändra färdighet' : 'Ny färdighet'}</h4>
          <SkillFields value={editing} onChange={(value) => setEditing({ ...editing, ...value })} />
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Avbryt
            </button>
            <button className="primary" disabled={!complete(editing)}>
              Spara färdighet
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="secondary" onClick={() => setEditing({ ...empty })}>
          <Icon name="plus" size={15} />
          Ny färdighet
        </button>
      )}
      <ErrorAlert error={error} />
    </section>
  );
}
