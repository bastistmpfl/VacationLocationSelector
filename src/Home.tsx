import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { createGroup, loadIdentities, rememberJoin } from './api';
import { emptyGroup, GroupFields } from './GroupFields';
import { ErrorText, Field, useSubmit } from './ui';

export function Home() {
  const [group, setGroup] = useState(emptyGroup);
  const [name, setName] = useState('');
  const mine = Object.entries(loadIdentities());
  const { busy, error, onSubmit } = useSubmit(async () => {
    const result = await createGroup(group, name);
    rememberJoin(result);
    location.hash = `#/g/${result.groupId}`;
  });

  return (
    <main className="home">
      <section className="intro">
        <h1>Wohin geht’s?</h1>
        <p>
          Sammelt eure Unterkünfte von Airbnb und Booking.com an einem Ort und stimmt gemeinsam ab. Ohne Konto, ein
          Link genügt.
        </p>
        {mine.length > 0 && (
          <nav aria-label="Deine Gruppen">
            <h2>Deine Gruppen</h2>
            <ul className="group-list">
              {mine.reverse().map(([id, me]) => (
                <li key={id}>
                  <a href={`#/g/${id}`}>
                    <span>
                      <strong>{me.groupName}</strong>
                      <small>dabei als {me.name}</small>
                    </span>
                    <ArrowRight size={18} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </section>
      <form className="panel" onSubmit={onSubmit}>
        <h2>Neue Gruppe</h2>
        <GroupFields value={group} onChange={setGroup} />
        <Field label="Dein Name">
          <input required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Wird erstellt …' : 'Gruppe erstellen'}
        </button>
      </form>
    </main>
  );
}
