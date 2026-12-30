import { CalendarDays, Check, Clock, Link2, MessageCircle, Plus, Settings, UserRound, Users } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { canPreview, joinGroup, previewLink, rememberJoin, saveIdentity } from './api';
import { CompareTable } from './CompareTable';
import { GroupFields } from './GroupFields';
import { formatDateTime, formatRange, isClosed, leaders, nights, sortLocations, type SortKey } from './lib';
import { LocationCard } from './LocationCard';
import { LocationForm } from './LocationForm';
import type { GroupState, Identity, Location } from './types';
import { ErrorText, Field, Modal, useSubmit } from './ui';
import { useGroup } from './useGroup';

const MapView = lazy(() => import('./MapView'));

type Tab = 'list' | 'compare' | 'map';
const TABS: [Tab, string][] = [
  ['list', 'Liste'],
  ['compare', 'Vergleich'],
  ['map', 'Karte'],
];

export function GroupPage({ groupId }: { groupId: string }) {
  const g = useGroup(groupId);
  const [tab, setTab] = useState<Tab>('list');
  const [sort, setSort] = useState<SortKey>('votes');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Location | 'new' | null>(null);
  const [settings, setSettings] = useState(false);

  if (!g.state) {
    return (
      <main className="center">
        {g.loadError ? (
          <>
            <h1>{g.loadError.code === 'not_found' ? 'Gruppe nicht gefunden' : 'Das hat nicht geklappt'}</h1>
            <p>{g.loadError.message}</p>
            <div className="actions">
              <button className="btn primary" onClick={g.refresh}>
                Erneut versuchen
              </button>
              <a className="btn" href="#/">
                Zur Startseite
              </a>
            </div>
          </>
        ) : (
          <p role="status">Gruppe wird geladen …</p>
        )}
      </main>
    );
  }

  const { state, me } = g;
  if (!me) {
    return (
      <Join
        state={state}
        onJoined={(next, identity) => {
          g.setServer(next);
          g.setMe(identity);
        }}
      />
    );
  }

  const { group, members, locations } = state;
  const closed = isClosed(group);
  const isOwner = group.ownerId === me.memberId;
  const top = leaders(state);
  const sorted = sortLocations(state, sort);
  const voted = new Set(state.votes.filter((v) => v.memberId === me.memberId).map((v) => v.locationId));
  const missing = locations.filter((l) => !voted.has(l.id)).length;
  const stay = nights(group);
  const compared = sorted.filter((l) => selected.includes(l.id));

  return (
    <>
      <header className="group-head">
        <div className="wrap">
          <div className="group-top">
            <a href="#/" className="home-link">
              Wohin geht’s?
            </a>
            <Invite groupName={group.name} />
          </div>
          <div className="title-row">
            <h1>{group.name}</h1>
            {isOwner && (
              <button className="icon-btn" onClick={() => setSettings(true)} aria-label="Gruppe bearbeiten">
                <Settings size={20} />
              </button>
            )}
          </div>
          <ul className="facts">
            <li>
              <CalendarDays size={16} aria-hidden /> {formatRange(group)}
              {stay ? ` (${stay} ${stay === 1 ? 'Nacht' : 'Nächte'})` : ''}
            </li>
            <li>
              <Users size={16} aria-hidden /> {group.people} {group.people === 1 ? 'Person' : 'Personen'}. Dabei:{' '}
              {members.map((m) => m.name).join(', ')}
            </li>
            <li>
              <UserRound size={16} aria-hidden /> Du bist {me.name}{' '}
              <button
                className="switch-user"
                onClick={() => {
                  saveIdentity(groupId, null);
                  g.setMe(null);
                }}
              >
                Wechseln
              </button>
            </li>
            {group.deadline && (
              <li>
                <Clock size={16} aria-hidden />{' '}
                {closed ? 'Abstimmung beendet seit' : 'Abstimmen bis'} {formatDateTime(group.deadline)}
              </li>
            )}
          </ul>
        </div>
      </header>

      <main className="wrap">
        {g.loadError && (
          <p className="notice" role="status">
            Gerade keine Verbindung. Du siehst den letzten bekannten Stand.
          </p>
        )}
        {locations.length === 0 ? (
          <div className="empty">
            <h2>Noch keine Unterkunft</h2>
            <p>Füg den ersten Link von Airbnb oder Booking.com hinzu, dann kann die Abstimmung losgehen.</p>
            <button className="btn primary" onClick={() => setEditing('new')}>
              <Plus size={18} aria-hidden /> Unterkunft hinzufügen
            </button>
          </div>
        ) : (
          <>
            <div className="toolbar">
              <div className="tabs" role="group" aria-label="Ansicht">
                {TABS.map(([key, label]) => (
                  <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
                    {label}
                    {key === 'compare' && compared.length > 0 && ` (${compared.length})`}
                  </button>
                ))}
              </div>
              {tab !== 'map' && (
                <label className="sort">
                  Sortieren
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                    <option value="votes">Nach Stimmen</option>
                    <option value="price">Nach Preis</option>
                    <option value="rating">Nach Bewertung</option>
                    <option value="new">Neueste zuerst</option>
                  </select>
                </label>
              )}
              <button className="btn primary add" onClick={() => setEditing('new')}>
                <Plus size={18} aria-hidden /> Unterkunft
              </button>
            </div>
            {!closed && missing > 0 && tab === 'list' && (
              <p className="notice">
                {missing === 1 ? 'Bei einer Unterkunft fehlt' : `Bei ${missing} Unterkünften fehlt`} noch deine Stimme.
              </p>
            )}
            {tab === 'list' && (
              <div className="cards">
                {sorted.map((l) => (
                  <LocationCard
                    key={l.id}
                    location={l}
                    state={state}
                    me={me}
                    closed={closed}
                    leading={top.has(l.id)}
                    selected={selected.includes(l.id)}
                    onSelect={(on) => setSelected((s) => (on ? [...s, l.id] : s.filter((id) => id !== l.id)))}
                    onVote={(value) => g.vote(l.id, value)}
                    onEdit={() => setEditing(l)}
                    run={g.run}
                    onError={g.setToast}
                  />
                ))}
              </div>
            )}
            {tab === 'compare' && (
              <CompareTable state={state} locations={compared.length ? compared : sorted} filtered={compared.length > 0} />
            )}
            {tab === 'map' && (
              <Suspense fallback={<p role="status">Karte wird geladen …</p>}>
                <MapView state={state} />
              </Suspense>
            )}
          </>
        )}
      </main>

      {editing && (
        <LocationForm
          location={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onPreview={canPreview ? (url) => previewLink(groupId, me, url) : undefined}
          onSave={async (location) => {
            await g.run({ action: 'saveLocation', location, ...(editing !== 'new' && { locationId: editing.id }) });
            setEditing(null);
          }}
        />
      )}
      {settings && <SettingsDialog state={state} me={me} run={g.run} onClose={() => setSettings(false)} />}
      {g.toast && (
        <p className="toast" role="alert">
          {g.toast}
        </p>
      )}
    </>
  );
}

function Join({ state, onJoined }: { state: GroupState; onJoined: (s: GroupState, me: Identity) => void }) {
  const [name, setName] = useState('');
  const { group, members, locations } = state;
  const typed = name.trim().toLowerCase();
  const known = members.find((m) => m.name.toLowerCase() === typed);
  const { busy, error, onSubmit } = useSubmit(async () => {
    const result = await joinGroup(group.id, name);
    onJoined(result.state, rememberJoin(result));
  });
  return (
    <main className="center">
      <form className="panel" onSubmit={onSubmit}>
        <div>
          <p className="muted">Du bist eingeladen zu</p>
          <h1>{group.name}</h1>
          <p>
            {formatRange(group)}.{' '}
            {locations.length === 1 ? 'Eine Unterkunft steht' : `${locations.length} Unterkünfte stehen`} zur Wahl.
          </p>
        </div>
        <div>
          <p className="field-label">Schon dabei? Tippe auf deinen Namen.</p>
          <div className="name-picks">
            {members.map((m) => (
              <button key={m.id} type="button" aria-pressed={known?.id === m.id} onClick={() => setName(m.name)}>
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <Field
          label="Dein Name"
          hint={
            known
              ? `${known.name} gibt es schon. Bist du jemand anderes, nimm bitte einen anderen Namen.`
              : 'Neu hier? Dann gib deinen Namen ein. Die anderen sehen ihn bei deinen Stimmen.'
          }
        >
          <input
            required
            maxLength={40}
            autoComplete="given-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Moment …' : known ? `Als ${known.name} anmelden` : 'Beitreten'}
        </button>
      </form>
    </main>
  );
}

function Invite({ groupName }: { groupName: string }) {
  const [copied, setCopied] = useState(false);
  const link = location.href;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      prompt('Einladungslink zum Kopieren:', link);
    }
  };
  const text = `Stimm mit ab, wo wir Urlaub machen (${groupName}): ${link}`;
  return (
    <div className="invite">
      <button className="btn" onClick={copy}>
        {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />}
        <span aria-live="polite">{copied ? 'Kopiert' : 'Einladungslink'}</span>
      </button>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
        <MessageCircle size={16} aria-hidden /> WhatsApp
      </a>
    </div>
  );
}

function SettingsDialog(props: {
  state: GroupState;
  me: Identity;
  run: ReturnType<typeof useGroup>['run'];
  onClose: () => void;
}) {
  const { state, me, run, onClose } = props;
  const [group, setGroup] = useState(state.group);
  const [memberError, setMemberError] = useState('');
  const { busy, error, onSubmit } = useSubmit(async () => {
    await run({ action: 'updateGroup', group });
    onClose();
  });
  const others = state.members.filter((m) => m.id !== me.memberId);
  return (
    <Modal title="Gruppe bearbeiten" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <GroupFields value={group} onChange={(v) => setGroup({ ...group, ...v })} />
        <ErrorText>{error}</ErrorText>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Speichert …' : 'Speichern'}
        </button>
      </form>
      {others.length > 0 && (
        <section className="member-admin">
          <h3>Mitglieder</h3>
          <ul>
            {others.map((m) => (
              <li key={m.id}>
                {m.name}
                <button
                  className="link-btn danger"
                  onClick={() => {
                    if (!confirm(`${m.name} entfernen? Die Stimmen werden mit gelöscht.`)) return;
                    setMemberError('');
                    run({ action: 'removeMember', targetId: m.id }).catch((e: Error) => setMemberError(e.message));
                  }}
                >
                  Entfernen
                </button>
              </li>
            ))}
          </ul>
          <ErrorText>{memberError}</ErrorText>
        </section>
      )}
    </Modal>
  );
}
