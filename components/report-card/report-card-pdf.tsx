import { Document, Font, Image, Page, Polyline, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { BRAND_HEX } from "@/lib/brand";
import type { ReportCard } from "@/lib/report-card";
import { ordinal } from "@/lib/results";

// A4 terminal result sheet (spec §12), laid out like a traditional Nigerian school
// report: info block, cognitive-domain table with rotated headers, grade analysis,
// comments with signature lines on the left; attendance, affective and psychomotor
// ratings on the right. Server-only: rendered to a PDF buffer in a route handler.

// No automatic hyphenation: it split short headers with stray hyphens.
Font.registerHyphenationCallback((word) => [word]);

const INK = "#111827";
const MUTED = "#4b5563";
const RULE = "#1f2937";
const SHADE = "#e3ecfa";
const BOLD = "Helvetica-Bold";

// Column widths in points. The left column is 340pt and the right column 191pt.
const LEFT = 340;
const RIGHT = 191;

const s = StyleSheet.create({
  page: { padding: 18, fontSize: 7, color: INK, fontFamily: "Helvetica" },
  frame: { flexGrow: 1, borderWidth: 1.5, borderColor: RULE, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 8 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  crest: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: BRAND_HEX,
    alignItems: "center",
    justifyContent: "center",
  },
  crestInner: { width: 48, height: 48, borderRadius: 24, backgroundColor: BRAND_HEX, alignItems: "center", justifyContent: "center" },
  schoolName: { fontSize: 22, fontFamily: BOLD, color: BRAND_HEX, letterSpacing: 0.5, textAlign: "center" },
  headLine: { fontSize: 8.5, fontFamily: BOLD, textAlign: "center", marginTop: 2 },
  infoRow: { flexDirection: "row", alignItems: "flex-end", marginBottom: 5 },
  infoLabel: { fontFamily: BOLD, fontSize: 7, marginRight: 4 },
  infoValue: { fontFamily: BOLD, fontSize: 7.5, borderBottomWidth: 0.75, borderBottomColor: RULE, paddingBottom: 1, paddingLeft: 2, flexGrow: 1 },
  sectionTitle: { fontFamily: BOLD, fontSize: 7, color: BRAND_HEX, marginBottom: 2 },
  table: { borderTopWidth: 0.75, borderLeftWidth: 0.75, borderColor: RULE },
  row: { flexDirection: "row" },
  cell: {
    borderRightWidth: 0.75,
    borderBottomWidth: 0.75,
    borderColor: RULE,
    paddingHorizontal: 2,
    paddingVertical: 2,
    justifyContent: "center",
    fontSize: 7,
  },
  center: { textAlign: "center" },
  bold: { fontFamily: BOLD },
  small: { fontSize: 6.5, color: MUTED },
  line: { borderBottomWidth: 0.75, borderBottomColor: RULE, flexGrow: 1, marginLeft: 4, paddingBottom: 1 },
});

/** One bordered table cell. */
function Cell({ w, children, style }: { w: number; children?: React.ReactNode; style?: Style | Style[] }) {
  return (
    <View style={[s.cell, { width: w }, ...(Array.isArray(style) ? style : style ? [style] : [])]}>
      {typeof children === "string" || typeof children === "number" ? <Text>{children}</Text> : children}
    </View>
  );
}

/** Header cell with its label turned to read bottom-to-top, like the printed sheets. */
function RotatedHead({ w, h, label }: { w: number; h: number; label: string }) {
  return (
    <View style={[s.cell, { width: w, height: h, padding: 0, position: "relative" }]}>
      <Text
        style={{
          position: "absolute",
          width: h - 6,
          left: (w - (h - 6)) / 2,
          top: h / 2 - 4,
          transform: "rotate(-90deg)",
          transformOrigin: "50% 50%",
          fontFamily: BOLD,
          fontSize: 6.3,
          textAlign: "left",
        }}
      >
        {label.toUpperCase()}
      </Text>
    </View>
  );
}

function Tick() {
  return (
    <Svg width={7} height={7} viewBox="0 0 8 8">
      <Polyline points="1,4.2 3.1,6.3 7,1.5" stroke={INK} strokeWidth={1.3} fill="none" />
    </Svg>
  );
}

function Info({ label, value, flex = 1 }: { label: string; value: string; flex?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", flex, marginRight: 8 }}>
      <Text style={s.infoLabel}>{label}:</Text>
      <Text style={s.infoValue}>{value}</Text>
    </View>
  );
}

/** A–E rating grid for one domain, with a tick in the awarded column. */
function TraitTable({ title, rows }: { title: string; rows: { name: string; rating: string | null }[] }) {
  const nameW = RIGHT - 5 * 16;
  return (
    <View style={{ marginTop: 6 }}>
      <Text style={s.sectionTitle}>{title.toUpperCase()}</Text>
      <View style={s.table}>
        <View style={[s.row, { backgroundColor: SHADE }]}>
          <Cell w={nameW} style={s.bold}>
            Skill
          </Cell>
          {["A", "B", "C", "D", "E"].map((g) => (
            <Cell key={g} w={16} style={[s.bold, s.center]}>
              {g}
            </Cell>
          ))}
        </View>
        {rows.map((r) => (
          <View key={r.name} style={s.row}>
            <Cell w={nameW} style={[s.bold, { fontSize: 6.5 }]}>
              {r.name.toUpperCase()}
            </Cell>
            {["A", "B", "C", "D", "E"].map((g) => (
              <Cell key={g} w={16} style={{ alignItems: "center" }}>
                {r.rating === g ? <Tick /> : null}
              </Cell>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

export function ReportCardDocument({
  card,
  qr,
  verifyUrl,
  issuedAt,
  ratingKey,
}: {
  card: ReportCard;
  qr: string;
  verifyUrl: string;
  issuedAt: string;
  ratingKey: Record<string, string>;
}) {
  const pos = card.showPositions;
  const n = card.components.length;
  // Cognitive-domain columns: subject, components, total, grade, position, remark, signature.
  const compW = n ? Math.min(19, 95 / n) : 0;
  const fixed = { total: 20, grade: 18, pos: pos ? 20 : 0, remark: 52, sign: 38 };
  const subjectW = LEFT - compW * n - fixed.total - fixed.grade - fixed.pos - fixed.remark - fixed.sign;
  const headH = 82;
  const remarks = card.subjects.filter((x) => x.comment);
  const position = card.summary.position && pos ? ordinal(card.summary.position) : "—";
  const title = card.term.termLabel.toUpperCase();

  return (
    <Document title={`${card.student.name} – ${card.term.label} report card`} author={card.school.name} creator="NERGY">
      <Page size="A4" style={s.page}>
        <View style={s.frame}>
          {/* Header: crest, school name, address, motto, sheet title. */}
          <View style={s.header}>
            <View style={s.crest}>
              <View style={s.crestInner}>
                <Text style={{ color: "white", fontFamily: BOLD, fontSize: 13 }}>{card.school.shortName}</Text>
              </View>
            </View>
            <View style={{ flex: 1, alignItems: "center", paddingRight: 62 }}>
              <Text style={s.schoolName}>{card.school.name.toUpperCase()}</Text>
              {card.school.address && <Text style={[s.headLine, { fontSize: 9.5 }]}>{card.school.address}</Text>}
              {card.school.motto && (
                <Text style={[s.headLine, { fontFamily: "Helvetica-BoldOblique" }]}>Motto: {card.school.motto}</Text>
              )}
              <Text style={[s.headLine, { fontSize: 7 }]}>{card.student.section.toUpperCase()} SECONDARY SCHOOL · TERMINAL RESULT SHEET</Text>
              <Text style={[s.headLine, { fontSize: 9 }]}>{title} PERFORMANCE REPORT</Text>
            </View>
          </View>

          {/* Student and totals. */}
          <View style={{ marginBottom: 6 }}>
            <View style={s.infoRow}>
              <Info label="ADMISSION NO" value={card.student.admissionNo} />
              <View style={{ flex: 2 }} />
            </View>
            <View style={s.infoRow}>
              <Info label="STUDENT NAME" value={card.student.name.toUpperCase()} flex={2.2} />
              <Info label="GENDER" value={card.student.gender.toUpperCase()} />
              <Info label="POSITION" value={position} flex={0.8} />
            </View>
            <View style={s.infoRow}>
              <Info label="SESSION" value={card.term.sessionName} />
              <Info label="TERM" value={title} />
              <Info label="CLASS" value={card.student.arm + (card.student.stream ? ` (${card.student.stream})` : "")} flex={1.3} />
              <Info label="NO. IN CLASS" value={String(card.summary.outOf)} flex={0.8} />
            </View>
            <View style={s.infoRow}>
              <Info label="TOTAL OBTAINABLE" value={card.summary.totalObtainable} />
              <Info label="TOTAL OBTAINED" value={card.summary.totalScore} />
              <Info label="STUDENT AVERAGE" value={card.summary.average ?? "—"} />
              <Info label="CLASS AVERAGE" value={card.summary.classAverage ?? "—"} />
            </View>
            {card.promotion && (
              <View style={s.infoRow}>
                <Info label="PROMOTION STATUS" value={card.promotion.promoted ? "PROMOTED" : "NOT PROMOTED"} />
                <Info label="SUBJECTS PASSED" value={`${card.summary.passed} of ${card.summary.subjects}`} />
                <View style={{ flex: 2 }} />
              </View>
            )}
          </View>

          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {/* ── Left column ── */}
            <View style={{ width: LEFT }}>
              <Text style={s.sectionTitle}>COGNITIVE DOMAIN</Text>
              <View style={s.table}>
                <View style={s.row}>
                  <Cell w={subjectW} style={{ justifyContent: "flex-end" }}>
                    <Text style={s.bold}>SUBJECTS</Text>
                  </Cell>
                  {card.components.map((c) => (
                    <RotatedHead key={c.code} w={compW} h={headH} label={c.name} />
                  ))}
                  <RotatedHead w={fixed.total} h={headH} label="Total score" />
                  <RotatedHead w={fixed.grade} h={headH} label="Subject grade" />
                  {pos && <RotatedHead w={fixed.pos} h={headH} label="Subject position" />}
                  <Cell w={fixed.remark} style={[s.bold, s.center]}>
                    REMARKS
                  </Cell>
                  <Cell w={fixed.sign} style={[s.bold, s.center, { fontSize: 6 }]}>
                    TEACHER&apos;S SIGNATURE
                  </Cell>
                </View>
                <View style={[s.row, { backgroundColor: SHADE }]}>
                  <Cell w={subjectW} style={s.bold}>
                    Mark obtainable
                  </Cell>
                  {card.components.map((c) => (
                    <Cell key={c.code} w={compW} style={[s.bold, s.center]}>
                      {c.max}
                    </Cell>
                  ))}
                  <Cell w={fixed.total} style={[s.bold, s.center]}>
                    100
                  </Cell>
                  <Cell w={fixed.grade} />
                  {pos && <Cell w={fixed.pos} />}
                  <Cell w={fixed.remark} />
                  <Cell w={fixed.sign} />
                </View>
                {card.subjects.map((sub) => (
                  <View key={sub.name} style={[s.row, { minHeight: 17 }]} wrap={false}>
                    <Cell w={subjectW} style={[s.bold, { fontSize: 6.6 }]}>
                      {sub.name.toUpperCase()}
                    </Cell>
                    {sub.scores.map((v, j) => (
                      <Cell key={j} w={compW} style={s.center}>
                        {v}
                      </Cell>
                    ))}
                    <Cell w={fixed.total} style={[s.center, s.bold]}>
                      {sub.total ?? "—"}
                    </Cell>
                    <Cell w={fixed.grade} style={[s.center, s.bold, sub.grade === "F" ? { color: "#b91c1c" } : {}]}>
                      {sub.grade ?? "—"}
                    </Cell>
                    {pos && (
                      <Cell w={fixed.pos} style={s.center}>
                        {sub.position ? ordinal(sub.position) : "—"}
                      </Cell>
                    )}
                    <Cell w={fixed.remark} style={[s.bold, { fontSize: 6.5 }]}>
                      {sub.remark ?? ""}
                    </Cell>
                    <Cell w={fixed.sign} />
                  </View>
                ))}
                <View style={s.row}>
                  <Cell w={subjectW + compW * n} style={[s.bold, { textAlign: "right" }]}>
                    GRAND TOTAL SCORE OBTAINED
                  </Cell>
                  <Cell w={fixed.total} style={[s.bold, s.center]}>
                    {card.summary.totalScore}
                  </Cell>
                  <Cell w={fixed.grade + fixed.pos + fixed.remark + fixed.sign} />
                </View>
              </View>

              {/* Grade analysis. */}
              <Text style={[s.sectionTitle, { marginTop: 7 }]}>GRADE ANALYSIS</Text>
              <View style={s.table}>
                <View style={s.row}>
                  <Cell w={96} style={s.bold}>
                    Grade
                  </Cell>
                  {card.gradeAnalysis.map((g) => (
                    <Cell key={g.grade} w={(LEFT - 96) / card.gradeAnalysis.length} style={[s.bold, s.center]}>
                      {g.grade}
                    </Cell>
                  ))}
                </View>
                <View style={[s.row, { backgroundColor: SHADE }]}>
                  <Cell w={96} style={s.bold}>
                    No. of subjects
                  </Cell>
                  {card.gradeAnalysis.map((g) => (
                    <Cell key={g.grade} w={(LEFT - 96) / card.gradeAnalysis.length} style={[s.bold, s.center]}>
                      {String(g.count)}
                    </Cell>
                  ))}
                </View>
              </View>

              <Text style={[s.sectionTitle, { marginTop: 6 }]}>GRADE SCALE</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {card.bands.map((b, i) => (
                  <Text key={b.grade} style={[s.bold, { fontSize: 6.5, lineHeight: 1.35, marginRight: 6 }]}>
                    {b.grade} - {b.range} ({b.remark}){i < card.bands.length - 1 ? "," : ""}
                  </Text>
                ))}
              </View>

              {remarks.length > 0 && (
                <View style={{ marginTop: 6 }}>
                  <Text style={s.sectionTitle}>SUBJECT TEACHERS&apos; REMARKS</Text>
                  {remarks.map((r) => (
                    <Text key={r.name} style={{ fontSize: 6.5, lineHeight: 1.3 }}>
                      <Text style={s.bold}>{r.name}: </Text>
                      {r.comment}
                    </Text>
                  ))}
                </View>
              )}

              {/* Comments and signatures. */}
              <View style={{ marginTop: 8 }}>
                <Text style={s.infoLabel}>CLASS TEACHER&apos;S COMMENTS:</Text>
                <Text style={{ fontSize: 7.5, marginTop: 2, lineHeight: 1.35, minHeight: 20 }}>{card.comments.classTeacher ?? "—"}</Text>
                <View style={[s.infoRow, { marginTop: 3 }]}>
                  <Info label="CLASS TEACHER'S NAME" value={(card.signatories.classTeacher ?? "").toUpperCase()} />
                </View>
                <View style={[s.infoRow, { marginTop: 6 }]}>
                  <Text style={s.infoLabel}>SIGNATURE:</Text>
                  <View style={[s.line, { maxWidth: 170, height: 12 }]} />
                </View>
              </View>

              <View style={{ flexDirection: "row", marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.infoLabel}>PRINCIPAL&apos;S REMARKS:</Text>
                  <Text style={{ fontSize: 7.5, marginTop: 2, lineHeight: 1.35, minHeight: 20 }}>{card.comments.principal ?? "—"}</Text>
                  <View style={[s.infoRow, { marginTop: 3 }]}>
                    <Info label="PRINCIPAL'S NAME" value={(card.signatories.principal ?? "").toUpperCase()} />
                  </View>
                  <View style={[s.infoRow, { marginTop: 6 }]}>
                    <Text style={s.infoLabel}>SIGNATURE:</Text>
                    <View style={[s.line, { maxWidth: 150, height: 12 }]} />
                  </View>
                </View>
                <View style={{ width: 82, alignItems: "center", marginLeft: 6 }}>
                  <View style={{ width: 70, height: 58, borderWidth: 0.75, borderColor: MUTED, borderStyle: "dashed" }} />
                  <Text style={[s.small, { marginTop: 2 }]}>School stamp</Text>
                </View>
              </View>

              {card.promotion && !card.promotion.promoted && (
                <Text style={[s.small, { marginTop: 4 }]}>{card.promotion.reasons.join(" ")}</Text>
              )}
            </View>

            {/* ── Right column ── */}
            <View style={{ width: RIGHT }}>
              <Text style={s.sectionTitle}>ATTENDANCE SUMMARY</Text>
              <View style={s.table}>
                {[
                  ["No. of times school opened", String(card.attendance.total)],
                  ["No. of times present", String(card.attendance.present)],
                  ["No. of times absent", String(card.attendance.absent)],
                  ["Attendance", card.attendance.percent ? `${card.attendance.percent}%` : "—"],
                ].map(([l, v]) => (
                  <View key={l} style={s.row}>
                    <Cell w={RIGHT - 46} style={s.bold}>
                      {l}
                    </Cell>
                    <Cell w={46} style={[s.bold, s.center]}>
                      {v}
                    </Cell>
                  </View>
                ))}
              </View>

              <TraitTable title="Affective domain" rows={card.traits.affective} />
              <TraitTable title="Psychomotor domain" rows={card.traits.psychomotor} />

              <Text style={[s.sectionTitle, { marginTop: 6 }]}>KEYS TO RATING</Text>
              <View style={s.table}>
                {Object.entries(ratingKey).map(([g, text], i) => (
                  <View key={g} style={[s.row, i % 2 === 0 ? { backgroundColor: SHADE } : {}]}>
                    <Cell w={16} style={[s.bold, s.center]}>
                      {g}
                    </Cell>
                    <Cell w={RIGHT - 16} style={[s.bold, { fontSize: 6.2 }]}>
                      {text}
                    </Cell>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Next term dates. */}
          <View style={[s.row, { marginTop: 10 }]}>
            <Info label="NEXT TERM BEGINS" value={card.term.nextTermBegins ?? "—"} />
            <Info label="NEXT TERM ENDS" value={card.term.nextTermEnds ?? "—"} />
          </View>

          {/* Verification and generation stamp, pinned to the bottom of the frame. */}
          <View style={{ flexGrow: 1 }} />
          <View style={{ flexDirection: "row", alignItems: "center", borderTopWidth: 0.75, borderTopColor: RULE, paddingTop: 5 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            <Image src={qr} style={{ width: 40, height: 40, marginRight: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={s.bold}>Scan to verify this report card</Text>
              <Text style={s.small}>{verifyUrl}</Text>
            </View>
            <Text style={s.small}>Report generated on {issuedAt} · NERGY</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
