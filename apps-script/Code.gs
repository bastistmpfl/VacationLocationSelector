/**
 * Speicher für „Wohin geht's?“ in einem Google Sheet.
 * Einrichtung: siehe README.md. Diese Datei komplett in den Apps-Script-Editor kopieren.
 *
 * @OnlyCurrentDoc  (das Skript darf nur auf dieses eine Sheet zugreifen)
 */

const SHEET_NAME = 'Daten';
const LIMITS = { members: 50, locations: 100, comments: 1000 };
const AMENITIES = ['pool', 'wifi', 'kitchen', 'parking', 'ac', 'pets', 'sea'];

// ---------- Einstiegspunkte ----------

function doGet() {
  return json_({ ok: true, info: 'Der Speicher läuft.' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse(e.postData.contents);
    // Lesen geht ohne Sperre. Schreibzugriffe laufen nacheinander.
    if (req.action !== 'get') lock.waitLock(20000);
    const data = handleRequest(new SheetStore_(), req, {
      uuid: () => Utilities.getUuid(),
      now: () => new Date().toISOString(),
    });
    return json_({ ok: true, data });
  } catch (err) {
    if (err.code) return json_({ ok: false, code: err.code, error: err.message });
    console.error(err);
    return json_({ ok: false, code: 'internal', error: 'Speichern hat nicht geklappt. Bitte versuch es noch einmal.' });
  } finally {
    if (lock.hasLock()) {
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Zugriff auf das Sheet ----------
// Eine Zeile pro Eintrag: Gruppe | Art | ID | Inhalt (JSON)

class SheetStore_ {
  constructor() {
    const doc = SpreadsheetApp.getActiveSpreadsheet();
    this.sheet = doc.getSheetByName(SHEET_NAME);
    if (!this.sheet) {
      this.sheet = doc.insertSheet(SHEET_NAME);
      this.sheet.getRange('A:D').setNumberFormat('@');
      this.sheet.appendRow(['Gruppe', 'Art', 'ID', 'Inhalt']);
    }
    this.rows = this.sheet.getDataRange().getValues();
  }

  indexOf(groupId, kind, id) {
    return this.rows.findIndex((r) => r[0] === groupId && r[1] === kind && r[2] === id);
  }

  list(groupId) {
    return this.rows
      .filter((r) => r[0] === groupId)
      .map((r) => ({ kind: r[1], id: r[2], data: JSON.parse(r[3]) }));
  }

  put(groupId, kind, id, data) {
    const row = [groupId, kind, id, JSON.stringify(data)];
    const i = this.indexOf(groupId, kind, id);
    if (i >= 0) {
      this.sheet.getRange(i + 1, 1, 1, 4).setValues([row]);
      this.rows[i] = row;
    } else {
      this.sheet.appendRow(row);
      this.rows.push(row);
    }
  }

  remove(groupId, kind, id) {
    const i = this.indexOf(groupId, kind, id);
    if (i < 0) return;
    this.sheet.deleteRow(i + 1);
    this.rows.splice(i, 1);
  }
}

// ---------- Logik (unabhängig von Google, wird auch vom Demo-Modus genutzt) ----------

function fail_(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

function text_(value, max, label, required) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s && required) fail_('invalid', `Bitte ausfüllen: ${label}.`);
  if (s.length > max) fail_('invalid', `${label} ist zu lang (höchstens ${max} Zeichen).`);
  return s;
}

function number_(value, min, max, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !isFinite(value) || value < min || value > max) {
    fail_('invalid', `${label} ist keine gültige Zahl.`);
  }
  return value;
}

function url_(value, label, required) {
  const s = text_(value, 2000, label, required);
  if (s && !/^https?:\/\/[^\s]+$/i.test(s)) fail_('invalid', `${label} muss mit https:// beginnen.`);
  return s;
}

function date_(value, label) {
  const s = text_(value, 10, label, false);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) fail_('invalid', `${label} ist kein gültiges Datum.`);
  return s;
}

function groupFields_(input) {
  const src = input || {};
  const start = date_(src.start, 'Anreise');
  const end = date_(src.end, 'Abreise');
  if (start && end && end <= start) fail_('invalid', 'Die Abreise muss nach der Anreise liegen.');
  const deadline = text_(src.deadline, 30, 'Abstimmungsfrist', false);
  if (deadline && isNaN(Date.parse(deadline))) fail_('invalid', 'Die Abstimmungsfrist ist ungültig.');
  return {
    name: text_(src.name, 80, 'Name der Gruppe', true),
    start,
    end,
    people: Math.round(number_(src.people, 1, 100, 'Personenzahl') || 1),
    deadline: deadline ? new Date(deadline).toISOString() : '',
  };
}

function locationFields_(input) {
  const src = input || {};
  const amenities = Array.isArray(src.amenities) ? src.amenities : [];
  const ratingScale = src.ratingScale === 10 ? 10 : 5;
  return {
    url: url_(src.url, 'Link', true),
    title: text_(src.title, 120, 'Titel', true),
    place: text_(src.place, 120, 'Ort', false),
    image: url_(src.image, 'Bild-Link', false),
    price: number_(src.price, 0, 1000000, 'Gesamtpreis'),
    bedrooms: number_(src.bedrooms, 0, 100, 'Schlafzimmer'),
    beds: number_(src.beds, 0, 200, 'Betten'),
    baths: number_(src.baths, 0, 100, 'Bäder'),
    rating: number_(src.rating, 0, ratingScale, 'Bewertung'),
    ratingScale,
    amenities: AMENITIES.filter((a) => amenities.includes(a)),
    note: text_(src.note, 500, 'Notiz', false),
    lat: number_(src.lat, -90, 90, 'Breitengrad'),
    lng: number_(src.lng, -180, 180, 'Längengrad'),
  };
}

function state_(store, groupId) {
  const entries = store.list(groupId);
  const of = (kind) => entries.filter((e) => e.kind === kind);
  const group = of('group')[0];
  if (!group) fail_('not_found', 'Diese Gruppe gibt es nicht (mehr).');
  return {
    group: Object.assign({ id: groupId }, group.data),
    // Tokens gibt es nur beim Beitreten oder Anmelden, nie im Gruppenstand.
    members: of('member').map((e) => ({ id: e.id, name: e.data.name })),
    locations: of('location').map((e) => Object.assign({ id: e.id }, e.data)),
    votes: of('vote').map((e) => e.data),
    comments: of('comment').map((e) => Object.assign({ id: e.id }, e.data)),
  };
}

function handleRequest(store, req, env) {
  const addMember = (groupId, memberId, name) => {
    const token = env.uuid();
    store.put(groupId, 'member', memberId, { name, token });
    return { groupId, memberId, token, state: state_(store, groupId) };
  };

  if (req.action === 'create') {
    const fields = groupFields_(req.group);
    const memberName = text_(req.memberName, 40, 'Dein Name', true);
    const groupId = env.uuid();
    const ownerId = env.uuid();
    store.put(groupId, 'group', 'group', Object.assign({ ownerId }, fields));
    return addMember(groupId, ownerId, memberName);
  }

  const groupId = text_(req.groupId, 100, 'Gruppe', true);
  const state = state_(store, groupId);
  if (req.action === 'get') return state;

  if (req.action === 'join') {
    const name = text_(req.memberName, 40, 'Dein Name', true);
    // Bekannter Name = wieder anmelden. Bewusst ohne Passwort: Wer den Gruppenlink hat, wird als Freund behandelt.
    const known = store
      .list(groupId)
      .find((e) => e.kind === 'member' && e.data.name.toLowerCase() === name.toLowerCase());
    if (known) return { groupId, memberId: known.id, token: known.data.token, state };
    if (state.members.length >= LIMITS.members) fail_('invalid', 'Die Gruppe ist voll.');
    return addMember(groupId, env.uuid(), name);
  }

  // Ab hier nur für Mitglieder.
  const me = store.list(groupId).find((e) => e.kind === 'member' && e.id === req.memberId);
  if (!me || !req.token || me.data.token !== req.token) {
    fail_('not_member', 'Du bist in dieser Gruppe nicht mehr angemeldet.');
  }
  const isOwner = state.group.ownerId === me.id;
  const requireOwner = () => {
    if (!isOwner) fail_('forbidden', 'Das darf nur, wer die Gruppe erstellt hat.');
  };
  const findLocation = (id) =>
    state.locations.find((l) => l.id === id) || fail_('gone', 'Diese Unterkunft wurde inzwischen gelöscht.');
  const requireAuthor = (authorId) => {
    if (!isOwner && authorId !== me.id) fail_('forbidden', 'Das darfst du nur bei eigenen Einträgen.');
  };

  switch (req.action) {
    case 'updateGroup': {
      requireOwner();
      store.put(groupId, 'group', 'group', Object.assign({ ownerId: state.group.ownerId }, groupFields_(req.group)));
      break;
    }
    case 'removeMember': {
      requireOwner();
      if (req.targetId === me.id) fail_('invalid', 'Du kannst dich nicht selbst entfernen.');
      state.votes
        .filter((v) => v.memberId === req.targetId)
        .forEach((v) => store.remove(groupId, 'vote', `${v.locationId}:${v.memberId}`));
      store.remove(groupId, 'member', req.targetId);
      break;
    }
    case 'saveLocation': {
      const fields = locationFields_(req.location);
      if (req.locationId) {
        const old = findLocation(req.locationId);
        requireAuthor(old.addedBy);
        store.put(groupId, 'location', old.id, Object.assign(fields, { addedBy: old.addedBy, createdAt: old.createdAt }));
      } else {
        if (state.locations.length >= LIMITS.locations) fail_('invalid', 'Mehr Unterkünfte passen nicht in die Gruppe.');
        store.put(groupId, 'location', env.uuid(), Object.assign(fields, { addedBy: me.id, createdAt: env.now() }));
      }
      break;
    }
    case 'deleteLocation': {
      const location = findLocation(req.locationId);
      requireAuthor(location.addedBy);
      state.votes
        .filter((v) => v.locationId === location.id)
        .forEach((v) => store.remove(groupId, 'vote', `${v.locationId}:${v.memberId}`));
      state.comments
        .filter((c) => c.locationId === location.id)
        .forEach((c) => store.remove(groupId, 'comment', c.id));
      store.remove(groupId, 'location', location.id);
      break;
    }
    case 'vote': {
      const location = findLocation(req.locationId);
      if (state.group.deadline && env.now() > state.group.deadline) {
        fail_('closed', 'Die Abstimmung ist beendet.');
      }
      const id = `${location.id}:${me.id}`;
      if (req.value === null) store.remove(groupId, 'vote', id);
      else if (['yes', 'maybe', 'no'].includes(req.value)) {
        store.put(groupId, 'vote', id, { locationId: location.id, memberId: me.id, value: req.value });
      } else fail_('invalid', 'Unbekannte Stimme.');
      break;
    }
    case 'addComment': {
      const location = findLocation(req.locationId);
      if (state.comments.length >= LIMITS.comments) fail_('invalid', 'Mehr Kommentare passen nicht in die Gruppe.');
      store.put(groupId, 'comment', env.uuid(), {
        locationId: location.id,
        memberId: me.id,
        name: me.data.name,
        text: text_(req.text, 1000, 'Kommentar', true),
        createdAt: env.now(),
      });
      break;
    }
    case 'deleteComment': {
      const comment = state.comments.find((c) => c.id === req.commentId);
      if (comment) {
        requireAuthor(comment.memberId);
        store.remove(groupId, 'comment', comment.id);
      }
      break;
    }
    default:
      fail_('invalid', 'Unbekannte Aktion.');
  }
  return state_(store, groupId);
}
