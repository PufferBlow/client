import { useState, type FormEvent } from "react";
import { KeyRound, Mail } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { sendEmailCode, verifyEmail } from "../../services/recovery";
import type { InstanceConfig } from "../../services/types";
import { classifyAuthError, EMAIL_PATTERN } from "../../utils/authErrors";
import { AuthField, Notice } from "./AuthFields";

interface VerifyEmailStepProps {
  instance: InstanceConfig;
  username: string;
  password: string;
  /** Where the code went, when it is known (signing in does not say). */
  email?: string;
  /** The address is verified. May sign in, and so may fail, which is shown here. */
  onVerified: () => Promise<void> | void;
  onBack: () => void;
}

/** Enter the code sent to an email address, ask for another, or give a different address. */
export function VerifyEmailStep({ instance, username, password, email, onVerified, onBack }: VerifyEmailStepProps) {
  const [sentTo, setSentTo] = useState(email);
  const [code, setCode] = useState("");
  const [changing, setChanging] = useState(false);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: "code" | "email"; message: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const attempt = async (action: () => Promise<void>, field?: "code" | "email") => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await action();
    } catch (cause) {
      const info = classifyAuthError(cause, "That didn't work. Try again.");
      const refused = info.field === "email" || info.kind === "credentials";
      setError({ field: refused ? field : undefined, message: field === "code" && info.kind === "credentials" ? "That code isn't right, or it has run out." : info.message });
    } finally {
      setBusy(false);
    }
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError({ field: "code", message: "Enter the code from the email." });
      return;
    }
    void attempt(async () => {
      await verifyEmail(instance, { username, code });
      await onVerified();
    }, "code");
  };

  const submitAddress = (e: FormEvent) => {
    e.preventDefault();
    const next = address.trim();
    if (!EMAIL_PATTERN.test(next)) {
      setError({ field: "email", message: "Enter an email address, like you@example.com." });
      return;
    }
    void attempt(async () => {
      await sendEmailCode(instance, { username, password, email: next });
      setSentTo(next);
      setChanging(false);
      setCode("");
    }, "email");
  };

  const resend = () =>
    void attempt(async () => {
      await sendEmailCode(instance, { username, password });
      setNote("If a minute has passed since the last one, a new code is on its way.");
    });

  return (
    <div className="flex w-full flex-col gap-[18px]">
      <div>
        <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">{changing ? "Change the address" : "Check your email"}</h1>
        <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
          {changing ? "The code goes to the new address, and the one before stops working." : sentTo ? <>We sent a code to <span className="break-all text-text">{sentTo}</span>.</> : "Enter the code this server sent to your email address."}
        </p>
      </div>

      {changing ? (
        <form key="address" onSubmit={submitAddress} className="flex flex-col gap-[18px]" noValidate>
          {error && !error.field && <Notice>{error.message}</Notice>}
          <AuthField
            icon={<Mail size={16} aria-hidden="true" />}
            label="Email address"
            type="email"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            autoFocus
            error={error?.field === "email" ? error.message : undefined}
          />
          <Button type="submit" size="lg" fullWidth loading={busy}>
            Send code
          </Button>
        </form>
      ) : (
        <form key="code" onSubmit={submitCode} className="flex flex-col gap-[18px]" noValidate>
          {error && !error.field && <Notice>{error.message}</Notice>}
          <AuthField
            icon={<KeyRound size={16} aria-hidden="true" />}
            label="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ABCD-EFGH-JKMN-PQRS"
            autoCapitalize="characters"
            autoComplete="one-time-code"
            spellCheck={false}
            autoFocus
            error={error?.field === "code" ? error.message : undefined}
          />
          <Button type="submit" size="lg" fullWidth loading={busy}>
            Verify
          </Button>
          {note && (
            <p role="status" className="m-0 text-sm text-text-tertiary">
              {note}
            </p>
          )}
        </form>
      )}

      <div className="flex justify-center gap-5">
        {changing ? (
          <LinkButton
            disabled={busy}
            onClick={() => {
              setError(null);
              setChanging(false);
            }}
          >
            Back to the code
          </LinkButton>
        ) : (
          <>
            <LinkButton disabled={busy} onClick={onBack}>
              Back
            </LinkButton>
            <LinkButton disabled={busy} onClick={resend}>
              Send another code
            </LinkButton>
            <LinkButton
              disabled={busy}
              onClick={() => {
                setError(null);
                setNote(null);
                setChanging(true);
              }}
            >
              Change address
            </LinkButton>
          </>
        )}
      </div>
    </div>
  );
}

function LinkButton({ children, ...props }: { children: string; disabled: boolean; onClick: () => void }) {
  return (
    <Button variant="link" type="button" className="text-sm font-semibold text-text-secondary" {...props}>
      {children}
    </Button>
  );
}
