import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Mail } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { AuthField, PasswordField } from "../../components/auth/AuthFields";
import { FeedbackLine, SettingsCard } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import type { UserProfile } from "../../features/users/types";
import { requireInstance } from "../../services/instance";
import { emailState, sendEmailCode, verifyEmail } from "../../services/recovery";
import { EMAIL_PATTERN } from "../../utils/authErrors";
import { useHasPasswordHere } from "./useHasPasswordHere";

const QUERY_KEY = ["account-email"] as const;

/** Your email address: nobody else sees it. A new one counts once the code sent there is entered. */
export function EmailCard({ profile }: { profile: UserProfile }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: QUERY_KEY, queryFn: emailState, enabled: useHasPasswordHere(), retry: false });
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ address?: string; password?: string; code?: string }>({});
  const sending = useSave("Code sent. Look in your email.", "Couldn't send the code. Try again.");
  const verifying = useSave("Your email address is verified.", "Couldn't verify the address. Try again.");

  // A server that sends no email has no use for an address, and one from before email answers 404.
  if (!data?.available) return null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!EMAIL_PATTERN.test(address.trim())) found.address = "Enter an email address, like you@example.com.";
    else if (address.trim().toLowerCase() === data.email?.toLowerCase()) found.address = "That is already your address.";
    if (!password) found.password = "Enter your password to confirm.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (!(await sending.run(() => sendEmailCode(requireInstance(), { username: profile.username, password, email: address })))) return;
    setAddress("");
    setPassword("");
    setCode("");
    await refresh();
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setErrors({ code: "Enter the code from the email." });
      return;
    }
    setErrors({});
    if (!(await verifying.run(() => verifyEmail(requireInstance(), { username: profile.username, code })))) return;
    setCode("");
    await refresh();
  };

  return (
    <SettingsCard title="Email address" description="Only you can see it. You can sign in with it, and use it to set a new password if you forget yours.">
      <p className="m-0 break-all text-sm text-text-body">{data.email ?? "You have no verified address."}</p>

      {data.pending && (
        <form onSubmit={verify} className="flex flex-col gap-4 rounded-lg bg-background p-4" noValidate>
          <p className="m-0 text-sm text-text-tertiary">
            Enter the code sent to <span className="break-all text-text">{data.pending}</span>. It works for 24 hours.
          </p>
          <AuthField
            onCard
            label="Code"
            icon={<KeyRound size={16} aria-hidden="true" />}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="one-time-code"
            spellCheck={false}
            error={errors.code}
          />
          <div className="flex items-center gap-4">
            <Button type="submit" loading={verifying.loading}>
              Verify
            </Button>
            {verifying.feedback?.kind === "error" && <FeedbackLine feedback={verifying.feedback} />}
          </div>
        </form>
      )}

      <form onSubmit={send} className="flex flex-col gap-4" noValidate>
        <AuthField
          onCard
          label={data.pending ? "Send a code to this address instead" : data.email ? "New address" : "Address"}
          type="email"
          icon={<Mail size={16} aria-hidden="true" />}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          error={errors.address}
        />
        {address && <PasswordField onCard label="Confirm with your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" error={errors.password} />}
        <div className="flex items-center gap-4">
          <Button type="submit" variant={data.pending ? "secondary" : "primary"} loading={sending.loading} disabled={!address.trim()}>
            Send code
          </Button>
          <FeedbackLine feedback={verifying.feedback?.kind === "success" ? verifying.feedback : sending.feedback} />
        </div>
      </form>
    </SettingsCard>
  );
}
