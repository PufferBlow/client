import { api, ApiError } from "./api";
import { createLogger } from "../lib/logger";
import { getApiUrl, getStoredInstance, setStoredInstance } from "./instance";
import type { InstanceConfig } from "./types";

/** Flat body returned by `POST /users/signin`, `POST /users/signup` and `POST /auth/refresh`. */
export interface AuthTokens {
  auth_token: string;
  refresh_token: string;
  token_type?: string;
  auth_token_expire_time?: string;
  refresh_token_expire_time?: string;
}

export interface Credentials {
  username: string;
  password: string;
  instance: InstanceConfig;
  remember: boolean;
}

const log = createLogger("auth");

const AUTH_TOKEN_KEY = "auth_token";
const SESSION_KEY = "pb_session";
const ACTIVE_ACCOUNT_KEY = "pb_active_account";

export interface StoredSession {
  /**
   * Null when the desktop app's main process holds it (`electron/sessionVault.ts`): the page then
   * never sees the long-lived credential, only the access tokens the main process hands back.
   */
  refreshToken: string | null;
  authExpiresAt: string | null;
  refreshExpiresAt: string | null;
  remember: boolean;
}

/** A person on an instance, the same name wherever it is used: "ada@chat.example:7575". */
export function accountIdFor(username: string, instance: InstanceConfig): string {
  return `${username.trim().toLowerCase()}@${instance.raw}`;
}

/** Which saved account the live session belongs to, or null for one from before accounts. */
export function getActiveAccountId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function setActiveAccountId(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
    else localStorage.setItem(ACTIVE_ACCOUNT_KEY, id);
  } catch {
    log.warn("couldn't remember which account is active");
  }
}

/** A saved copy of the live session, so another account can take its place and be switched back to. */
export interface SessionSnapshot {
  authToken: string;
  session: StoredSession;
}

export function snapshotSession(): SessionSnapshot | null {
  const session = readSession();
  const authToken = getAuthToken();
  return session && authToken ? { authToken, session } : null;
}

/** Make a saved session the live one. In the desktop app the caller also activates it in the vault. */
export function restoreSession({ authToken, session }: SessionSnapshot): void {
  writeSession(
    { auth_token: authToken, auth_token_expire_time: session.authExpiresAt ?? undefined, refresh_token_expire_time: session.refreshExpiresAt ?? undefined },
    session.remember,
    session.refreshToken,
  );
}

function readSession(): StoredSession | null {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw) as StoredSession;
    } catch {
      log.warn("stored session is corrupt, ignoring it");
    }
  }
  return null;
}

/** Whether this device chose "stay signed in" at login (defaults to true when unknown). */
export function isSessionRemembered(): boolean {
  return readSession()?.remember ?? true;
}

/** Milliseconds until the access token expires, or null when unknown / signed out. */
export function msUntilAuthExpiry(): number | null {
  const expiresAt = parseDate(readSession()?.authExpiresAt);
  return expiresAt ? expiresAt.getTime() - Date.now() : null;
}

/**
 * The installed desktop app serves its page from `app://`, where a cookie is silently dropped: the access token is
 * kept in web storage there, with the time the cookie would have ended.
 */
const cookiesWork = () => location.protocol === "http:" || location.protocol === "https:";

function writeAccessToken(token: string, expiry: Date | null, remember: boolean): void {
  if (!cookiesWork()) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    (remember ? localStorage : sessionStorage).setItem(AUTH_TOKEN_KEY, JSON.stringify({ token, expires: expiry?.toISOString() ?? null }));
    return;
  }
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const expires = expiry ? `; Expires=${expiry.toUTCString()}` : "";
  document.cookie = `${AUTH_TOKEN_KEY}=${encodeURIComponent(token)}; Path=/; SameSite=Lax${expires}${secure}`;
}

