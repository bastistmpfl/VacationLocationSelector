import { toLocalInput } from './lib';
import type { GroupInput } from './types';
import { Field } from './ui';

export const emptyGroup: GroupInput = { name: '', start: '', end: '', people: 4, deadline: '' };

export function GroupFields({ value, onChange }: { value: GroupInput; onChange: (v: GroupInput) => void }) {
  const set = (patch: Partial<GroupInput>) => onChange({ ...value, ...patch });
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
          <input type="date" value={value.start} onChange={(e) => set({ start: e.target.value })} />
        </Field>
        <Field label="Abreise">
          <input type="date" min={value.start} value={value.end} onChange={(e) => set({ end: e.target.value })} />
        </Field>
      </div>
      <div className="row">
        <Field label="Personen" hint="Für den Preis pro Person">
          <input
            type="number"
            required
            min={1}
            max={100}
            value={value.people || ''}
            onChange={(e) => set({ people: e.target.valueAsNumber || 0 })}
          />
        </Field>
        <Field label="Abstimmen bis" hint="Optional">
          <input
            type="datetime-local"
            value={toLocalInput(value.deadline)}
            onChange={(e) => set({ deadline: e.target.value ? new Date(e.target.value).toISOString() : '' })}
          />
        </Field>
      </div>
    </>
  );
}
