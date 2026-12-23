import { memo, useRef, useState, type MutableRefObject } from 'react';
import type { AttachmentRef, Message, ToolStep } from '../api';
import { describeSize, docBadge } from '../attachments';
import { CopyButton, DraftCard, MailStepCard } from './CodeBlock';
import { ImageViewerProvider, useOpenImage } from './ImageViewer';
import { MailList } from './MailList';
import { Markdown } from './Markdown';
import { Popover } from './Popover';
import { Icon, Mark, type IconName } from '../icons';
import { modelLabel } from '../models';
import { serverText } from '../serverText';
import { describeStep, statusLabels } from '../steps';
import { seconds } from '../format';

const statusIcons: Partial<Record<ToolStep['status'], IconName>> = {
  completed: 'check',
  failed: 'alert',
  rejected: 'close',
  expired: 'clock',
  unavailable: 'close',
  awaiting_approval: 'clock',
};

function Step({ step }: { step: ToolStep }) {
  const label = describeStep(step.name, step.arguments, step.status);
  const statusIcon = statusIcons[step.status];
  return (
    <li className={`tool-step ${step.status}`}>
      <span className="tool-icon">
        <Icon name={label.icon} size={14} />
      </span>
      <span className="tool-title">{label.title}</span>
      {label.detail && <span className="tool-detail mono">{label.detail}</span>}
      <span className="tool-status">
        {step.status === 'running' ? (
          <span className="pulse" />
        ) : (
          statusIcon && <Icon name={statusIcon} size={14} />
        )}
        <span>
          {step.status === 'completed' && step.summary
            ? serverText(step.summary)
            : statusLabels[step.status]}
          {step.durationMs !== undefined && step.durationMs >= 1000 && (
            <> · {seconds(step.durationMs)}</>
          )}
        </span>
      </span>
    </li>
  );
}

