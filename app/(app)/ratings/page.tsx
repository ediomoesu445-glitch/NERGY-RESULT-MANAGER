import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { classTeacherArmIds } from "@/lib/scope";
import { armTermReleased } from "@/lib/services/comments";
import { RATING_KEY } from "@/lib/services/ratings";
import { getActiveTerm } from "@/lib/terms";
import { FilterSelect } from "../students/directory-controls";
import { RatingsGrid } from "./ratings-grid";

export const metadata: Metadata = { title: "Traits & skills" };

export default async function RatingsPage(props: PageProps<"/ratings">) {
  const user = await requireUser();
  if (!hasPermission(user, "ratings.classTeacher")) return <NoAccess what="trait ratings" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Traits & skills" description="No term set up yet." />;

  // Class teachers rate their own arms; the service re-checks every save.
  const arms = await db.classArm.findMany({
    where: { id: { in: classTeacherArmIds(user) }, class: { schoolId: user.schoolId } },
    include: { class: true },
    orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
  });
  const sp = await props.searchParams;
  const arm = arms.find((a) => a.id === sp.arm) ?? arms[0];
  if (!arm) return <EmptyState icon={ListChecks} title="No class to rate" description="You aren't class teacher of an arm this session." />;
  const label = `${arm.class.name}${arm.name}`;

  const [enrolments, traits, ratings, released] = await Promise.all([
    db.enrollment.findMany({
      where: { classArmId: arm.id, sessionId: term.sessionId, student: { isActive: true } },
      include: { student: true },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    db.trait.findMany({ where: { schoolId: user.schoolId }, orderBy: [{ domain: "asc" }, { order: "asc" }] }),
    db.traitRating.findMany({ where: { termId: term.id, student: { enrollments: { some: { classArmId: arm.id, sessionId: term.sessionId } } } } }),
    armTermReleased(db, arm.id, term.id),
  ]);

  return (
    <>
      <PageHeader
        title="Traits & skills"
        description={`Affective and psychomotor ratings for ${label}, ${term.label}. They print on each report card.`}
        actions={
          arms.length > 1 ? (
            <FilterSelect param="arm" value={arm.id} allLabel={label} options={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))} className="h-9 w-36" />
          ) : null
        }
      />
      <RatingsGrid
        key={`${arm.id}-${term.id}`}
        termId={term.id}
        locked={released}
        lockedReason={`${label}'s results for this term are published, so the ratings are locked.`}
        ratingKey={RATING_KEY}
        traits={traits.map((t) => ({ id: t.id, name: t.name, domain: t.domain }))}
        students={enrolments.map(({ student }) => ({
          id: student.id,
          name: fullName(student),
          admissionNo: student.admissionNo,
          ratings: Object.fromEntries(ratings.filter((r) => r.studentId === student.id).map((r) => [r.traitId, r.rating])),
        }))}
      />
    </>
  );
}
