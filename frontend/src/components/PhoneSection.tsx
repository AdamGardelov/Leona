import { useEffect, useState } from 'react';
import { api, send, type Profile, errorText } from '../api';
import { Icon } from '../icons';
import { ErrorAlert } from './ErrorAlert';
import { clock } from '../format';

type Device = { id: number; name: string; createdAt: string; profile: string };
type Status = { enabled: boolean; addresses: string[]; devices: Device[] };
type Pairing = { code: string; expiresAt: string; links: string[] };

// Managed only on the computer: create one-time pairing codes for a profile and remove paired devices.
export function PhoneSection({ open, current }: { open: boolean; current: Profile | null }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState<number | null>(current?.id ?? null);
  const [error, setError] = useState('');

  async function load() {
    const [remote, list] = await Promise.all([api<Status>('/remote'), api<Profile[]>('/profiles')]);
    setStatus(remote);
    setProfiles(list);
  }

  useEffect(() => {
    if (open) {
      setError('');
      setPairing(null);
      load().catch((e) => setError(errorText(e)));
    }
  }, [open]);

  async function createPairing() {
    setError('');
    try {
      setPairing(await send<Pairing>('/remote/pairings', 'POST', { profileId }));
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(device: Device) {
    try {
      await send(`/remote/devices/${device.id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <section className="settings-section" aria-labelledby="phone-heading">
      <h3 id="phone-heading">Mobilåtkomst</h3>
      {status && !status.enabled ? (
        <p className="hint">
          Avstängd. Starta Leona med <code>Remote:Enabled=true</code> för att använda den från
          enheter på ditt wifi.
        </p>
      ) : (
        <>
          <p className="hint">
            Öppna {status?.addresses.join(' eller ') || 'datorns adress'} på telefonen och koppla
            den med en engångskod. Trafiken på nätverket är inte krypterad, så använd ett wifi du
            litar på.
          </p>
          {profiles.length > 1 && !pairing && (
            <div className="field">
              <label htmlFor="pair-profile">Koppla en telefon till</label>
              <select
                id="pair-profile"
                value={profileId ?? ''}
                onChange={(e) => setProfileId(Number(e.target.value))}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {pairing ? (
            <div className="pairing">
              <span className="pairing-code mono" aria-label="Kod">
                {pairing.code}
              </span>
              <span className="hint">Gäller en gång, till {clock(pairing.expiresAt)}</span>
              {pairing.links.map((link) => (
                <a key={link} href={link} className="mono pairing-link">
                  {link}
                </a>
              ))}
            </div>
          ) : (
            <button type="button" className="secondary" onClick={() => void createPairing()}>
              Skapa kod
            </button>
          )}
          {status && status.devices.length > 0 && (
            <ul className="settings-list">
              {status.devices.map((device) => (
                <li key={device.id}>
                  <span className="list-text">{device.name}</span>
                  <span className="list-path">
                    {device.profile} · kopplad{' '}
                    {new Date(device.createdAt).toLocaleDateString('sv-SE')}
                  </span>
                  <button
                    type="button"
                    className="message-action"
                    aria-label={`Ta bort ${device.name}`}
                    title="Ta bort enheten"
                    onClick={() => void remove(device)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <ErrorAlert error={error} />
    </section>
  );
}
