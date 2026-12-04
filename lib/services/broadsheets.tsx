import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { BroadsheetDocument } from "@/components/report-card/broadsheet-pdf";
import { buildBroadsheet } from "../broadsheet";
import { formatDateTime } from "../format";
import type { UserContext } from "../permissions";

const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A class broadsheet as a landscape PDF, scoped to what the viewer may see. */
export async function renderBroadsheet(user: UserContext, classArmId: string, termId: string) {
  const sheet = await buildBroadsheet(user, classArmId, termId);
  const buffer = await renderToBuffer(<BroadsheetDocument sheet={sheet} generatedAt={formatDateTime(new Date())} />);
  return { buffer, filename: `${slug(sheet.arm.label)}_${slug(sheet.term.label)}_broadsheet.pdf` };
}
