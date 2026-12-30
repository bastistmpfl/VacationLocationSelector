import { useState } from 'react';
import { AMENITIES, AMENITY_LABELS, extractUrl, geocode, parseNumber, platformOf, titleFromUrl } from './lib';
import type { Location, LocationInput } from './types';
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
}

export function LocationForm({ location, onClose, onSave }: Props) {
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
  const set = (patch: Partial<typeof v>) => setV({ ...v, ...patch });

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
    const known = location && location.place === place && location.lat !== null;
    const position = known ? { lat: location.lat, lng: location.lng } : await geocode(place);
    await onSave({ ...v, ...parsed, lat: position?.lat ?? null, lng: position?.lng ?? null });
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

  return (
    <Modal title={location ? 'Unterkunft bearbeiten' : 'Unterkunft hinzufügen'} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <Field label="Link zum Inserat" hint={platform === 'Andere' ? 'Airbnb, Booking.com oder jede andere Seite' : `Erkannt: ${platform}`}>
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
        <div className="row">
          {numberField('price')}
          <Field label={`Bewertung (von ${v.ratingScale})`}>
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