function clearAccessToken(): void {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  sessionStorage.removeItem(AUTH_TOKEN_KEY);
  const expired = `${AUTH_TOKEN_KEY}=; Path=/; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  document.cookie = expired;
  // A cookie that was stored as Secure is only replaced by a Secure one, so expire that variant too.
  if (location.protocol === "https:") document.cookie = `${expired}; Secure`;
}

export function getAuthToken(): string | null {
  if (!cookiesWork()) {
    try {
      const raw = localStorage.getItem(AUTH_TOKEN_KEY) ?? sessionStorage.getItem(AUTH_TOKEN_KEY);
      const kept = raw ? (JSON.parse(raw) as { token?: string; expires?: string | null }) : null;
      const expires = parseDate(kept?.expires);
      return kept?.token && !(expires && expires.getTime() <= Date.now()) ? kept.token : null;
    } catch {
      return null;
    }
  }
  const value = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${AUTH_TOKEN_KEY}=`))
    ?.split("=")[1];
  return value ? decodeURIComponent(value) : null;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** The desktop app's refresh-token vault, when running there. */
const vault = () => (typeof window === "undefined" ? undefined : window.electron?.session);

function storedApiUrl(): string | null {
  const instance = getStoredInstance();
  return instance ? getApiUrl(instance) : null;
}

/**
 * Persist a session. With "remember me" the cookie lives as long as the refresh
 * token; without it, only as long as the (short-lived) access token.
 *
 * In the desktop app the refresh token goes to the main process, encrypted with the OS
 * keychain, and is not kept here; a browser, or a system without a keychain, keeps it in web
 * storage. `apiUrl` is the instance the refresh token belongs to (the stored instance by default).
 */
export async function persistSession(
  tokens: AuthTokens,
  remember: boolean,
  apiUrl = storedApiUrl(),
  /** Runs in the same tick the session is written, so the token and the instance it belongs to change together. */
  commit?: () => void,
): Promise<void> {
  const bridge = vault();
  if (bridge && apiUrl && tokens.refresh_token) {
    const epoch = sessionEpoch;
    const stored = await bridge.store(apiUrl, tokens.refresh_token, remember, getActiveAccountId() ?? undefined).catch(() => false);
    if (epoch !== sessionEpoch) return; // signed out meanwhile (which also cleared the vault)
    if (stored) {
      writeSession(tokens, remember, null);
      commit?.();
      return;
    }
    log.warn("no OS keychain for the session, keeping it in web storage");
  }
  writeSession(tokens, remember, tokens.refresh_token);
  commit?.();
}

/**
 * A session for someone who is not the live account (a server joined with an account from elsewhere), kept the way
 * `snapshotSession` keeps one. On the desktop the refresh token goes to the keychain under `accountId`.
 */
export async function snapshotFromTokens(tokens: AuthTokens, remember: boolean, apiUrl: string, accountId: string): Promise<SessionSnapshot> {
  let refreshToken: string | null = tokens.refresh_token ?? null;
  const bridge = vault();
  if (bridge && refreshToken && (await bridge.store(apiUrl, refreshToken, remember, accountId).catch(() => false))) refreshToken = null;
  return {
    authToken: tokens.auth_token,
    session: {
      refreshToken,
      authExpiresAt: parseDate(tokens.auth_token_expire_time)?.toISOString() ?? null,
      refreshExpiresAt: parseDate(tokens.refresh_token_expire_time)?.toISOString() ?? null,
      remember,
    },
  };
}

/** A saved session with a new access token, or null if its server refused. Throws when the server did not answer. */
export async function renewSnapshot({ session }: SessionSnapshot, apiUrl: string, accountId: string): Promise<SessionSnapshot | null> {
  let tokens: AccessTokens & { refresh_token?: string };
  if (session.refreshToken === null) {
    const result = await vault()?.refresh(accountId);
    if (result?.outcome === "unreachable") throw new ApiError(0, "network.unreachable", "That server didn't answer.");
    if (result?.outcome !== "renewed") return null;
    tokens = result.tokens;
  } else {
    try {
      tokens = await api.post<AuthTokens>(`${apiUrl}/api/v1/auth/refresh`, { json: { refresh_token: session.refreshToken } });
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) return null;
      throw error;
    }
  }
  return {
    authToken: tokens.auth_token,
    session: {
      ...session,
      refreshToken: session.refreshToken === null ? null : (tokens.refresh_token ?? session.refreshToken),
      authExpiresAt: parseDate(tokens.auth_token_expire_time)?.toISOString() ?? null,
      refreshExpiresAt: parseDate(tokens.refresh_token_expire_time)?.toISOString() ?? session.refreshExpiresAt,
    },
  };
}

