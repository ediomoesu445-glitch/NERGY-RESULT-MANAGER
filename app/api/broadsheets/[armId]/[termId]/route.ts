import { route } from "@/lib/route";
import { renderBroadsheet } from "@/lib/services/broadsheets";

// A class broadsheet as a PDF: leadership, HODs (their department's subjects) or the
// arm's class teacher. Shows every sheet in its current state, marked provisional.
export const GET = route<{ armId: string; termId: string }>(
  { permission: "broadsheets.view", resource: (p) => ({ classArmId: p.armId }) },
  async (req, p, { user }) => {
    const { buffer, filename } = await renderBroadsheet(user, p.armId, p.termId);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  },
);
