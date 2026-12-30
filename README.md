# Wohin geht’s?

Webseite, auf der Freunde gemeinsam über Ferienunterkünfte von Airbnb, Booking.com und anderen Seiten abstimmen.

- Gruppe erstellen, Einladungslink teilen, nur mit Namen beitreten und wieder anmelden
- Unterkünfte mit Preis pro Person, Zimmern, Bewertung, Ausstattung und Foto
- Abstimmen mit 👍 / 🤷 / 👎, alle sehen, wer wie gestimmt hat
- Vergleichstabelle, Karte, Kommentare und Abstimmungsfrist

Die Seite läuft auf dem eigenen Server. Gespeichert wird über ein kleines PHP-Skript auf dem eigenen Server, ohne
Datenbank. Ohne verbundenen Speicher läuft sie im Demo-Modus, dann bleibt alles nur im eigenen Browser.

## Einrichtung

### 1. Speicher auf dem eigenen Server

Gebraucht wird ein Webserver mit PHP 8.0 oder neuer (inklusive `mbstring`, `curl` und `dom`), erreichbar per `https://`. Läuft dort schon
eine Nextcloud, ist alles Nötige vorhanden.

**Nicht in den Nextcloud-Ordner legen.** Nextcloud meldet fremde Dateien dort als Fehler, und Updates können daran
scheitern. Besser ein eigener Ordner daneben:

```sh
sudo mkdir -p /var/www/ferien/ferien-daten
sudo cp ferien.php /var/www/ferien/                      # die Datei server/ferien.php aus diesem Repo
sudo chown www-data:www-data /var/www/ferien/ferien-daten
sudo chmod 700 /var/www/ferien/ferien-daten
```

(`www-data` gilt für Debian und Ubuntu, auf anderen Systemen heißt der Webserver-Nutzer z. B. `apache` oder `http`.)

Dann den Ordner im Webserver einbinden, passend zu deiner Installation:

**Apache (auch NextcloudPi):** eine eigene Datei `/etc/apache2/conf-available/ferien.conf` anlegen. Sie gilt für alle
Seiten des Servers und bleibt erhalten, wenn NextcloudPi seine eigene Konfiguration neu schreibt.

```apache
Alias /ferien /var/www/ferien
<Directory /var/www/ferien>
    Require all granted
    AllowOverride None
    Options -Indexes
</Directory>
```

```sh
sudo a2enconf ferien
sudo apachectl configtest && sudo systemctl reload apache2
```

**nginx:** in den `server`-Block der Nextcloud, danach `sudo nginx -t && sudo systemctl reload nginx`. Den Socket an deine
PHP-Version anpassen; er steht schon in der Nextcloud-Konfiguration.

```nginx
location = /ferien/ferien.php {
    include fastcgi_params;
    fastcgi_param SCRIPT_FILENAME /var/www/ferien/ferien.php;
    fastcgi_pass unix:/run/php/php8.3-fpm.sock;
}
location ^~ /ferien/ { return 404; }
```

**Nextcloud in Docker (auch AIO):** dem Nextcloud-Container nichts hinzufügen, sondern einen eigenen kleinen Container
starten und im Reverse Proxy z. B. `ferien.deine-domain.de` auf Port 8090 leiten:

```sh
docker run -d --name ferien --restart unless-stopped -p 127.0.0.1:8090:80 \
  -v /var/www/ferien:/var/www/html php:8.3-apache
```

Läuft der Reverse Proxy selbst in Docker, braucht er statt `127.0.0.1:8090` ein gemeinsames Docker-Netzwerk.

**Prüfen und verbinden:**

1. `https://deine-domain.de/ferien/ferien.php` im Browser öffnen. Dort muss „Der Speicher läuft.“ stehen. Eine Meldung
   zum Ordner `ferien-daten` heißt, dass die Schreibrechte fehlen.
