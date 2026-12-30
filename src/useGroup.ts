import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, getGroup, isDemo, loadIdentities, mutate, saveIdentity, type Mutation } from './api';
import { BACKEND_URL } from './config';
import type { GroupState, Identity, VoteValue } from './types';

// Google begrenzt die Zahl der Aufrufe, der eigene Server nicht.
const POLL_MS = isDemo ? 3_000 : BACKEND_URL.includes('script.google.com') ? 15_000 : 5_000;

/** Lädt eine Gruppe, hält sie aktuell und reiht Änderungen nacheinander ein. */
export function useGroup(groupId: string) {
  const [server, setServer] = useState<GroupState | null>(null);
  const [me, setMe] = useState<Identity | null>(() => loadIdentities()[groupId] ?? null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [toast, setToast] = useState('');
  // Eigene Stimmen sofort anzeigen, bis der Speicher sie bestätigt hat.
  const [pendingVotes, setPendingVotes] = useState<Record<string, { value: VoteValue | null; n: number }>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const open = useRef(0);
  const version = useRef(0);

  const refresh = useCallback(async () => {
    if (open.current > 0) return;
    const v = version.current;
    try {
      const next = await getGroup(groupId);
      // Inzwischen wurde etwas geändert: Diese Antwort ist schon veraltet.
      if (v !== version.current) return;
      setServer(next);
      setLoadError(null);
    } catch (err) {
      setLoadError(err as ApiError);
    }
  }, [groupId]);

  useEffect(() => {
    void refresh();
    const tick = () => document.visibilityState === 'visible' && void refresh();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = useCallback(
    (m: Mutation): Promise<void> => {
      open.current++;
      version.current++;
      const result = queue.current.then(async () => {
        try {
          setServer(await mutate(groupId, me!, m));
        } catch (err) {
          if ((err as ApiError).code === 'not_member') {
            saveIdentity(groupId, null);
            setMe(null);
          }
          throw err;
        } finally {
          open.current--;
          version.current++;
        }
      });
      queue.current = result.catch(() => {});
      return result;
    },
    [groupId, me],
  );

  const vote = async (locationId: string, value: VoteValue | null) => {
    const n = version.current;
    setPendingVotes((p) => ({ ...p, [locationId]: { value, n } }));
    try {
      await run({ action: 'vote', locationId, value });
    } catch (err) {
      setToast((err as Error).message);
    }
    setPendingVotes((p) => {
      if (p[locationId]?.n !== n) return p; // schon wieder umentschieden
      const { [locationId]: _, ...rest } = p;
      return rest;
    });
  };

  const state = useMemo(() => {
    if (!server || !me) return server;
    const votes = server.votes.filter((v) => !(v.memberId === me.memberId && v.locationId in pendingVotes));
    for (const [locationId, { value }] of Object.entries(pendingVotes)) {
      if (value) votes.push({ locationId, memberId: me.memberId, value });
    }
    return { ...server, votes };
  }, [server, me, pendingVotes]);

  return { state, setServer, me, setMe, loadError, refresh, run, vote, toast, setToast };
}
