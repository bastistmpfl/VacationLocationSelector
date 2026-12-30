import { X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && (
        <span className="hint" aria-live="polite">
          {hint}
        </span>
      )}
    </label>
  );
}

/**
 * Datumsfeld in einem eigenen Rahmen. Safari auf dem iPhone ignoriert bei Datumsfeldern die Breite
 * und zeigt leere Felder ohne Text an; beides fängt der Rahmen ab.
 */
export function PickerInput(props: {
  type: 'date' | 'datetime-local';
  empty: string;
  value: string;
  min?: string;
  onChange: (value: string) => void;
}) {
  const { type, empty, value, min, onChange } = props;
  return (
    <span className={value ? 'picker' : 'picker is-empty'}>
      <input type={type} min={min} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="picker-empty" aria-hidden>
        {empty}
      </span>
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen">
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

/** Formular-Absenden mit Ladezustand und Fehlermeldung. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return { busy, error, onSubmit };
}

export const ErrorText = ({ children }: { children: string }) =>
  children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
