import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { NotificationsBell } from "@/components/shell/notifications-bell";
import { TermSwitcher } from "@/components/shell/term-switcher";
import { UserMenu } from "@/components/shell/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { requireUser } from "@/lib/current-user";
import { buildNav } from "@/lib/nav";
import { isStaff } from "@/lib/permissions";
import { loadShell } from "@/lib/shell";
import { getActiveTerm } from "@/lib/terms";

export default async function StaffLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  if (!isStaff(user)) redirect("/portal");

  const [shell, term, cookieStore] = await Promise.all([loadShell(user), getActiveTerm(user.schoolId), cookies()]);
  const sidebarOpen = cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar nav={buildNav(user)} schoolName={shell.school.name} />
      <SidebarInset className="min-w-0">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Skip to content
        </a>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 hidden h-5 sm:block" />
          <p className="hidden min-w-0 truncate text-sm font-medium lg:block">{shell.school.name}</p>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {term && <TermSwitcher terms={shell.terms} activeId={term.id} />}
            <NotificationsBell items={shell.notifications} unread={shell.unread} />
            <ThemeToggle />
            <UserMenu name={user.name} email={user.email} roles={shell.roleLabels} />
          </div>
        </header>
        <div id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 py-6 outline-none sm:px-6 lg:px-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
