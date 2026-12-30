import {
  Bath, BedDouble, Car, CookingPot, DoorOpen, ExternalLink, MapPin, MessageSquare, PawPrint, Pencil, Snowflake,
  Star, Trash2, Umbrella, Waves, Wifi, type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import type { Mutation } from './api';
import { AMENITY_LABELS, formatDateTime, formatEuro, formatNumber, nights, platformOf, tally, VOTES } from './lib';
import type { Amenity, GroupState, Identity, Location, VoteValue } from './types';
import { ErrorText, useSubmit } from './ui';

export const AMENITY_ICONS: Record<Amenity, LucideIcon> = {
  pool: Waves,
  wifi: Wifi,
  kitchen: CookingPot,
  parking: Car,
  ac: Snowflake,
  pets: PawPrint,
  sea: Umbrella,
};

interface Props {
  location: Location;
  state: GroupState;
  me: Identity;
  closed: boolean;
  leading: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onVote: (value: VoteValue | null) => void;
  onEdit: () => void;
  run: (m: Mutation) => Promise<void>;
  onError: (message: string) => void;
}

export function LocationCard(props: Props) {
  const { location: l, state, me, closed, leading, selected, onSelect, onVote, onEdit, run, onError } = props;
  const [brokenImage, setBrokenImage] = useState('');
  const [showComments, setShowComments] = useState(false);
  const { group } = state;
  const stay = nights(group);
  const votes = tally(state, l.id);
  const mine = state.votes.find((v) => v.locationId === l.id && v.memberId === me.memberId)?.value ?? null;
  const comments = state.comments.filter((c) => c.locationId === l.id);
  const isOwner = group.ownerId === me.memberId;
  const canEdit = isOwner || l.addedBy === me.memberId;
  const author = state.members.find((m) => m.id === l.addedBy)?.name;
  const platform = platformOf(l.url);

  const remove = () => {
    if (!confirm(`„${l.title}“ mit allen Stimmen und Kommentaren löschen?`)) return;
    run({ action: 'deleteLocation', locationId: l.id }).catch((e: Error) => onError(e.message));
  };

  return (
    <article className={leading ? 'card leading' : 'card'} aria-label={l.title}>
      <div className={l.image && brokenImage !== l.image ? 'photo' : 'photo no-photo'}>
        {l.image && brokenImage !== l.image ? (
          <img src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBrokenImage(l.image)} />
        ) : (
          <Umbrella size={32} strokeWidth={1.5} aria-hidden />
        )}
        {leading && <span className="badge">{closed ? 'Gewonnen' : 'Liegt vorn'}</span>}
      </div>

      <div className="card-body">
        <div>
          <h2>{l.title}</h2>
          <p className="meta">
            {l.place && (
              <span>
                <MapPin size={14} aria-hidden /> {l.place}
              </span>
            )}
            {l.rating !== null && (
              <span>
                <Star size={14} aria-hidden /> {formatNumber(l.rating)} von {l.ratingScale}
              </span>
            )}
          </p>
        </div>

        {l.price !== null && (
          <p className="price">
            <strong>{formatEuro(l.price / group.people)}</strong> pro Person
            <small>
              {formatEuro(l.price)} gesamt{stay ? `, ${formatEuro(l.price / stay)} pro Nacht` : ''}
            </small>
          </p>
        )}

        <ul className="specs">
          {l.bedrooms !== null && (
            <li>
              <DoorOpen size={16} aria-hidden /> {l.bedrooms} Schlafzimmer
            </li>
          )}
          {l.beds !== null && (
            <li>
              <BedDouble size={16} aria-hidden /> {l.beds} {l.beds === 1 ? 'Bett' : 'Betten'}
            </li>
          )}
          {l.baths !== null && (
            <li>
              <Bath size={16} aria-hidden /> {formatNumber(l.baths)} {l.baths === 1 ? 'Bad' : 'Bäder'}
            </li>
          )}
        </ul>
        {l.amenities.length > 0 && (
          <ul className="amenities">
            {l.amenities.map((a) => {
              const Icon = AMENITY_ICONS[a];
              return (
                <li key={a}>
                  <Icon size={14} aria-hidden /> {AMENITY_LABELS[a]}
                </li>
              );
            })}
          </ul>
        )}
        {l.note && <p className="note">{l.note}</p>}

        <div className="card-links">
          <a href={/^https?:/i.test(l.url) ? l.url : undefined} target="_blank" rel="noreferrer">
            {platform === 'Andere' ? 'Zum Inserat' : `Auf ${platform} ansehen`} <ExternalLink size={14} aria-hidden />
          </a>
          <label className="compare-check">
            <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} /> Vergleichen
          </label>
        </div>

        <div className="voting">
          <div className="vote-buttons" role="group" aria-label={`Deine Stimme für ${l.title}`}>
            {VOTES.map((v) => (
              <button
                key={v.value}
                className={`vote ${v.value}`}
                aria-pressed={mine === v.value}
                aria-label={`${v.label}, ${votes[v.value].length} Stimmen`}
                disabled={closed}
                onClick={() => onVote(mine === v.value ? null : v.value)}
              >
                <span aria-hidden>{v.emoji}</span> {votes[v.value].length}
                <small>{v.label}</small>
              </button>
            ))}
          </div>
          <ul className="voters">
            {VOTES.filter((v) => votes[v.value].length).map((v) => (
              <li key={v.value}>
                <span role="img" aria-label={v.label}>
                  {v.emoji}
                </span>{' '}
                {votes[v.value].join(', ')}
              </li>
            ))}
            <li className="muted">
              {votes.total} von {state.members.length} haben abgestimmt
            </li>
          </ul>
        </div>

        <footer>
          <button className="link-btn" aria-expanded={showComments} onClick={() => setShowComments(!showComments)}>
            <MessageSquare size={15} aria-hidden /> {comments.length || ''}{' '}
            {comments.length === 1 ? 'Kommentar' : comments.length ? 'Kommentare' : 'Kommentieren'}
          </button>
          <span className="card-admin">
            {author && <small className="muted">von {author}</small>}
            {canEdit && (
              <>
                <button className="icon-btn" onClick={onEdit} aria-label={`${l.title} bearbeiten`}>
                  <Pencil size={16} />
                </button>
                <button className="icon-btn" onClick={remove} aria-label={`${l.title} löschen`}>
                  <Trash2 size={16} />
                </button>
              </>
            )}
          </span>
        </footer>

        {showComments && (
          <div className="comments">
            <ul>
              {comments.map((c) => (
                <li key={c.id}>
                  <p className="comment-head">
                    <strong>{c.name}</strong> <small className="muted">{formatDateTime(c.createdAt)}</small>
                    {(isOwner || c.memberId === me.memberId) && (
                      <button
                        className="link-btn"
                        onClick={() =>
                          run({ action: 'deleteComment', commentId: c.id }).catch((e: Error) => onError(e.message))
                        }
                      >
                        Löschen
                      </button>
                    )}
                  </p>
                  <p>{c.text}</p>
                </li>
              ))}
            </ul>
            <CommentForm onSend={(text) => run({ action: 'addComment', locationId: l.id, text })} />
          </div>
        )}
      </div>
    </article>
  );
}

function CommentForm({ onSend }: { onSend: (text: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const { busy, error, onSubmit } = useSubmit(async () => {
    await onSend(text);
    setText('');
  });
  return (
    <form className="comment-form" onSubmit={onSubmit}>
      <input
        required
        maxLength={1000}
        aria-label="Dein Kommentar"
        placeholder="Was meinst du?"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn" disabled={busy}>
        {busy ? 'Sendet …' : 'Senden'}
      </button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