type AccessTokens = Pick<AuthTokens, "auth_token" | "auth_token_expire_time" | "refresh_token_expire_time">;

function writeSession(tokens: AccessTokens, remember: boolean, refreshToken: string | null): void {
  const authExpiry = parseDate(tokens.auth_token_expire_time);
  const refreshExpiry = parseDate(tokens.refresh_token_expire_time);
  writeAccessToken(tokens.auth_token, remember ? (refreshExpiry ?? authExpiry) : authExpiry, remember);

  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  const session: StoredSession = {
    refreshToken,
    authExpiresAt: authExpiry?.toISOString() ?? null,
    refreshExpiresAt: refreshExpiry?.toISOString() ?? null,
    remember,
  };
  (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
  log.debug(`session saved (${remember ? "remembered" : "this tab only"}${refreshToken === null ? ", refresh token in the OS keychain" : ""})`, {
    accessExpires: session.authExpiresAt,
    refreshExpires: session.refreshExpiresAt,
  });
}

/**
 * Bumped every time the session is cleared, so a token renewal that was already in flight
 * can tell it lost the race and must not write a fresh session back.
 */
let sessionEpoch = 0;

const clearedListeners = new Set<() => void>();

/** Run `listener` whenever the live session is cleared (sign-out, or a session the instance refused). */
export function onSessionCleared(listener: () => void): void {
  clearedListeners.add(listener);
}

export function clearAuthToken() {
  sessionEpoch += 1;
  clearedListeners.forEach((listener) => listener());
  clearAccessToken();
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  void vault()?.clear().catch(() => undefined);
  if (getAuthToken()) log.warn("the access token is still there after clearing it");
  else log.info("session cleared");
}

async function startSession(tokens: AuthTokens | null, remember: boolean, instance: InstanceConfig, username: string): Promise<AuthTokens> {
  if (!tokens?.auth_token) {
    log.error("the instance answered a sign-in without a token");
    throw new Error("The instance returned an unexpected response.");
  }
  // The new session is the active account from here on (an earlier one was saved before sign-in).
  setActiveAccountId(accountIdFor(username, instance));
  // The instance is only changed together with the session: a sign-in that fails must leave the
  // live session pointing at the instance its token belongs to.
  await persistSession(tokens, remember, getApiUrl(instance), () => setStoredInstance(instance));
  return tokens;
}

export async function login({ username, password, instance, remember }: Credentials): Promise<AuthTokens> {
  log.info(`signing in on ${instance.origin}`);
  const url = `${getApiUrl(instance)}/api/v1/users/signin`;
  let tokens: AuthTokens;
  try {
    // In the body, never the URL: query strings end up in access logs, proxies and history.
    tokens = await api.post<AuthTokens>(url, { json: { username, password } });
  } catch (error) {
    // An instance from before POST sign-in existed only knows the query form.
    if (!(error instanceof ApiError && error.status === 405)) throw error;
    log.warn("this instance only accepts sign-in in the URL; update it to keep passwords out of its logs");
    tokens = await api.get<AuthTokens>(url, { query: { username, password } });
  }
  log.info("signed in");
  return startSession(tokens, remember, instance, await nameOf(username, tokens, instance));
}

/** Accounts are kept under their name, so someone who signed in with an email address is asked for by it. */
async function nameOf(typed: string, tokens: AuthTokens, instance: InstanceConfig): Promise<string> {
  if (!typed.includes("@") || !tokens?.auth_token) return typed;
  const { user_data } = await api.post<{ user_data?: { username?: string } }>(`${getApiUrl(instance)}/api/v1/users/profile`, { json: { auth_token: tokens.auth_token } });
  return user_data?.username ?? typed;
}

/** What a sign-up came to. The codes are shown this once; a server from before they existed sends none. */
export type SignupOutcome = (
  /** In, with a session. */
  | { status: "joined" }
  /** A moderator has to approve the account first. */
  | { status: "pending"; message: string }
  /** The code sent to the address has to be entered before signing in. */
  | { status: "verify_email" }
) & { recoveryCodes: string[] };

export interface SignupDetails extends Credentials {
  inviteCode?: string;
  message?: string;
  /** Needed by servers that send email. */
  email?: string;
}

export async function signup({ username, password, instance, remember, inviteCode, message, email }: SignupDetails): Promise<SignupOutcome> {
  log.info(`signing up as ${username} on ${instance.origin}`);
  const answer = await api.post<Partial<AuthTokens> & { status?: string; message?: string; recovery_codes?: string[] }>(`${getApiUrl(instance)}/api/v1/users/signup`, {
    json: { username, password, invite_code: inviteCode?.trim() || undefined, message: message?.trim() || undefined, email: email?.trim() || undefined },
  });
  const recoveryCodes = answer?.recovery_codes ?? [];
  if (answer?.status === "pending") return { status: "pending", message: answer.message ?? "", recoveryCodes };
  if (answer?.status === "verify_email") return { status: "verify_email", recoveryCodes };
  await startSession(answer as AuthTokens, remember, instance, username);
  return { status: "joined", recoveryCodes };
}

/**
 * How a refresh went: `renewed`; `rejected` (no refresh token, or the instance refused it, so
 * the user has to sign in again); or `unreachable` (the instance didn't answer, so the session
 * may well still be good once it is back).
 */
export type RenewOutcome = "renewed" | "rejected" | "unreachable";

/** Exchange the stored refresh token for a new pair, saying why when that fails. */
export async function renewSession(): Promise<RenewOutcome> {
  const session = readSession();
  const instance = getStoredInstance();
  if (!session || !instance) {
    log.debug("no session to renew");
    return "rejected";
  }
  log.debug("renewing the session");
  const epoch = sessionEpoch;

  if (session.refreshToken === null) return renewThroughVault(session, epoch);

  try {
    const data = await api.post<AuthTokens>(`${getApiUrl(instance)}/api/v1/auth/refresh`, {
      json: { refresh_token: session.refreshToken },
    });
    if (epoch !== sessionEpoch) {
      log.info("dropping a session renewal that finished after sign-out");
      return "rejected";
    }
    if (!data?.auth_token) {
      log.warn("session renewal answered without a token");
      return "rejected";
    }
    await persistSession({ ...data, refresh_token: data.refresh_token ?? session.refreshToken }, session.remember, getApiUrl(instance));
    log.info("session renewed");
    return "renewed";
  } catch (error) {
    const unanswered = error instanceof ApiError && (error.status === 0 || error.status >= 500);
    log.warn(`session renewal ${unanswered ? "got no answer from the instance" : "was refused"}`, error);
    return unanswered ? "unreachable" : "rejected";
  }
}

/** Renewal for a desktop session: the main process holds the refresh token and does the call. */
async function renewThroughVault(session: StoredSession, epoch: number): Promise<RenewOutcome> {
  const bridge = vault();
  if (!bridge) return "rejected";
  const result = await bridge.refresh().catch(() => ({ outcome: "unreachable" as const }));
  if (epoch !== sessionEpoch) {
    log.info("dropping a session renewal that finished after sign-out");
    return "rejected";
  }
  if (result.outcome !== "renewed") {
    log.warn(`session renewal ${result.outcome === "unreachable" ? "got no answer from the instance" : "was refused"}`);
    return result.outcome;
  }
  writeSession(result.tokens, session.remember, null);
  log.info("session renewed");
  return "renewed";
}

/** Exchange the stored refresh token for a new pair. Returns false when it can't be refreshed. */
export async function refreshSession(): Promise<boolean> {
  return (await renewSession()) === "renewed";
}

/**
 * Drops the local session first, so signing out never waits on (or depends on) the instance,
 * then revokes the refresh token there as a best effort.
 */
export async function logout(): Promise<void> {
  log.info("signing out");
  const session = readSession();
  const instance = getStoredInstance();
  // A desktop session is revoked by the main process, which holds its refresh token. Queued first,
  // so it reads the token before clearAuthToken() below asks the main process to forget it.
  if (session?.refreshToken === null) void vault()?.revoke().catch(() => undefined);
  clearAuthToken();
  if (session?.refreshToken && instance) {
    try {
      await api.post(`${getApiUrl(instance)}/api/v1/auth/revoke`, { json: { refresh_token: session.refreshToken } });
    } catch (error) {
      // The local session is cleared regardless.
      log.warn("couldn't revoke the refresh token on the instance", error);
    }
  }
}
