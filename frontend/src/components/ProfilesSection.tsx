import { useEffect, useState } from 'react';
import { api, send, type Profile, errorText } from '../api';
import { Icon } from '../icons';
import { confirmAction } from './Confirm';
import { ErrorAlert } from './ErrorAlert';

// Managed only on the computer: one profile per person, each with their own chats, accounts and
// notifications. Removing a profile deletes everything in it.
export function ProfilesSection({ open, current }: { open: boolean; current: Profile | null }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [editing, setEditing] = useState<{ id?: number; name: string } | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setProfiles(await api<Profile[]>('/profiles'));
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
      await send(
        editing.id ? `/profiles/${editing.id}` : '/profiles',
        editing.id ? 'PUT' : 'POST',
        { name: editing.name },
      );
      setEditing(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(profile: Profile) {
    if (
      !(await confirmAction({
        title: `Ta bort ${profile.name}?`,
        text: 'Chattar, konton, automatiseringar, minnen och kopplade telefoner tas bort för alltid.',
        action: 'Ta bort',
      }))
    ) {
      return;
    }
    setError('');
    try {
      await send(`/profiles/${profile.id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <section className="settings-section" aria-labelledby="profiles-heading">
      <h3 id="profiles-heading">Profiler</h3>
      <p className="hint">
        Var och en får egna chattar, mejl, kalendrar, automatiseringar och aviseringar. En telefon
        kopplas till en profil och ser bara den. På datorn byter du profil i sidofältet.
      </p>
      <ul className="settings-list">
        {profiles.map((profile) => (
          <li key={profile.id} className="account-row">
            <span className="avatar" aria-hidden="true">
              {profile.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="list-text">
              <b>{profile.name}</b>
              <small>
                {[
                  profile.owner && 'Ägare · filer och terminal',
                  profile.id === current?.id && 'Används nu',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Chatt, webb och personliga verktyg'}
              </small>
            </span>
            <button
              type="button"
              className="message-action"
              aria-label={`Byt namn på ${profile.name}`}
              onClick={() => setEditing({ id: profile.id, name: profile.name })}
            >
              <Icon name="pencil" size={15} />
            </button>
            {!profile.owner && (
              <button
                type="button"
                className="message-action"
                aria-label={`Ta bort ${profile.name}`}
                onClick={() => void remove(profile)}
              >
                <Icon name="trash" size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {editing ? (
        <form
          className="inline-form profile-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            aria-label="Profilens namn"
            value={editing.name}
            maxLength={30}
            placeholder="Namn"
            autoFocus
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
          />
          <button type="button" className="secondary small" onClick={() => setEditing(null)}>
            Avbryt
          </button>
          <button className="primary small" disabled={!editing.name.trim()}>
            {editing.id ? 'Byt namn' : 'Lägg till'}
          </button>
        </form>
      ) : (
        <button type="button" className="secondary" onClick={() => setEditing({ name: '' })}>
          <Icon name="plus" size={15} />
          Lägg till profil
        </button>
      )}
      <ErrorAlert error={error} />
    </section>
  );
}
