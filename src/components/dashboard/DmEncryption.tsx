import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Lock, LockOpen, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@pufferblow/spines";
import { useConversationNumber, type DmEncryption } from "../../features/dms/encryption";

const devices = (count: number) => (count === 1 ? "1 device" : `${count} devices`);

interface LockProps {
  encryption: DmEncryption;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Whether the conversation is encrypted, always in sight in its header, and the number that shows no one is in between. */
export function EncryptionLock({ encryption, name, open, onOpenChange }: LockProps) {
  const { status } = encryption;
  if (status === "loading") return null;
  const encrypted = status === "on" || status === "held" || status === "gone";
  const verified = status === "on" && encryption.verified;
  const alarming = status === "held" || status === "gone" || status === "failed";
  const Icon = alarming ? ShieldAlert : verified ? ShieldCheck : encrypted ? Lock : LockOpen;
  const label = alarming ? "Encryption needs your attention" : verified ? "End-to-end encrypted and verified" : encrypted ? "End-to-end encrypted" : "Not end-to-end encrypted";
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="plain"
          type="button"
          aria-label={label}
          title={label}
          className={`grid size-8 place-items-center rounded-md transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus ${alarming ? "text-warning" : open ? "bg-surface-secondary text-text" : "text-text-tertiary"}`}
        >
          <Icon size={17} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Encryption" align="end" sideOffset={8} className="z-30 w-[340px] p-4">
        <LockDetails encryption={encryption} name={name} />
      </PopoverContent>
    </Popover>
  );
}

const heading = "m-0 text-base font-semibold text-text";
const words = "m-0 mt-1 text-sm text-text-tertiary";

function LockDetails({ encryption, name }: { encryption: DmEncryption; name: string }) {
  const { status } = encryption;
  const number = useConversationNumber("devices" in encryption ? encryption.devices : undefined);

  if (status === "loading") return null;
  if (status === "unsupported") {
    return (
      <>
        <h2 className={heading}>Not end-to-end encrypted</h2>
        <p className={words}>This server runs an older version that doesn&apos;t carry encrypted messages. It can read what you write here.</p>
      </>
    );
  }
  if (status === "failed") {
    return (
      <>
        <h2 className={heading}>Can&apos;t encrypt right now</h2>
        <p className={words}>{encryption.message}</p>
      </>
    );
  }
  if (status === "never") {
    return (
      <>
        <h2 className={heading}>Not end-to-end encrypted</h2>
        <p className={words}>{name} hasn&apos;t used an app that can read encrypted messages yet. Once they do, what you write is encrypted by itself.</p>
      </>
    );
  }
  if (status === "gone") {
    return (
      <>
        <h2 className={heading}>End-to-end encrypted</h2>
        <p className={words}>None of {name}&apos;s devices can read encrypted messages right now.</p>
      </>
    );
  }
  return (
    <>
      <h2 className={heading}>End-to-end encrypted</h2>
      <p className={words}>
        New messages and files open only on your devices and {name}&apos;s. The servers can&apos;t read them. They still see who writes to whom and when, and reactions and stickers.
      </p>
      <h3 className="m-0 mt-4 text-sm font-semibold text-text">Safety number</h3>
      <p aria-label="Safety number" className="m-0 mt-2 grid grid-cols-4 gap-x-3 gap-y-1 rounded-lg bg-background px-3 py-2.5 text-center font-mono text-sm tabular-nums text-text">
        {number?.split(" ").map((group, i) => <span key={i}>{group}</span>)}
      </p>
      <p className="m-0 mt-2 text-sm text-text-tertiary">
        {encryption.verified
          ? `You compared this with ${name}. If either of you adds a device, nothing is sent until you have looked at it again.`
          : `Compare it with what ${name} sees, in person or on a call. If it is the same, no one is in between.`}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <span className="min-w-0 flex-1 text-xs text-text-muted">
          You: {devices(encryption.devices.mine.length)} · {name}: {devices(encryption.devices.theirs.length)}
        </span>
        {encryption.verified ? (
          <Button size="sm" variant="secondary" onClick={encryption.acceptUnverified}>
            Undo
          </Button>
        ) : (
          <Button size="sm" onClick={encryption.markVerified} disabled={!number}>
            They match
          </Button>
        )}
      </div>
    </>
  );
}

