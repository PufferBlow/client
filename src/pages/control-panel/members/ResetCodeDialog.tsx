import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Modal } from "@pufferblow/spines";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import type { Member } from "../../../features/admin/members";
import { copyToClipboard } from "../../../lib/clipboard";
import { makeResetCode } from "../../../services/recovery";

/** For the owner: a code with which someone who lost their password can set a new one. The server can't send it. */
export function ResetCodeDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { run, loading, feedback } = useSave("", "Couldn't make a code. Try again.");
  const [made, setMade] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!made || !(await copyToClipboard(made.code))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={made ? `Reset code for ${member.username}` : `Make a password reset code for ${member.username}?`}
      description={
        made
          ? `Give it to ${member.username} yourself, somewhere only they will see it. They enter it under "Forgot it?" on the sign-in screen.`
          : "With it they can set a new password. Their password stays as it is until they do. They are told, and it is kept in the audit log."
      }
      footer={
        made ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={loading} onClick={() => void run(async () => setMade(await makeResetCode(member.user_id)))}>
              Make code
            </Button>
          </>
        )
      }
    >
      {made ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 rounded-md bg-surface-secondary py-2 pl-4 pr-2">
            <code className="min-w-0 flex-1 select-all break-all font-mono text-base text-text">{made.code}</code>
            <Button variant="secondary" size="sm" onClick={() => void copy()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="m-0 text-sm text-text-tertiary">Works once, until {new Date(made.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}. It is not shown again.</p>
        </div>
      ) : (
        feedback?.kind === "error" && <FeedbackLine feedback={feedback} />
      )}
    </Modal>
  );
}
