// The one-click demo accounts on the login page (only when DEMO_MODE=true).
// The seed creates these users; the demo sign-in looks them up by email.

export const DEMO_ACCOUNTS = [
  { key: "principal", label: "Principal", email: "principal@greenfield.demo", blurb: "Approves results, decides corrections" },
  { key: "admin", label: "School Admin", email: "admin@greenfield.demo", blurb: "Sets up the school, publishes results" },
  { key: "hod", label: "Head of Department", email: "ibrahim.musa@greenfield.demo", blurb: "Reviews Sciences result sheets" },
  { key: "teacher", label: "Teacher", email: "ngozi.okafor@greenfield.demo", blurb: "SS Mathematics, class teacher of SS2A" },
  { key: "student", label: "Student", email: "chiamaka.eze@student.greenfield.demo", blurb: "SS2A student" },
  { key: "parent", label: "Parent", email: "emeka.eze@parent.greenfield.demo", blurb: "Parent of two students" },
] as const;

export type DemoAccountKey = (typeof DEMO_ACCOUNTS)[number]["key"];

export function demoAccountEmail(key: string): string | undefined {
  return DEMO_ACCOUNTS.find((a) => a.key === key)?.email;
}
