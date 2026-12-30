<?php
/**
 * Speicher für „Wohin geht's?“ auf dem eigenen Server. Einrichtung: siehe README.md.
 * Braucht PHP 8.0 oder neuer und Schreibrecht auf den Ordner DATA_DIR. Keine Datenbank.
 *
 * Verhält sich genau wie apps-script/Code.gs; die Tests laufen gegen beide.
 */

declare(strict_types=1);

const DATA_DIR = __DIR__ . '/ferien-daten';
const MAX_GROUPS = 500;
const MAX_MEMBERS = 50;
const MAX_LOCATIONS = 100;
const MAX_COMMENTS = 1000;
const MAX_REQUEST_BYTES = 65536;
const AMENITIES = ['pool', 'wifi', 'kitchen', 'parking', 'ac', 'pets', 'sea'];

// Gruppendateien beginnen so. Ruft jemand sie direkt im Browser auf, kommt nur eine leere Seite.
const FILE_GUARD = "<?php exit; ?>\n";

class ApiError extends Exception
{
    public function __construct(public string $errorCode, string $message)
    {
        parent::__construct($message);
    }
}

// ---------- Einstiegspunkt ----------

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
// Die Webseite darf auch auf einer anderen Adresse liegen. Es werden keine Cookies benutzt.
header('Access-Control-Allow-Origin: *');

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        prepareDataDir();
        respond(['ok' => true, 'info' => 'Der Speicher läuft.']);
    } else {
        $body = file_get_contents('php://input', false, null, 0, MAX_REQUEST_BYTES + 1);
        if (strlen($body) > MAX_REQUEST_BYTES) {
            fail('invalid', 'Die Anfrage ist zu groß.');
        }
        $req = json_decode($body, true);
        if (!is_array($req)) {
            fail('invalid', 'Ungültige Anfrage.');
        }
        respond(['ok' => true, 'data' => handleRequest($req)]);
    }
} catch (ApiError $e) {
    respond(['ok' => false, 'code' => $e->errorCode, 'error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('ferien.php: ' . $e);
    respond(['ok' => false, 'code' => 'internal', 'error' => 'Speichern hat nicht geklappt. Bitte versuch es noch einmal.']);
}

function respond(array $value): void
{
    echo json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function fail(string $code, string $message): never
{
    throw new ApiError($code, $message);
}

// ---------- Dateien ----------

function prepareDataDir(): void
{
    if ((!is_dir(DATA_DIR) && !@mkdir(DATA_DIR, 0700, true)) || !is_writable(DATA_DIR)) {
        fail('setup', 'Der Ordner „' . basename(DATA_DIR) . '“ fehlt oder PHP darf nicht hineinschreiben.');
    }
}

function groupFile(string $groupId): string
{
    // Gehasht: Die ID kann keinen fremden Pfad ansprechen, und Dateinamen verraten keine Einladungslinks.
    return DATA_DIR . '/' . hash('sha256', $groupId) . '.php';
}

function readGroup(string $groupId): array
{
    $file = groupFile($groupId);
    if (!is_file($file)) {
        fail('not_found', 'Diese Gruppe gibt es nicht (mehr).');
    }
    $raw = file_get_contents($file);
    if ($raw === false) {
        throw new RuntimeException('Gruppendatei nicht lesbar');
    }
    return json_decode(substr($raw, strlen(FILE_GUARD)), true, 512, JSON_THROW_ON_ERROR);
}

/** Erst komplett in eine Nebendatei, dann umbenennen: Leser sehen nie einen halben Stand. */
function writeGroup(string $groupId, array $db): void
{
    $file = groupFile($groupId);
    $temp = $file . '.tmp.php';
    $raw = FILE_GUARD . json_encode($db, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    if (file_put_contents($temp, $raw) !== strlen($raw) || !rename($temp, $file)) {
        throw new RuntimeException('Gruppendatei nicht schreibbar');
    }
}

/** Änderungen laufen nacheinander, damit keine Stimme verloren geht. */
function locked(callable $action): mixed
{
    prepareDataDir();
    $lock = fopen(DATA_DIR . '/lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) {
        throw new RuntimeException('Sperre nicht möglich');
    }
    try {
        return $action();
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

// ---------- Eingaben prüfen ----------

function textField(mixed $value, int $max, string $label, bool $required): string
{
    $s = is_string($value) ? preg_replace('/^\s+|\s+$/u', '', $value) : '';
    if ($s === '' && $required) {
        fail('invalid', "Bitte ausfüllen: $label.");
    }
    if (mb_strlen($s, 'UTF-8') > $max) {
        fail('invalid', "$label ist zu lang (höchstens $max Zeichen).");
    }
    return $s;
}

function numberField(mixed $value, float $min, float $max, string $label): int|float|null
{
    if ($value === null || $value === '') {
        return null;
    }
    if ((!is_int($value) && !is_float($value)) || $value < $min || $value > $max) {
        fail('invalid', "$label ist keine gültige Zahl.");
    }
    return $value;
}

function urlField(mixed $value, string $label, bool $required): string
{
    $s = textField($value, 2000, $label, $required);
    if ($s !== '' && !preg_match('~^https?://\S+$~iD', $s)) {
        fail('invalid', "$label muss mit https:// beginnen.");
    }
    return $s;
}

function dateField(mixed $value, string $label): string
{
    $s = textField($value, 10, $label, false);
    if ($s !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $s)) {
        fail('invalid', "$label ist kein gültiges Datum.");
    }
    return $s;
}

/** Gleiches Format wie toISOString() im Browser, dadurch als Text vergleichbar. */
function isoTime(string $time): string
{
    return (new DateTimeImmutable($time, new DateTimeZone('UTC')))
        ->setTimezone(new DateTimeZone('UTC'))
        ->format('Y-m-d\TH:i:s.v\Z');
}

function groupFields(mixed $input): array
{
    $src = is_array($input) ? $input : [];
    $start = dateField($src['start'] ?? null, 'Anreise');
    $end = dateField($src['end'] ?? null, 'Abreise');
    if ($start !== '' && $end !== '' && $end <= $start) {
        fail('invalid', 'Die Abreise muss nach der Anreise liegen.');
    }
    $deadline = textField($src['deadline'] ?? null, 30, 'Abstimmungsfrist', false);
    if ($deadline !== '') {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/', $deadline)) {
            fail('invalid', 'Die Abstimmungsfrist ist ungültig.');
        }
        try {
            $deadline = isoTime($deadline);
        } catch (Exception) {
            fail('invalid', 'Die Abstimmungsfrist ist ungültig.');
        }
    }
    return [
        'name' => textField($src['name'] ?? null, 80, 'Name der Gruppe', true),
        'start' => $start,
        'end' => $end,
        'people' => (int) round(numberField($src['people'] ?? null, 1, 100, 'Personenzahl') ?? 1),
        'deadline' => $deadline,
    ];
}

function locationFields(mixed $input): array
{
    $src = is_array($input) ? $input : [];
    $amenities = is_array($src['amenities'] ?? null) ? $src['amenities'] : [];
    $scale = ($src['ratingScale'] ?? 5) === 10 ? 10 : 5;
    $number = fn(string $key, float $min, float $max, string $label) => numberField($src[$key] ?? null, $min, $max, $label);
    return [
        'url' => urlField($src['url'] ?? null, 'Link', true),
        'title' => textField($src['title'] ?? null, 120, 'Titel', true),
        'place' => textField($src['place'] ?? null, 120, 'Ort', false),
        'image' => urlField($src['image'] ?? null, 'Bild-Link', false),
        'price' => $number('price', 0, 1000000, 'Gesamtpreis'),
        'bedrooms' => $number('bedrooms', 0, 100, 'Schlafzimmer'),
        'beds' => $number('beds', 0, 200, 'Betten'),
        'baths' => $number('baths', 0, 100, 'Bäder'),
        'rating' => $number('rating', 0, $scale, 'Bewertung'),
        'ratingScale' => $scale,
        'amenities' => array_values(array_filter(AMENITIES, fn($a) => in_array($a, $amenities, true))),
        'note' => textField($src['note'] ?? null, 500, 'Notiz', false),
        'lat' => $number('lat', -90, 90, 'Breitengrad'),
        'lng' => $number('lng', -180, 180, 'Längengrad'),
    ];
}

// ---------- Inserat auslesen (nur Airbnb) ----------

function airbnbRoomId(string $url): ?string
{
    $host = strtolower((string) parse_url($url, PHP_URL_HOST));
    $path = (string) parse_url($url, PHP_URL_PATH);
    if (!preg_match('/(^|\.)airbnb\.(com?\.)?[a-z]{2,3}$/D', $host)) {
        return null;
    }
    return preg_match('~/rooms/(?:plus/|luxury/)?(\d{1,25})(?:/|$)~D', $path, $m) ? $m[1] : null;
}

/** Kurzlinks aus der Airbnb-App führen erst über eine Weiterleitung zum Inserat. */
function resolveAirbnbLink(string $url): ?string
{
    for ($hop = 0; $hop < 4; $hop++) {
        $id = airbnbRoomId($url);
        if ($id !== null) {
            return $id;
        }
        // Feste Liste: Das Skript ruft nie beliebige Adressen ab.
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        if (!in_array($host, ['abnb.me', 'www.airbnb.de', 'www.airbnb.com'], true)) {
            return null;
        }
        $path = (string) parse_url($url, PHP_URL_PATH);
        $query = parse_url($url, PHP_URL_QUERY);
        $url = httpGet("https://$host$path" . ($query ? "?$query" : ''))['location'];
    }
    return null;
}

/** @return array{status: int, body: string, location: string} */
function httpGet(string $url): array
{
    $body = '';
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_ENCODING => '',
        CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; Linkvorschau)',
        CURLOPT_HTTPHEADER => ['Accept-Language: de'],
        CURLOPT_WRITEFUNCTION => function ($_, string $chunk) use (&$body): int {
            $body .= $chunk;
            return strlen($body) > 5_000_000 ? 0 : strlen($chunk);
        },
    ]);
    $ok = curl_exec($curl);
    if (!$ok) {
        error_log('ferien.php: Abruf fehlgeschlagen: ' . curl_error($curl));
    }
    return [
        'status' => $ok ? (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE) : 0,
        'body' => $body,
        'location' => (string) curl_getinfo($curl, CURLINFO_REDIRECT_URL),
    ];
}

function previewListing(string $url): array
{
    if (!function_exists('curl_init') || !class_exists('DOMDocument')) {
        fail('preview', 'Auf dem Server fehlen die PHP-Erweiterungen curl oder dom.');
    }
    $id = resolveAirbnbLink($url);
    if ($id === null) {
        fail('preview', 'In dem Link steckt kein Airbnb-Inserat.');
    }
    $page = httpGet("https://www.airbnb.de/rooms/$id");
    if ($page['status'] === 404 || $page['status'] === 410) {
        fail('preview', 'Dieses Inserat gibt es bei Airbnb nicht mehr.');
    }
    $listing = $page['status'] === 200 ? parseListing($page['body']) : null;
    if ($listing === null) {
        fail('preview', 'Airbnb hat gerade keine Daten geliefert.');
    }
    return $listing;
}

/** Liest die Vorschau-Angaben, die Airbnb für Linkvorschauen und Suchmaschinen mitliefert. */
function parseListing(string $html): ?array
{
    if ($html === '') {
        return null;
    }
    $doc = new DOMDocument();
    libxml_use_internal_errors(true);
    $doc->loadHTML('<?xml encoding="utf-8"?>' . $html, LIBXML_NONET);
    libxml_clear_errors();

    $meta = [];
    foreach ($doc->getElementsByTagName('meta') as $tag) {
        $meta[$tag->getAttribute('property')] ??= trim($tag->getAttribute('content'));
    }
    $rental = [];
    foreach ($doc->getElementsByTagName('script') as $tag) {
        if ($tag->getAttribute('type') === 'application/ld+json') {
            $json = json_decode($tag->textContent, true);
            if (is_array($json) && ($json['@type'] ?? '') === 'VacationRental') {
                $rental = $json;
            }
        }
    }

    $title = $rental['name'] ?? $meta['og:description'] ?? '';
    if (!is_string($title) || $title === '') {
        return null;
    }
    // Beispiel: „Villa · Lucca · ★4,9 · 4 Schlafzimmer · 7 Betten · 3 Badezimmer“
    $summary = $meta['og:title'] ?? '';
    $count = fn(string $words): ?float => preg_match("/(\d+(?:[.,]\d+)?) (?:$words)/u", $summary, $m)
        ? (float) str_replace(',', '.', $m[1])
        : null;
    $number = fn(mixed $v, float $min, float $max): ?float => is_numeric($v) && $v >= $min && $v <= $max ? (float) $v : null;
    $place = $rental['address']['addressLocality'] ?? '';
    $image = $meta['og:image'] ?? '';
    $guests = $number($rental['containsPlace']['occupancy']['value'] ?? null, 1, 100);
    return [
        'title' => mb_substr($title, 0, 120, 'UTF-8'),
        'place' => is_string($place) ? mb_substr($place, 0, 120, 'UTF-8') : '',
        'image' => preg_match('~^https://\S{1,1900}$~D', $image) ? $image : '',
        'bedrooms' => $count('Schlafzimmer'),
        'beds' => $count('Betten|Bett'),
        'baths' => $count('Badezimmer|Bäder|Bad|Gemeinschaftsb'),
        'rating' => $number($rental['aggregateRating']['ratingValue'] ?? null, 0, 5),
        'guests' => $guests === null ? null : (int) $guests,
        'lat' => $number($rental['latitude'] ?? null, -90, 90),
        'lng' => $number($rental['longitude'] ?? null, -180, 180),
    ];
}

// ---------- Logik ----------

function uuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr(ord($b[6]) & 0x0f | 0x40);
    $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function publicState(array $db): array
{
    // Tokens gibt es nur beim Beitreten oder Anmelden, nie im Gruppenstand.
    $db['members'] = array_map(fn($m) => ['id' => $m['id'], 'name' => $m['name']], $db['members']);
    return $db;
}

function addMember(array &$db, string $id, string $name): array
{
    $member = ['id' => $id, 'name' => $name, 'token' => uuid()];
    $db['members'][] = $member;
    writeGroup($db['group']['id'], $db);
    return joinResult($db, $member);
}

function joinResult(array $db, array $member): array
{
    return [
        'groupId' => $db['group']['id'],
        'memberId' => $member['id'],
        'token' => $member['token'],
        'state' => publicState($db),
    ];
}

function indexById(array $list, mixed $id): ?int
{
    foreach ($list as $i => $entry) {
        if ($entry['id'] === $id) {
            return $i;
        }
    }
    return null;
}

/** Entfernt alle Einträge, deren Feld $key den Wert $value hat. */
function without(array $list, string $key, mixed $value): array
{
    return array_values(array_filter($list, fn($entry) => $entry[$key] !== $value));
}

function handleRequest(array $req): array
{
    $action = $req['action'] ?? null;
    if ($action === 'create') {
        return locked(fn() => createGroup($req));
    }
    $groupId = textField($req['groupId'] ?? null, 100, 'Gruppe', true);
    if ($action === 'get') {
        return publicState(readGroup($groupId));
    }
    if ($action === 'preview') {
        // Nur für Mitglieder, und ohne Sperre: Der Abruf darf andere nicht aufhalten.
        requireMember(readGroup($groupId), $req);
        return previewListing(textField($req['url'] ?? null, 2000, 'Link', true));
    }
    return locked(function () use ($action, $groupId, $req) {
        $db = readGroup($groupId);
        return $action === 'join' ? joinGroup($db, $req) : changeGroup($db, $req);
    });
}

function createGroup(array $req): array
{
    $fields = groupFields($req['group'] ?? null);
    $name = textField($req['memberName'] ?? null, 40, 'Dein Name', true);
    if (count(glob(DATA_DIR . '/*.php')) >= MAX_GROUPS) {
        fail('invalid', 'Auf diesem Server gibt es schon zu viele Gruppen.');
    }
    $ownerId = uuid();
    $db = [
        'group' => ['id' => uuid(), 'ownerId' => $ownerId] + $fields,
        'members' => [],
        'locations' => [],
        'votes' => [],
        'comments' => [],
    ];
    return addMember($db, $ownerId, $name);
}

function joinGroup(array $db, array $req): array
{
    $name = textField($req['memberName'] ?? null, 40, 'Dein Name', true);
    // Bekannter Name = wieder anmelden. Bewusst ohne Passwort: Wer den Gruppenlink hat, wird als Freund behandelt.
    foreach ($db['members'] as $m) {
        if (mb_strtolower($m['name'], 'UTF-8') === mb_strtolower($name, 'UTF-8')) {
            return joinResult($db, $m);
        }
    }
    if (count($db['members']) >= MAX_MEMBERS) {
        fail('invalid', 'Die Gruppe ist voll.');
    }
    return addMember($db, uuid(), $name);
}

function requireMember(array $db, array $req): array
{
    $meIndex = indexById($db['members'], $req['memberId'] ?? null);
    $token = $req['token'] ?? null;
    if ($meIndex === null || !is_string($token) || !hash_equals($db['members'][$meIndex]['token'], $token)) {
        fail('not_member', 'Du bist in dieser Gruppe nicht mehr angemeldet.');
    }
    return $db['members'][$meIndex];
}

function changeGroup(array $db, array $req): array
{
    $me = requireMember($db, $req);
    $isOwner = $db['group']['ownerId'] === $me['id'];
    $requireOwner = function () use ($isOwner) {
        if (!$isOwner) {
            fail('forbidden', 'Das darf nur, wer die Gruppe erstellt hat.');
        }
    };
    $requireAuthor = function (string $authorId) use ($isOwner, $me) {
        if (!$isOwner && $authorId !== $me['id']) {
            fail('forbidden', 'Das darfst du nur bei eigenen Einträgen.');
        }
    };
    $findLocation = fn() => indexById($db['locations'], $req['locationId'] ?? null)
        ?? fail('gone', 'Diese Unterkunft wurde inzwischen gelöscht.');

    switch ($req['action'] ?? null) {
        case 'updateGroup':
            $requireOwner();
            $db['group'] = array_merge($db['group'], groupFields($req['group'] ?? null));
            break;

        case 'removeMember':
            $requireOwner();
            $target = $req['targetId'] ?? null;
            if ($target === $me['id']) {
                fail('invalid', 'Du kannst dich nicht selbst entfernen.');
            }
            $db['members'] = without($db['members'], 'id', $target);
            $db['votes'] = without($db['votes'], 'memberId', $target);
            break;

        case 'saveLocation':
            $fields = locationFields($req['location'] ?? null);
            if (!empty($req['locationId'])) {
                $i = $findLocation();
                $requireAuthor($db['locations'][$i]['addedBy']);
                $db['locations'][$i] = array_merge($db['locations'][$i], $fields);
            } else {
                if (count($db['locations']) >= MAX_LOCATIONS) {
                    fail('invalid', 'Mehr Unterkünfte passen nicht in die Gruppe.');
                }
                $db['locations'][] = ['id' => uuid()] + $fields + ['addedBy' => $me['id'], 'createdAt' => isoTime('now')];
            }
            break;

        case 'deleteLocation':
            $location = $db['locations'][$findLocation()];
            $requireAuthor($location['addedBy']);
            $db['locations'] = without($db['locations'], 'id', $location['id']);
            $db['votes'] = without($db['votes'], 'locationId', $location['id']);
            $db['comments'] = without($db['comments'], 'locationId', $location['id']);
            break;

        case 'vote':
            $locationId = $db['locations'][$findLocation()]['id'];
            if ($db['group']['deadline'] !== '' && isoTime('now') > $db['group']['deadline']) {
                fail('closed', 'Die Abstimmung ist beendet.');
            }
            $value = $req['value'] ?? null;
            if ($value !== null && !in_array($value, ['yes', 'maybe', 'no'], true)) {
                fail('invalid', 'Unbekannte Stimme.');
            }
            $db['votes'] = array_values(array_filter(
                $db['votes'],
                fn($v) => $v['locationId'] !== $locationId || $v['memberId'] !== $me['id'],
            ));
            if ($value !== null) {
                $db['votes'][] = ['locationId' => $locationId, 'memberId' => $me['id'], 'value' => $value];
            }
            break;

        case 'addComment':
            $locationId = $db['locations'][$findLocation()]['id'];
            if (count($db['comments']) >= MAX_COMMENTS) {
                fail('invalid', 'Mehr Kommentare passen nicht in die Gruppe.');
            }
            $db['comments'][] = [
                'id' => uuid(),
                'locationId' => $locationId,
                'memberId' => $me['id'],
                'name' => $me['name'],
                'text' => textField($req['text'] ?? null, 1000, 'Kommentar', true),
                'createdAt' => isoTime('now'),
            ];
            break;

        case 'deleteComment':
            $i = indexById($db['comments'], $req['commentId'] ?? null);
            if ($i !== null) {
                $requireAuthor($db['comments'][$i]['memberId']);
                array_splice($db['comments'], $i, 1);
            }
            break;

        default:
            fail('invalid', 'Unbekannte Aktion.');
    }

    writeGroup($db['group']['id'], $db);
    return publicState($db);
}
