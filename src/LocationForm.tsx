import { useEffect, useRef, useState } from 'react';
import { AMENITIES, AMENITY_LABELS, extractUrl, geocode, parseNumber, platformOf, titleFromUrl } from './lib';
import type { Location, LocationInput, Preview } from './types';
import { ErrorText, Field, Modal, useSubmit } from './ui';

const NUMBERS = {
  price: 'Gesamtpreis (€)',
  bedrooms: 'Schlafzimmer',
  beds: 'Betten',
  baths: 'Bäder',
  rating: 'Bewertung',
} as const;
type NumberKey = keyof typeof NUMBERS;

interface Props {
  location: Location | null;
  onClose: () => void;
  onSave: (input: LocationInput) => Promise<void>;
  /** Fehlt, wenn der Speicher keine Inserate auslesen kann. */
  onPreview?: (url: string) => Promise<Preview>;
}

export function LocationForm({ location, onClose, onSave, onPreview }: Props) {
  const [v, setV] = useState({
    url: location?.url ?? '',
    title: location?.title ?? '',
    place: location?.place ?? '',
    image: location?.image ?? '',
    note: location?.note ?? '',
    amenities: location?.amenities ?? [],
    ratingScale: location?.ratingScale ?? (5 as 5 | 10),
  });
  const [numbers, setNumbers] = useState(
    () =>
      Object.fromEntries(
        Object.keys(NUMBERS).map((k) => [k, location?.[k as NumberKey]?.toString().replace('.', ',') ?? '']),
      ) as Record<NumberKey, string>,
  );
  const set = (patch: Partial<typeof v>) => setV((old) => ({ ...old, ...patch }));
  const [position, setPosition] = useState({
    place: location?.place ?? '',
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
  });

  const [preview, setPreview] = useState<{ state: 'idle' | 'loading' | 'done' | 'failed'; message?: string }>({
    state: 'idle',
  });
  const filled = useRef<Record<string, string>>({});
  const loadPreview = useRef(onPreview);
  loadPreview.current = onPreview;
  /** Eigene Eingaben bleiben stehen; nur Leeres und früher automatisch Ausgefülltes wird ersetzt. */
  const fill = (p: Preview | null) => {
    const before = filled.current;
    const pick = (key: string, old: string, next: string) => (!old || old === before[key] ? next : old);
    const text = (n?: number | null) => (n == null ? '' : String(n).replace('.', ','));
    const next = {
      title: p?.title ?? '',
      place: p?.place ?? '',
      image: p?.image ?? '',
      note: p?.guests ? `Platz für bis zu ${p.guests} Gäste` : '',
      bedrooms: text(p?.bedrooms),
      beds: text(p?.beds),
      baths: text(p?.baths),
      rating: text(p?.rating),
    };
    filled.current = next;
    setV((old) => ({
      ...old,
      title: pick('title', old.title, next.title),
      place: pick('place', old.place, next.place),
      image: pick('image', old.image, next.image),
      note: pick('note', old.note, next.note),
    }));
    setNumbers((old) => ({
      ...old,
      bedrooms: pick('bedrooms', old.bedrooms, next.bedrooms),
      beds: pick('beds', old.beds, next.beds),
      baths: pick('baths', old.baths, next.baths),
      rating: pick('rating', old.rating, next.rating),
    }));
    if (p) setPosition({ place: p.place, lat: p.lat, lng: p.lng });
  };
  const url = v.url.trim();
  useEffect(() => {
    if (!loadPreview.current || url === location?.url || platformOf(url) !== 'Airbnb') {
      setPreview({ state: 'idle' });
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      setPreview({ state: 'loading' });
      try {
        const p = await loadPreview.current!(url);
        if (!current) return;
        fill(p);
        setPreview({ state: 'done' });
      } catch (err) {
        if (!current) return;
        fill(null); // Angaben eines vorher eingefügten Inserats gehören nicht zu diesem Link.
        setPreview({ state: 'failed', message: (err as Error).message });
      }
    }, 500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [url, location?.url]);

  const onUrl = (raw: string) => {
    const url = /https?:\/\//i.test(raw) ? extractUrl(raw) : raw;
    const platform = platformOf(url);
    set({
      url,
      title: v.title || titleFromUrl(url),
      ...(platform !== 'Andere' && { ratingScale: platform === 'Booking.com' ? 10 : 5 }),
    });
  };

  const { busy, error, onSubmit } = useSubmit(async () => {
    const parsed = {} as Record<NumberKey, number | null>;
    for (const key of Object.keys(NUMBERS) as NumberKey[]) {
      const n = parseNumber(numbers[key]);
      if (Number.isNaN(n)) throw new Error(`${NUMBERS[key]}: Bitte nur eine Zahl eingeben.`);
      parsed[key] = n;
    }
    if ((parsed.rating ?? 0) > v.ratingScale) throw new Error(`Die Bewertung darf höchstens ${v.ratingScale} sein.`);
    const place = v.place.trim();
    const known = position.place === place && position.lat !== null;
    const at = known ? position : await geocode(place);
    await onSave({ ...v, ...parsed, lat: at?.lat ?? null, lng: at?.lng ?? null });
  });

  const numberField = (key: NumberKey) => (
    <Field label={NUMBERS[key]}>
      <input
        inputMode="decimal"
        autoComplete="off"
        value={numbers[key]}
        onChange={(e) => setNumbers({ ...numbers, [key]: e.target.value })}
      />
    </Field>
  );
  const platform = platformOf(v.url);
  const linkHint = {
    idle: platform === 'Andere' ? 'Airbnb, Booking.com oder jede andere Seite' : `Erkannt: ${platform}`,
    loading: 'Angaben werden von Airbnb geladen …',
    done: 'Ausgefüllt. Bitte prüfen und Preis und Ausstattung ergänzen.',
    failed: `${preview.message} Bitte von Hand ausfüllen.`,
  }[preview.state];

  return (
    <Modal title={location ? 'Unterkunft bearbeiten' : 'Unterkunft hinzufügen'} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <Field label="Link zum Inserat" hint={linkHint}>
          <input required type="url" placeholder="https://" value={v.url} onChange={(e) => onUrl(e.target.value)}
            onPaste={(e) => {
              // type="url" würde Text rund um den Link behalten und dann ablehnen.
              e.preventDefault();
              onUrl(e.clipboardData.getData('text'));
            }}
          />
        </Field>
        <Field label="Titel">
          <input required maxLength={120} placeholder="z. B. Steinhaus mit Meerblick" value={v.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="Ort" hint="Mit Land wird er auf der Karte am besten gefunden, z. B. Alghero, Italien">
          <input maxLength={120} value={v.place} onChange={(e) => set({ place: e.target.value })} />
        </Field>
        <div className="row stack">
          {numberField('price')}
          <Field label="Bewertung">
            <div className="joined">
              <input
                inputMode="decimal"
                autoComplete="off"
                value={numbers.rating}
                onChange={(e) => setNumbers({ ...numbers, rating: e.target.value })}
              />
              <select
                aria-label="Bewertungsskala"
                value={v.ratingScale}
                onChange={(e) => set({ ratingScale: Number(e.target.value) as 5 | 10 })}
              >
                <option value={5}>von 5</option>
                <option value={10}>von 10</option>
              </select>
            </div>
          </Field>
        </div>
        <div className="row three">
          {numberField('bedrooms')}
          {numberField('beds')}
          {numberField('baths')}
        </div>
        <fieldset>
          <legend>Ausstattung</legend>
          <div className="checks">
            {AMENITIES.map((a) => (
              <label key={a}>
                <input
                  type="checkbox"
                  checked={v.amenities.includes(a)}
                  onChange={(e) =>
                    set({ amenities: e.target.checked ? [...v.amenities, a] : v.amenities.filter((x) => x !== a) })
                  }
                />
                {AMENITY_LABELS[a]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Bild-Link" hint="Im Inserat Rechtsklick aufs Foto (am Handy lange drücken), dann „Bildadresse kopieren“">
          <input type="url" placeholder="https://" value={v.image} onChange={(e) => set({ image: e.target.value })} />
        </Field>
        <Field label="Notiz">
          <textarea rows={2} maxLength={500} value={v.note} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Speichert …' : 'Speichern'}
        </button>
      </form>
    </Modal>
  );
}
