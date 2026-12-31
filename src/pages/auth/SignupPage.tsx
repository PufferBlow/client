import { useState, type FormEvent } from "react";
import { useHandleInstance } from "../../features/instance/useHandleInstance";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../services/api";
import { Button } from "@pufferblow/spines";
import { AuthField, FoundBadge, Notice, PasswordField, Switch } from "../../components/auth/AuthFields";
import { RecoveryCodesStep } from "../../components/auth/RecoveryCodes";
import { VerifyEmailStep } from "../../components/auth/VerifyEmailStep";
import { login, signup, type SignupOutcome } from "../../services/auth";
import type { InstanceConfig } from "../../services/types";
import { AtSign, Clock, KeyRound, Mail, MessageSquare } from "lucide-react";
import {
  classifyAuthError,
  EMAIL_PATTERN,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_PATTERN,
  USERNAME_RULE,
} from "../../utils/authErrors";
import { resolveHandle } from "../../utils/authForm";
import { buildSiblingAuthLink, resolvePostAuthRedirect } from "../../utils/authRedirect";

/** An account that was just made, while its owner goes through what is left: keeping the codes, proving the address. */
interface Made {
  outcome: SignupOutcome;
  username: string;
  instance: InstanceConfig;
  step: "codes" | "verify" | "waiting";
}

interface FormErrors {
  code?: string;
  email?: string;
  handle?: string;
  password?: string;
  confirm?: string;
  form?: string;
}

