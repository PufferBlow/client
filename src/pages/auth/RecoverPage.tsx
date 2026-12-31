import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { AtSign, KeyRound } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { AuthField, FoundBadge, Notice, PasswordField } from "../../components/auth/AuthFields";
import { RecoveryCodesStep } from "../../components/auth/RecoveryCodes";
import { useHandleInstance } from "../../features/instance/useHandleInstance";
import { emailResetCode, recoverAccount } from "../../services/recovery";
import { ApiError } from "../../services/api";
import { classifyAuthError, PASSWORD_MAX, PASSWORD_MIN } from "../../utils/authErrors";
import { resolveHandle } from "../../utils/authForm";
import { buildSiblingAuthLink } from "../../utils/authRedirect";

interface FormErrors {
  handle?: string;
  code?: string;
  password?: string;
  confirm?: string;
  form?: string;
}

/** A forgotten password: a saved recovery code, one from the server's owner or one sent by email sets a new one. */
export function RecoverPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toLogin = buildSiblingAuthLink("/login", params.get("redirect"), params.has("add"));

  const [handle, setHandle] = useState((useLocation().state as { handle?: string } | null)?.handle ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState<"email" | "recover" | null>(null);
  const [mailed, setMailed] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const { preview, probe } = useHandleInstance(handle);

  const done = () => navigate(toLogin, { replace: true, state: { recovered: handle.trim() } });

  const fail = (cause: unknown) => {
    const info = classifyAuthError(cause, "That didn't work. Try again.");
    if (cause instanceof ApiError && cause.status === 404) setErrors({ form: "This server is too old to recover an account. Ask its owner." });
    else if (info.kind === "credentials") setErrors({ code: info.message });
    else if (info.field === "password") setErrors({ password: info.message });
    else setErrors(info.field === "instance" ? { handle: info.message } : { form: info.message });
  };

  const sendCode = async () => {
    const target = resolveHandle(handle);
    if (!target.ok) {
      setErrors({ handle: target.error });
      return;
    }
    setErrors({});
    setBusy("email");
    try {
      await emailResetCode(target.instance, target.username);
      setMailed(true);
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const target = resolveHandle(handle);
    const found: FormErrors = {};
    if (!target.ok) found.handle = target.error;
    if (!code.trim()) found.code = "Enter a recovery code.";
    if (password.length < PASSWORD_MIN) found.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX) found.password = `Use at most ${PASSWORD_MAX} characters.`;
    if (confirm !== password) found.confirm = "Passwords don't match.";
    setErrors(found);
    if (!target.ok || Object.keys(found).length > 0) return;

    setBusy("recover");
    try {
      const codes = await recoverAccount(target.instance, { username: target.username, code, password });
      if (codes.length > 0) setNewCodes(codes);
      else done();
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(null);
    }
  };

  if (newCodes) return <RecoveryCodesStep codes={newCodes} account={handle.trim()} onDone={done} />;

  return (
    <div className="flex w-full flex-col gap-[18px]">
      <div>
        <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">Set a new password</h1>
        <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
          Use one of the recovery codes you saved when you signed up. If you don&apos;t have one, ask the server&apos;s owner for a reset code.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-[18px]" noValidate>
        {errors.form && <Notice>{errors.form}</Notice>}
        <AuthField
          label="Handle"
          icon={<AtSign size={16} aria-hidden="true" />}
          value={handle}
          onChange={(e) => {
            setHandle(e.target.value);
            setMailed(false);
          }}
          placeholder="name@chat.example.com"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={!handle}
          error={errors.handle}
          trailing={probe === "idle" ? undefined : <FoundBadge state={probe} />}
        />
        <AuthField
          label="Code"
          icon={<KeyRound size={16} aria-hidden="true" />}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="ABCD-EFGH-JKMN-PQRS"
          autoCapitalize="characters"
          autoComplete="one-time-code"
          spellCheck={false}
          autoFocus={!!handle}
          error={errors.code}
          hint={mailed ? "If the account has a verified address, a code is on its way there. It works for an hour." : undefined}
          labelAside={
            preview?.sends_email && (
              <Button variant="link" type="button" className="h-auto p-0 text-sm font-semibold text-text-secondary" loading={busy === "email"} disabled={busy !== null || mailed} onClick={() => void sendCode()}>
                {mailed ? "Sent" : "Email me one"}
              </Button>
            )
          }
        />
        <PasswordField label="New password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={`At least ${PASSWORD_MIN} characters`} autoComplete="new-password" error={errors.password} />
        <PasswordField label="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter your password" autoComplete="new-password" error={errors.confirm} />
        <Button type="submit" size="lg" fullWidth loading={busy === "recover"} disabled={busy === "email"} className="mt-1">
          Set password
        </Button>
      </form>

      <Link to={toLogin} className="self-center text-sm font-semibold text-text-secondary hover:underline">
        Back to sign in
      </Link>
    </div>
  );
}
