import { useState, type FormEvent } from "react";
import { useHandleInstance } from "../../features/instance/useHandleInstance";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../services/api";
import { AtSign } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { AuthField, FoundBadge, Notice, PasswordField, Switch } from "../../components/auth/AuthFields";
import { signup } from "../../services/auth";
import { Clock, KeyRound, MessageSquare } from "lucide-react";
import {
  classifyAuthError,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_PATTERN,
  USERNAME_RULE,
} from "../../utils/authErrors";
import { resolveHandle } from "../../utils/authForm";
import { buildSiblingAuthLink, resolvePostAuthRedirect } from "../../utils/authRedirect";

interface FormErrors {
  code?: string;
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
  const [waiting, setWaiting] = useState<string | null>(null);
  // What the server asks of a newcomer, once it has answered about itself.
  const joinMode = preview?.join_mode ?? "open";
  // An open server has one step. Others ask how you get in on a second one, so neither outgrows the window.
  const [step, setStep] = useState<"account" | "entry">("account");
  const byRequest = joinMode === "request";

  const changeHandle = (next: string) => {
    // A code and a note belong to the server they were written for.
    if (next.split("@")[1] !== handle.split("@")[1]) {
      setCode("");
      setNote("");
    }
    setHandle(next);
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
    if (step === "account" && joinMode !== "open") {
      setErrors({});
      setStep("entry");
      return;
    }
    if (step === "entry" && !byRequest && !code.trim()) {
      setErrors({ code: "Enter your invitation code." });
      return;
    }

    setErrors({});
    setLoading(true);
    try {
      const outcome = await signup({ username: target.username, password, instance: target.instance, remember, inviteCode: code, message: note });
      if ("status" in outcome) {
        setWaiting(outcome.message);
        return;
      }
      // Adding an account swaps who is signed in, so start clean rather than carry the old one's data.
      if (adding) window.location.assign(resolvePostAuthRedirect(redirect));
      else navigate(resolvePostAuthRedirect(redirect), { replace: true });
    } catch (err) {
      const info = classifyAuthError(err, "Sign up failed. Please try again.");
      if (err instanceof ApiError && (err.code === "join.invite_required" || err.code === "join.invite_invalid")) {
        // Also how an invite-only server that hadn't answered about itself yet gets its code.
        setStep("entry");
        setErrors({ code: info.message });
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

  if (waiting) {
    return (
      <div className="flex w-full flex-col gap-4">
        <Clock size={28} className="text-primary" aria-hidden="true" />
        <h1 className="font-display text-2xl font-normal leading-[1.1]">Request sent</h1>
        <p role="status" className="m-0 text-sm leading-relaxed text-text-tertiary">
          {waiting} Come back and sign in once you have been approved.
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
          <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">{preview ? `Join ${preview.server_name}` : "Join with an invitation"}</h1>
          <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
            {byRequest
              ? "A moderator approves new people. With an invitation code you get in right away."
              : "This server is invite-only. Enter the code you were given."}
          </p>
        </div>

        {/* Its own form, so the browser doesn't take the code for part of the login it saves. */}
        <form key="entry" onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>
          {errors.form && <Notice>{errors.form}</Notice>}

          <AuthField
            icon={<KeyRound size={16} aria-hidden="true" />}
            label={byRequest ? "Invitation code (optional)" : "Invitation code"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ABCD-EFGH-JKMN"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            error={errors.code}
          />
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
          {loading ? "Creating account" : joinMode === "open" ? "Create account" : "Continue"}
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
