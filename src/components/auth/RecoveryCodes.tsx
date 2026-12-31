import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { copyToClipboard } from "../../lib/clipboard";

/** The codes as a text file, with enough around them to know later what they are for. */
function codesFile(codes: readonly string[], account: string): string {
  return [`Recovery codes for ${account}`, "Each one sets a new password once. A newer set replaces these.", "", ...codes, ""].join("\n");
}

function download(codes: readonly string[], account: string): void {
  const url = URL.createObjectURL(new Blob([codesFile(codes, account)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `recovery-codes-${account.replace(/[^\w.-]+/g, "-")}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

/** A set of recovery codes, which the server shows only once, with the ways to keep them. */
export function RecoveryCodes({ codes, account }: { codes: readonly string[]; account: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Recovery codes" className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-surface-secondary p-4 font-mono text-sm text-text max-[420px]:grid-cols-1">
        {codes.map((code) => (
          <li key={code} className="select-all whitespace-nowrap">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          className="flex-1"
          onClick={async () => {
            if (!(await copyToClipboard(codes.join("\n")))) return;
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button type="button" variant="secondary" className="flex-1" onClick={() => download(codes, account)}>
          <Download size={15} aria-hidden="true" />
          Download
        </Button>
      </div>
    </div>
  );
}

/** The codes as a step of signing up or recovering: nothing moves on until the person says they kept them. */
export function RecoveryCodesStep({ codes, account, onDone }: { codes: readonly string[]; account: string; onDone: () => void }) {
  return (
    <div className="flex w-full flex-col gap-[18px]">
      <div>
        <h1 className="m-0 font-display text-2xl font-normal leading-[1.1]">Keep your recovery codes</h1>
        <p className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
          If you forget your password, one of these lets you set a new one. Each works once, and they are not shown again.
        </p>
      </div>
      <RecoveryCodes codes={codes} account={account} />
      <Button type="button" size="lg" fullWidth onClick={onDone}>
        I&apos;ve saved them
      </Button>
    </div>
  );
}
