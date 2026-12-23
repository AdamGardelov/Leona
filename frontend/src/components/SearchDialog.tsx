import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { api, errorText, type Conversation } from '../api';
import { Icon } from '../icons';

type Hit = { conversationId: number; title: string; snippet: string };

// Marks what was searched for in a title or an excerpt.
function marked(text: string, query: string): ReactNode {
  const index = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (index < 0) {
    return text;
  }
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

// Finds a chat by its name or by anything said in it. Ctrl+K opens it; the arrow keys and Enter choose.
export function SearchDialog({
  open,
  conversations,
  onClose,
  onSelect,
  onNew,
}: {
  open: boolean;
  // Both the listed and the archived chats.
  conversations: Conversation[];
  onClose: () => void;
  onSelect: (id: number) => void;
  onNew: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ query: string; items: Hit[] }>({ query: '', items: [] });
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const wanted = query.trim();

  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) {
      setQuery('');
      setIndex(0);
      setError('');
      element?.showModal();
    } else if (!open && element?.open) {
      element.close();
    }
  }, [open]);

  // What was said is searched on the server, a moment after the last key.
  useEffect(() => {
    if (!open || wanted.length < 2) {
      return;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      api<Hit[]>(`/conversations/search?q=${encodeURIComponent(wanted)}`)
        .then((items) => {
          if (current) {
            setHits({ query: wanted, items });
            setError('');
          }
        })
        .catch((e) => {
          if (current) {
            setError(errorText(e));
          }
        });
    }, 180);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [open, wanted]);

  const results = useMemo(() => {
    const named = conversations
      .filter((c) => c.title.toLowerCase().includes(wanted.toLowerCase()))
      .slice(0, 8)
      .map((c) => ({ conversationId: c.id, title: c.title, snippet: '' }));
    const said = wanted.length >= 2 && hits.query === wanted ? hits.items : [];
    return [
      ...named.map((n) => said.find((h) => h.conversationId === n.conversationId) ?? n),
      ...said.filter((h) => !named.some((n) => n.conversationId === h.conversationId)),
    ];
  }, [conversations, wanted, hits]);
  const searching = wanted.length >= 2 && hits.query !== wanted && !error;
  // The first row starts a new chat while nothing is searched for.
  const count = results.length + (wanted ? 0 : 1);
  const selected = Math.min(index, Math.max(0, count - 1));

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function choose(row: number) {
    if (!wanted && row === 0) {
      onNew();
      return;
    }
    const result = results[wanted ? row : row - 1];
    if (result) {
      onSelect(result.conversationId);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) {
        setIndex((selected + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
      }
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      choose(selected);
    }
  }

  function row(position: number, content: ReactNode) {
    return (
      <li
        key={position}
        id={`search-${position}`}
        role="option"
        aria-selected={position === selected}
        onPointerMove={() => setIndex(position)}
        onClick={() => choose(position)}
      >
        {content}
      </li>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="search-dialog"
      aria-label="Sök bland chattar"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) {
          onClose();
        }
      }}
    >
      {open && (
        <div className="search-body">
          <div className="search-field">
            <Icon name="search" size={17} />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="search-results"
              aria-activedescendant={count ? `search-${selected}` : undefined}
              aria-label="Sök bland chattar"
              placeholder="Sök i allt ni har pratat om"
              enterKeyHint="go"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={onKeyDown}
            />
            <button type="button" className="icon-button" aria-label="Stäng" onClick={onClose}>
              <Icon name="close" size={17} />
            </button>
          </div>
          <ul id="search-results" role="listbox" aria-label="Chattar" ref={list}>
            {!wanted &&
              row(
                0,
                <>
                  <Icon name="compose" size={16} />
                  <span className="search-text">
                    <b>Ny chatt</b>
                  </span>
                </>,
              )}
            {results.map((result, i) =>
              row(
                wanted ? i : i + 1,
                <>
                  <Icon name="chat" size={16} />
                  <span className="search-text">
                    <b>{marked(result.title, wanted)}</b>
                    {result.snippet && <small>{marked(result.snippet, wanted)}</small>}
                  </span>
                </>,
              ),
            )}
          </ul>
          {wanted && !results.length && (
            <p className="search-empty" role="status">
              {error || (searching ? 'Söker …' : 'Inga träffar')}
            </p>
          )}
        </div>
      )}
    </dialog>
  );
}
