import { useEffect, useRef, useState } from 'react';
import { errorText, send, type Project } from '../api';
import { describeSize, docBadge, documentTypes, uploadFile } from '../attachments';
import { Icon } from '../icons';
import { confirmAction } from './Confirm';
import { Dialog } from './Dialog';
import { ErrorAlert } from './ErrorAlert';
import { Field } from './Field';

// Creates or edits a project: its name, the instructions its chats follow, and the documents they can
// search. A new project gets its files once it exists.
export function ProjectDialog({
  project,
  open,
  onClose,
  onSaved,
  onDeleted,
}: {
  // null creates a new project.
  project: Project | null;
  open: boolean;
  onClose: () => void;
  // The list is read again; close says whether the dialog is done. A new project stays open for files.
  onSaved: (id: number, close: boolean) => void;
  onDeleted: (id: number) => void;
}) {
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(project?.name ?? '');
      setInstructions(project?.instructions ?? '');
      setError('');
    }
  }, [open, project]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    void act(async () => {
      const saved = await send<Project>(
        project ? `/projects/${project.id}` : '/projects',
        project ? 'PUT' : 'POST',
        {
          name,
          instructions,
        },
      );
      onSaved(saved.id, project !== null);
    });
  }

  function addFiles(files: File[]) {
    if (!project) {
      return;
    }
    void act(async () => {
      for (const file of files) {
        const { ref } = await uploadFile(file);
        await send(`/projects/${project.id}/files`, 'POST', { uploadId: ref.id });
      }
      onSaved(project.id, false);
    });
  }

  function removeFile(id: string) {
    if (!project) {
      return;
    }
    void act(async () => {
      await send(`/projects/${project.id}/files/${id}`, 'DELETE');
      onSaved(project.id, false);
    });
  }

  async function remove() {
    if (
      !project ||
      !(await confirmAction({
        title: 'Ta bort projektet?',
        text: `Chattarna i ”${project.name}” finns kvar, men filerna tas bort.`,
        action: 'Ta bort',
      }))
    ) {
      return;
    }
    void act(async () => {
      await send(`/projects/${project.id}`, 'DELETE');
      onDeleted(project.id);
    });
  }

  return (
    <Dialog title={project ? project.name : 'Nytt projekt'} open={open} onClose={onClose}>
      <form
        id="project-form"
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field id="project-name" label="Namn">
          <input
            id="project-name"
            maxLength={60}
            value={name}
            placeholder="Till exempel: Göra med barnen"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          id="project-instructions"
          label="Instruktioner"
          hint="Alla chattar i projektet följer dem, till exempel vem det handlar om och hur svaren ska vara."
        >
          <textarea
            id="project-instructions"
            rows={5}
            maxLength={4000}
            aria-describedby="project-instructions-hint"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </Field>
      </form>
      {project && (
        <section className="settings-section" aria-labelledby="project-files-heading">
          <h3 id="project-files-heading">Filer</h3>
          <p className="hint">
            Dokument som projektets chattar kan söka i: PDF, Word och textfiler. De stannar på
            datorn.
          </p>
          {project.files.length > 0 && (
            <ul className="settings-list">
              {project.files.map((file) => (
                <li key={file.id}>
                  <span className="doc-badge">{docBadge(file.name)}</span>
                  <span className="list-name">{file.name}</span>
                  <span className="list-path">{describeSize(file.size)}</span>
                  <button
                    type="button"
                    className="message-action"
                    aria-label={`Ta bort ${file.name}`}
                    title="Ta bort"
                    disabled={busy}
                    onClick={() => removeFile(file.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <Icon name="paperclip" size={15} />
            {busy ? 'Arbetar …' : 'Lägg till filer'}
          </button>
          <input
            ref={picker}
            type="file"
            accept={documentTypes}
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? []);
              e.currentTarget.value = '';
              addFiles(files);
            }}
          />
        </section>
      )}
      <ErrorAlert error={error} />
      <div className="dialog-actions">
        {project && (
          <button
            type="button"
            className="secondary danger-text"
            disabled={busy}
            onClick={() => void remove()}
          >
            Ta bort projekt
          </button>
        )}
        <button type="button" className="secondary" onClick={onClose}>
          Avbryt
        </button>
        <button className="primary" form="project-form" disabled={busy || !name.trim()}>
          {project ? 'Spara' : 'Skapa projekt'}
        </button>
      </div>
    </Dialog>
  );
}
