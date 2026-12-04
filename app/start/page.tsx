import { redirect } from "next/navigation";
import { requireUser } from "@/lib/current-user";
import { isStaff } from "@/lib/permissions";

// After sign-in: staff go to the dashboard, students and parents to the portal.
export default async function Start() {
  const user = await requireUser();
  redirect(isStaff(user) ? "/dashboard" : "/portal");
}
