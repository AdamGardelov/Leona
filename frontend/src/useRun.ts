import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  api,
  send,
  type AgentRun,
  type Approval,
  type AttachmentRef,
  type Message,
  type RunEvent,
  type StepStatus,
  type ToolStep,
  type MailItem,
  errorText,
} from './api';
import { serverText } from './serverText';
import { describeStep } from './steps';

export type TimelineItem = {
  key: string;
  text: string;
  state: 'info' | 'running' | 'waiting' | 'done' | 'warning' | 'failed';
};
export type Usage = {
  prompt?: number;
  estimate?: number;
  window: number;
  outputTokens?: number;
  tokensPerSecond?: number;
};

type Options = {
  setMessages: Dispatch<SetStateAction<Message[]>>;
  setError: (message: string) => void;
  // Called when a run is attached, so the app can show its conversation and input settings.
  onStart: (run: AgentRun) => void;
  onFinished: (run: AgentRun, saved: Message[] | null) => void;
  onTitle: () => void;
};

const activeRunKey = 'leona-active-run';

function rememberRun(id: string | null) {
  try {
    if (id) {
      localStorage.setItem(activeRunKey, id);
    } else {
      localStorage.removeItem(activeRunKey);
    }
  } catch {
    // Storage is optional; reload then finds the run through /runs/active.
  }
}

export function rememberedRun() {
  try {
    return localStorage.getItem(activeRunKey);
  } catch {
    return null;
  }
}

const runLabels: Record<string, string> = {
  completed: 'Svaret är klart',
  cancelled: 'Stoppat',
  interrupted: 'Avbrutet',
  failed: 'Misslyckades',
};

function stepState(status: string): TimelineItem['state'] {
  if (status === 'completed') {
    return 'done';
  }
  return status === 'failed' ? 'failed' : 'warning';
}

