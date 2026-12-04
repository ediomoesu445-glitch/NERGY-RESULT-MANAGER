import type { Metadata } from "next";
import Link from "next/link";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { AddArmDialog, EditArmDialog } from "./classes-client";

export const metadata: Metadata = { title: "Classes & arms" };

export default async function ClassesPage() {
  const user = await requireUser();
  if (!can(user, "academic.manage")) return <NoAccess what="academic setup" />;
  const term = await getActiveTerm(user.schoolId);

  const classes = await db.class.findMany({
    where: { schoolId: user.schoolId },
    orderBy: { level: "asc" },
    include: {
      arms: {
        orderBy: { name: "asc" },
        include: {
          _count: { select: { enrollments: { where: { sessionId: term?.sessionId } } } },
          assignments: {
            where: { sessionId: term?.sessionId },
            include: { teacher: { include: { user: true } } },
          },
        },
      },
    },
  });

  return (
    <>
      <PageHeader
        title="Classes & arms"
        description={`Class arms, streams and class teachers for the ${term?.sessionName ?? "current"} session.`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        {classes.map((c) => (
          <Card key={c.id}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                {c.name}
                <Badge variant="outline" className="font-normal">
                  {c.section}
                </Badge>
              </CardTitle>
              <AddArmDialog classId={c.id} className={c.name} />
            </CardHeader>
            <CardContent className="divide-y">
              {c.arms.map((arm) => {
                const ct = arm.assignments.find((a) => a.kind === "CLASS_TEACHER");
                const subjects = arm.assignments.filter((a) => a.kind === "SUBJECT_TEACHER").length;
                return (
                  <div key={arm.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {c.name}
                        {arm.name}
                        {arm.stream && <span className="ml-2 text-sm font-normal text-muted-foreground">{arm.stream}</span>}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {arm._count.enrollments} students · {subjects} subjects · class teacher:{" "}
                        {ct ? ct.teacher.user.name : <span className="text-destructive">not assigned</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Link
                        href={`/setup/assignments?arm=${arm.id}`}
                        className="rounded-md px-2 py-1 text-sm text-primary hover:bg-muted"
                      >
                        Teachers
                      </Link>
                      <EditArmDialog arm={{ id: arm.id, label: `${c.name}${arm.name}`, stream: arm.stream }} />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