function MessageAttachments({ attachments }: { attachments: AttachmentRef[] }) {
  const openImage = useOpenImage();
  return (
    <div className="message-attachments">
      {attachments.map((a) =>
        a.kind === 'image' ? (
          <button
            type="button"
            key={a.id}
            className="message-image"
            aria-label={`Öppna ${a.name}`}
            onClick={() => openImage(a)}
          >
            <img src={`/api/uploads/${a.id}`} alt={a.name} loading="lazy" />
          </button>
        ) : (
          <a
            key={a.id}
            className="message-doc"
            href={`/api/uploads/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="doc-badge">{docBadge(a.name)}</span>
            <span className="doc-text">
              <b>{a.name}</b>
              <small>{describeSize(a.size)}</small>
            </span>
          </a>
        ),
      )}
    </div>
  );
}

type ThreadProps = {
  messages: Message[];
  busy: boolean;
  currentStatus?: string;
  onEdit: (message: Message, text: string) => void;
  onRegenerate: (reply: Message) => void;
  onContinue: () => void;
  onInspect?: () => void;
  onSaveSkill?: () => void;
  // Reads a reply aloud; speaking is the index of the reply being read.
  onSpeak?: (index: number) => void;
  speaking?: number | null;
};

type ReplyProps = {
  m: Message;
  index: number;
  busy: boolean;
  // The answer being written right now, and what Leona is doing for it.
  live: boolean;
  status?: string;
  isLast: boolean;
  speaking: boolean;
  canInspect: boolean;
  canSaveSkill: boolean;
  canSpeak: boolean;
  // Always the same object, so a finished reply is not drawn again for every new word of the live one.
  handlers: MutableRefObject<ThreadProps>;
};

const Reply = memo(function Reply({
  m,
  index,
  busy,
  live,
  status,
  isLast,
  speaking,
  canInspect,
  canSaveSkill,
  canSpeak,
  handlers,
}: ReplyProps) {
  const canAct = isLast && !busy;
  const canMore = canAct && (canSaveSkill || canInspect);
  // The skill a reply followed is shown by its name next to the model, not as a step.
  const skill = m.tools?.find((step) => step.name === 'use_skill');
  const skillName = typeof skill?.arguments.name === 'string' ? skill.arguments.name : '';
  const steps = m.tools?.filter((step) => step !== skill) ?? [];
  return (
    <article className="assistant">
      <div className="label">
        <Mark size={16} />
        Leona
        {m.model && (
          <span className="label-model" title={m.model}>
            {modelLabel(m.model)}
          </span>
        )}
        {skillName && (
          <span className="label-skill" title={`Följde färdigheten ”${skillName}”`}>
            <Icon name="bolt" size={12} />
            <span className="visually-hidden">Färdighet:</span>
            <span className="label-skill-name">{skillName}</span>
          </span>
        )}
      </div>
      {steps.length > 0 && (
        <ol className="tool-steps" aria-label="Steg">
          {steps.map((step, i) => (
            <Step key={step.id ?? i} step={step} />
          ))}
        </ol>
      )}
      {m.tools?.map(
        (step, i) => step.mails && <MailList key={step.id ?? `list-${i}`} items={step.mails} />,
      )}
      {m.attachments && m.attachments.length > 0 && (
        <MessageAttachments attachments={m.attachments} />
      )}
      {m.tools?.map((step, i) =>
        step.name === 'mail_send' ? (
          <MailStepCard key={step.id ?? `mail-${i}`} step={step} />
        ) : (
          step.drafts?.map((draft, n) => (
            <DraftCard
              key={`${step.id ?? i}-${n}`}
              text={draft}
              title={step.name === 'mail_draft' ? 'Mejlutkast · sparat i Utkast' : 'Mejlutkast'}
            />
          ))
        ),
      )}
      {live && !m.content && (
        <div className="step" role="status">
          <span className="pulse" />
          {status ?? 'Arbetar …'}
        </div>
      )}
      {m.thinking && (
        <details>
          <summary>Så tänkte Leona</summary>
          <p>{m.thinking}</p>
        </details>
      )}
      {(m.content || !busy) && (
        <div className="markdown">
          <Markdown text={m.content || 'Inget svar kom.'} />
        </div>
      )}
      {m.truncated && (
        <div className="notice warning" role="note">
          <Icon name="alert" size={15} />
          <span>Svaret nådde längdgränsen och kan sluta mitt i en mening.</span>
          {canAct && (
            <button className="link-button" onClick={() => handlers.current.onContinue()}>
              Fortsätt
            </button>
          )}
        </div>
      )}
      {m.complete === false && (
        <div className="notice warning" role="note">
          <Icon name="alert" size={15} />
          <span>Svaret avbröts.</span>
          {canAct && (
            <button className="link-button" onClick={() => handlers.current.onRegenerate(m)}>
              Försök igen
            </button>
          )}
        </div>
      )}
      {!live && m.content && (
        <div className="message-actions">
          <CopyButton text={m.content} />
          {canSpeak && (
            <button
              className={speaking ? 'message-action active' : 'message-action'}
              aria-label={speaking ? 'Sluta läsa' : 'Läs upp'}
              title={speaking ? 'Sluta läsa' : 'Läs upp'}
              onClick={() => handlers.current.onSpeak?.(index)}
            >
              <Icon name="speaker" size={15} />
            </button>
          )}
          {canAct && (
            <button
              className="message-action"
              aria-label="Svara på nytt"
              title="Svara på nytt"
              onClick={() => handlers.current.onRegenerate(m)}
            >
              <Icon name="regenerate" size={15} />
            </button>
          )}
          {canMore && (
            <Popover
              label="Mer"
              buttonClass="message-action"
              button={<Icon name="more" size={15} />}
            >
              {(close) => (
                <>
                  {canSaveSkill && (
                    <button
                      type="button"
                      className="popover-item"
                      onClick={() => {
                        close();
                        handlers.current.onSaveSkill?.();
                      }}
                    >
                      <Icon name="bolt" size={16} />
                      Spara som färdighet
                    </button>
                  )}
                  {canInspect && (
                    <button
                      type="button"
                      className="popover-item"
                      onClick={() => {
                        close();
                        handlers.current.onInspect?.();
                      }}
                    >
                      <Icon name="inspect" size={16} />
                      Visa hur svaret kom till
                    </button>
                  )}
                </>
              )}
            </Popover>
          )}
        </div>
      )}
    </article>
  );
});

export function Thread(props: ThreadProps) {
  const { messages, busy, currentStatus, onEdit, speaking } = props;
  const handlers = useRef(props);
  handlers.current = props;
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const lastReply = messages.reduce((last, m, i) => (m.role !== 'user' ? i : last), -1);

  return (
    <ImageViewerProvider>
      <div className="thread">
        {messages.map((m, i) => {
          if (m.role !== 'user') {
            const live = busy && i === messages.length - 1;
            return (
              <Reply
                key={i}
                m={m}
                index={i}
                busy={busy}
                live={live}
                status={live ? currentStatus : undefined}
                isLast={i === lastReply}
                speaking={speaking === i}
                canInspect={!!props.onInspect}
                canSaveSkill={!!props.onSaveSkill}
                canSpeak={!!props.onSpeak}
                handlers={handlers}
              />
            );
          }
          const isEditing = editing === m.id && m.id !== undefined;
          return (
            <article className="user" key={i}>
              {isEditing ? (
                <form
                  className="edit-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (draft.trim()) {
                      setEditing(null);
                      onEdit(m, draft.trim());
                    }
                  }}
                >
                  <textarea
                    aria-label="Redigera meddelandet"
                    value={draft}
                    rows={Math.min(8, Math.max(2, draft.split('\n').length))}
                    autoFocus
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditing(null);
                      }
                    }}
                  />
                  <p>Det här meddelandet och alla svar efter det ersätts.</p>
                  <div className="edit-actions">
                    <button type="button" className="secondary" onClick={() => setEditing(null)}>
                      Avbryt
                    </button>
                    <button className="primary" disabled={!draft.trim()}>
                      Skicka
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {m.attachments && m.attachments.length > 0 && (
                    <MessageAttachments attachments={m.attachments} />
                  )}
                  {m.content && <div className="bubble">{m.content}</div>}
                  {!busy && m.id !== undefined && (
                    <div className="message-actions">
                      <button
                        className="message-action"
                        aria-label="Redigera meddelandet"
                        title="Redigera"
                        onClick={() => {
                          setDraft(m.content);
                          setEditing(m.id ?? null);
                        }}
                      >
                        <Icon name="pencil" size={15} />
                      </button>
                      <CopyButton text={m.content} />
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
    </ImageViewerProvider>
  );
}
