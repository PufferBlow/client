import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { BrandLockup, Button, defaultAvatarUrl } from "@pufferblow/spines";
import { Notice, PasswordField } from "../auth/AuthFields";
import { previewAssetUrl, fetchInstancePreview } from "../../features/instance/preview";
import { useReconnect } from "../../features/instance/useReconnect";
import { getRemoval, setInstanceStatus, type InstanceStatus } from "../../features/instance/status";
import { serverKeys } from "../../features/server/hooks";
import type { ServerInfo } from "../../features/server/types";
import { userKeys } from "../../features/users/hooks";
import type { UserProfile } from "../../features/users/types";
import { homeOf, listAccounts, listPeople, switchAccount, type Account } from "../../services/accounts";
import { clearAuthToken, getActiveAccountId, isSessionRemembered, login, renewSession } from "../../services/auth";
import { getStoredInstance } from "../../services/instance";
import { checkRequest, HomeSessionExpired, NotSignedIn } from "../../services/servers";
import type { InstanceConfig } from "../../services/types";
import { classifyAuthError } from "../../utils/authErrors";
import { buildAuthRedirectPath } from "../../utils/authRedirect";

function useOnline() {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine !== false,
  );
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * Full-window screen shown over the dashboard when the instance as a whole can't be used: it
 * stopped answering (reconnects by itself), it no longer accepts this session (sign in again), or this account may
 * no longer be there (removed or banned).
 * The dashboard stays mounted underneath, so it comes back as it was. Laid out like the sign-in page.
 */
export function InstanceUnavailable({
  status,
}: {
  status: Exclude<InstanceStatus, "ok" | "slow">;
}) {
  return (
    <section
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="instance-status-title"
      aria-describedby="instance-status-body"
      className="absolute inset-0 z-50 overflow-y-auto bg-background px-6 pb-10 pt-[clamp(2rem,12vh,9rem)] [@media(max-height:560px)]:py-4"
    >
      <div className="mx-auto w-full max-w-[380px]">
        <BrandLockup size={34} className="mb-8" />
        {status === "unreachable" ? <Unreachable /> : status === "removed" ? <Removed /> : <SignedOut />}
      </div>
    </section>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 id="instance-status-title" className="m-0 font-display text-2xl font-normal leading-[1.1] text-text">
        {title}
      </h1>
      <p id="instance-status-body" className="m-0 mt-3 text-sm leading-relaxed text-text-tertiary">
        {children}
      </p>
    </>
  );
}

function Unreachable() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const online = useOnline();
  const host = getStoredInstance()?.raw ?? "your server";
  const { checking, secondsLeft, retryNow } = useReconnect(() => {
    setInstanceStatus("ok");
    void queryClient.invalidateQueries();
  });

  const signOut = () => {
    // Local only: the instance isn't answering, so there is no one to revoke the token with.
    clearAuthToken();
    queryClient.clear();
    setInstanceStatus("ok");
    navigate("/login", { replace: true });
  };

  return (
    <>
      <Heading title={online ? `Can't reach ${host}` : "You're offline"}>
        {online
          ? "It may be restarting, or something between you and it is down. You'll be back in as soon as it answers."
          : `Check your internet connection. You'll be back on ${host} as soon as it returns.`}
      </Heading>
      <div className="mt-7 flex items-center gap-2">
        <Button autoFocus onClick={retryNow} disabled={checking}>
          Retry now
        </Button>
        <Button variant="ghost" onClick={signOut}>
          Sign out
        </Button>
        <p aria-live="polite" className="m-0 ml-auto text-sm text-text-muted">
          {checking ? "Checking…" : `Trying again in ${secondsLeft}s`}
        </p>
      </div>
    </>
  );
}

/** The account may not be on this server any more. Renewing the session works again once a moderator lets it back in. */
function Removed() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [removal] = useState(getRemoval);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const server = queryClient.getQueryData<ServerInfo>(serverKeys.info)?.server_name ?? getStoredInstance()?.raw ?? "this server";
  const banned = removal?.code === "auth.user_banned";

  const tryAgain = async () => {
    setBusy(true);
    setNotice(undefined);
    const outcome = await renewSession();
    setBusy(false);
    if (outcome === "renewed") {
      setInstanceStatus("ok");
      void queryClient.invalidateQueries();
    } else setNotice(outcome === "unreachable" ? `Couldn't reach ${server}. Try again in a moment.` : "You still can't get in.");
  };

  const leave = () => {
    // Read first: signing out here forgets which account was live.
    const next = listPeople().length > 1 ? "/accounts" : "/login";
    clearAuthToken();
    queryClient.clear();
    setInstanceStatus("ok");
    navigate(next, { replace: true });
  };

  return (
    <>
      <Heading title={banned ? `You're banned from ${server}` : `You can't use ${server} right now`}>
        {banned ? "A moderator banned this account. You can come back if they lift the ban." : (removal?.message ?? "This account isn't a member any more.")}
      </Heading>
      {notice && (
        <div className="mt-5">
          <Notice>{notice}</Notice>
        </div>
      )}
      <div className="mt-7 flex items-center gap-2">
        <Button autoFocus onClick={leave}>
          Use another account
        </Button>
        <Button variant="ghost" loading={busy} onClick={() => void tryAgain()}>
          Try again
        </Button>
      </div>
    </>
  );
}

interface Person {
  username: string;
  avatar: string;
  instance: InstanceConfig;
  /** What the server calls itself, when it has said. */
  serverName?: string;
  /** Set when the session was for a server joined with an account from elsewhere, which has no password here. */
  joined?: Account;
}

