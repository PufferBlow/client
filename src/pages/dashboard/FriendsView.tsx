import { useEffect, useState, type ReactNode } from "react";
import { UserPlus, Users } from "lucide-react";
import { Button, ErrorState, SkeletonRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import { CountBadge } from "../../components/dashboard/Avatar";
import { HomeSidebar } from "../../components/dashboard/HomeSidebar";
import { useFriendRequests, useFriends } from "../../features/friends/hooks";
import { SidebarToggle } from "../../features/navigation/sidebarDrawer";
import { useVoiceRoster } from "../../features/voice/useVoiceRoster";
import { classifyAuthError } from "../../utils/authErrors";
import { ActiveNow } from "./friends/ActiveNow";
import { AddFriend } from "./friends/AddFriend";
import { BlockedList } from "./friends/BlockedList";
import { FriendsList } from "./friends/FriendsList";
import { PendingList } from "./friends/PendingList";

type Tab = "online" | "all" | "pending" | "blocked" | "add";

/** `/dashboard/friends`: your friends, the requests waiting, who you blocked, and adding someone. */
export function FriendsView() {
  const [tab, setTab] = useState<Tab>("online");
  const friends = useFriends();
  const requests = useFriendRequests();
  const voice = useVoiceRoster();

  useEffect(() => {
    localStorage.setItem("pb_last_route", "/dashboard");
  }, []);

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "online", label: "Online" },
    { id: "all", label: "All" },
    { id: "pending", label: "Pending", badge: requests.data?.incoming.length ?? 0 },
    { id: "blocked", label: "Blocked" },
  ];

  let body: ReactNode;
  if (tab === "add") body = <AddFriend />;
  else if (tab === "pending") body = <PendingList />;
  else if (tab === "blocked") body = <BlockedList />;
  else if (friends.data) body = <FriendsList friends={friends.data} onlineOnly={tab === "online"} voice={voice} onShowAll={() => setTab("all")} onAdd={() => setTab("add")} />;
  else if (friends.error) body = <ErrorState title="Couldn't load friends" message={classifyAuthError(friends.error, "Try again.").message} onRetry={() => void friends.refetch()} />;
  else
    body = (
      <div role="status" aria-busy="true" className="px-3">
        <span className="sr-only">Loading friends…</span>
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonRow key={i} index={i} avatar={42} />
        ))}
      </div>
    );

  return (
    <>
      <HomeSidebar />
      <Tabs asChild value={tab} onValueChange={(next) => setTab(next as Tab)}>
        <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg bg-surface" aria-label="Friends">
          <header className="flex h-14 shrink-0 items-center gap-4 border-b border-border-secondary px-[18px]">
            <SidebarToggle label="Conversations" />
            <h1 className="m-0 flex items-center gap-2 text-xl font-semibold">
              <Users size={19} aria-hidden="true" />
              <span className="max-lg:sr-only">Friends</span>
            </h1>
            <TabsList className="min-w-0 gap-1 overflow-x-auto bg-transparent p-0">
              {tabs.map(({ id, label, badge }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  variant="plain"
                  className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3 text-sm text-text-tertiary transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text data-[state=active]:bg-surface-tertiary data-[state=active]:font-semibold data-[state=active]:text-text"
                >
                  {label}
                  {badge !== undefined && <CountBadge count={badge} />}
                </TabsTrigger>
              ))}
            </TabsList>
            <Button size="sm" variant={tab === "add" ? "secondary" : "primary"} className="ml-auto shrink-0 whitespace-nowrap" aria-pressed={tab === "add"} onClick={() => setTab("add")}>
              <UserPlus size={15} aria-hidden="true" />
              <span className="max-lg:sr-only">Add friend</span>
            </Button>
          </header>

          <TabsContent value={tab} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-[18px]" {...(tab === "add" && { "aria-labelledby": undefined, "aria-label": "Add friend" })}>
            {body}
          </TabsContent>
        </section>
      </Tabs>
      <ActiveNow friends={friends.data ?? []} voice={voice} />
    </>
  );
}
