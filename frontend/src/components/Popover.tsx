import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

// A small menu that opens above its button. Escape, a click outside or a choice closes it, and the arrow
// keys move between its items.
export function Popover({
  label,
  className,
  button,
  buttonClass,
  title,
  disabled,
  align = 'start',
  onOpen,
  children,
}: {
  label: string;
  className?: string;
  button: ReactNode;
  buttonClass: string;
  title?: string;
  disabled?: boolean;
  align?: 'start' | 'end';
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!open) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = Array.from(
        panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
      );
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    }
  }

  return (
    <span className={`popover-root ${className ?? ''}`} ref={root} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        className={buttonClass}
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        title={title ?? label}
        disabled={disabled}
        onClick={() => {
          if (!open) {
            onOpen?.();
          }
          setOpen(!open);
        }}
      >
        {button}
      </button>
      {open && (
        <div ref={panel} className={`popover ${align}`} role="group" aria-label={label}>
          {children(close)}
        </div>
      )}
    </span>
  );
}
