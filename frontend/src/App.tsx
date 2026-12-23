import { useEffect, useRef, useState, type SetStateAction } from 'react';
import {
  api,
  ApiError,
  readStorage,
  send,
  writeStorage,
  type AgentRun,
  type AttachmentRef,
  type Capabilities,
  type Conversation,
  type MailItem,
  type Message,
  type Project,
  type Session,
  type Settings,
  type Source,
  type StepStatus,
  parseArguments,
  errorText,
} from './api';
import { Icon, Mark, PanelToggle, type IconName } from './icons';
import { rememberedRun, useRun } from './useRun';
import { useDrawerGestures } from './drawer';
import { canRecord, canSpeak, speak, speechAvailable, stopSpeaking, unlockSpeech } from './voice';
import { ActivityPanel } from './components/ActivityPanel';
import { AttachSheet, Composer, type Toggle } from './components/Composer';
import { SkillDialog } from './components/Skills';
import { isImage, uploadFile, type PendingAttachment } from './attachments';
import { InspectorDialog } from './components/InspectorDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { AutomationsDialog } from './components/AutomationsDialog';
import { NotificationsDialog } from './components/NotificationsDialog';
import { ProjectDialog } from './components/ProjectDialog';
import { SearchDialog } from './components/SearchDialog';
import { ConfirmHost, confirmAction } from './components/Confirm';
import { modelLabel } from './models';
import { suggestionsFor } from './suggestions';
import { Sidebar } from './components/Sidebar';
import { Thread } from './components/Thread';

// Matches RunStatus.Active in the backend.
const activeStatuses = ['queued', 'running', 'awaiting_approval'];

// What a message is sent with: its text, files, model and tool switches.
type Outgoing = Tools & { text: string; model: string; attachments: AttachmentRef[] };

type Queued = {
  key: number;
  conversationId: number | null;
  input: Outgoing;
  // Set when the user pressed Stop; the message then waits until it is sent by hand.
  held?: boolean;
};

// The tool switches a message is sent with; the keys are those of the run input.
type Tools = {
  web: boolean;
  files: boolean;
  commands: boolean;
  accounts: boolean;
  think: boolean;
  research: boolean;
};

function toolsOf(source: Partial<Tools>): Tools {
  return {
    web: !!source.web,
    files: !!source.files,
    commands: !!source.commands,
    accounts: !!source.accounts,
    think: !!source.think,
    research: !!source.research,
  };
}

// The switches by the message box, in order. File and terminal tools work on the computer owner's
// files, so other profiles do not get them.
const toolSwitches: {
  key: keyof Tools;
  label: string;
  icon: IconName;
  hint: string;
  // What the model must support; research works with any model.
  needs: 'tools' | 'thinking' | 'nothing';
  ownerOnly?: boolean;
}[] = [
  {
    key: 'web',
    label: 'Webb',
    icon: 'globe',
    needs: 'tools',
    hint: 'Söker och läser på webben',
  },
  {
    key: 'files',
    label: 'Filer',
    icon: 'file',
    needs: 'tools',
    ownerOnly: true,
    hint: 'Söker, läser och ändrar i dina mappar; ändringar godkänner du först',
  },
  {
    key: 'commands',
    label: 'Terminal',
    icon: 'terminal',
    needs: 'tools',
    ownerOnly: true,
    hint: 'Föreslår kommandon; du godkänner vart och ett',
  },
  {
    key: 'accounts',
    label: 'Personligt',
    icon: 'user',
    needs: 'tools',
    hint: 'Mejl, kalender, hemmet och utgifter; det som skickas eller ändras godkänner du först',
  },
  {
    key: 'think',
    label: 'Tänk efter',
    icon: 'bulb',
    needs: 'thinking',
    hint: 'Resonerar innan svaret; tar längre tid',
  },
  {
    key: 'research',
    label: 'Djupsökning',
    icon: 'fileSearch',
    needs: 'nothing',
    hint: 'Läser många sidor och skriver en rapport med källor; tar några minuter',
  },
];
type HistoryMessage = Omit<Message, 'tools'> & {
  tools?: {
    name: string;
    arguments: string;
    status: string;
    sources?: Source[];
    drafts?: string[];
    mails?: MailItem[];
  }[];
};

// The chat an address points to: /?conversation=ID, also used by notifications.
function linkedConversation() {
  return Number(new URLSearchParams(window.location.search).get('conversation')) || null;
}

type History = 'push' | 'replace' | 'none';

// Each chat has its own address, so reloading returns to it and the back button goes to the one before.
function showAddress(conversationId: number | null, history: History) {
  const address = conversationId === null ? '/' : `/?conversation=${conversationId}`;
  if (history === 'none' || address === window.location.pathname + window.location.search) {
    return;
  }
  if (history === 'push') {
    window.history.pushState(null, '', address);
  } else {
    window.history.replaceState(null, '', address);
  }
}

