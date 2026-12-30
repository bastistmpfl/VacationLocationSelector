# Wohin geht’s?

Webseite, auf der Freunde gemeinsam über Ferienunterkünfte von Airbnb, Booking.com und anderen Seiten abstimmen.

- Gruppe erstellen, Einladungslink teilen, nur mit Namen beitreten
- Unterkünfte mit Preis pro Person, Zimmern, Bewertung, Ausstattung und Foto
- Abstimmen mit 👍 / 🤷 / 👎, alle sehen, wer wie gestimmt hat
- Vergleichstabelle, Karte, Kommentare und Abstimmungsfrist

Die Seite läuft auf GitHub Pages. Gespeichert wird in einem Google Sheet. Ohne verbundenes Sheet läuft sie im
Demo-Modus, dann bleibt alles nur im eigenen Browser.

## Einrichtung

### 1. Google Sheet als Speicher

1. Auf [sheets.new](https://sheets.new) ein leeres Sheet anlegen, z. B. „Ferienabstimmung“. Das Sheet **nicht** freigeben.
2. **Erweiterungen → Apps Script** öffnen.
3. Den vorhandenen Code löschen, den Inhalt von [`apps-script/Code.gs`](apps-script/Code.gs) einfügen und speichern.
4. **Bereitstellen → Neue Bereitstellung**, beim Zahnrad **Web-App** wählen:
   - Ausführen als: **Ich**
   - Zugriff: **Jeder** (nicht „Jeder mit Google-Konto“)
5. **Bereitstellen** und den Zugriff erlauben. Google warnt, dass die App nicht überprüft ist. Das ist normal, denn es
   ist dein eigenes Skript: **Erweitert → Zu … wechseln**. Das Skript darf nur auf dieses eine Sheet zugreifen.
6. Die **Web-App-URL** kopieren (endet auf `/exec`). Im Browser geöffnet zeigt sie „Der Speicher läuft.“
7. Die URL in [`src/config.ts`](src/config.ts) bei `SCRIPT_URL` eintragen.

Nach Änderungen an `Code.gs`: **Bereitstellungen verwalten → Bearbeiten → Version: Neue Version**. So bleibt die URL gleich.

### 2. GitHub Pages

1. Mit einem kostenlosen GitHub-Konto muss das Repo öffentlich sein: **Settings → General → Change visibility**.
2. **Settings → Pages → Source: GitHub Actions** wählen.
3. Den Code auf `main` bringen. Jeder Push auf `main` testet und veröffentlicht die Seite automatisch.

## Gut zu wissen

- Wer den Gruppenlink hat, kann die Gruppe sehen und beitreten. Also nur an Freunde schicken.
- Die Script-Adresse ist öffentlich sichtbar. Darüber kann man neue Gruppen anlegen, aber keine fremden auflisten.
- Die Anmeldung steckt im Browser. Auf einem neuen Gerät tritt man neu bei (anderer Name). Wer die Gruppe erstellt hat,
  kann alte Einträge unter „Gruppe bearbeiten“ entfernen.
- Daten von Airbnb und Booking.com werden von Hand eingetragen, weil beide das automatische Auslesen blockieren.
- Für die Karte wird der Ort an OpenStreetMap geschickt. Fotos werden direkt vom verlinkten Anbieter geladen.
- Andere sehen Änderungen nach spätestens etwa 15 Sekunden.

## Entwicklung

```sh
npm install
npm run dev     # lokal starten (Demo-Modus)
npm test
npm run build
```

Die gesamte Speicher-Logik steht in `apps-script/Code.gs`. Demo-Modus und Tests verwenden dieselbe Datei.
