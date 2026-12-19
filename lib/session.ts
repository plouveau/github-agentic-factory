import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

type Session = { token: string; expiresAt: number };
type Attempt = { verifier: string; expiresAt: number };
type Store = { sessions: Map<string, Session>; attempts: Map<string, Attempt> };
const globalStore = globalThis as typeof globalThis & { githubSessionStore?: Store };
const store = globalStore.githubSessionStore ??= { sessions: new Map(), attempts: new Map() };
const random = () => randomBytes(32).toString("base64url");
const SESSION_TTL = 60 * 60 * 1000;
const ATTEMPT_TTL = 10 * 60 * 1000;
const MAX_ENTRIES = 10000;

function prune<T extends { expiresAt: number }>(map: Map<string, T>) {
  for (const [key, value] of map) if (value.expiresAt <= Date.now()) map.delete(key);
  if (map.size >= MAX_ENTRIES) throw new Error("Capacité de session atteinte.");
}

export function createAttempt() {
  prune(store.attempts);
  const state = random();
  const verifier = random();
  store.attempts.set(state, { verifier, expiresAt: Date.now() + ATTEMPT_TTL });
  return { state, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function consumeAttempt(state: string | null, cookie: string | undefined): string | null {
  if (!state || !cookie || !/^[A-Za-z0-9_-]{43}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(cookie) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(cookie))) return null;
  const attempt = store.attempts.get(state);
  store.attempts.delete(state);
  return attempt && attempt.expiresAt > Date.now() ? attempt.verifier : null;
}

export function createSession(token: string, expiresIn?: number) {
  prune(store.sessions);
  if (expiresIn !== undefined && (!Number.isFinite(expiresIn) || expiresIn <= 0)) throw new Error("Expiration du jeton invalide.");
  const id = random();
  const ttl = Math.min(SESSION_TTL, expiresIn === undefined ? SESSION_TTL : expiresIn * 1000);
  store.sessions.set(id, { token, expiresAt: Date.now() + ttl });
  return { id, maxAge: Math.floor(ttl / 1000) };
}

export function getSession(id: string | undefined): Session | null {
  if (!id) return null;
  const session = store.sessions.get(id);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    store.sessions.delete(id);
    return null;
  }
  return session;
}

export function deleteSession(id: string | undefined) {
  if (id) store.sessions.delete(id);
}