// Saved tool steps arrive with their arguments as a JSON excerpt.
function fromHistory(history: HistoryMessage[]): Message[] {
  return history.map((m) => ({
    ...m,
    tools: m.tools?.map((t) => ({
      name: t.name,
      arguments: parseArguments(t.arguments),
      status: t.status as StepStatus,
      sources: t.sources,
      drafts: t.drafts,
      mails: t.mails?.length ? t.mails : undefined,
    })),
  }));
}

export function App({ session }: { session: Session }) {
  const owner = session.profile?.owner ?? false;
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('leona-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('leona-theme', theme);
    } catch {
      // The switch still works if browser storage is unavailable.
    }
  }, [theme]);
  const [panels, setPanels] = useState(() =>
    // The activity panel starts hidden in the minimal layout; v2 resets earlier choices once.
    readStorage('leona-panels-v2', { left: true, right: false }),
  );
  useEffect(() => writeStorage('leona-panels-v2', panels), [panels]);
  const toggleLeft = () => setPanels((p) => ({ ...p, left: !p.left }));
  const toggleRight = () => setPanels((p) => ({ ...p, right: !p.right }));

  const [preferences] = useState(() =>
    readStorage<Tools & { model: string }>('leona-composer', {
      model: '',
      ...toolsOf({ web: true }),
    }),
  );
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [archived, setArchived] = useState<Conversation[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  // The project open in the sidebar, where new chats start; and the project being edited.
  const [activeProject, setActiveProject] = useState<number | null>(null);
  const [editingProject, setEditingProject] = useState<number | 'new' | null>(null);
  const [id, setId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [models, setModels] = useState<string[]>([]);
  // The model of the chat on screen, and the one picked for new chats.
  const [model, setModel] = useState(preferences.model);
  const [picked, setPicked] = useState(preferences.model);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [tools, setTools] = useState(() => toolsOf(preferences));
  // What is written but not sent, per chat, so switching chats or reloading loses nothing.
  const draftsKey = `leona-drafts-${session.profile?.id ?? 0}`;
  const [drafts, setDrafts] = useState(() => readStorage<Record<string, string>>(draftsKey, {}));
  useEffect(() => writeStorage(draftsKey, drafts), [draftsKey, drafts]);
  const [chatFiles, setChatFiles] = useState<Record<string, PendingAttachment[]>>({});
  const draftKey = id !== null ? String(id) : activeProject ? `project-${activeProject}` : 'new';
  const text = drafts[draftKey] ?? '';
  const attachments = chatFiles[draftKey] ?? [];

  function setDraft(key: string, value: string) {
    setDrafts(({ [key]: _, ...others }) => (value ? { ...others, [key]: value } : others));
  }

  function changeFiles(key: string, change: SetStateAction<PendingAttachment[]>) {
    setChatFiles(({ [key]: files = [], ...others }) => {
      const next = typeof change === 'function' ? change(files) : change;
      return next.length ? { ...others, [key]: next } : others;
    });
  }

  // Chats Leona is working in, with the status of each run.
  const [working, setWorking] = useState<Record<number, string>>({});
  const [sheet, setSheet] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [skillOpen, setSkillOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // On phones the conversation list is a drawer over the chat.
  const [drawer, setDrawer] = useState(false);
  // Goes up when the chat on screen changes, so an answer from the server for the one before is dropped, and
  // when another chat is asked for, so only the last one asked for opens.
  const selectionVersion = useRef(0);
  const openRequest = useRef(0);
  const [threadKey, setThreadKey] = useState(0);
  const openId = useRef(id);
  openId.current = id;
  // The chat follows a growing answer only while you are at the bottom; scroll up to read in peace.
  const chat = useRef<HTMLElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  // Messages written while Leona answers wait here and are sent, in order, when she is done.
  const [queue, setQueue] = useState<Queued[]>([]);

  const run = useRun({
    setMessages,
    setError,
    onStart: (started: AgentRun) => {
      setModel(started.input.model);
    },
    onFinished: (_, saved) => {
      if (saved) {
        setMessages(fromHistory(saved as HistoryMessage[]));
      }
      void refresh().catch(() => {});
      void loadWorking();
      void loadUnread();
    },
    onTitle: () => void refresh().catch(() => {}),
  });
  const supportsTools = capabilities?.tools ?? false;
  const supportsThinking = capabilities?.thinking ?? false;

  useEffect(() => writeStorage('leona-composer', { model: picked, ...tools }), [picked, tools]);
  // A switch only counts when the model supports it and the profile may use it.
  const supports = (t: (typeof toolSwitches)[number]) =>
    t.needs === 'nothing' || (t.needs === 'thinking' ? supportsThinking : supportsTools);
  const allowed = (t: (typeof toolSwitches)[number]) => supports(t) && (owner || !t.ownerOnly);

  async function refresh() {
    const [active, stored, projectList] = await Promise.all([
      api<Conversation[]>('/conversations'),
      api<Conversation[]>('/conversations?archived=true'),
      api<Project[]>('/projects'),
    ]);
    // The server names a chat after its first message; until then it has this placeholder.
    // The chat on screen is read, also when the server has not been told yet.
    const onScreen = document.visibilityState === 'visible' ? openId.current : null;
    const named = (list: Conversation[]) =>
      list.map((c) => ({
        ...c,
        title: c.title === 'New conversation' ? 'Ny chatt' : c.title,
        unread: c.unread && c.id !== onScreen,
      }));
    setConversations(named(active));
    setArchived(named(stored));
    setProjects(projectList);
    return [...active, ...stored];
  }

  async function loadWorking() {
    const runs = await api<AgentRun[]>('/runs/active').catch(() => null);
    if (runs) {
      setWorking(Object.fromEntries(runs.map((r) => [r.conversationId, r.status])));
    }
    return runs ?? [];
  }

  // While Leona works in a chat that is not on screen, its row in the list follows along.
  const elsewhere = Object.keys(working).filter((c) => Number(c) !== id).length;
  const wasElsewhere = useRef(0);
  useEffect(() => {
    if (elsewhere < wasElsewhere.current) {
      void refresh().catch(() => {});
      void loadUnread();
    }
    wasElsewhere.current = elsewhere;
    if (!elsewhere) {
      return;
    }
    const timer = window.setInterval(() => void loadWorking(), 2000);
    return () => window.clearInterval(timer);
  }, [elsewhere]);

  // A chat counts as read once it has been open on screen; the dot then goes away on every device.
  function markRead(conversationId: number) {
    setConversations((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, unread: false } : c)),
    );
    void send(`/conversations/${conversationId}/read`, 'POST').catch(() => {});
  }

  const unreadChats = conversations.filter((c) => c.unread).length;

  // The count also shows on the app icon (home screen apps on iPhone and installed apps elsewhere).
  useEffect(() => {
    const badge = navigator as Navigator & {
      setAppBadge?: (count: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (unreadChats > 0) {
      void badge.setAppBadge?.(unreadChats).catch(() => {});
    } else {
      void badge.clearAppBadge?.().catch(() => {});
    }
  }, [unreadChats]);

  // Replies and notifications from schedules, Siri or the other device arrive without this page asking;
  // look again when the app comes back into view, and every minute while it is on screen.
  useEffect(() => {
    function look() {
      if (document.visibilityState === 'visible') {
        void refresh().catch(() => {});
        void loadWorking();
        void loadUnread();
      }
    }
    document.addEventListener('visibilitychange', look);
    const timer = window.setInterval(look, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.clearInterval(timer);
    };
  }, []);

  async function loadUnread() {
    const data = await api<{ unread: number }>('/notifications').catch(() => null);
    if (data) {
      setUnread(data.unread);
    }
  }

  // The default model from Settings takes over on every device each time it changes; a model picked
  // here afterwards stays until the default changes again.
  async function loadModels() {
    const [names, settings] = await Promise.all([
      api<string[]>('/models'),
      api<Settings>('/settings').catch(() => null),
    ]);
    setModels(names);
    const preferred =
      settings?.defaultModel && names.includes(settings.defaultModel)
        ? settings.defaultModel
        : (names[0] ?? '');
    if (settings && settings.defaultModel !== readStorage('leona-default-model', '')) {
      writeStorage('leona-default-model', settings.defaultModel);
      setModel(preferred);
      setPicked(preferred);
      return;
    }
    const installed = (previous: string) => (names.includes(previous) ? previous : preferred);
    setModel(installed);
    setPicked(installed);
  }

  // Read after waiting for the server, when these may have changed.
  const latestModels = useRef({ models, picked });
  latestModels.current = { models, picked };

  function pickModel(name: string) {
    setModel(name);
    setPicked(name);
  }

  useEffect(() => {
    let mounted = true;
    async function restore() {
      try {
        const [, , runs] = await Promise.all([refresh(), loadModels(), loadWorking()]);
        void loadUnread();
        // A chat opened while the app was starting wins.
        if (!mounted || openRequest.current > 0) {
          return;
        }
        run.setBusy(false);
        const target =
          linkedConversation() ?? runs.find((r) => r.id === rememberedRun())?.conversationId;
        // Back from connecting Spotify: show the account, or say why it did not work.
        const spotify = new URLSearchParams(window.location.search).get('spotify');
        if (spotify) {
          window.history.replaceState(null, '', '/');
        }
        if (target) {
          await openChat(target, 'replace');
        } else if (spotify === 'connected') {
          setSettingsOpen(true);
        } else if (spotify) {
          setError(
            spotify === 'denied'
              ? 'Spotify anslöts inte: åtkomsten nekades.'
              : 'Spotify gick inte att ansluta. Kontrollera Client ID och adressen och försök igen.',
          );
        }
      } catch (e) {
        if (mounted) {
          setError(errorText(e));
          run.setBusy(false);
        }
      }
    }
    void restore();
    return () => {
      mounted = false;
    };
  }, []);

  // The back and forward buttons move between chats. A photo opened over a chat keeps the chat's address.
  const onHistory = useRef(() => {});
  onHistory.current = () => {
    const target = linkedConversation();
    if (target === openId.current) {
      return;
    }
    if (target) {
      void openChat(target, 'none');
    } else {
      newConversation('none');
    }
  };
  useEffect(() => {
    const onPopState = () => onHistory.current();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Ctrl+K (Cmd+K on a Mac) finds a chat from anywhere, except over another dialog.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!document.querySelector('dialog[open]')) {
          setSearchOpen(true);
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const element = chat.current;
    if (element && atBottom) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages]);

  // A different conversation starts at its newest message.
  useEffect(() => toBottom(false), [id]);

  function onChatScroll() {
    const element = chat.current;
    if (!element) {
      return;
    }
    setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight < 80);
  }

  function toBottom(smooth: boolean) {
    setAtBottom(true);
    chat.current?.scrollTo({
      top: chat.current.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  function outgoing(prompt: string, files: AttachmentRef[]): Outgoing {
    return {
      text: prompt.trim(),
      model,
      ...toolsOf(Object.fromEntries(toolSwitches.map((t) => [t.key, tools[t.key] && allowed(t)]))),
      attachments: files,
    };
  }

  // Empties the message box once its message is on its way.
  function clearComposer() {
    setDraft(draftKey, '');
    attachments.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
    changeFiles(draftKey, []);
    // Research is for one question at a time; the next message is an ordinary one again.
    if (tools.research) {
      setTools((previous) => ({ ...previous, research: false }));
    }
  }

  // Sends now, or queues the message while Leona is still answering.
  // spoken: text from the microphone, added to anything already typed.
  function submit(spoken?: string) {
    const input = outgoing(spoken ? [text.trim(), spoken].filter(Boolean).join(' ') : text, ready);
    if (deleting || uploading || (!input.text && !input.attachments.length) || !input.model) {
      return;
    }
    clearComposer();
    if (run.busy) {
      setQueue((items) => [...items, { key: Date.now(), conversationId: id, input }]);
      toBottom(true);
    } else {
      void startRun(input);
    }
  }

  // Voice: the microphone shows where the computer can turn speech into text and the page may record.
  const [voice, setVoice] = useState<true | string | null>(null);
  useEffect(() => {
    void speechAvailable().then((available) => {
      if (!available) {
        setVoice(null);
      } else if (canRecord()) {
        setVoice(true);
      } else {
        setVoice('Mikrofonen kräver en säker adress: öppna Leona via Tailscale (https).');
      }
    });
  }, []);

  // An answer that finishes while its chat is open on screen has been seen.
  useEffect(() => {
    if (!run.busy && id !== null && document.visibilityState === 'visible') {
      markRead(id);
    }
  }, [run.busy]);

  // A question asked by voice gets its answer read aloud. Asked while Leona is answering, it waits in the
  // queue, so the answer after the current one is read: speakAfter counts the answers left to wait for.
  const speakAfter = useRef(0);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  function readAloud(index: number) {
    if (speaking === index) {
      stopSpeaking();
      setSpeaking(null);
      return;
    }
    unlockSpeech();
    setSpeaking(index);
    speak(messagesRef.current[index]?.content ?? '', () =>
      setSpeaking((current) => (current === index ? null : current)),
    );
  }

  useEffect(() => {
    if (run.busy || speakAfter.current === 0) {
      return;
    }
    speakAfter.current--;
    if (speakAfter.current > 0) {
      return;
    }
    const index = messagesRef.current.length - 1;
    const reply = messagesRef.current[index];
    if (reply?.role === 'assistant' && reply.content) {
      setSpeaking(index);
      speak(reply.content, () => setSpeaking((current) => (current === index ? null : current)));
    }
  }, [run.busy]);

  function sendQueued(item: Queued) {
    setQueue((items) => items.filter((q) => q.key !== item.key));
    void startRun(item.input);
  }

  // When an answer is done, the next queued message in its chat goes out, also when another chat is open.
  // After Stop nothing is sent automatically; the queue stays for you to send or remove.
  const posting = useRef(new Set<number>());
  useEffect(() => {
    if (deleting) {
      return;
    }
    const first = new Map<number, Queued>();
    for (const item of queue) {
      if (item.conversationId !== null && !first.has(item.conversationId)) {
        first.set(item.conversationId, item);
      }
    }
    for (const [conversationId, item] of first) {
      if (item.held) {
        continue;
      }
      if (conversationId === id) {
        if (!run.busy) {
          sendQueued(item);
        }
      } else if (!working[conversationId] && !posting.current.has(conversationId)) {
        void sendElsewhere(conversationId, item);
      }
    }
  }, [run.busy, deleting, id, queue, working]);

  async function sendElsewhere(conversationId: number, item: Queued) {
    posting.current.add(conversationId);
    try {
      await send('/runs', 'POST', { conversationId, input: item.input });
      setQueue((items) => items.filter((q) => q.key !== item.key));
    } catch (e) {
      // Already answering there: the message waits for that answer too. Anything else waits for the user.
      if (!(e instanceof ApiError && e.status === 409)) {
        setQueue((items) => items.map((q) => (q.key === item.key ? { ...q, held: true } : q)));
      }
    } finally {
      await loadWorking();
      posting.current.delete(conversationId);
    }
  }

  useDrawerGestures(drawer, setDrawer);

  useEffect(() => {
    setCapabilities(null);
    if (!model) {
      return;
    }
    let current = true;
    api<Capabilities>(`/models/capabilities?model=${encodeURIComponent(model)}`)
      .then((c) => {
        if (current) {
          setCapabilities(c);
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [model]);

  // Shows a chat. What Leona is writing in the one before goes on without being watched.
  async function openChat(next: number, history: History = 'push') {
    setNotificationsOpen(false);
    setAutomationsOpen(false);
    setSearchOpen(false);
    setDrawer(false);
    const request = ++openRequest.current;
    if (deleting || next === openId.current) {
      return;
    }
    try {
      const [saved, runs] = await Promise.all([
        api<HistoryMessage[]>(`/conversations/${next}/messages`),
        api<AgentRun[]>(`/conversations/${next}/runs`),
      ]);
      const isNext = (c: Conversation) => c.id === next;
      const opened = [...conversations, ...archived].find(isNext) ?? (await refresh()).find(isNext);
      if (request !== openRequest.current) {
        return;
      }
      if (!opened) {
        newConversation('replace');
        setError('Chatten finns inte längre.');
        return;
      }
      setError('');
      leaveChat();
      setId(next);
      showAddress(next, history);
      // The sidebar follows a chat into its project, or out of it.
      setActiveProject(opened.projectId ?? null);
      const shown = fromHistory(saved);
      setMessages(shown);
      // A run started earlier or elsewhere (a schedule, the other device) may still be working or waiting
      // for approval here; follow it so its progress and approval card show.
      if (runs[0] && activeStatuses.includes(runs[0].status)) {
        await run.watch(runs[0]);
        return;
      }
      run.setLastRunId(runs[0]?.id ?? null);
      const last = [...shown].reverse().find((m) => m.model)?.model;
      const known = latestModels.current;
      setModel(last && known.models.includes(last) ? last : known.picked);
      markRead(next);
    } catch (e) {
      if (request === openRequest.current) {
        setError(errorText(e));
      }
    }
  }

  function leaveChat() {
    selectionVersion.current++;
    run.leave();
    speakAfter.current = 0;
    stopSpeaking();
    setSpeaking(null);
    setThreadKey((key) => key + 1);
  }

  function openLink(url: string) {
    const target = new URL(url, window.location.origin);
    if (target.origin !== window.location.origin) {
      window.open(target.href, '_blank', 'noopener');
      return;
    }
    const conversation = Number(target.searchParams.get('conversation'));
    if (conversation) {
      void openChat(conversation);
    }
  }

  // The service worker posts here when a notification is tapped while Leona is already open.
  const openLinkRef = useRef(openLink);
  openLinkRef.current = openLink;
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'open' && typeof event.data.url === 'string') {
        openLinkRef.current(event.data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  function newConversation(history: History = 'push') {
    openRequest.current++;
    leaveChat();
    setId(null);
    showAddress(null, history);
    setMessages([]);
    setModel(picked);
    setError('');
  }

  async function updateConversation(conversation: Conversation, change: Partial<Conversation>) {
    try {
      await send(`/conversations/${conversation.id}`, 'PATCH', change);
      await refresh();
      if (change.archived === false && showArchived && archived.length <= 1) {
        setShowArchived(false);
      }
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function deleteConversation(conversation: Conversation) {
    if (deleting) {
      return;
    }
    if (
      !(await confirmAction({
        title: 'Ta bort chatten?',
        text: `”${conversation.title}” och allt i den tas bort för alltid.`,
        action: 'Ta bort',
      }))
    ) {
      return;
    }
    setDeleting(true);
    setError('');
    try {
      await send(`/conversations/${conversation.id}`, 'DELETE').catch((e) => {
        // A conversation that is already gone is fine.
        if (!(e instanceof ApiError && e.status === 404)) {
          throw e;
        }
      });
      await refresh();
      setDraft(String(conversation.id), '');
      setQueue((items) => items.filter((q) => q.conversationId !== conversation.id));
      if (openId.current === conversation.id) {
        newConversation('replace');
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setDeleting(false);
    }
  }

  // Uploads files as soon as they are added, so sending is instant.
  function addFiles(files: File[]) {
    const chatKey = draftKey;
    const room = 8 - attachments.length;
    if (files.length > room) {
      setError('Bifoga högst 8 filer per meddelande.');
    }
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = `${Date.now()}-${Math.random()}`;
      changeFiles(chatKey, (previous) => [
        ...previous,
        {
          key,
          name: file.name || 'Inklistrad bild',
          kind: isImage(file) ? 'image' : 'document',
          size: file.size,
          status: 'uploading',
        },
      ]);
      uploadFile(file)
        .then(({ ref, previewUrl }) =>
          changeFiles(chatKey, (previous) =>
            previous.map((a) =>
              a.key === key
                ? { ...a, status: 'ready', ref, previewUrl, name: ref.name, size: ref.size }
                : a,
            ),
          ),
        )
        .catch((e: Error) => {
          setError(`${file.name || 'Filen'}: ${e.message}`);
          changeFiles(chatKey, (previous) =>
            previous.map((a) => (a.key === key ? { ...a, status: 'error', error: e.message } : a)),
          );
        });
    }
  }

  function removeAttachment(key: string) {
    changeFiles(draftKey, (previous) => {
      const removed = previous.find((a) => a.key === key);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return previous.filter((a) => a.key !== key);
    });
  }

  // Starts a run; rewinding replaces the given user message and everything after it. The message shows at
  // once, and goes back to the message box if it could not be sent.
  async function startRun(input: Outgoing, rewindFrom?: number) {
    if ((!input.text && !input.attachments.length) || !input.model || run.busy || deleting) {
      return;
    }
    const version = selectionVersion.current;
    const here = () => version === selectionVersion.current;
    const before = messages;
    const kept = rewindFrom === undefined ? -1 : before.findIndex((m) => m.id === rewindFrom);
    run.setBusy(true);
    setError('');
    setMessages([
      ...(kept < 0 ? before : before.slice(0, kept)),
      { role: 'user', content: input.text, attachments: input.attachments },
      { role: 'assistant', content: '', tools: [], model: input.model },
    ]);
    toBottom(true);
    let key = draftKey;
    try {
      let active = id;
      if (active === null) {
        const conversation = await send<Conversation>(
          '/conversations',
          'POST',
          activeProject ? { projectId: activeProject } : undefined,
        );
        active = conversation.id;
        key = String(active);
        // Anything written meanwhile belongs to the new chat.
        setQueue((items) =>
          items.map((q) => (q.conversationId === null ? { ...q, conversationId: active } : q)),
        );
        if (here()) {
          setDrafts(({ [draftKey]: written, ...others }) =>
            written ? { ...others, [key]: written } : others,
          );
          setId(active);
          showAddress(active, 'push');
        }
      }
      const created = await send<AgentRun>('/runs', 'POST', {
        conversationId: active,
        rewindFromMessageId: rewindFrom,
        input,
      });
      const started = created.conversationId;
      setWorking((previous) => ({ ...previous, [started]: created.status }));
      if (here()) {
        await run.watch(created);
      }
      await refresh();
    } catch (e) {
      if (rewindFrom === undefined) {
        setDrafts((previous) => (previous[key] ? previous : { ...previous, [key]: input.text }));
        changeFiles(key, (previous) =>
          previous.length
            ? previous
            : input.attachments.map((ref) => ({
                key: ref.id,
                name: ref.name,
                kind: ref.kind,
                size: ref.size,
                status: 'ready',
                ref,
                previewUrl: ref.kind === 'image' ? `/api/uploads/${ref.id}` : undefined,
              })),
        );
      }
      if (here()) {
        setError(errorText(e));
        setMessages(before);
        run.setBusy(false);
      }
    }
  }

  function regenerate(reply: Message) {
    const index = messages.indexOf(reply);
    const question = messages
      .slice(0, index)
      .reverse()
      .find((m) => m.role === 'user' && m.id !== undefined);
    if (question) {
      void startRun(outgoing(question.content, question.attachments ?? []), question.id);
    }
  }

  const title = id
    ? ([...conversations, ...archived].find((c) => c.id === id)?.title ?? 'Chatt')
    : (projects.find((p) => p.id === activeProject)?.name ?? 'Ny chatt');
  useEffect(() => {
    document.title = id ? `${title} · Leona` : 'Leona';
  }, [id, title]);
  const toggles: Toggle[] = toolSwitches
    .filter((t) => owner || !t.ownerOnly)
    .map((t) => ({
      label: t.label,
      icon: t.icon,
      hint: t.hint,
      on: tools[t.key],
      set: (on: boolean) => setTools((previous) => ({ ...previous, [t.key]: on })),
      supported: supports(t),
    }));
  const currentStatus = run.timeline[run.timeline.length - 1]?.text;
  const ready = attachments.filter((a) => a.status === 'ready' && a.ref).map((a) => a.ref!);
  const uploading = attachments.some((a) => a.status === 'uploading');

  return (
    <div
      className={[
        'shell',
        panels.left ? '' : 'left-collapsed',
        panels.right ? '' : 'right-collapsed',
        drawer ? 'drawer-open' : '',
      ].join(' ')}
    >
      <Sidebar
        profile={session.profile}
        local={session.local}
        conversations={conversations}
        archived={archived}
        showArchived={showArchived}
        selectedId={id}
        working={working}
        deleting={deleting}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onTogglePanel={toggleLeft}
        onShowArchived={setShowArchived}
        onNew={() => {
          setDrawer(false);
          newConversation();
        }}
        onSelect={(next) => {
          void openChat(next);
        }}
        onCloseDrawer={() => setDrawer(false)}
        onUpdate={(c, change) => void updateConversation(c, change)}
        onDelete={(c) => void deleteConversation(c)}
        projects={projects}
        activeProject={activeProject}
        onOpenProject={(projectId) => {
          setActiveProject(projectId);
          setShowArchived(false);
          newConversation();
        }}
        onEditProject={setEditingProject}
        onSearch={() => {
          setDrawer(false);
          setSearchOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAutomations={() => {
          setDrawer(false);
          setAutomationsOpen(true);
        }}
      />
      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
      <main>
        <header>
          <button
            className="mobile-menu"
            aria-label={unreadChats > 0 ? 'Visa chattar, några olästa' : 'Visa chattar'}
            aria-controls="sidebar"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <Icon name="panelLeft" size={20} />
            {unreadChats > 0 && <span className="unread-dot menu-dot" />}
          </button>
          {!panels.left && (
            <>
              <PanelToggle side="left" open={false} onToggle={toggleLeft} />
              <a className="header-brand" href="/" aria-label="Leona">
                <Mark size={24} />
              </a>
            </>
          )}
          <div className={id === null ? 'title-block untitled' : 'title-block'}>
            <h1>{title}</h1>
            {run.busy && (
              <span className={run.approval ? 'header-status waiting' : 'header-status'}>
                {run.approval ? 'Väntar på dig' : (currentStatus ?? 'Arbetar …')}
              </span>
            )}
          </div>
          {id === null && (
            <button className="model-pill" aria-label="Välj modell" onClick={() => setSheet(true)}>
              <span>{model ? modelLabel(model) : 'Ingen modell'}</span>
              <Icon name="chevronDown" size={15} />
            </button>
          )}
          {run.approval && <span className="pill waiting">Väntar på dig</span>}
          <span className="header-space" />
          <button
            className="bell-button"
            aria-label={unread ? `Aviseringar, ${unread} olästa` : 'Aviseringar'}
            title="Aviseringar"
            onClick={() => setNotificationsOpen(true)}
          >
            <Icon name="bell" size={19} />
            {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
          </button>
          <button
            className="mobile-new"
            aria-label="Ny chatt"
            disabled={deleting}
            onClick={() => newConversation()}
          >
            <Icon name="compose" size={20} />
          </button>
          {!panels.right && <PanelToggle side="right" open={false} onToggle={toggleRight} />}
        </header>
        <section className="chat" aria-live="polite" ref={chat} onScroll={onChatScroll}>
          {messages.length === 0 ? (
            <div className="welcome">
              <h2>
                {session.profile
                  ? `Vad funderar du på, ${session.profile.name}?`
                  : 'Vad funderar du på?'}
              </h2>
              <div className="suggestions">
                {suggestionsFor(new Date()).map((s) => (
                  <button
                    key={s.title}
                    onClick={() => {
                      setDraft(draftKey, s.prompt);
                      // Calendars, mail and the home are only read with this on.
                      setTools((previous) => ({ ...previous, accounts: true }));
                      document
                        .querySelector<HTMLTextAreaElement>('.composer-area textarea')
                        ?.focus();
                    }}
                  >
                    <Icon name={s.icon} size={18} />
                    <strong>{s.title}</strong>
                    <span>{s.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Thread
              key={threadKey}
              messages={messages}
              busy={run.busy}
              currentStatus={currentStatus}
              onEdit={(m, edited) => void startRun(outgoing(edited, m.attachments ?? []), m.id)}
              onRegenerate={regenerate}
              onContinue={() =>
                void startRun(outgoing('Fortsätt exakt där ditt förra svar slutade.', []))
              }
              onInspect={run.lastRunId ? () => setInspectorOpen(true) : undefined}
              onSaveSkill={models.length > 0 ? () => setSkillOpen(true) : undefined}
              onSpeak={canSpeak() ? readAloud : undefined}
              speaking={speaking}
            />
          )}
        </section>
        <div className="jump-anchor">
          {!atBottom && messages.length > 0 && (
            <button
              type="button"
              className="jump"
              aria-label="Gå till det senaste meddelandet"
              title="Senaste meddelandet"
              onClick={() => toBottom(true)}
            >
              <Icon name="arrowDown" size={18} />
            </button>
          )}
        </div>
        <AttachSheet
          open={sheet}
          toggles={toggles}
          models={models}
          model={model}
          setModel={pickModel}
          onFiles={addFiles}
          onClose={() => setSheet(false)}
        />
        <Composer
          text={text}
          setText={(value) => setDraft(draftKey, value)}
          models={models}
          model={model}
          setModel={pickModel}
          onOpenModels={() => void loadModels().catch((e) => setError(errorText(e)))}
          busy={run.busy}
          disabled={deleting}
          canSend={
            !deleting && !uploading && (!!text.trim() || ready.length > 0) && models.length > 0
          }
          canStop={!!run.runId}
          toggles={toggles}
          attachments={attachments}
          onFiles={addFiles}
          onRemoveAttachment={removeAttachment}
          onOpenSheet={() => setSheet(true)}
          approval={run.approval}
          deciding={run.deciding}
          error={error}
          onSend={() => submit()}
          voice={voice}
          onVoice={(spoken) => {
            speakAfter.current = run.busy ? 2 : 1;
            submit(spoken);
          }}
          onStop={() => {
            setQueue((items) =>
              items.map((q) => (q.conversationId === id ? { ...q, held: true } : q)),
            );
            void run.stop();
          }}
          queued={queue
            .filter((q) => q.conversationId === id)
            .map((q) => ({ key: q.key, text: q.input.text }))}
          onSendQueued={(item) => {
            const queued = queue.find((q) => q.key === item.key);
            if (queued) {
              sendQueued(queued);
            }
          }}
          onRemoveQueued={(item) => setQueue((items) => items.filter((q) => q.key !== item.key))}
          onDecide={(approve, always) => void run.decide(approve, always)}
        />
      </main>
      <ActivityPanel
        busy={run.busy}
        usage={run.usage}
        timeline={run.timeline}
        supportsTools={supportsTools}
        canInspect={!!(run.runId ?? run.lastRunId)}
        onInspect={() => setInspectorOpen(true)}
        onTogglePanel={toggleRight}
      />
      <SettingsDialog
        open={settingsOpen}
        modelContext={capabilities?.contextLength}
        local={session.local}
        profile={session.profile}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => void loadModels().catch(() => {})}
      />
      <ProjectDialog
        project={
          editingProject === 'new' ? null : (projects.find((p) => p.id === editingProject) ?? null)
        }
        open={editingProject !== null}
        onClose={() => setEditingProject(null)}
        onSaved={(projectId, close) => {
          // A new project opens in the sidebar.
          if (editingProject === 'new') {
            setActiveProject(projectId);
            newConversation();
          }
          void refresh()
            .then(() => setEditingProject(close ? null : projectId))
            .catch((e) => setError(errorText(e)));
        }}
        onDeleted={() => {
          setEditingProject(null);
          setActiveProject(null);
          void refresh().catch((e) => setError(errorText(e)));
        }}
      />
      <SkillDialog
        open={skillOpen}
        conversationId={id}
        model={model}
        onClose={() => setSkillOpen(false)}
      />
      <AutomationsDialog
        open={automationsOpen}
        onClose={() => setAutomationsOpen(false)}
        onOpenConversation={(conversationId) => void openChat(conversationId)}
      />
      <NotificationsDialog
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onRead={() => setUnread(0)}
        onOpenLink={openLink}
      />
      <SearchDialog
        open={searchOpen}
        conversations={[...conversations, ...archived]}
        onClose={() => setSearchOpen(false)}
        onSelect={(next) => void openChat(next)}
        onNew={() => {
          setSearchOpen(false);
          newConversation();
        }}
      />
      <ConfirmHost />
      <InspectorDialog
        runId={run.runId ?? run.lastRunId}
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
      />
    </div>
  );
}
