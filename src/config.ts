/**
 * Hier die Adresse des Google-Skripts eintragen (endet auf /exec), siehe README.md.
 * Leer = Demo-Modus: Alles bleibt nur im eigenen Browser.
 */
const SCRIPT_URL = '';

export const BACKEND_URL: string = import.meta.env.VITE_BACKEND_URL || SCRIPT_URL;
