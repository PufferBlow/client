import { useMemo, useState, type FormEvent } from "react";
import { Globe, Lock, UserCheck } from "lucide-react";
import { Button, Input, Modal, Label } from "@pufferblow/spines";
import { previewAssetUrl, useDebounced, useInstancePreview } from "../../features/instance/preview";
import type { JoinMode, ServerInfo } from "../../features/server/types";
import { serverLookOf } from "../../lib/serverLook";
import { homeOf, listAccounts, switchAccount } from "../../services/accounts";
import { getActiveAccountId } from "../../services/auth";
import { resolveInstance } from "../../services/instance";
import { HomeSessionExpired, joinServer, resolveHome, WrongAddress } from "../../services/servers";
import type { InstanceConfig } from "../../services/types";
import { classifyAuthError } from "../../utils/authErrors";
import { ServerCard } from "../server/ServerCard";

const ACCESS: Record<JoinMode, { label: string; hint: string; icon: typeof Globe }> = {
  open: { label: "Open to everyone", hint: "You can join right away.", icon: Globe },
  invite: {
    label: "Invite only",
    hint: "You need an invitation code from someone on the server.",
    icon: Lock,
  },
  request: {
    label: "Asks to approve new people",
    hint: "A moderator decides. You can add a note to your request.",
    icon: UserCheck,
  },
};

/** The server as it says it looks, before joining it. */
function FoundServer({ instance, info }: { instance: InstanceConfig; info: ServerInfo }) {
  const id = info.server_id || instance.raw;
  return (
    <ServerCard
      label={info.server_name}
      id={id}
      name={info.server_name}
      address={instance.raw}
      look={serverLookOf(id, info.look)}
      avatar={info.avatar_kind === "image" ? previewAssetUrl(instance, info.avatar_url) : null}
      banner={info.banner_kind === "image" ? previewAssetUrl(instance, info.banner_url) : null}
      info={info}
      description={info.server_description}
    />
  );
}

/**
 * Join a server with the account you already have: type its address, see what it is and how it lets people in, and join.
 * Nothing is created on the server and there is no password. A private server asks for its invitation code; one that
 * approves new people takes a request, and the server shows up in the list, waiting.
 */
export function AddServerDialog({ onClose }: { onClose: () => void }) {
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; expired?: boolean } | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const typed = useDebounced(address.trim(), 450);
  const instance = useMemo<InstanceConfig | null>(() => {
    if (!typed) return null;
    try {
      return resolveInstance(typed);
    } catch {
      return null;
    }
  }, [typed]);
  const settling = address.trim() !== typed;
  const preview = useInstancePreview(instance);
  const info = preview.data;

  const home = resolveHome();
  const mode: JoinMode = info?.join_mode ?? "open";
  const ownServer =
    !!instance && !!home && home.instance.raw.toLowerCase() === instance.raw.toLowerCase();
  const alreadyJoined =
    !!instance &&
    listAccounts().some(
      (a) =>
        a.membership &&
        a.instance.raw.toLowerCase() === instance.raw.toLowerCase() &&
        a.membership.homeId === (home?.account?.id ?? ""),
    );
  const canTry = !!instance && !!info && !ownServer && !settling && !busy;
  const needsCode = mode === "invite";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canTry || !instance) return;
    if (needsCode && !code.trim()) {
      setError({ message: "Enter the invitation code you were given." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await joinServer(instance, info, { inviteCode: code, message: note });
      if (result.kind === "pending") {
        setSent(info?.server_name ?? instance.raw);
        return;
      }
      // Opening the server you just joined is the point of joining it.
      if (await switchAccount(result.accountId)) window.location.assign("/dashboard/channels");
      else onClose();
    } catch (cause) {
      if (cause instanceof HomeSessionExpired) setError({ message: cause.message, expired: true });
      else if (cause instanceof WrongAddress) setError({ message: cause.message });
      else setError({ message: classifyAuthError(cause, "Couldn't join that server.").message });
    } finally {
      setBusy(false);
    }
  };

  const openHome = async () => {
    const active = listAccounts().find((a) => a.id === getActiveAccountId());
    const target = active ? homeOf(active) : undefined;
    if (target && (await switchAccount(target.id))) window.location.assign("/dashboard/channels");
  };

  if (sent) {
    return (
      <Modal
        isOpen
        onClose={onClose}
        title="Request sent"
        description={`${sent} asks a moderator to approve new people.`}
        footer={<Button onClick={onClose}>Done</Button>}
      >
        <p className="m-0 text-sm text-text-tertiary">
          It is in your server list, marked as waiting. When a moderator approves it you can open it
          from there.
        </p>
      </Modal>
    );
  }

  const AccessIcon = ACCESS[mode].icon;
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Join a server"
      description="Use the account you already have."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Label className="flex flex-col gap-1.5">
          <span className="text-sm text-text-secondary">Server address</span>
          <Input
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              // A code, a note and an error belong to the server they were written for, not the next one typed.
              setCode("");
              setNote("");
              setError(null);
            }}
            autoFocus
            aria-label="Server address"
            placeholder="chat.example.org or 192.168.1.5:7575"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Label>

        {instance && settling && <p className="m-0 text-sm text-text-muted">Looking…</p>}
        {instance && !settling && preview.isPending && (
          <p className="m-0 text-sm text-text-muted">Looking for that server…</p>
        )}
        {instance && !settling && preview.isError && (
          <p role="alert" className="m-0 text-sm text-error-text">
            Couldn&apos;t find a Pufferblow server at {instance.raw}. Check the address.
          </p>
        )}

        {instance && info && !settling && (
          <>
            <FoundServer instance={instance} info={info} />
            {ownServer ? (
              <p className="m-0 text-sm text-text-tertiary">That is your own server.</p>
            ) : alreadyJoined ? (
              <p className="m-0 text-sm text-text-tertiary">
                You have already joined it (or asked to). It is in your server list.
              </p>
            ) : (
              <>
                <p className="m-0 flex items-start gap-2 text-sm text-text-tertiary">
                  <AccessIcon size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    <b className="font-semibold text-text-body">{ACCESS[mode].label}.</b>{" "}
                    {ACCESS[mode].hint}
                  </span>
                </p>
                {mode !== "open" && (
                  <Label className="flex flex-col gap-1.5">
                    <span className="text-sm text-text-secondary">
                      {needsCode ? "Invitation code" : "Invitation code (optional)"}
                    </span>
                    <Input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      aria-label="Invitation code"
                      placeholder="ABCD-EFGH-JKMN"
                      autoCapitalize="characters"
                      spellCheck={false}
                    />
                  </Label>
                )}
                {mode === "request" && (
                  <Label className="flex flex-col gap-1.5">
                    <span className="text-sm text-text-secondary">
                      Note for the moderators (optional)
                    </span>
                    <Input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={300}
                      aria-label="Note for the moderators"
                      placeholder="Who you are, who sent you"
                    />
                  </Label>
                )}
              </>
            )}
          </>
        )}

        {error && (
          <div role="alert" className="flex flex-col gap-2 text-sm text-error-text">
            <p className="m-0">{error.message}</p>
            {error.expired && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => void openHome()}
              >
                Open my server
              </Button>
            )}
          </div>
        )}

        <div className="mt-1 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!canTry || alreadyJoined}>
            {mode === "request" && !code.trim()
              ? "Request to join"
              : code.trim()
                ? "Join with code"
                : "Join"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
