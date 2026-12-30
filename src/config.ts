/**
 * Hier die Adresse des Speichers eintragen, z. B. https://dein-server.de/ferien/ferien.php (siehe README.md).
 * Leer = Demo-Modus: Alles bleibt nur im eigenen Browser.
 */
const STORAGE_URL = 'https://stmpfl.de/ferien/ferien.php';

// Beim Entwickeln (npm run dev) nie versehentlich die echten Daten ändern.
export const BACKEND_URL: string = import.meta.env.VITE_BACKEND_URL || (import.meta.env.DEV ? '' : STORAGE_URL);