// Text arrives in bursts; it is shown at an even pace instead, always a little faster the more there is, so it
// never falls more than a moment behind. A long stretch at once is a reload catching up and shows directly.
const paintEvery = 32;
const catchUp = 600;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Follows one persisted run over SSE and turns its events into reply text, tool steps and a timeline. Only the
// chat on screen is followed; runs in other chats go on by themselves on the server.
export function useRun(options: Options) {
  const [busy, setBusy] = useState(true);
  const [runId, setRunId] = useState<string | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const source = useRef<EventSource | null>(null);
  const version = useRef(0);
  const latest = useRef(options);
  latest.current = options;
  const waiting = useRef('');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    // Timers run slowly in the background, so nothing is held back there.
    const onHide = () => {
      if (document.hidden) {
        showAll();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      detach();
    };
  }, []);

  function appendText(text: string) {
    updateReply((m) => ({ ...m, content: m.content + text }));
  }

  function showAll() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (waiting.current) {
      const text = waiting.current;
      waiting.current = '';
      appendText(text);
    }
  }

  function paint() {
    timer.current = null;
    let size = Math.max(2, Math.ceil(waiting.current.length / 8));
    // Never between the two halves of an emoji.
    const last = waiting.current.charCodeAt(size - 1);
    if (last >= 0xd800 && last < 0xdc00) {
      size++;
    }
    const text = waiting.current.slice(0, size);
    waiting.current = waiting.current.slice(size);
    appendText(text);
    if (waiting.current) {
      timer.current = window.setTimeout(paint, paintEvery);
    }
  }

  function receiveText(text: string) {
    waiting.current += text;
    if (document.hidden || waiting.current.length > catchUp || calm()) {
      showAll();
    } else {
      timer.current ??= window.setTimeout(paint, 0);
    }
  }

  // Resolves when the text received so far is on screen.
  async function allShown() {
    for (let i = 0; i < 20 && waiting.current; i++) {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
    showAll();
  }

  function reset() {
    setUsage(null);
    setTimeline([]);
    setApproval(null);
  }

  function updateReply(change: (message: Message) => Message) {
    latest.current.setMessages((previous) =>
      previous.map((m, index) => (index === previous.length - 1 ? change(m) : m)),
    );
  }

  function updateStep(id: string | undefined, change: Partial<ToolStep>) {
    updateReply((m) => ({
      ...m,
      tools: (m.tools ?? []).map((step) => (step.id === id ? { ...step, ...change } : step)),
    }));
  }

  // Changes the timeline entry of one tool step.
  function patchTimeline(
    id: string | undefined,
    change: (item: TimelineItem) => Partial<TimelineItem>,
  ) {
    setTimeline((previous) =>
      previous.map((i) => (i.key === `tool-${id}` ? { ...i, ...change(i) } : i)),
    );
  }

  function upsertTimeline(item: TimelineItem) {
    setTimeline((previous) =>
      previous.some((i) => i.key === item.key)
        ? previous.map((i) => (i.key === item.key ? item : i))
        : [...previous, item],
    );
  }

  function handle(event: RunEvent, key: string, run: AgentRun) {
    switch (event.type) {
      case 'content':
        receiveText(event.text ?? '');
        break;
      case 'thinking':
        updateReply((m) => ({ ...m, thinking: (m.thinking ?? '') + (event.text ?? '') }));
        break;
      case 'context':
        setUsage((previous) => ({
          ...previous,
          estimate: event.estimatedTokens,
          prompt: undefined,
          window: event.contextWindow ?? previous?.window ?? 0,
        }));
        break;
      case 'usage':
        setUsage((previous) => ({
          ...previous,
          prompt: event.promptTokens,
          window: event.contextWindow ?? previous?.window ?? 0,
          outputTokens: (previous?.outputTokens ?? 0) + (event.evalTokens ?? 0),
          tokensPerSecond:
            event.evalTokens && event.evalDurationMs
              ? event.evalTokens / (event.evalDurationMs / 1000)
              : previous?.tokensPerSecond,
        }));
        break;
      case 'status':
        upsertTimeline({ key, text: serverText(event.text ?? ''), state: 'info' });
        break;
      case 'tool_started': {
        const step: ToolStep = {
          id: event.id,
          name: event.name ?? '',
          arguments: event.arguments ?? {},
          status: 'running',
        };
        updateReply((m) => ({ ...m, tools: [...(m.tools ?? []), step] }));
        const label = describeStep(step.name, step.arguments, 'running');
        upsertTimeline({
          key: `tool-${event.id}`,
          text: [label.title, label.detail].filter(Boolean).join(' · '),
          state: 'running',
        });
        break;
      }
      case 'approval_required':
        setApproval({
          approvalId: event.approvalId ?? '',
          toolName: event.toolName ?? '',
          arguments: event.arguments ?? {},
          preview: event.preview,
          expiresAt: event.expiresAt ?? '',
        });
        updateStep(event.approvalId, { status: 'awaiting_approval' });
        patchTimeline(event.approvalId, () => ({ state: 'waiting' }));
        break;
      case 'approval_resolved':
        setApproval(null);
        updateStep(event.approvalId, { status: 'running' });
        patchTimeline(event.approvalId, () => ({ state: 'running' }));
        break;
      case 'tool_finished': {
        const status = (event.status ?? 'completed') as StepStatus;
        const drafts = event.detail?.drafts;
        const mails = event.detail?.mails;
        const images = event.detail?.images;
        // Pictures a tool made, such as an edited photo, show with the reply as it is written.
        if (Array.isArray(images) && images.length > 0) {
          updateReply((m) => ({
            ...m,
            attachments: [...(m.attachments ?? []), ...(images as AttachmentRef[])],
          }));
        }
        updateStep(event.id, {
          status,
          summary: event.text && serverText(event.text),
          sources: event.sources,
          durationMs: event.durationMs,
          drafts: Array.isArray(drafts) ? drafts.map(String) : undefined,
          mails: Array.isArray(mails) && mails.length > 0 ? (mails as MailItem[]) : undefined,
        });
        patchTimeline(event.id, (i) => ({
          text: event.text ? `${i.text.split(' · ')[0]} · ${serverText(event.text)}` : i.text,
          state: stepState(status),
        }));
        break;
      }
      case 'truncated':
        updateReply((m) => ({ ...m, truncated: true }));
        upsertTimeline({
          key,
          text: serverText(event.text ?? 'Svaret kortades'),
          state: 'warning',
        });
        break;
      case 'error':
        latest.current.setError(serverText(event.text ?? 'Svaret misslyckades.'));
        upsertTimeline({ key, text: serverText(event.text ?? 'Fel'), state: 'failed' });
        break;
      case 'title':
        upsertTimeline({ key, text: `Döpte chatten till ”${event.text}”`, state: 'info' });
        latest.current.onTitle();
        break;
      case 'run_finished':
        void finish(run, event);
        upsertTimeline({
          key,
          text: runLabels[event.status ?? ''] ?? 'Klart',
          state: event.status === 'completed' ? 'done' : 'warning',
        });
        break;
    }
  }

  async function finish(run: AgentRun, event: RunEvent) {
    const current = version.current;
    source.current?.close();
    setApproval(null);
    setRunId(null);
    if (event.status === 'interrupted' || event.status === 'failed') {
      latest.current.setError(
        event.text
          ? serverText(event.text)
          : 'Svaret avbröts. Det som inte hann bli klart görs inte om av sig självt.',
      );
    }
    if (rememberedRun() === run.id) {
      rememberRun(null);
    }
    let saved: Message[] | null = null;
    let problem = '';
    try {
      [saved] = await Promise.all([
        api<Message[]>(`/conversations/${run.conversationId}/messages`),
        allShown(),
      ]);
    } catch (e) {
      problem = errorText(e);
    }
    // Another chat may have been opened meanwhile.
    if (current !== version.current) {
      return;
    }
    if (problem) {
      latest.current.setError(problem);
    }
    latest.current.onFinished(run, saved);
    setBusy(false);
  }

  async function watch(run: AgentRun) {
    detach();
    const current = version.current;
    setBusy(true);
    setRunId(run.id);
    setLastRunId(run.id);
    reset();
    rememberRun(run.id);
    latest.current.onStart(run);
    const history = await api<Message[]>(`/conversations/${run.conversationId}/messages`);
    if (current !== version.current) {
      return;
    }
    // Reconstruct from the run's starting history and its event log, avoiding duplicated text on reload.
    latest.current.setMessages([
      ...history.filter((m) => (m.id ?? 0) <= run.baseMessageId),
      { role: 'user', content: run.input.text, attachments: run.input.attachments ?? [] },
      { role: 'assistant', content: '', tools: [], model: run.input.model },
    ]);
    const events = new EventSource(`/api/runs/${run.id}/events`);
    source.current = events;
    let lastEvent = 0;
    events.onopen = () => {
      if (current === version.current) {
        latest.current.setError('');
      }
    };
    events.onerror = () => {
      if (current === version.current && events.readyState !== EventSource.CLOSED) {
        latest.current.setError('Anslutningen bröts. Återansluter; svaret fortsätter på datorn.');
      }
    };
    events.onmessage = (message) => {
      if (current !== version.current || Number(message.lastEventId) <= lastEvent) {
        return;
      }
      lastEvent = Number(message.lastEventId);
      handle(JSON.parse(message.data) as RunEvent, `event-${lastEvent}`, run);
    };
  }

  async function stop() {
    if (!runId) {
      return;
    }
    try {
      await send(`/runs/${runId}/cancel`, 'POST');
      upsertTimeline({ key: 'stopping', text: 'Stoppar …', state: 'info' });
    } catch (e) {
      latest.current.setError(errorText(e));
    }
  }

  async function decide(approve: boolean, always = false) {
    if (!runId || !approval || deciding) {
      return;
    }
    setDeciding(true);
    try {
      await send(`/runs/${runId}/approvals/${approval.approvalId}`, 'POST', { approve, always });
      setApproval(null);
      latest.current.setError('');
    } catch (e) {
      latest.current.setError(errorText(e));
    } finally {
      setDeciding(false);
    }
  }

  function detach() {
    version.current++;
    source.current?.close();
    source.current = null;
    waiting.current = '';
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }

  // Stops following the run without cancelling it, when another chat is opened.
  function leave() {
    detach();
    setBusy(false);
    setRunId(null);
    setLastRunId(null);
    reset();
  }

  return {
    busy,
    setBusy,
    runId,
    lastRunId,
    setLastRunId,
    approval,
    deciding,
    usage,
    timeline,
    watch,
    stop,
    decide,
    leave,
  };
}
