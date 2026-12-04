import "server-only";
import { randomBytes } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import JSZip from "jszip";
import QRCode from "qrcode";
import { ReportCardDocument } from "@/components/report-card/report-card-pdf";
import { db } from "../db";
import { AppError, notFound } from "../errors";
import { formatDateTime } from "../format";
import type { Resource, UserContext } from "../permissions";
import { buildReportCard } from "../report-card";
import { RATING_KEY } from "./ratings";

const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Permission resource for a student's report card in a term. */
export async function reportCardResource(studentId: string, termId: string, schoolId: string): Promise<Resource> {
  const term = await db.term.findFirst({ where: { id: termId, session: { schoolId } } });
  if (!term) throw notFound("Term");
  const e = await db.enrollment.findFirst({ where: { studentId, sessionId: term.sessionId, student: { schoolId } } });
  if (!e) throw notFound("Student");
  return { studentId, studentArmId: e.classArmId };
}

/**
 * Render one report card. Each download is recorded as a ReportCardIssue: the QR code
 * points at /verify/{token}, which shows "Superseded" if scores change afterwards.
 */
export async function renderReportCard(user: UserContext, studentId: string, termId: string, origin: string) {
  const card = await buildReportCard(db, studentId, termId, user.schoolId);
  const token = randomBytes(12).toString("base64url");
  const issue = await db.reportCardIssue.create({
    data: { studentId, termId, token, scoresHash: card.scoresHash, average: card.summary.average, issuedById: user.id },
  });
  const verifyUrl = `${origin}/verify/${token}`;
  const qr = await QRCode.toDataURL(verifyUrl, { margin: 0, width: 240, errorCorrectionLevel: "M" });
  const buffer = await renderToBuffer(
    <ReportCardDocument card={card} qr={qr} verifyUrl={verifyUrl} issuedAt={formatDateTime(issue.issuedAt)} ratingKey={RATING_KEY} />,
  );
  return {
    buffer,
    filename: `${slug(card.student.admissionNo)}_${slug(card.student.name)}_${slug(card.term.label)}.pdf`,
    card,
  };
}

/** Every report card for a class arm, zipped. */
export async function renderArmReportCards(user: UserContext, classArmId: string, termId: string, origin: string) {
  const term = await db.term.findFirst({ where: { id: termId, session: { schoolId: user.schoolId } } });
  const arm = await db.classArm.findFirst({ where: { id: classArmId, class: { schoolId: user.schoolId } }, include: { class: true } });
  if (!term || !arm) throw notFound("Class or term");
  const students = await db.enrollment.findMany({
    where: { classArmId, sessionId: term.sessionId, student: { isActive: true } },
    include: { student: true },
    orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
  });
  if (!students.length) throw new AppError("No students in this class.");
  const zip = new JSZip();
  let label = "";
  for (const { studentId } of students) {
    const { buffer, filename, card } = await renderReportCard(user, studentId, termId, origin);
    zip.file(filename, buffer);
    label = card.term.label;
  }
  const content = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return { content, filename: `${arm.class.name}${arm.name}_${slug(label)}_report-cards.zip` };
}
