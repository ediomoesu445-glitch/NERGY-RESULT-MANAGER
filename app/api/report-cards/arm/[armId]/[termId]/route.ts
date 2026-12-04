import { route } from "@/lib/route";
import { renderArmReportCards } from "@/lib/services/report-cards";

export const maxDuration = 120;

// Every report card for a class arm as a zip: school leadership or the arm's class teacher.
export const GET = route<{ armId: string; termId: string }>(
  { permission: "reportCards.download", resource: (p) => ({ classArmId: p.armId }) },
  async (req, p, { user }) => {
    const { content, filename } = await renderArmReportCards(user, p.armId, p.termId, new URL(req.url).origin);
    return new Response(content as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  },
);
