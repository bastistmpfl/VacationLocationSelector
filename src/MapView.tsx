import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { formatEuro, tally, VOTES } from './lib';
import type { GroupState } from './types';

export default function MapView({ state }: { state: GroupState }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const placed = state.locations.filter((l) => l.lat !== null && l.lng !== null);
  const missing = state.locations.filter((l) => l.lat === null || l.lng === null);
  const positions = placed.map((l) => `${l.id}:${l.lat}:${l.lng}`).join('|');
  // Marker nur bei echten Änderungen neu bauen, sonst schließt jede Aktualisierung offene Popups.
  const content = JSON.stringify([placed, state.votes, state.group.people]);

  useEffect(() => {
    const m = L.map(el.current!).setView([48, 11], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
    }).addTo(m);
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    return () => {
      m.remove();
    };
  }, []);

  useEffect(() => {
    const seen = new Map<string, number>();
    layer.current!.clearLayers();
    for (const l of placed) {
      // Unterkünfte im selben Ort haben dieselben Koordinaten: leicht auffächern.
      const key = `${l.lat},${l.lng}`;
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const r = n ? 0.004 * Math.sqrt(n) : 0;
      const at: L.LatLngTuple = [l.lat! + r * Math.sin(n * 2.4), l.lng! + r * Math.cos(n * 2.4)];

      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = l.title;
      const votes = document.createElement('div');
      const t = tally(state, l.id);
      votes.textContent = VOTES.map((v) => `${v.emoji} ${t[v.value].length}`).join('  ');
      popup.append(title, votes);

      const label = document.createElement('span');
      label.textContent = l.price === null ? '?' : formatEuro(l.price / state.group.people);
      L.marker(at, { title: l.title, icon: L.divIcon({ className: 'price-pin', html: label, iconSize: undefined }) })
        .bindPopup(popup)
        .addTo(layer.current!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  useEffect(() => {
    if (placed.length) {
      map.current!.fitBounds(L.latLngBounds(placed.map((l) => [l.lat!, l.lng!])), { padding: [60, 60], maxZoom: 11 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions]);

  return (
    <>
      <p className="muted">
        Preise pro Person. Die Position entspricht dem angegebenen Ort, nicht der genauen Adresse.
        {missing.length > 0 && ` Ohne Position: ${missing.map((l) => l.title).join(', ')}.`}
      </p>
      <div ref={el} className="map" />
    </>
  );
}
