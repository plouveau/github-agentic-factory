import { randomBytes, createHash, createHmac, timingSafeEqual } from "node:crypto";

type Session = { token: string; expiresAt: number };
type Store = { sessions: Map<string, Session>; attemptKey: Buffer };
const globalStore = globalThis as typeof globalThis & { githubSessionStore?: Store };
const store = globalStore.githubSessionStore ?? { sessions: new Map(), attemptKey: randomBytes(32) };
globalStore.githubSessionStore = store;
const random = () => randomBytes(32).toString("base64url");
const SESSION_TTL = 60 * 60 * 1000;
const ATTEMPT_TTL = 10 * 60 * 1000;
const MAX_ENTRIES = 10000;

function prune<T extends { expiresAt: number }>(map: Map<string, T>) {
  for (const [key, value] of map) if (value.expiresAt <= Date.now()) map.delete(key);
  if (map.size >= MAX_ENTRIES) throw new Error("Capacité de session atteinte.");
}

export function createAttempt() {
  const state = random();
  const verifier = random();
  const payload = Buffer.from(JSON.stringify({ state, verifier, expiresAt: Date.now() + ATTEMPT_TTL })).toString("base64url");
  const signature = createHmac("sha256", store.attemptKey).update(payload).digest("base64url");
  return { state, cookie: `${payload}.${signature}`, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function verifyAttempt(state: string | null, cookie: string | undefined): string | null {
  if (!state || !cookie || !/^[A-Za-z0-9_-]{43}$/.test(state) || cookie.length > 512) return null;
  const parts = cookie.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
  const expected = createHmac("sha256", store.attemptKey).update(parts[0]).digest("base64url");
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(parts[1]))) return null;
  try {
    const attempt = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (typeof attempt.state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(attempt.state) ||
        typeof attempt.verifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(attempt.verifier) ||
        typeof attempt.expiresAt !== "number" || attempt.expiresAt <= Date.now() ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(attempt.state))) return null;
    return attempt.verifier;
  } catch {
    return null;
  }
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
