import { useEffect, useState } from 'react';
import { api, send, type Profile, type Settings, errorText } from '../api';
import { modelLabel, modelOption } from '../models';
import { Dialog } from './Dialog';
import { Field } from './Field';
import {
  DocumentsSection,
  FoldersSection,
  JobRadarSection,
  MemorySection,
  SiriSection,
  TrustedSitesSection,
} from './SettingsSections';
import { PhoneSection } from './PhoneSection';
import { AccountsSection } from './AccountsSection';
import { ProfilesSection } from './ProfilesSection';
import { SkillsSection } from './Skills';
import { ErrorAlert } from './ErrorAlert';

type NumberKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];

const keepAliveOptions = [
  { value: '0', label: 'Ta bort direkt efter varje svar' },
  { value: '5m', label: '5 minuter' },
  { value: '30m', label: '30 minuter' },
  { value: '2h', label: '2 timmar' },
  { value: '-1', label: 'Tills Ollama stängs' },
];

export function SettingsDialog({
  open,
  modelContext,
  local,
  profile,
  onClose,
  onSaved,
}: {
  open: boolean;
  modelContext?: number | null;
  // Folders, profiles and phone pairing can only be managed on the computer itself.
  local: boolean;
  profile: Profile | null;
  onClose: () => void;
  // Lets the app pick up a new default model.
  onSaved?: () => void;
}) {
  // Model settings are shared, so only the owner changes them; everyone has their own instructions.
  const owner = profile?.owner ?? false;
  const [settings, setSettings] = useState<Settings | null>(null);
  // Null until loaded, so a saved default is not called missing while the list is on its way.
  const [models, setModels] = useState<string[] | null>(null);
  const [errors, setErrors] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setErrors('');
    api<Settings>('/settings')
      .then(setSettings)
      .catch((e) => setErrors(errorText(e)));
    setModels(null);
    api<string[]>('/models')
      .then(setModels)
      .catch(() => setModels([]));
  }, [open]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((previous) => (previous ? { ...previous, [key]: value } : previous));
  }

  function number(key: NumberKey, value: string) {
    update(key, value === '' ? 0 : Number(value));
  }

  async function save() {
    if (!settings) {
      return;
    }
    setSaving(true);
    setErrors('');
    try {
      setSettings(await send<Settings>('/settings', 'PUT', settings));
      onSaved?.();
      onClose();
    } catch (e) {
      setErrors(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title="Inställningar" open={open} onClose={onClose}>
      {settings ? (
        <>
          <form
            id="settings-form"
            className="settings-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field
              id="custom-instructions"
              label="Egna instruktioner"
              hint="Följer med i varje chatt, till exempel hur du vill ha svaren skrivna."
            >
              <textarea
                id="custom-instructions"
                rows={4}
                maxLength={4000}
                aria-describedby="custom-instructions-hint"
                value={settings.customInstructions}
                onChange={(e) => update('customInstructions', e.target.value)}
              />
            </Field>
            {owner && (
              <>
                <fieldset>
                  <legend>Modell</legend>
                  <Field
                    id="default-model"
                    label="Standardmodell"
                    hint="Används i nya chattar på alla enheter och av schemalagda uppgifter utan egen modell. Byter du här byter alla enheter."
                  >
                    <select
                      id="default-model"
                      aria-describedby="default-model-hint"
                      value={settings.defaultModel}
                      onChange={(e) => update('defaultModel', e.target.value)}
                    >
                      <option value="">
                        Senast installerade{models?.[0] ? ` (${modelLabel(models[0])})` : ''}
                      </option>
                      {settings.defaultModel && !(models ?? []).includes(settings.defaultModel) && (
                        <option value={settings.defaultModel}>
                          {modelOption(settings.defaultModel)}
                          {models ? ' (inte installerad)' : ''}
                        </option>
                      )}
                      {(models ?? []).map((name) => (
                        <option key={name} value={name}>
                          {modelOption(name)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="field-grid">
                    <Field
                      id="context-window"
                      label="Minne i chatten (tokens)"
                      hint={
                        modelContext
                          ? `Modellen klarar upp till ${modelContext.toLocaleString('sv-SE')}. Mer tar mer av datorns minne.`
                          : 'Mer tar mer av datorns minne.'
                      }
                    >
                      <input
                        id="context-window"
                        type="number"
                        min={2048}
                        max={262144}
                        step={1024}
                        aria-describedby="context-window-hint"
                        value={settings.contextWindow}
                        onChange={(e) => number('contextWindow', e.target.value)}
                      />
                    </Field>
                    <Field id="keep-alive" label="Håll modellen redo">
                      <select
                        id="keep-alive"
                        value={settings.keepAlive}
                        onChange={(e) => update('keepAlive', e.target.value)}
                      >
                        {!keepAliveOptions.some((o) => o.value === settings.keepAlive) && (
                          <option value={settings.keepAlive}>{settings.keepAlive}</option>
                        )}
                        {keepAliveOptions.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      id="max-output"
                      label="Svarslängd (tokens)"
                      hint="Svar som når gränsen markeras och går att fortsätta."
                    >
                      <input
                        id="max-output"
                        type="number"
                        min={256}
                        max={16384}
                        step={256}
                        aria-describedby="max-output-hint"
                        value={settings.maxOutputTokens}
                        onChange={(e) => number('maxOutputTokens', e.target.value)}
                      />
                    </Field>
                    <Field
                      id="thinking-budget"
                      label="Tänkbudget (tokens)"
                      hint="Extra utrymme som bara används med Tänk efter på."
                    >
                      <input
                        id="thinking-budget"
                        type="number"
                        min={0}
                        max={32768}
                        step={256}
                        aria-describedby="thinking-budget-hint"
                        value={settings.thinkingTokens}
                        onChange={(e) => number('thinkingTokens', e.target.value)}
                      />
                    </Field>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Webb</legend>
                  <div className="field-grid">
                    <Field id="search-results" label="Sökträffar">
                      <input
                        id="search-results"
                        type="number"
                        min={1}
                        max={20}
                        value={settings.searchResults}
                        onChange={(e) => number('searchResults', e.target.value)}
                      />
                    </Field>
                    <Field
                      id="page-characters"
                      label="Text per sida (tecken)"
                      hint="Hur mycket av en sida modellen ser åt gången."
                    >
                      <input
                        id="page-characters"
                        type="number"
                        min={1000}
                        max={40000}
                        step={500}
                        aria-describedby="page-characters-hint"
                        value={settings.pageCharacters}
                        onChange={(e) => number('pageCharacters', e.target.value)}
                      />
                    </Field>
                  </div>
                </fieldset>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={settings.autoTitles}
                    onChange={(e) => update('autoTitles', e.target.checked)}
                  />
                  Låt modellen döpa nya chattar
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={settings.memoryEnabled}
                    onChange={(e) => update('memoryEnabled', e.target.checked)}
                  />
                  Låt Leona minnas saker mellan chattar
                </label>
              </>
            )}
          </form>
          {local && <ProfilesSection open={open} current={profile} />}
          {owner && <FoldersSection open={open} local={local} />}
          <DocumentsSection open={open} />
          <AccountsSection
            open={open}
            canSendSecrets={local || window.location.protocol === 'https:'}
          />
          <MemorySection open={open} />
          <SkillsSection open={open} />
          <TrustedSitesSection open={open} />
          <SiriSection open={open} />
          <JobRadarSection open={open} />
          {local && <PhoneSection open={open} current={profile} />}
          <ErrorAlert error={errors} />
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Avbryt
            </button>
            <button className="primary" form="settings-form" disabled={saving}>
              Spara
            </button>
          </div>
        </>
      ) : (
        <p className="dialog-loading">{errors || 'Läser in …'}</p>
      )}
    </Dialog>
  );
}
