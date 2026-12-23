import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { api, send, type Conversation, type Profile, type Project, errorText } from '../api';
import { Icon, Mark, PanelToggle, type IconName } from '../icons';

type RowProps = {
  conversation: Conversation;
  selected: boolean;
  // The status of a run in this chat, if Leona is working in it.
  working?: string;
  selectDisabled: boolean;
  deleteDisabled: boolean;
  onSelect: () => void;
  onRename: (title: string) => void;
  onPin: () => void;
  onArchive: () => void;
  // Projects the chat can move to; 0 takes it out of its project.
  projects: Project[];
  onMove: (projectId: number) => void;
  onDelete: () => void;
};

function ConversationRow({
  conversation,
  selected,
  working,
  selectDisabled,
  deleteDisabled,
  onSelect,
  onRename,
  onPin,
  onArchive,
  onDelete,
  projects,
  onMove,
}: RowProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [position, setPosition] = useState<CSSProperties>({});
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Enter and Escape hand focus back to the options button; leaving the field by clicking
  // elsewhere does not.
  const refocus = useRef(false);
  // The field can still report a blur after Enter or Escape has finished the rename.
  const renaming = useRef(false);
  const menuId = `conversation-menu-${conversation.id}`;

  useEffect(() => {
    if (editing) {
      field.current?.focus();
      field.current?.select();
    } else if (refocus.current) {
      refocus.current = false;
      trigger.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (!open) {
      return;
    }
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) {
        setOpen(false);
      }
    }
    // Follow the trigger when the list scrolls; close once it leaves the visible list.
    function onMove() {
      const list = trigger.current?.closest('nav')?.getBoundingClientRect();
      const row = trigger.current?.getBoundingClientRect();
      if (!row || (list && (row.bottom < list.top || row.top > list.bottom))) {
        setOpen(false);
      } else {
        place();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  // Fixed positioning keeps the menu outside the scrolling list; it opens upwards near the bottom.
  function place() {
    if (!trigger.current) {
      return;
    }
    const rect = trigger.current.getBoundingClientRect();
    const right = window.innerWidth - rect.right;
    setPosition(
      window.innerHeight - rect.bottom < 160
        ? { right, bottom: window.innerHeight - rect.top + 4 }
        : { right, top: rect.bottom + 4 },
    );
  }

  function toggle() {
    if (!open) {
      place();
    }
    setOpen(!open);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function choose(action: () => void) {
    setOpen(false);
    action();
  }

  function startRename() {
    renaming.current = true;
    setDraft(conversation.title);
    setEditing(true);
  }

  function finishRename(save: boolean) {
    if (!renaming.current) {
      return;
    }
    renaming.current = false;
    const title = draft.trim();
    setEditing(false);
    if (save && title && title !== conversation.title) {
      onRename(title);
    }
  }

  function onFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === 'Escape') {
      // Escape would otherwise also close the phone drawer.
      event.preventDefault();
      event.stopPropagation();
      refocus.current = true;
      finishRename(event.key === 'Enter');
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Only visible items take part; the Cancel button exists only in the phone action sheet.
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
    ).filter((item) => item.getClientRects().length > 0);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  const items: {
    label: string;
    icon: IconName;
    action: () => void;
    danger?: boolean;
    disabled?: boolean;
  }[] = [{ label: 'Byt namn', icon: 'pencil', action: startRename }];
  if (conversation.archived) {
    items.push({ label: 'Återställ', icon: 'restore', action: onArchive });
  } else {
    items.push(
      { label: conversation.pinned ? 'Lossa' : 'Fäst', icon: 'pin', action: onPin },
      { label: 'Arkivera', icon: 'archive', action: onArchive },
    );
    if (conversation.projectId) {
      items.push({ label: 'Ta bort från projektet', icon: 'folder', action: () => onMove(0) });
    } else {
      items.push(
        ...projects.slice(0, 6).map((p) => ({
          label: `Flytta till ${p.name}`,
          icon: 'folder' as IconName,
          action: () => onMove(p.id),
        })),
      );
    }
  }
  items.push({
    label: 'Ta bort',
    icon: 'trash',
    action: onDelete,
    danger: true,
    disabled: deleteDisabled,
  });

  if (editing) {
    return (
      <div className="conversation-row editing">
        <input
          ref={field}
          className="rename-field"
          aria-label="Chattens namn"
          value={draft}
          maxLength={60}
          enterKeyHint="done"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onFieldKeyDown}
          onBlur={() => finishRename(true)}
        />
      </div>
    );
  }

  return (
    <div className={open ? 'conversation-row menu-open' : 'conversation-row'}>
      <button
        className={selected ? 'selected' : ''}
        aria-current={selected ? 'page' : undefined}
        disabled={selectDisabled}
        onClick={onSelect}
      >
        {conversation.pinned && (
          <span className="pinned-mark">
            <Icon name="pin" size={13} />
            <span className="visually-hidden">Fäst: </span>
          </span>
        )}
        <span className="conversation-title">{conversation.title}</span>
        {working === 'awaiting_approval' ? (
          <span className="row-waiting">Väntar på dig</span>
        ) : (
          working && (
            <span className="row-working" title="Leona svarar">
              <span className="visually-hidden">, Leona svarar</span>
            </span>
          )
        )}
        {conversation.unread && !working && (
          <span className="unread-dot">
            <span className="visually-hidden">, oläst</span>
          </span>
        )}
      </button>
      <button
        ref={trigger}
        className="row-menu-trigger"
        aria-label={`Alternativ för ${conversation.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8" fill="currentColor" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
          <circle cx="12" cy="19" r="1.8" fill="currentColor" />
        </svg>
      </button>
      {open && <div className="row-menu-scrim" onClick={close} />}
      {open && (
        <div
          id={menuId}
          ref={menu}
          className="row-menu"
          style={position}
          role="menu"
          aria-label={`Alternativ för ${conversation.title}`}
          onKeyDown={onMenuKeyDown}
        >
          <p className="row-menu-title" role="presentation">
            {conversation.title}
          </p>
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              className={item.danger ? 'danger' : undefined}
              disabled={item.disabled}
              title={item.disabled ? 'Stoppa svaret först' : undefined}
              onClick={() => choose(item.action)}
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </button>
          ))}
          <button role="menuitem" className="row-menu-cancel" onClick={close}>
            Avbryt
          </button>
        </div>
      )}
    </div>
  );
}

// Who is using Leona. The computer can switch profiles; a paired phone always uses its own.
function ProfileSwitcher({
  profile,
  local,
  onManage,
}: {
  profile: Profile | null;
  local: boolean;
  onManage: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [error, setError] = useState('');
  const name = profile?.name ?? 'Leona';
  const badge = (
    <span className="avatar" aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setError('');
    api<Profile[]>('/profiles')
      .then(setProfiles)
      .catch((e) => setError(errorText(e)));
    const close = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  async function use(next: Profile) {
    if (next.id === profile?.id) {
      setOpen(false);
      return;
    }
    try {
      await send(`/profiles/${next.id}/use`, 'POST');
      window.location.assign('/');
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!local) {
    return (
      <div className="profile-chip" title="Den här enheten är kopplad till profilen">
        {badge}
        <span className="profile-name">{name}</span>
      </div>
    );
  }

  return (
    <div className="profile-switcher">
      <button
        type="button"
        className="profile-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Profil: ${name}. Byt profil`}
        title={name}
        onClick={() => setOpen(!open)}
      >
        {badge}
        <span className="profile-name">{name}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <>
          <button
            type="button"
            className="profile-scrim"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div className="profile-menu" role="menu" aria-label="Byt profil">
            {profiles.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={p.id === profile?.id}
                onClick={() => void use(p)}
              >
                <span className="avatar" aria-hidden="true">
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="profile-name">{p.name}</span>
                {p.id === profile?.id && <Icon name="check" size={15} />}
              </button>
            ))}
            {error && <p className="error-text">{error}</p>}
            <button
              type="button"
              role="menuitem"
              className="profile-manage"
              onClick={() => {
                setOpen(false);
                onManage();
              }}
            >
              <Icon name="settings" size={15} />
              Hantera profiler
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Grouped as today, yesterday, the previous 7 days and earlier, by the last time each conversation was written in.
function byDay(conversations: Conversation[]) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 24 * 60 * 60 * 1000;
  const labels = ['I dag', 'I går', 'Senaste 7 dagarna', 'Tidigare'];
  const groups = labels.map((label) => ({ label, conversations: [] as Conversation[] }));
  for (const c of conversations) {
    const time = c.updatedAt ? new Date(c.updatedAt).getTime() : 0;
    const index =
      time >= startOfToday.getTime()
        ? 0
        : time >= startOfToday.getTime() - day
          ? 1
          : time >= startOfToday.getTime() - 7 * day
            ? 2
            : 3;
    groups[index].conversations.push(c);
  }
  return groups.filter((g) => g.conversations.length > 0);
}

type SidebarProps = {
  profile: Profile | null;
  local: boolean;
  conversations: Conversation[];
  archived: Conversation[];
  showArchived: boolean;
  selectedId: number | null;
  // Chats Leona is working in, with the status of each run.
  working: Record<number, string>;
  deleting: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onTogglePanel: () => void;
  onShowArchived: (show: boolean) => void;
  onNew: () => void;
  onSelect: (id: number) => void;
  onUpdate: (conversation: Conversation, change: Partial<Conversation>) => void;
  onDelete: (conversation: Conversation) => void;
  projects: Project[];
  // The open project shows only its chats; null shows the chats outside projects.
  activeProject: number | null;
  onOpenProject: (id: number | null) => void;
  onEditProject: (id: number | 'new') => void;
  onSearch: () => void;
  onOpenSettings: () => void;
  onOpenAutomations: () => void;
  onCloseDrawer: () => void;
};

const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

export function Sidebar(props: SidebarProps) {
  const project = props.projects.find((p) => p.id === props.activeProject) ?? null;
  const visible = (props.showArchived ? props.archived : props.conversations).filter((c) =>
    project ? c.projectId === project.id : !c.projectId,
  );
  const pinned = visible.filter((c) => c.pinned);
  const groups = byDay(visible.filter((c) => !c.pinned));

  function row(c: Conversation) {
    return (
      <ConversationRow
        key={c.id}
        conversation={c}
        selected={props.selectedId === c.id}
        working={props.working[c.id]}
        selectDisabled={props.deleting}
        deleteDisabled={!!props.working[c.id] || props.deleting}
        onSelect={() => props.onSelect(c.id)}
        onRename={(title) => props.onUpdate(c, { title })}
        onPin={() => props.onUpdate(c, { pinned: !c.pinned })}
        onArchive={() => props.onUpdate(c, { archived: !c.archived })}
        onDelete={() => props.onDelete(c)}
        projects={props.projects}
        onMove={(projectId) => props.onUpdate(c, { projectId })}
      />
    );
  }

  return (
    <aside id="sidebar">
      <div className="sidebar-head">
        <a className="brand" href="/">
          <Mark />
          <span>Leona</span>
        </a>
        <PanelToggle side="left" open onToggle={props.onTogglePanel} />
        <button className="drawer-close" aria-label="Stäng listan" onClick={props.onCloseDrawer}>
          <Icon name="close" size={20} />
        </button>
      </div>
      {project && (
        <div className="project-head">
          <button
            className="icon-button"
            aria-label="Tillbaka till alla chattar"
            title="Alla chattar"
            onClick={() => props.onOpenProject(null)}
          >
            <Icon name="back" size={16} />
          </button>
          <span className="project-name">
            <Icon name="folder" size={16} />
            {project.name}
          </span>
          <button
            className="icon-button"
            aria-label={`Inställningar för ${project.name}`}
            title="Projektinställningar"
            onClick={() => props.onEditProject(project.id)}
          >
            <Icon name="settings" size={16} />
          </button>
        </div>
      )}
      <button className="new" disabled={props.deleting} onClick={props.onNew}>
        <Icon name="plus" />
        {project ? 'Ny chatt i projektet' : 'Ny chatt'}
      </button>
      <button className="search" aria-keyshortcuts="Control+K Meta+K" onClick={props.onSearch}>
        <Icon name="search" size={15} />
        <span>Sök</span>
        <kbd>{shortcut}</kbd>
      </button>
      <nav aria-label={props.showArchived ? 'Arkiverade chattar' : 'Chattar'}>
        {props.showArchived ? (
          <>
            <button className="list-heading back" onClick={() => props.onShowArchived(false)}>
              <Icon name="back" size={14} />
              Arkiverat
            </button>
            {visible.map(row)}
            {!visible.length && <p className="no-results">Inget är arkiverat</p>}
          </>
        ) : (
          <>
            {!project && (
              <>
                <div className="label list-heading project-heading">
                  Projekt
                  <button
                    className="list-action"
                    aria-label="Nytt projekt"
                    title="Nytt projekt"
                    onClick={() => props.onEditProject('new')}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </div>
                {props.projects.map((p) => (
                  <div className="conversation-row" key={`project-${p.id}`}>
                    <button className="project-row" onClick={() => props.onOpenProject(p.id)}>
                      <Icon name="folder" size={15} />
                      <span className="conversation-title">{p.name}</span>
                      {props.conversations.some((c) => c.projectId === p.id && c.unread) && (
                        <span className="unread-dot">
                          <span className="visually-hidden">, oläst</span>
                        </span>
                      )}
                    </button>
                  </div>
                ))}
                {props.projects.length === 0 && (
                  <button className="project-row quiet" onClick={() => props.onEditProject('new')}>
                    <Icon name="plus" size={15} />
                    <span className="conversation-title">Nytt projekt</span>
                  </button>
                )}
              </>
            )}
            {pinned.length > 0 && (
              <>
                <div className="label list-heading">Fästa</div>
                {pinned.map(row)}
              </>
            )}
            {groups.map((group) => (
              <Fragment key={group.label}>
                <div className="label list-heading">{group.label}</div>
                {group.conversations.map(row)}
              </Fragment>
            ))}
            {project && !visible.length && (
              <p className="no-results">Inga chattar i projektet än</p>
            )}
          </>
        )}
      </nav>
      {!props.showArchived && props.archived.length > 0 && (
        <button className="archive-link" onClick={() => props.onShowArchived(true)}>
          <Icon name="archive" size={15} />
          Arkiverat
          <span className="count">{props.archived.length}</span>
        </button>
      )}
      <div className="sidebar-footer">
        <ProfileSwitcher
          profile={props.profile}
          local={props.local}
          onManage={props.onOpenSettings}
        />
        <button
          className="icon-button"
          aria-label="Automatiseringar"
          title="Automatiseringar"
          onClick={props.onOpenAutomations}
        >
          <Icon name="clock" />
        </button>
        <button
          className="icon-button"
          aria-label="Inställningar"
          title="Inställningar"
          onClick={props.onOpenSettings}
        >
          <Icon name="settings" />
        </button>
        <button
          className="icon-button"
          aria-label={props.theme === 'dark' ? 'Byt till ljust tema' : 'Byt till mörkt tema'}
          title={props.theme === 'dark' ? 'Ljust tema' : 'Mörkt tema'}
          onClick={props.onToggleTheme}
        >
          <Icon name={props.theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </div>
    </aside>
  );
}
