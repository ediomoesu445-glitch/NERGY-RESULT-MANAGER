import { hasPermission, type Permission, type UserContext } from "./permissions";

// Sidebar items. Visibility uses hasPermission() (does the role carry it at all);
// each page still checks can() itself, so hiding a link is never the access check.

export type NavIcon =
  | "dashboard"
  | "results"
  | "scores"
  | "approvals"
  | "corrections"
  | "students"
  | "teachers"
  | "terms"
  | "classes"
  | "subjects"
  | "assignments"
  | "grading"
  | "audit"
  | "comments"
  | "ratings"
  | "broadsheet"
  | "settings"
  | "ask";

export type NavItem = { href: string; label: string; icon: NavIcon };
export type NavGroup = { label: string; items: NavItem[] };

type Def = NavItem & { permission: Permission | Permission[] };

const GROUPS: { label: string; items: Def[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "dashboard", permission: "dashboard.view" },
      { href: "/ask", label: "Ask NERGY", icon: "ask", permission: "ai.ask" },
    ],
  },
  {
    label: "Results",
    items: [
      { href: "/results?status=DRAFT", label: "Enter scores", icon: "scores", permission: "scores.enter" },
      { href: "/results", label: "Result sheets", icon: "results", permission: "results.view" },
      { href: "/broadsheets", label: "Broadsheets", icon: "broadsheet", permission: "broadsheets.view" },
      { href: "/approvals", label: "Approvals", icon: "approvals", permission: ["results.review", "results.approve", "results.publish"] },
      { href: "/corrections", label: "Corrections", icon: "corrections", permission: ["corrections.request", "corrections.decide"] },
      { href: "/comments", label: "Report comments", icon: "comments", permission: ["comments.classTeacher", "comments.principal"] },
      { href: "/ratings", label: "Traits & skills", icon: "ratings", permission: "ratings.classTeacher" },
      { href: "/audit", label: "Audit log", icon: "audit", permission: "audit.read" },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/students", label: "Students", icon: "students", permission: "students.read" },
      { href: "/teachers", label: "Teachers", icon: "teachers", permission: "teachers.read" },
    ],
  },
  {
    label: "Academic setup",
    items: [
      { href: "/setup/terms", label: "Sessions & terms", icon: "terms", permission: "academic.manage" },
      { href: "/setup/classes", label: "Classes & arms", icon: "classes", permission: "academic.manage" },
      { href: "/setup/subjects", label: "Subjects", icon: "subjects", permission: "academic.manage" },
      { href: "/setup/assignments", label: "Teacher assignments", icon: "assignments", permission: "academic.manage" },
      { href: "/setup/grading", label: "Grading scheme", icon: "grading", permission: "grading.manage" },
      { href: "/setup/school", label: "School settings", icon: "settings", permission: "settings.manage" },
    ],
  },
];

export function buildNav(user: UserContext): NavGroup[] {
  return GROUPS.map((g) => ({
    label: g.label,
    items: g.items
      .filter((i) => [i.permission].flat().some((p) => hasPermission(user, p)))
      .map(({ href, label, icon }) => ({ href, label, icon })),
  })).filter((g) => g.items.length);
}
