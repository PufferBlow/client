import { api } from "./api";
import { authed } from "./authed";
import { getApiUrl } from "./instance";
import type { InstanceConfig } from "./types";

/**
 * Getting back into an account whose password is lost, and the email address that helps with it. Most of this happens
 * signed out, so those calls name the instance and take a username (or a verified address) instead of a session.
 */

const USERS = "/api/v1/users";
const at = (instance: InstanceConfig, path: string) => `${getApiUrl(instance)}${USERS}${path}`;

/**
 * Set a new password with a saved recovery code, one from the server's owner, or one sent by email. After the owner's
 * code the account gets a new set of recovery codes, which are returned; otherwise the list is empty.
 */
export async function recoverAccount(instance: InstanceConfig, input: { username: string; code: string; password: string }): Promise<string[]> {
  const answer = await api.post<{ recovery_codes?: string[] }>(at(instance, "/recover"), {
    json: { username: input.username, recovery_code: input.code.trim(), new_password: input.password },
  });
  return answer?.recovery_codes ?? [];
}

/** Ask for a code by email. The server says the same whether or not there is such an account. */
export async function emailResetCode(instance: InstanceConfig, username: string): Promise<void> {
  await api.post(at(instance, "/recover/email"), { json: { username } });
}

/** Send the code that proves an address: to `email`, which becomes the one waiting, or again to the one that is. */
export async function sendEmailCode(instance: InstanceConfig, input: { username: string; password: string; email?: string }): Promise<void> {
  await api.post(at(instance, "/email"), { json: { username: input.username, password: input.password, email: input.email?.trim() } });
}

export async function verifyEmail(instance: InstanceConfig, input: { username: string; code: string }): Promise<void> {
  await api.post(at(instance, "/email/verify"), { json: { username: input.username, verification_code: input.code.trim() } });
}

export interface RecoveryCodesLeft {
  left: number;
  madeAt: string | null;
}

export async function recoveryCodesLeft(): Promise<RecoveryCodesLeft> {
  const answer = await authed.query<{ recovery_codes_left: number; created_at: string | null }>("GET", `${USERS}/recovery-codes`);
  return { left: answer.recovery_codes_left, madeAt: answer.created_at };
}

/** A new set of codes. The ones before stop working. */
export async function newRecoveryCodes(password: string): Promise<string[]> {
  return (await authed.body<{ recovery_codes: string[] }>("POST", `${USERS}/recovery-codes`, { password })).recovery_codes;
}

export interface EmailState {
  email: string | null;
  pending: string | null;
  /** Whether the server sends email at all. */
  available: boolean;
}

export async function emailState(): Promise<EmailState> {
  const answer = await authed.query<{ email: string | null; pending_email: string | null; available: boolean }>("GET", `${USERS}/email`);
  return { email: answer.email, pending: answer.pending_email, available: answer.available };
}

/** The server's owner makes a code with which someone can set a new password: good once, for a day. */
export async function makeResetCode(userId: string): Promise<{ code: string; expiresAt: string }> {
  const answer = await authed.body<{ reset_code: string; expires_at: string }>("POST", `${USERS}/${encodeURIComponent(userId)}/reset-code`);
  return { code: answer.reset_code, expiresAt: answer.expires_at };
}