export function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get("redirect");
  const adding = params.has("add");

  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");
  const { preview, probe } = useHandleInstance(handle);
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [made, setMade] = useState<Made | null>(null);
  // What the server asks of a newcomer, once it has answered about itself.
  const joinMode = preview?.join_mode ?? "open";
  // A server that sends email wants an address. One that hadn't answered about itself yet says so on sign-up.
  const [emailAsked, setEmailAsked] = useState(false);
  const needsEmail = emailAsked || preview?.sends_email === true;
  const hasEntryStep = joinMode !== "open" || needsEmail;
  // A server that only wants a name and password has one step. What others ask is on a second one, so neither outgrows the window.
  const [step, setStep] = useState<"account" | "entry">("account");
  const byRequest = joinMode === "request";
  // Also how an invite-only server that hadn't answered about itself yet gets its code.
  const [codeAsked, setCodeAsked] = useState(false);
  const needsCode = joinMode === "invite" || (codeAsked && !byRequest);

  const changeHandle = (next: string) => {
    // A code and a note belong to the server they were written for.
    if (next.split("@")[1] !== handle.split("@")[1]) {
      setCode("");
      setNote("");
      setEmailAsked(false);
    }
    setHandle(next);
  };

  const enter = () => {
    // Adding an account swaps who is signed in, so start clean rather than carry the old one's data.
    if (adding) window.location.assign(resolvePostAuthRedirect(redirect));
    else navigate(resolvePostAuthRedirect(redirect), { replace: true });
  };

  /** What comes after signing up, or after the codes were kept. */
  const goOn = (account: Made) => {
    if (account.outcome.status === "joined") enter();
    // Waiting for a moderator doesn't stop anyone from proving the address meanwhile.
    else setMade({ ...account, step: account.outcome.status === "verify_email" || (needsEmail && account.step !== "verify") ? "verify" : "waiting" });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const target = resolveHandle(handle);
    const next: FormErrors = {};
    if (!target.ok) next.handle = target.error;
    else if (!USERNAME_PATTERN.test(target.username)) next.handle = USERNAME_RULE;

    if (password.length < PASSWORD_MIN) next.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX) next.password = `Use at most ${PASSWORD_MAX} characters.`;

    if (confirm !== password) next.confirm = "Passwords don't match.";
    if (!target.ok || Object.keys(next).length > 0) {
      setErrors(next);
      setStep("account");
      return;
    }
    if (step === "account" && hasEntryStep) {
      setErrors({});
      setStep("entry");
      return;
    }
    if (step === "entry") {
      const missing: FormErrors = {};
      if (needsEmail && !EMAIL_PATTERN.test(email.trim())) missing.email = "Enter an email address, like you@example.com.";
      if (needsCode && !code.trim()) missing.code = "Enter your invitation code.";
      if (Object.keys(missing).length > 0) {
        setErrors(missing);
        return;
      }
    }

    setErrors({});
    setLoading(true);
    try {
      const outcome = await signup({ username: target.username, password, instance: target.instance, remember, inviteCode: code, message: note, email: needsEmail ? email : undefined });
      const account: Made = { outcome, username: target.username, instance: target.instance, step: "codes" };
      if (outcome.recoveryCodes.length > 0) setMade(account);
      else goOn(account);
    } catch (err) {
      const info = classifyAuthError(err, "Sign up failed. Please try again.");
      if (err instanceof ApiError && (err.code === "join.invite_required" || err.code === "join.invite_invalid")) {
        setCodeAsked(true);
        setStep("entry");
        setErrors({ code: info.message });
      } else if (info.field === "email") {
        setEmailAsked(true);
        setStep("entry");
        // The first time it is news that there is such a field, not a mistake in it.
        setErrors(needsEmail ? { email: info.message } : {});
      } else if (info.field === "username" || info.field === "instance") {
        setStep("account");
        setErrors({ handle: info.message });
      } else if (info.field === "password") {
        setStep("account");
        setErrors({ password: info.message });
      } else setErrors({ form: info.message });
    } finally {
      setLoading(false);
    }
  };

  if (made?.step === "codes") return <RecoveryCodesStep codes={made.outcome.recoveryCodes} account={`${made.username}@${made.instance.raw}`} onDone={() => goOn(made)} />;

  if (made?.step === "verify") {
    return (
      <VerifyEmailStep
        instance={made.instance}
        username={made.username}
        password={password}
        email={email.trim()}
        onVerified={async () => {
          if (made.outcome.status === "pending") return goOn(made);
          await login({ username: made.username, password, instance: made.instance, remember });
          enter();
        }}
        // The account exists and signing in asks for the code again, so leaving here loses nothing.
        onBack={() => (made.outcome.status === "pending" ? goOn(made) : navigate(buildSiblingAuthLink("/login", redirect, adding)))}
      />
    );
  }

  if (made?.step === "waiting") {
    return (
      <div className="flex w-full flex-col gap-4">
        <Clock size={28} className="text-primary" aria-hidden="true" />
        <h1 className="font-display text-2xl font-normal leading-[1.1]">Request sent</h1>
        <p role="status" className="m-0 text-sm leading-relaxed text-text-tertiary">
          {made.outcome.status === "pending" && made.outcome.message} Come back and sign in once you have been approved.
        </p>
        <Link to={buildSiblingAuthLink("/login", redirect, adding)} className="font-semibold text-primary hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  if (step === "entry") {
    return (
      <div className="flex w-full flex-col gap-[18px]">
        <div>
          <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">{preview ? `Join ${preview.server_name}` : "Almost there"}</h1>
          <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
            {byRequest
              ? "A moderator approves new people. With an invitation code you get in right away."
              : needsCode
                ? "This server is invite-only. Enter the code you were given."
                : "This server asks for an email address. You can sign in with it, and use it if you forget your password."}
          </p>
        </div>

        {/* Its own form, so the browser doesn't take the code for part of the login it saves. */}
        <form key="entry" onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>
          {errors.form && <Notice>{errors.form}</Notice>}

          {needsEmail && (
            <AuthField
              icon={<Mail size={16} aria-hidden="true" />}
              label="Email address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoFocus
              error={errors.email}
              hint="Only you can see it. A code is sent there."
            />
          )}
          {(needsCode || byRequest) && (
            <AuthField
              icon={<KeyRound size={16} aria-hidden="true" />}
              label={byRequest ? "Invitation code (optional)" : "Invitation code"}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD-EFGH-JKMN"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              autoFocus={!needsEmail}
              error={errors.code}
            />
          )}
          {byRequest && !code.trim() && (
            <AuthField
              icon={<MessageSquare size={16} aria-hidden="true" />}
              label="Note for the moderators (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Who you are, who sent you"
            />
          )}

          <Button type="submit" size="lg" fullWidth loading={loading} className="mt-1">
            {byRequest && !code.trim() ? (loading ? "Sending request" : "Request to join") : loading ? "Creating account" : "Create account"}
          </Button>
        </form>

        <Button
          variant="link"
          type="button"
          disabled={loading}
          className="self-center text-sm font-semibold text-text-secondary"
          onClick={() => {
            setErrors({});
            setStep("account");
          }}
        >
          Back
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-[18px]">
      <div>
        <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">
          Create your account
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>
        {errors.form && <Notice>{errors.form}</Notice>}

        <AuthField
          label="Handle"
          icon={<AtSign size={16} aria-hidden="true" />}
          value={handle}
          onChange={(e) => changeHandle(e.target.value)}
          placeholder="name@chat.example.com"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          error={errors.handle}
          hint={preview ? `You're joining ${preview.server_name}.` : "Your name, then the instance you're joining."}
          trailing={probe === "idle" ? undefined : <FoundBadge state={probe} />}
        />

        <PasswordField
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={`At least ${PASSWORD_MIN} characters`}
          autoComplete="new-password"
          error={errors.password}
        />

        <PasswordField
          label="Confirm password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Re-enter your password"
          autoComplete="new-password"
          error={errors.confirm}
        />

        <Switch checked={remember} onChange={setRemember}>
          Stay signed in on this device
        </Switch>

        <Button type="submit" size="lg" fullWidth loading={loading} className="mt-1">
          {loading ? "Creating account" : hasEntryStep ? "Continue" : "Create account"}
        </Button>
      </form>

      <p className="m-0 mt-2 text-center text-sm text-text-tertiary">
        Already have an account?{" "}
        <Link to={buildSiblingAuthLink("/login", redirect, adding)} className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
