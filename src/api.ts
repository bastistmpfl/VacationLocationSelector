import { handleRequest, type Store } from '../apps-script/Code.gs';
import { BACKEND_URL } from './config';
import type { GroupInput, GroupState, Identity, JoinResult, Preview } from './types';

export const isDemo = !BACKEND_URL;

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

type Row = [groupId: string, kind: string, id: string, data: unknown];
const DEMO_KEY = 'vls:demo';

/** Speicher für den Demo-Modus: localStorage dieses Browsers. */
function demoStore(): Store {
  const rows: Row[] = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]');
  const find = (g: string, k: string, i: string) => rows.findIndex((r) => r[0] === g && r[1] === k && r[2] === i);
  const save = () => localStorage.setItem(DEMO_KEY, JSON.stringify(rows));
  return {
    list: (g) => rows.filter((r) => r[0] === g).map(([, kind, id, data]) => ({ kind, id, data })),
    put(g, k, i, data) {
      const at = find(g, k, i);
      if (at >= 0) rows[at] = [g, k, i, data];
      else rows.push([g, k, i, data]);
      save();
    },
    remove(g, k, i) {
      const at = find(g, k, i);
      if (at >= 0) rows.splice(at, 1);
      save();
    },
  };
}

async function call<T>(req: Record<string, unknown>): Promise<T> {
  if (isDemo) {
    try {
      const env = { uuid: () => crypto.randomUUID(), now: () => new Date().toISOString() };
      // Kopie, damit React-State und Speicher keine Objekte teilen.
      return structuredClone(handleRequest(demoStore(), req, env));
    } catch (err) {
      const { code, message } = err as { code?: string; message: string };
      throw new ApiError(typeof code === 'string' ? code : 'internal', message);
    }
  }
  let body: { ok: true; data: T } | { ok: false; code: string; error: string };
  try {
    // Ohne eigenen Content-Type (= text/plain) bleibt es ein einfacher CORS-Request;
    // Apps Script beantwortet keine Preflight-Anfragen.
    const res = await fetch(BACKEND_URL, {
      method: 'POST',
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(40000),
    });
    body = await res.json();
  } catch {
    throw new ApiError('network', 'Keine Verbindung zum Speicher. Prüf dein Internet und versuch es noch einmal.');
  }
  if (!body.ok) throw new ApiError(body.code, body.error);
  return body.data;
}

export const createGroup = (group: GroupInput, memberName: string) =>
  call<JoinResult>({ action: 'create', group, memberName });
export const joinGroup = (groupId: string, memberName: string) =>
  call<JoinResult>({ action: 'join', groupId, memberName });
export const getGroup = (groupId: string) => call<GroupState>({ action: 'get', groupId });

export type Mutation = { action: string } & Record<string, unknown>;
export const mutate = (groupId: string, me: Identity, m: Mutation) =>
  call<GroupState>({ ...m, groupId, memberId: me.memberId, token: me.token });

/** Inserate auslesen kann nur das PHP-Skript auf dem eigenen Server. */
export const canPreview = !isDemo && !BACKEND_URL.includes('script.google.com');
export const previewLink = (groupId: string, me: Identity, url: string) =>
  call<Preview>({ action: 'preview', url, groupId, memberId: me.memberId, token: me.token });

// ---------- Wer bin ich in welcher Gruppe? ----------

const IDENTITY_KEY = `vls:groups:${BACKEND_URL || 'demo'}`;

export function loadIdentities(): Record<string, Identity> {
  try {
    return JSON.parse(localStorage.getItem(IDENTITY_KEY) ?? '{}');
  } catch {
    return {};
  }
}
export function saveIdentity(groupId: string, identity: Identity | null) {
  const all = loadIdentities();
  if (identity) all[groupId] = identity;
  else delete all[groupId];
  localStorage.setItem(IDENTITY_KEY, JSON.stringify(all));
}
export function rememberJoin(result: JoinResult): Identity {
  const identity: Identity = {
    memberId: result.memberId,
    token: result.token,
    name: result.state.members.find((m) => m.id === result.memberId)!.name,
    groupName: result.state.group.name,
  };
  saveIdentity(result.groupId, identity);
  return identity;
}
