import { Outlet } from "react-router";
import { BrandLockup } from "@pufferblow/spines";

/** Signing in and signing up: the form, in the middle of the window, and nothing beside it. */
export function AuthLayout() {
  return (
    // Held from the top rather than centred, so fields that appear while you type (an invitation code) don't move the rest.
    // In a short window (the desktop app goes down to 600px) the logo and the space give way, so nothing scrolls.
    <main className="h-full w-full overflow-y-auto bg-background px-6 pb-10 pt-[clamp(2rem,12vh,9rem)] [@media(max-height:760px)]:py-4">
      <div className="mx-auto w-full max-w-[380px]">
        <BrandLockup size={34} className="mb-8 [@media(max-height:760px)]:hidden" />
        <Outlet />
      </div>
    </main>
  );
}
