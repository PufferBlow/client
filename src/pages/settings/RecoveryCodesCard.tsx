import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Modal } from "@pufferblow/spines";
import { PasswordField } from "../../components/auth/AuthFields";
import { RecoveryCodes } from "../../components/auth/RecoveryCodes";
import { SettingsCard } from "../../components/settings/SettingsParts";
import { useMyProfile } from "../../features/users/hooks";
import { newRecoveryCodes, recoveryCodesLeft } from "../../services/recovery";
import { classifyAuthError } from "../../utils/authErrors";
import { useHasPasswordHere } from "./useHasPasswordHere";

const QUERY_KEY = ["recovery-codes"] as const;

/** How many recovery codes are left, and a new set. The codes themselves are only ever shown when they are made. */
export function RecoveryCodesCard() {
  const queryClient = useQueryClient();
  const { data: me } = useMyProfile();
  // Older servers have no recovery codes; they answer 404 and the card stays away.
  const { data } = useQuery({ queryKey: QUERY_KEY, queryFn: recoveryCodesLeft, enabled: useHasPasswordHere(), retry: false });
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  if (!data) return null;

  const close = () => {
    setOpen(false);
    setPassword("");
    setError(undefined);
    setCodes(null);
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Enter your password to confirm.");
      return;
    }
    setError(undefined);
    setLoading(true);
    try {
      setCodes(await newRecoveryCodes(password));
      setPassword("");
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    } catch (cause) {
      setError(classifyAuthError(cause, "Couldn't make new codes. Try again.").message);
    } finally {
      setLoading(false);
    }
  };

  const made = data.madeAt ? new Date(data.madeAt).toLocaleDateString([], { dateStyle: "medium" }) : null;
  return (
    <SettingsCard title="Recovery codes" description="If you forget your password, one of these sets a new one. Each works once.">
      <p className={`m-0 text-sm ${data.left <= 2 ? "text-warning" : "text-text-body"}`}>
        {data.left === 0 ? "You have no codes left." : `${data.left} ${data.left === 1 ? "code" : "codes"} left${made ? `, made on ${made}` : ""}.`}
      </p>
      <div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Make new codes…
        </Button>
      </div>
      {open && (
        <Modal
          isOpen
          onClose={close}
          title={codes ? "Your new recovery codes" : "Make new recovery codes?"}
          description={codes ? "Save them now: they are not shown again. Your earlier codes no longer work." : "Your earlier codes stop working."}
        >
          {codes ? (
            <div className="flex flex-col gap-4">
              <RecoveryCodes codes={codes} account={me ? `${me.username}@${me.origin_server}` : ""} />
              <div className="flex justify-end">
                <Button onClick={close}>I&apos;ve saved them</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
              <PasswordField label="Confirm with your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" error={error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" loading={loading}>
                  Make new codes
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </SettingsCard>
  );
}
