import { useState, type FormEvent } from "react";
import { useHandleInstance } from "../../features/instance/useHandleInstance";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { AtSign } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { AuthField, FoundBadge, Notice, PasswordField, Switch } from "../../components/auth/AuthFields";
import { VerifyEmailStep } from "../../components/auth/VerifyEmailStep";
import { login } from "../../services/auth";
import type { InstanceConfig } from "../../services/types";
import { classifyAuthError } from "../../utils/authErrors";
import { resolveHandle } from "../../utils/authForm";
import { lastAppLocation } from "../../features/navigation/lastAppLocation";
import { buildSiblingAuthLink, resolvePostAuthRedirect } from "../../utils/authRedirect";

interface FormErrors {
  handle?: string;
  password?: string;
  form?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get("redirect");
  const adding = params.has("add");

  // Left by the recovery screen: whose password was just changed.
  const recovered = (useLocation().state as { recovered?: string } | null)?.recovered;
  const [handle, setHandle] = useState(recovered ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [unverified, setUnverified] = useState<{ username: string; instance: InstanceConfig } | null>(null);

  const { preview, probe } = useHandleInstance(handle);

  const signIn = async (username: string, instance: InstanceConfig) => {
    await login({ username, password, instance, remember });
    // Adding an account swaps who is signed in, so start clean rather than carry the old one's data.
    if (adding) window.location.assign(resolvePostAuthRedirect(redirect));
    else navigate(resolvePostAuthRedirect(redirect), { replace: true });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const target = resolveHandle(handle);
    const next: FormErrors = {};
    if (!target.ok) next.handle = target.error;
    if (!password) next.password = "Enter your password.";
    if (!target.ok || next.password) {
      setErrors(next);
      return;
    }

    setErrors({});
    setLoading(true);
    try {
      await signIn(target.username, target.instance);
    } catch (err) {
      const info = classifyAuthError(err, "Sign in failed. Please try again.");
      if (info.kind === "email_unverified") {
        setUnverified({ username: target.username, instance: target.instance });
        return;
      }
      setErrors(info.field === "instance" ? { handle: info.message } : { form: info.message });
    } finally {
      setLoading(false);
    }
  };

  if (unverified) {
    return (
      <VerifyEmailStep
        instance={unverified.instance}
        username={unverified.username}
        password={password}
        onVerified={() => signIn(unverified.username, unverified.instance)}
        onBack={() => setUnverified(null)}
      />
    );
  }

  return (
    <div className="flex w-full flex-col gap-[18px]">
      <div>
        <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">
          {adding ? "Join another instance" : "Sign in"}
        </h1>
        {adding && (
          <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
            Enter your handle on the other instance. You stay signed in here, and can switch between accounts from the user card.
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>
        {recovered && !errors.form && (
          <p role="status" className="m-0 text-sm text-text-body">
            Your password was changed. Sign in with the new one.
          </p>
        )}
        {errors.form && <Notice>{errors.form}</Notice>}

        <AuthField
          label="Handle"
          icon={<AtSign size={16} aria-hidden="true" />}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          placeholder="name@chat.example.com"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={!recovered}
          error={errors.handle}
          hint={preview ? (preview.sends_email ? `On ${preview.server_name}. Your email address works in place of your name.` : `On ${preview.server_name}.`) : "Your name, then the instance you're on."}
          trailing={probe === "idle" ? undefined : <FoundBadge state={probe} />}
        />

        <PasswordField
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          autoComplete="current-password"
          autoFocus={!!recovered}
          labelAside={
            <Link to={buildSiblingAuthLink("/recover", redirect, adding)} state={{ handle }} className="text-sm font-semibold text-text-secondary hover:underline">
              Forgot it?
            </Link>
          }
          error={errors.password}
        />

        <Switch checked={remember} onChange={setRemember}>
          Stay signed in on this device
        </Switch>

        <Button type="submit" size="lg" fullWidth loading={loading} className="mt-1">
          {loading ? (adding ? "Adding" : "Signing in") : adding ? "Add instance" : "Sign in"}
        </Button>
      </form>

      <p className="m-0 mt-2 text-center text-sm text-text-tertiary">
        {adding && (
          <>
            <Link to={lastAppLocation()} className="font-semibold text-text-secondary hover:underline">
              Cancel
            </Link>
            {" · "}
          </>
        )}
        New here?{" "}
        <Link to={buildSiblingAuthLink("/signup", redirect, adding)} className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
