import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative Pfade, damit die Seite unter jedem Repo-Namen auf GitHub Pages läuft.
  base: './',
  plugins: [
    react(),
    {
      // Demo-Modus und Tests nutzen exakt dieselbe Logik wie das Google-Skript.
      name: 'apps-script-as-module',
      transform(code, id) {
        if (id.endsWith('.gs')) {
          return { code: `${code}\nexport { handleRequest, doPost };`, map: null };
        }
      },
    },
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
