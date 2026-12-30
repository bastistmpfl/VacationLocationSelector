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
      <header className="hero">
        <div className="hero-text">
          <h1>Wohin geht’s?</h1>
          <p>Unterkünfte sammeln, gemeinsam abstimmen, losfahren.</p>
        </div>
        <svg className="waves" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden>
          <path d="M0 45 Q150 5 300 45 T600 45 T900 45 T1200 45 V120 H0Z" />
          <path d="M0 80 Q150 45 300 80 T600 80 T900 80 T1200 80 V120 H0Z" />
        </svg>
      </header>
      <div className="home-body">
        {mine.length > 0 && (
          <nav className="panel" aria-label="Deine Gruppen">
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
        <form className="panel" onSubmit={onSubmit}>
          <h2>Neue Gruppe</h2>
          <GroupFields value={group} onChange={setGroup} />
          <Field label="Dein Name">
            <input required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <ErrorText>{error}</ErrorText>
          <button className="btn primary big" disabled={busy}>
            {busy ? 'Wird erstellt …' : 'Gruppe erstellen'}
          </button>
          <p className="hint">Danach bekommst du einen Link zum Einladen. Damit kommst du auch selbst wieder in die Gruppe.</p>
        </form>
      </div>
    </main>
  );
}
