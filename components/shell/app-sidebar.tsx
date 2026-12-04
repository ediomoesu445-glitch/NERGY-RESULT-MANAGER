"use client";

import {
  BookOpen,
  CalendarRange,
  ClipboardCheck,
  FilePenLine,
  GraduationCap,
  Grid3x3,
  LayoutDashboard,
  Layers,
  ListChecks,
  PenLine,
  Table2,
  type LucideIcon,
  MessageSquareText,
  ScrollText,
  Settings,
  Sparkles,
  SlidersHorizontal,
  UserCog,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NergyLogo } from "@/components/nergy-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { NavGroup, NavIcon } from "@/lib/nav";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  results: Table2,
  scores: PenLine,
  approvals: ClipboardCheck,
  corrections: FilePenLine,
  students: GraduationCap,
  teachers: Users,
  terms: CalendarRange,
  classes: Layers,
  subjects: BookOpen,
  assignments: UserCog,
  grading: SlidersHorizontal,
  audit: ScrollText,
  comments: MessageSquareText,
  ratings: ListChecks,
  broadsheet: Grid3x3,
  settings: Settings,
  ask: Sparkles,
};

export function AppSidebar({
  nav,
  schoolName,
  badges = {},
}: {
  nav: NavGroup[];
  schoolName: string;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/dashboard" className="flex items-center gap-2 px-1 py-1.5" onClick={() => setOpenMobile(false)}>
          <NergyLogo compact />
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block text-sm font-semibold leading-tight">NERGY</span>
            <span className="block truncate text-xs text-muted-foreground">{schoolName}</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {nav.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = ICONS[item.icon];
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const badge = badges[item.href];
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link href={item.href} onClick={() => setOpenMobile(false)}>
                          <Icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {badge ? <SidebarMenuBadge>{badge}</SidebarMenuBadge> : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="group-data-[collapsible=icon]:hidden">
        <p className="px-2 pb-1 text-xs text-muted-foreground">NERGY demo · v0.1</p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
