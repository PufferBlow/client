/** Notifications about your own account rather than a message, with what each says after the name of whoever did it. */
export const ACCOUNT_NOTICES: Readonly<Record<string, { says: (actor: string) => string; more: string }>> = {
  password_reset_issued: { says: (actor) => `${actor} made a password reset code for you`, more: "With it, your password can be changed. If you didn't ask for one, ask them why." },
  password_reset_used: { says: () => "Your password was changed with a reset code", more: "If that wasn't you, tell the server's owner." },
};
