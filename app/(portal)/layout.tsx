import Link from "next/link";
import { redirect } from "next/navigation";
import { NergyLogo } from "@/components/nergy-logo";
import { NotificationsBell } from "@/components/shell/notifications-bell";
import { UserMenu } from "@/components/shell/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireUser } from "@/lib/current-user";
import { hasPermission } from "@/lib/permissions";
import { loadShell } from "@/lib/shell";

export default async function PortalLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  if (!hasPermission(user, "portal.view")) redirect("/dashboard");
  const shell = await loadShell(user);

  return (
    <div className="min-h-dvh bg-muted/30">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Link href="/portal" className="flex min-w-0 items-center gap-2">
            <NergyLogo compact />
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">NERGY</span>
              <span className="block truncate text-xs text-muted-foreground">{shell.school.name}</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            <NotificationsBell items={shell.notifications} unread={shell.unread} />
            <ThemeToggle />
            <UserMenu name={user.name} email={user.email} roles={shell.roleLabels} />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-6 outline-none">
        {children}
      </main>
    </div>
  );
}
