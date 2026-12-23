import { useEffect, useRef, useState } from 'react';

type Question = {
  title: string;
  text?: string;
  // The button that goes ahead, such as "Ta bort".
  action: string;
};
type Asked = Question & { answer: (yes: boolean) => void };

let show: ((question: Asked) => void) | null = null;

// Asks before something is removed, in Leona's own dialog. Resolves to whether the user went ahead.
export function confirmAction(question: Question): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) {
      show({ ...question, answer: resolve });
    } else {
      resolve(false);
    }
  });
}

// Rendered once, next to the app.
export function ConfirmHost() {
  const [asked, setAsked] = useState<Asked | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    show = setAsked;
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    if (asked) {
      dialog.current?.showModal();
    }
  }, [asked]);

  function answer(yes: boolean) {
    asked?.answer(yes);
    dialog.current?.close();
    setAsked(null);
  }

  return (
    <dialog
      ref={dialog}
      className="confirm"
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          answer(false);
        }
      }}
    >
      {asked && (
        <div className="confirm-body">
          <h2 id="confirm-title">{asked.title}</h2>
          {asked.text && <p id="confirm-text">{asked.text}</p>}
          <div className="confirm-actions">
            <button type="button" className="secondary" autoFocus onClick={() => answer(false)}>
              Avbryt
            </button>
            <button type="button" className="primary danger" onClick={() => answer(true)}>
              {asked.action}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
