import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Search } from "lucide-react";
import { Button, EmptyState, ErrorState, Input, LoadingState, Table, TableBody, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import { Pagination } from "../../../components/ui/Pagination";
import { Select } from "../../../components/ui/Select";
import { canOpenScreen } from "../../../features/admin/access";
import { EVERYONE_ROLE_ID } from "../../../features/admin/api";
import { useRoles } from "../../../features/admin/hooks";
import { type MemberSort, type MemberState, useMembers } from "../../../features/admin/members";
import { useMyProfile } from "../../../features/users/hooks";
import { isServerOwner } from "../../../features/users/roles";
import { personName } from "../../../lib/personName";
import { classifyAuthError } from "../../../utils/authErrors";
import { actionsFor, type MemberAction } from "./actions";
import { ModerationDialog, RolesDialog } from "./MemberDialogs";
import { ResetCodeDialog } from "./ResetCodeDialog";
import { MemberRow } from "./MemberRow";

const TABS: readonly { id: MemberState; label: string; empty: string }[] = [
  { id: "active", label: "Members", empty: "No members yet" },
  { id: "timed_out", label: "Timed out", empty: "Nobody is timed out" },
  { id: "banned", label: "Banned", empty: "Nobody is banned" },
  { id: "removed", label: "Removed", empty: "Nobody has been removed" },
];

const SORTS: readonly { value: MemberSort; label: string }[] = [
  { value: "name", label: "By name" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "seen", label: "Last seen first" },
];

const COLUMNS: Record<MemberState, readonly string[]> = {
  active: ["Member", "Roles", "Joined", "Last seen"],
  removed: ["Member", "Roles", "Joined", "Last seen"],
  timed_out: ["Member", "Reason", "By", "Ends"],
  banned: ["Member", "Reason", "By", "Since"],
};
/** The columns that go first when there is little room, matching the cells of `MemberRow`. */
const NARROW = ["", "", "max-lg:hidden", "max-md:hidden"];

/** How long typing has to pause before the instance is asked. */
const PAUSE = 250;

const oneOf = <T extends string>(value: string | null, known: readonly T[], otherwise: T): T => known.find((k) => k === value) ?? otherwise;

/**
 * Members: who is here, what they hold, and the tools to look after them. The instance searches, sorts and pages, so
 * this is as quick with fifty thousand members as with five. What is being looked at is in the address, so going back
 * from somewhere returns to the same page.
 */
export function MembersSection() {
  const { data: me } = useMyProfile();
  const owner = isServerOwner(me);
  const mayRole = owner || !!me?.resolved_privileges?.includes("manage_server_privileges");
  const [params, setParams] = useSearchParams();
  const state = oneOf(params.get("show"), TABS.map((t) => t.id), "active");
  const sort = oneOf(params.get("sort"), SORTS.map((s) => s.value), "name");
  const role = params.get("role") ?? "";
  const q = params.get("q") ?? "";
  const asked = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);
  const [typed, setTyped] = useState(q);
  const [action, setAction] = useState<MemberAction | null>(null);
  const top = useRef<HTMLElement>(null);

  const members = useMembers({ q, role, state, sort, page: asked });
  // Only someone who manages roles can read the list of them.
  const roles = useRoles(mayRole);

  /** Change what is looked at. Anything but turning a page starts again from the first. */
  const show = (change: Record<string, string>) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.delete("page");
        for (const [key, value] of Object.entries(change)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });
  useEffect(() => {
    if (typed.trim() === q) return;
    const wait = setTimeout(() => showRef.current({ q: typed.trim() }), PAUSE);
    return () => clearTimeout(wait);
  }, [typed, q]);

  const turnTo = (page: number) => {
    show({ page: page === 1 ? "" : String(page) });
    top.current?.scrollIntoView?.({ block: "start" });
  };
  const clear = () => {
    setTyped("");
    show({ q: "", role: "" });
  };

  const { data, error } = members;
  if (!data) {
    if (error) return <ErrorState title="Couldn't load members" message={classifyAuthError(error, "Try again.").message} onRetry={() => void members.refetch()} />;
    return <LoadingState message="Loading members…" shape="table" />;
  }

  // Someone from another server is kept under a name of ours; show the one they go by, here and in what an action says.
  const shown = data.members.map((m) => ({ ...m, username: personName({ username: m.username, host: m.origin_server }, me?.origin_server) }));
  const filtered = q !== "" || role !== "";
  const total = data.counts[state];
  const tab = TABS.find((t) => t.id === state)!;
  const roleChoices = (roles.data ?? []).filter((r) => r.role_id !== EVERYONE_ROLE_ID).map((r) => ({ value: r.role_id, label: r.role_name }));
  // The address may name a role before the list of them has arrived, or one that is gone.
  if (role && !roleChoices.some((r) => r.value === role)) roleChoices.push({ value: role, label: role });
  const mine = me?.resolved_privileges ?? [];

  return (
    <>
      <Tabs asChild value={state} onValueChange={(next) => show({ show: next === "active" ? "" : next })}>
        <section ref={top} aria-label="Members" className="flex scroll-mt-4 flex-col rounded-lg bg-background-secondary pt-4">
          <div className="flex flex-col gap-3 px-5 pb-3">
            <TabsList aria-label="Which members" className="w-fit flex-wrap rounded-lg bg-background p-1">
              {TABS.map(({ id, label }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  variant="plain"
                  className="flex cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-3.5 py-[7px] text-sm text-text-tertiary hover:text-text data-[state=active]:bg-surface-tertiary data-[state=active]:font-semibold data-[state=active]:text-text"
                >
                  {label}
                  <span className="text-xs font-normal tabular-nums text-text-muted">{data.counts[id].toLocaleString()}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-52 flex-1">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                <Input type="search" aria-label="Search members" placeholder="Search by name or user ID" value={typed} maxLength={64} onChange={(e) => setTyped(e.target.value)} className="h-9 pl-9" />
              </div>
              {mayRole && (
                <Select label="Role" className="w-40" value={role} onChange={(next) => show({ role: next })} options={[{ value: "", label: "Any role" }, ...roleChoices]} />
              )}
              <Select label="Sort by" className="w-40" value={sort} onChange={(next) => show({ sort: next === "name" ? "" : next })} options={SORTS} />
            </div>
          </div>

          <TabsContent value={state} aria-busy={members.isPlaceholderData} className={`transition-opacity duration-(--motion-fast) ${members.isPlaceholderData ? "opacity-60" : ""}`}>
            {error && (
              <p role="alert" className="pb-error m-0 px-5 pb-3">
                {classifyAuthError(error, "Couldn't refresh the list. Try again.").message}
              </p>
            )}
            {data.members.length === 0 ? (
              <div className="py-8">
                <EmptyState
                  title={filtered ? "No one matches" : tab.empty}
                  description={filtered ? "Check the other lists above, or look for something else." : undefined}
                  action={
                    filtered ? (
                      <Button size="sm" variant="secondary" onClick={clear}>
                        Clear search
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      {COLUMNS[state].map((name, i) => (
                        <TableHead key={name} scope="col" className={NARROW[i]}>
                          {name}
                        </TableHead>
                      ))}
                      <TableHead scope="col">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((member) => (
                      <MemberRow
                        key={member.user_id}
                        member={member}
                        state={state}
                        self={member.user_id === me?.user_id}
                        home={me?.origin_server}
                        actions={actionsFor(member, me)}
                        onAction={(kind) => setAction({ kind, member })}
                        mayReadLog={owner || canOpenScreen("audit", me?.resolved_privileges)}
                      />
                    ))}
                  </TableBody>
                </Table>
                <div className="border-t border-border-secondary px-5 py-3">
                  <Pagination label="Member pages" page={data.page} pages={data.pages} perPage={data.per_page} total={total} onPage={turnTo} />
                </div>
              </>
            )}
          </TabsContent>
        </section>
      </Tabs>
      {action?.kind === "roles" && (
        <RolesDialog member={action.member} mayGive={(r) => owner || r.privileges_ids.every((id) => mine.includes(id))} onClose={() => setAction(null)} />
      )}
      {action?.kind === "reset-code" && <ResetCodeDialog member={action.member} onClose={() => setAction(null)} />}
      {action && action.kind !== "roles" && action.kind !== "reset-code" && <ModerationDialog action={{ ...action, kind: action.kind }} onClose={() => setAction(null)} />}
    </>
  );
}
