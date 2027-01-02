import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ArrowLeft } from "lucide-react";
import { ErrorState, LoadingState, SpaceIcon } from "@pufferblow/spines";
import { getStoredInstance } from "../../services/instance";
import { useServerInfo } from "../../features/server/hooks";
import { useServerAppearance } from "../../features/server/look";
import { CountBadge } from "../../components/dashboard/Avatar";
import { useMyProfile } from "../../features/users/hooks";
import { isServerOwner, rolesOf } from "../../features/users/roles";
import { classifyAuthError } from "../../utils/authErrors";
import { canManageRequests, canOpenScreen, usePendingJoinRequests } from "../../features/admin/access";
import { BotsSection } from "./BotsSection";
import { ChannelsSection } from "./ChannelsSection";
import { InvitesSection } from "./InvitesSection";
import { JoinRequestsSection } from "./JoinRequestsSection";
import { BlocklistSection } from "./BlocklistSection";
import { CommunitySection } from "./CommunitySection";
import { EmojiSection } from "./EmojiSection";
import { HealthSection } from "./health/HealthSection";
import { PeersSection } from "./PeersSection";
import { ComingSoon } from "./ListSections";
import { AppearanceSection } from "./AppearanceSection";
import { AuditSection } from "./audit/AuditSection";
import { BlockedIpsSection } from "./BlockedIpsSection";
import { MembersSection } from "./members/MembersSection";
import { ReportsSection } from "./ReportsSection";
import { RolesSection } from "./roles/RolesSection";
import { StorageSection } from "./storage/StorageSection";
import { SettingsSection } from "./SettingsSection";
import { OverviewSection } from "./overview/OverviewSection";
import { DEFAULT_SECTION, GROUPS, isSectionId, SECTIONS, type SectionId } from "./sections";
import { lastAppLocation } from "../../features/navigation/lastAppLocation";

function SectionBody({ id }: { id: SectionId }) {
  switch (id) {
    case "overview":
      return <OverviewSection />;
    case "channels":
      return <ChannelsSection />;
    case "members":
      return <MembersSection />;
    case "join-requests":
      return <JoinRequestsSection />;
    case "invites":
      return <InvitesSection />;
    case "health":
      return <HealthSection />;
    case "storage":
      return <StorageSection />;
    case "peers":
      return <PeersSection />;
    case "community":
      return <CommunitySection />;
    case "blocklist":
      return <BlocklistSection />;
    case "settings":
      return <SettingsSection />;
    case "appearance":
      return <AppearanceSection />;
    case "roles":
      return <RolesSection />;
    case "emoji":
      return <EmojiSection />;
    case "bots":
      return <BotsSection />;
    case "reports":
      return <ReportsSection />;
    case "blocked-ips":
      return <BlockedIpsSection />;
    case "audit":
      return <AuditSection />;
    default: {
      const section = SECTIONS.find((s) => s.id === id);
      return <ComingSoon planned={section && "planned" in section ? section.planned : []} />;
    }
  }
}

/**
 * Server administration. The owner has all of it; anyone else has the screens their privileges open (join requests and
 * invitations for a moderator, by default). The server enforces every privilege too; this only gates the screen.
 */
export function ControlPanelPage() {
  const { section } = useParams();
  const { data: me, isPending, error, refetch } = useMyProfile();
  const { data: server } = useServerInfo();
  const appearance = useServerAppearance();
  const pendingRequests = usePendingJoinRequests(canManageRequests(me?.resolved_privileges) || isServerOwner(me)).data ?? 0;

  useEffect(() => {
    // Admin screens aren't somewhere to resume on the next launch.
    localStorage.setItem("pb_last_route", "/dashboard");
  }, []);

  if (isPending) {
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center rounded-lg bg-surface">
        <LoadingState message="Checking permissions…" shape="cards" />
      </main>
    );
  }
  if (error) {
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center rounded-lg bg-surface">
        <ErrorState title="Couldn't load your profile" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      </main>
    );
  }
  const owner = isServerOwner(me);
  const allowed = (id: SectionId) => owner || canOpenScreen(id, me?.resolved_privileges);
  const firstAllowed = owner ? DEFAULT_SECTION : GROUPS.flatMap((group) => group.ids).find(allowed);
  if (!firstAllowed) return <Navigate to="/dashboard" replace />;
  if (section !== undefined && (!isSectionId(section) || !allowed(section))) return <Navigate to="/control-panel" replace />;

  const active: SectionId = isSectionId(section) ? section : firstAllowed;
  const current = SECTIONS.find((s) => s.id === active)!;

  const host = getStoredInstance()?.raw ?? "";
  const name = server?.server_name ?? host;

  return (
    <>
      <aside className="flex w-[244px] shrink-0 flex-col overflow-hidden rounded-lg bg-background-secondary max-md:hidden">
        <div className="flex items-center gap-3 px-3.5 pb-1.5 pt-4">
          <SpaceIcon id={appearance.id} name={name} src={appearance.avatar} look={appearance.look.icon} size={40} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="pb-panel-header truncate leading-tight">{server?.server_name ?? " "}</span>
            <span className="pb-meta truncate text-xs">
              {owner ? "Owner" : (rolesOf(me)[0]?.name ?? "Member")} · {server?.version || host}
            </span>
          </div>
        </div>

        <nav aria-label="Control panel sections" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <Link
            to={lastAppLocation()}
            className="mt-1 flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-sm text-text-tertiary no-underline hover:bg-surface-secondary hover:text-text"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to app
          </Link>
          {GROUPS.filter((group) => group.ids.some(allowed)).map((group) => (
            <div key={group.name} role="group" aria-label={group.name}>
              <div className="pb-section-label px-2.5 pb-1.5 pt-3.5">{group.name}</div>
              {group.ids.filter(allowed).map((id) => {
                const { label, icon: Icon, ...rest } = SECTIONS.find((s) => s.id === id)!;
                return (
                  <Link
                    key={id}
                    to={`/control-panel/${id}`}
                    aria-current={active === id ? "page" : undefined}
                    className={[
                      "flex h-[34px] items-center gap-2.5 rounded-sm px-2.5 text-sm no-underline transition-colors duration-(--motion-fast)",
                      active === id ? "bg-surface-tertiary font-semibold text-text" : "font-medium text-text-tertiary hover:bg-surface-secondary hover:text-text-body",
                    ].join(" ")}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    {id === "join-requests" && pendingRequests > 0 && <CountBadge count={pendingRequests} />}
                    {"planned" in rest && <span className="text-xs text-text-faint">Soon</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {!owner && <p className="pb-meta m-0 px-4 pb-4 pt-2 text-xs leading-snug">You see the parts your roles open.</p>}
      </aside>

      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-lg bg-surface px-5 py-[22px] sm:px-6">
        <div className="mx-auto flex min-h-full w-full max-w-[1200px] flex-col gap-4">
          {!("ownTitle" in current) && (
            <header className="flex flex-col gap-1">
              <h1 className="pb-display m-0">{current.label}</h1>
              <p className="m-0 text-sm text-text-tertiary">{current.description}</p>
            </header>
          )}
          <div className="flex flex-1 flex-col gap-4">
            <SectionBody id={active} />
          </div>
        </div>
      </main>
    </>
  );
}
