import type { ReactNode } from 'react';
import { AMENITIES, AMENITY_LABELS, formatEuro, formatNumber, tally, VOTES } from './lib';
import type { GroupState, Location } from './types';

interface Row {
  label: string;
  cell: (l: Location) => ReactNode;
  /** Wert für die Hervorhebung: der größte gewinnt */
  rank?: (l: Location) => number | null;
}

export function CompareTable(props: { state: GroupState; locations: Location[]; filtered: boolean }) {
  const { state, locations, filtered } = props;
  const plain = (key: 'bedrooms' | 'beds' | 'baths') => (l: Location) => {
    const n = l[key];
    return n === null ? '–' : formatNumber(n);
  };
  const rows: Row[] = [
    {
      label: 'Stimmen',
      cell: (l) => {
        const t = tally(state, l.id);
        return VOTES.map((v) => `${v.emoji} ${t[v.value].length}`).join('  ');
      },
      rank: (l) => tally(state, l.id).score,
    },
    {
      label: 'Pro Person',
      cell: (l) => (l.price === null ? '–' : formatEuro(l.price / state.group.people)),
      rank: (l) => (l.price === null ? null : -l.price),
    },
    { label: 'Gesamtpreis', cell: (l) => (l.price === null ? '–' : formatEuro(l.price)) },
    {
      label: 'Bewertung',
      cell: (l) => (l.rating === null ? '–' : `${formatNumber(l.rating)} von ${l.ratingScale}`),
      rank: (l) => (l.rating === null ? null : l.rating / l.ratingScale),
    },
    { label: 'Ort', cell: (l) => l.place || '–' },
    { label: 'Schlafzimmer', cell: plain('bedrooms'), rank: (l) => l.bedrooms },
    { label: 'Betten', cell: plain('beds'), rank: (l) => l.beds },
    { label: 'Bäder', cell: plain('baths'), rank: (l) => l.baths },
    ...AMENITIES.map((a) => ({
      label: AMENITY_LABELS[a],
      cell: (l: Location) => (l.amenities.includes(a) ? '✓' : '–'),
    })),
  ];

  return (
    <>
      <p className="muted">
        {filtered
          ? 'Du siehst deine ausgewählten Unterkünfte.'
          : 'Du siehst alle Unterkünfte. Mit „Vergleichen“ in der Liste kannst du eine Auswahl treffen.'}{' '}
        Bestwerte sind hervorgehoben.
      </p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Vergleichstabelle">
        <table>
          <thead>
            <tr>
              <td />
              {locations.map((l) => (
                <th key={l.id} scope="col">
                  <a href={/^https?:/i.test(l.url) ? l.url : undefined} target="_blank" rel="noreferrer">
                    {l.title}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const values = locations.map((l) => row.rank?.(l) ?? null);
              const known = values.filter((x) => x !== null);
              const best = Math.max(...known);
              // Nur hervorheben, wenn es wirklich einen Unterschied gibt.
              const differs = known.some((x) => x !== best);
              return (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {locations.map((l, i) => (
                    <td key={l.id} className={differs && values[i] === best ? 'best' : undefined}>
                      {row.cell(l)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
