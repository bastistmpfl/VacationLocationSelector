import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { toLocalInput } from './lib';
import type { GroupInput } from './types';
import { Field, PickerInput } from './ui';

export const emptyGroup: GroupInput = { name: '', start: '', end: '', people: 4, deadline: '' };

export function GroupFields({ value, onChange }: { value: GroupInput; onChange: (v: GroupInput) => void }) {
  const set = (patch: Partial<GroupInput>) => onChange({ ...value, ...patch });
  const [showDeadline, setShowDeadline] = useState(!!value.deadline);
  return (
    <>
      <Field label="Name der Gruppe">
        <input
          required
          maxLength={80}
          placeholder="z. B. Sardinien 2027"
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Field>
      <div className="row">
        <Field label="Anreise">
          <PickerInput type="date" empty="Offen" value={value.start} onChange={(start) => set({ start })} />
        </Field>
        <Field label="Abreise">
          <PickerInput type="date" empty="Offen" min={value.start} value={value.end} onChange={(end) => set({ end })} />
        </Field>
      </div>
      <div className="people">
        <label htmlFor="people">
          <span className="field-label">Personen</span>
          <span className="hint">Für den Preis pro Person</span>
        </label>
        <div className="stepper">
          <button
            type="button"
            aria-label="Eine Person weniger"
            disabled={value.people <= 1}
            onClick={() => set({ people: value.people - 1 })}
          >
            <Minus size={18} />
          </button>
          <input
            id="people"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={100}
            value={value.people || ''}
            onChange={(e) => set({ people: e.target.valueAsNumber || 0 })}
          />
          <button
            type="button"
            aria-label="Eine Person mehr"
            disabled={value.people >= 100}
            onClick={() => set({ people: value.people + 1 })}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
      {showDeadline ? (
        <div className="deadline">
          <Field label="Abstimmen bis">
            <PickerInput
              type="datetime-local"
              empty="Datum und Uhrzeit wählen"
              value={toLocalInput(value.deadline)}
              onChange={(v) => set({ deadline: v ? new Date(v).toISOString() : '' })}
            />
          </Field>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              set({ deadline: '' });
              setShowDeadline(false);
            }}
          >
            Ohne Frist
          </button>
        </div>
      ) : (
        <button type="button" className="link-btn" onClick={() => setShowDeadline(true)}>
          <Plus size={16} aria-hidden /> Abstimmungsfrist setzen
        </button>
      )}
    </>
  );
}