function Notice({ icon, children, actions }: { icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div role="status" className="mx-3.5 mb-3.5 flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-surface-secondary px-4 py-2 text-sm text-text-tertiary">
      {icon}
      <span className="min-w-52 flex-1">{children}</span>
      {actions && <span className="flex shrink-0 items-center gap-2">{actions}</span>}
    </div>
  );
}

const warning = <ShieldAlert size={17} aria-hidden="true" className="shrink-0 text-warning" />;

/** What there is to know or settle before writing: a new device, or that the message cannot be encrypted. */
export function EncryptionNotice({ encryption, name, onCompare }: { encryption: DmEncryption; name: string; onCompare: () => void }) {
  const [retrying, setRetrying] = useState(false);
  const [full, setFull] = useState(false);
  if (encryption.status === "loading" || encryption.status === "unsupported") return null;
  if (encryption.status === "failed") {
    const retry = () => {
      setRetrying(true);
      encryption.retry();
      setTimeout(() => setRetrying(false), 1_500);
    };
    return (
      <Notice
        icon={warning}
        actions={
          <Button size="sm" variant="secondary" loading={retrying} onClick={retry}>
            Try again
          </Button>
        }
      >
        {encryption.message} You can write again once that works.
      </Notice>
    );
  }
  if (encryption.status === "held") {
    return (
      <Notice
        icon={warning}
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={encryption.acceptUnverified}>
              Go on without
            </Button>
            <Button size="sm" onClick={onCompare}>
              Compare
            </Button>
          </>
        }
      >
        You or {name} added a device since you compared safety numbers. Compare them again before you write.
      </Notice>
    );
  }
  if (encryption.status === "gone") {
    return <Notice icon={warning}>None of {name}&apos;s devices can read encrypted messages right now. You can write again once they sign in.</Notice>;
  }
  if (encryption.status === "never" && !encryption.plain) {
    return (
      <Notice
        icon={<LockOpen size={17} aria-hidden="true" className="shrink-0" />}
        actions={
          <Button size="sm" variant="secondary" onClick={encryption.writePlain}>
            Write anyway
          </Button>
        }
      >
        {name}&apos;s app can&apos;t read encrypted messages yet. The servers will be able to read what you write.
      </Notice>
    );
  }

  const { devices: now, known, mine } = encryption;
  if (!now.listed) {
    return (
      <Notice
        icon={warning}
        actions={
          <>
            <Link to="/settings/security" className="text-sm font-semibold text-text underline underline-offset-2">
              Your devices
            </Link>
            <Button
              size="sm"
              variant="secondary"
              loading={retrying}
              onClick={async () => {
                setRetrying(true);
                await encryption.addAgain().catch(() => setFull(true));
                setRetrying(false);
              }}
            >
              Add it
            </Button>
          </>
        }
      >
        {full
          ? "This device couldn't be added. You can have ten: remove one you no longer use, then try again."
          : "This device isn't on your account's list, so new messages can't be read on it. It was removed, or you have ten already."}
      </Notice>
    );
  }
  const added = now.mine.filter((d) => mine.news.includes(d.keyId));
  if (added.length > 0) {
    return (
      <Notice
        icon={warning}
        actions={
          <>
            <Link to="/settings/security" className="text-sm font-semibold text-text underline underline-offset-2">
              Your devices
            </Link>
            <Button size="sm" variant="secondary" onClick={encryption.acknowledgeMine}>
              It was me
            </Button>
          </>
        }
      >
        A device was added to your account{added[0]!.label ? ` (${added[0]!.label})` : ""}. It can read your messages from now on. If it isn&apos;t yours, remove it.
      </Notice>
    );
  }
  if (now.theirs.some((d) => known.news.includes(d.keyId))) {
    return (
      <Notice
        icon={<Lock size={17} aria-hidden="true" className="shrink-0" />}
        actions={
          <Button size="sm" variant="secondary" onClick={encryption.acknowledge}>
            OK
          </Button>
        }
      >
        {name} signed in on a new device. It can read your messages from now on.
      </Notice>
    );
  }
  return null;
}