/** Whose session ended, as far as this device knows. Null means only the full sign-in form can help. */
function whoWasSignedIn(queryClient: QueryClient): Person | null {
  const account = listAccounts().find((a) => a.id === getActiveAccountId());
  const cached = queryClient.getQueryData<UserProfile>(userKeys.profile);
  const instance = account?.instance ?? getStoredInstance();
  const username = account?.username ?? cached?.username;
  if (!instance || !username) return null;
  const profile = cached?.username === username ? cached : undefined;
  return {
    username,
    instance,
    avatar: previewAssetUrl(instance, account?.avatarUrl ?? profile?.avatar_url) ?? defaultAvatarUrl(profile?.user_id ?? account?.id ?? username),
    serverName: queryClient.getQueryData<ServerInfo>(serverKeys.info)?.server_name ?? account?.membership?.serverName,
    joined: account?.membership ? account : undefined,
  };
}

function SignedOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  // Read once: signing in changes what is stored while this is still on screen.
  const [person] = useState(() => whoWasSignedIn(queryClient));

  const leaveTo = (path: string) => {
    clearAuthToken();
    setInstanceStatus("ok");
    navigate(path, { replace: true });
  };

  if (!person) {
    return (
      <>
        <Heading title="You've been signed out">Sign in again to carry on where you were.</Heading>
        <Button autoFocus size="lg" fullWidth className="mt-7" onClick={() => leaveTo(buildAuthRedirectPath(pathname, search, hash))}>
          Sign in again
        </Button>
      </>
    );
  }

  const useAnother = () => {
    // Someone else may sign in next, on another server: nothing of this account's may be left for them.
    leaveTo(listPeople().length > 1 ? "/accounts" : "/login");
    queryClient.clear();
  };

  return (
    <>
      <Heading title="You've been signed out">
        {person.joined ? "Sign in again to carry on where you were." : "Enter your password to carry on where you were."}
      </Heading>
      <div className="mt-7 flex items-center gap-3">
        <img src={person.avatar} alt="" draggable={false} className="size-11 shrink-0 rounded-full object-cover" />
        <div className="min-w-0 leading-snug">
          <p className="m-0 truncate text-base font-semibold text-text">{person.username}</p>
          <p className="m-0 truncate text-sm text-text-tertiary">
            {person.serverName ? `${person.serverName} · ${person.instance.raw}` : person.instance.raw}
          </p>
        </div>
      </div>
      {person.joined ? <RejoinForm account={person.joined} /> : <PasswordForm person={person} />}
      <p className="m-0 mt-5 text-center text-sm">
        <Button variant="plain" type="button" onClick={useAnother} className="font-semibold text-text-secondary hover:underline">
          Use another account
        </Button>
      </p>
    </>
  );
}

function PasswordForm({ person }: { person: Person }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  const refuse = (message: string) => {
    setFieldError(message);
    field.current?.focus();
    field.current?.select();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(undefined);
    if (!password) return refuse("Enter your password.");
    setFieldError(undefined);
    setBusy(true);
    try {
      await login({ username: person.username, password, instance: person.instance, remember: isSessionRemembered() });
      setInstanceStatus("ok");
      void queryClient.invalidateQueries();
    } catch (error) {
      setBusy(false);
      const info = classifyAuthError(error, "Sign in failed. Please try again.");
      if (info.kind === "credentials") refuse("That password isn't right.");
      else setNotice(info.kind === "unreachable" ? `Couldn't reach ${person.instance.raw}. Try again in a moment.` : info.message);
    }
  };

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-[18px]" noValidate>
      {notice && <Notice>{notice}</Notice>}
      {/* Not shown: it tells a password manager whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={person.username} readOnly hidden />
      <PasswordField
        ref={field}
        id={id}
        label="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        autoFocus
        error={fieldError}
      />
      <Button type="submit" size="lg" fullWidth loading={busy}>
        {busy ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}

/** A joined server has no password of its own: the account it was joined with vouches for the person again. */
function RejoinForm({ account }: { account: Account }) {
  const home = homeOf(account);
  const [error, setError] = useState<string>();
  const [homeNeeded, setHomeNeeded] = useState(false);
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setError(undefined);
    setBusy(true);
    try {
      if (!home) throw new NotSignedIn();
      const info = await fetchInstancePreview(account.instance);
      // Only asks whether the membership still stands, so it can never send a new request to join.
      const result = await checkRequest(account, info);
      if (result.kind === "joined" && (await switchAccount(result.accountId))) {
        window.location.reload();
        return;
      }
      setError("That server hasn't let you back in yet.");
    } catch (cause) {
      if (cause instanceof HomeSessionExpired || cause instanceof NotSignedIn) {
        setHomeNeeded(true);
        setError("Your sign-in on your own server has run out too. Open it first, then come back here.");
      } else {
        const info = classifyAuthError(cause, "Sign in failed. Please try again.");
        setError(info.kind === "unreachable" ? `Couldn't reach ${account.instance.raw}. Try again in a moment.` : info.message);
      }
    }
    setBusy(false);
  };

  const openHome = async () => {
    if (home && (await switchAccount(home.id))) window.location.assign("/dashboard/channels");
    else {
      clearAuthToken();
      window.location.assign("/accounts");
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-[18px]">
      {error && <Notice>{error}</Notice>}
      {homeNeeded ? (
        <Button size="lg" fullWidth onClick={() => void openHome()}>
          {home ? `Open ${home.instance.raw}` : "Choose an account"}
        </Button>
      ) : (
        <Button autoFocus size="lg" fullWidth loading={busy} onClick={() => void signIn()}>
          {busy ? "Signing in" : `Sign in as ${account.membership?.handle ?? account.username}`}
        </Button>
      )}
    </div>
  );
}
