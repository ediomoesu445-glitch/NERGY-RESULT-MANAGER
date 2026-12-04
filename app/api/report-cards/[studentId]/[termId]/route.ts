import { route } from "@/lib/route";
import { renderReportCard, reportCardResource } from "@/lib/services/report-cards";

// One student's report card as a PDF. Staff in scope, the student, or a linked parent;
// published results only (buildReportCard refuses otherwise).
export const GET = route<{ studentId: string; termId: string }>(
  {
    permission: "reportCards.download",
    resource: (p, { user }) => reportCardResource(p.studentId, p.termId, user.schoolId),
  },
  async (req, p, { user }) => {
    const { buffer, filename } = await renderReportCard(user, p.studentId, p.termId, new URL(req.url).origin);
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  },
);
