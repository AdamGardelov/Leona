import { Icon, PanelToggle } from '../icons';
import type { TimelineItem, Usage } from '../useRun';

type ActivityPanelProps = {
  busy: boolean;
  usage: Usage | null;
  timeline: TimelineItem[];
  supportsTools: boolean;
  canInspect: boolean;
  onInspect: () => void;
  onTogglePanel: () => void;
};

export function ActivityPanel({
  busy,
  usage,
  timeline,
  supportsTools,
  canInspect,
  onInspect,
  onTogglePanel,
}: ActivityPanelProps) {
  const used = usage?.prompt ?? usage?.estimate ?? 0;
  const nearLimit = usage !== null && usage.window > 0 && used >= usage.window * 0.85;
  const last = timeline.length - 1;
  return (
    <section id="activity-panel" className="activity" aria-label="Aktivitet">
      <div className="activity-head">
        <h2 className="label">Aktivitet</h2>
        <PanelToggle side="right" open onToggle={onTogglePanel} />
      </div>
      {usage && usage.window > 0 && (
        <div className={nearLimit ? 'card usage near-limit' : 'card usage'} role="status">
          <div className="usage-row">
            <strong>Minne i chatten</strong>
            <span className="mono">
              {usage.prompt !== undefined
                ? usage.prompt.toLocaleString('sv-SE')
                : `≈${usage.estimate?.toLocaleString('sv-SE')}`}{' '}
              / {usage.window.toLocaleString('sv-SE')}
            </span>
          </div>
          <div className="meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (used / usage.window) * 100)}%` }} />
          </div>
          <p>
            {usage.prompt !== undefined
              ? 'Så mycket av chatten läste modellen, i tokens.'
              : 'Uppskattat. Det uppmätta värdet kommer efter steget.'}
          </p>
          {nearLimit && <p>Nära gränsen. Äldre delar av chatten kan kortas.</p>}
          {usage.outputTokens !== undefined && usage.outputTokens > 0 && (
            <div className="usage-stats">
              <span>
                <strong>{usage.outputTokens.toLocaleString('sv-SE')}</strong> tokens i svaret
              </span>
              {usage.tokensPerSecond !== undefined && (
                <span>
                  <strong>{usage.tokensPerSecond.toFixed(1).replace('.', ',')}</strong> per sekund
                </span>
              )}
            </div>
          )}
        </div>
      )}
      {timeline.length ? (
        <div>
          <h3>Steg</h3>
          <ol className="timeline">
            {timeline.map((item, i) => {
              const current =
                item.state === 'running' ||
                item.state === 'waiting' ||
                (busy && i === last && item.state === 'info');
              return (
                <li key={item.key} className={current ? `current ${item.state}` : item.state}>
                  {item.text}
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div className="empty">Här syns vad Leona gör när du skickar ett meddelande.</div>
      )}
      {canInspect && (
        <button className="inspect-button" onClick={onInspect}>
          <Icon name="inspect" />
          Visa hur svaret kom till
        </button>
      )}
      <div className="tools">
        <h3>{supportsTools ? 'Verktyg' : 'Modellen kan bara chatta'}</h3>
        <p>Webb: söker och läser sidor.</p>
        <p>Filer: söker, läser, skapar och ändrar. Ändringar godkänner du först.</p>
        <p>Terminal: varje kommando godkänner du först.</p>
      </div>
    </section>
  );
}
