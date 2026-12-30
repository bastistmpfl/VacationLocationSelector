/**
 * Hier die Adresse des Speichers eintragen, z. B. https://dein-server.de/ferien/ferien.php (siehe README.md).
 * Leer = Demo-Modus: Alles bleibt nur im eigenen Browser.
 */
const STORAGE_URL = '';

export const BACKEND_URL: string = import.meta.env.VITE_BACKEND_URL || STORAGE_URL;