2. Diese Adresse in [`src/config.ts`](src/config.ts) bei `STORAGE_URL` eintragen.

Alle Daten liegen in `ferien-daten`, eine Datei pro Gruppe. Diesen Ordner ins Backup aufnehmen.

### 2. Webseite einspielen

Derselbe Server liefert auch die Webseite aus.
`release/ferien-webseite.tar.gz` (Webseite und `ferien.php`) auf den Server kopieren und entpacken; die Daten bleiben erhalten:

```sh
sudo tar -xzf ferien-webseite.tar.gz -C /var/www/ferien --no-same-owner
sudo chmod -R a+rX /var/www/ferien/index.html /var/www/ferien/assets
```

Danach ist sie unter `https://deine-domain.de/ferien/` erreichbar. Nach Änderungen das Archiv neu bauen und wieder
einspielen:
`npm run build && tar -czf release/ferien-webseite.tar.gz -C dist index.html assets -C ../server ferien.php`

## Alternative: Google Sheet statt eigener Server

1. Auf [sheets.new](https://sheets.new) ein leeres Sheet anlegen, z. B. „Ferienabstimmung“. Das Sheet **nicht** freigeben.
2. **Erweiterungen → Apps Script** öffnen.
3. Den vorhandenen Code löschen, den Inhalt von [`apps-script/Code.gs`](apps-script/Code.gs) einfügen und speichern.
4. **Bereitstellen → Neue Bereitstellung**, beim Zahnrad **Web-App** wählen:
   - Ausführen als: **Ich**
   - Zugriff: **Jeder** (nicht „Jeder mit Google-Konto“)
5. **Bereitstellen** und den Zugriff erlauben. Google warnt, dass die App nicht überprüft ist. Das ist normal, denn es
   ist dein eigenes Skript: **Erweitert → Zu … wechseln**. Das Skript darf nur auf dieses eine Sheet zugreifen.
6. Die **Web-App-URL** kopieren (endet auf `/exec`). Im Browser geöffnet zeigt sie „Der Speicher läuft.“
7. Die URL in [`src/config.ts`](src/config.ts) bei `STORAGE_URL` eintragen.

Nach Änderungen an `Code.gs`: **Bereitstellungen verwalten → Bearbeiten → Version: Neue Version**. So bleibt die URL gleich.

## Gut zu wissen

- Wer den Gruppenlink hat, kann die Gruppe sehen und beitreten. Also nur an Freunde schicken.
- Die Adresse des Speichers ist öffentlich sichtbar. Darüber kann man neue Gruppen anlegen, aber keine fremden auflisten.
- Der Browser merkt sich, wer man ist. Auf einem neuen Gerät öffnet man den Gruppenlink und wählt seinen Namen.
- Es gibt kein Passwort: Wer den Gruppenlink hat, kann sich als jedes Mitglied anmelden, auch als Ersteller der Gruppe.
- Bei Airbnb-Links füllt der eigene Server das Formular aus (Titel, Ort, Foto, Zimmer, Bewertung), indem er das Inserat
  einmal abruft. Preis und Ausstattung trägt man selbst ein. Booking.com wehrt solche Abrufe ab. Mit Google Sheet und
  im Demo-Modus gibt es das Ausfüllen nicht.
- Für die Karte wird der Ort an OpenStreetMap geschickt. Fotos werden direkt vom verlinkten Anbieter geladen.
- Andere sehen Änderungen nach etwa 5 Sekunden (mit Google Sheet 15).

## Entwicklung

```sh
npm install
npm run dev     # lokal starten (immer im Demo-Modus)
npm test
npm run build
```

Die Speicher-Logik gibt es zweimal: `server/ferien.php` für den eigenen Server und `apps-script/Code.gs` für Google Sheet
und Demo-Modus. Änderungen immer in beiden machen; `tests/logic.test.ts` prüft beide mit denselben Tests. Ohne
installiertes PHP werden die PHP-Tests lokal übersprungen.
