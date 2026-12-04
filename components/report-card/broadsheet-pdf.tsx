import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { BRAND_HEX } from "@/lib/brand";
import type { Broadsheet } from "@/lib/broadsheet";
import { ordinal } from "@/lib/results";
import { STATUS_LABELS } from "@/lib/workflow";

// Landscape A4 class broadsheet: every student × every subject (each component, total,
// grade) plus overall total, average, position and passes. Server-only.

Font.registerHyphenationCallback((word) => [word]);

const INK = "#111827";
const MUTED = "#4b5563";
const RULE = "#1f2937";
const SHADE = "#eef3fb";
const BOLD = "Helvetica-Bold";
const WIDTH = 842 - 2 * 20; // A4 landscape minus page padding

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, fontSize: 5.6, color: INK, fontFamily: "Helvetica" },
  row: { flexDirection: "row" },
  cell: {
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: RULE,
    paddingVertical: 2,
    textAlign: "center",
    justifyContent: "center",
  },
  bold: { fontFamily: BOLD },
  small: { fontSize: 6.5, color: MUTED },
});

/** One-character column code: the digit of CA1/CA2, otherwise the first letter. */
function shortCode(code: string) {
  const digit = code.match(/\d$/);
  return digit ? digit[0] : code[0];
}

function overallValue(key: string, st: Broadsheet["students"][number]) {
  if (key === "total") return st.total;
  if (key === "avg") return st.average ?? "—";
  if (key === "pos") return st.position ? ordinal(st.position) : "—";
  return `${st.passed}/${st.graded}`;
}

export function BroadsheetDocument({ sheet, generatedAt }: { sheet: Broadsheet; generatedAt: string }) {
  const pos = sheet.showPositions;
  const n = sheet.components.length;
  const nameW = 108;
  // Overall columns only when every subject is visible (see Broadsheet.partial).
  const overall = sheet.partial
    ? []
    : [
        { key: "total", label: "Total", w: 30 },
        { key: "avg", label: "Avg", w: 28 },
        ...(pos ? [{ key: "pos", label: "Pos.", w: 24 }] : []),
        { key: "passed", label: "Passed", w: 26 },
      ];
  const overallW = overall.reduce((a, c) => a + c.w, 0);
  const groupW = (WIDTH - nameW - overallW) / Math.max(sheet.subjects.length, 1);
  const colW = groupW / (n + 2);
  const shade = (j: number) => (j % 2 === 0 ? { backgroundColor: SHADE } : {});
  const codes = [...sheet.components.map((c) => shortCode(c.code)), "T", "G"];

  return (
    <Document title={`${sheet.arm.label} broadsheet – ${sheet.term.label}`} author={sheet.school.name} creator="NERGY">
      <Page size="A4" orientation="landscape" style={s.page}>
        {/* Header */}
        <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1.5, borderBottomColor: BRAND_HEX, paddingBottom: 4, marginBottom: 5 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: BRAND_HEX, alignItems: "center", justifyContent: "center", marginRight: 8 }}>
            <Text style={{ color: "white", fontFamily: BOLD, fontSize: 9 }}>{sheet.school.shortName}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: BOLD, fontSize: 14, color: BRAND_HEX }}>{sheet.school.name.toUpperCase()}</Text>
            <Text style={s.small}>{[sheet.school.address, sheet.school.motto && `Motto: ${sheet.school.motto}`].filter(Boolean).join(" · ")}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontFamily: BOLD, fontSize: 10 }}>
              {sheet.arm.label}
              {sheet.arm.stream ? ` (${sheet.arm.stream})` : ""} BROADSHEET
            </Text>
            <Text style={{ fontSize: 8 }}>{sheet.term.label}</Text>
            <Text style={[s.bold, { fontSize: 7, color: sheet.final ? "#15803d" : "#b45309", marginTop: 1 }]}>
              {sheet.final ? "FINAL" : "PROVISIONAL: NOT EVERY SUBJECT IS PUBLISHED"}
            </Text>
            {sheet.partial && <Text style={[s.small, { marginTop: 1 }]}>Department subjects only: no overall figures.</Text>}
          </View>
        </View>

        <View style={{ borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: RULE }}>
          {/* Subject names (repeated on every page) */}
          <View style={s.row} fixed>
            <View style={[s.cell, { width: nameW, textAlign: "left", paddingHorizontal: 3 }]}>
              <Text style={s.bold}>STUDENT</Text>
            </View>
            {sheet.subjects.map((sub, j) => (
              <View key={sub.id} style={[s.cell, { width: groupW, paddingHorizontal: 1 }, shade(j)]}>
                <Text style={[s.bold, { fontSize: 5.8 }]}>{sub.name.toUpperCase()}</Text>
                {sub.status !== "PUBLISHED" && sub.status !== "LOCKED" && (
                  <Text style={{ fontSize: 5, color: MUTED }}>({STATUS_LABELS[sub.status]})</Text>
                )}
              </View>
            ))}
            {overallW > 0 && (
              <View style={[s.cell, { width: overallW }]}>
                <Text style={s.bold}>OVERALL</Text>
              </View>
            )}
          </View>
          <View style={s.row} fixed>
            <View style={[s.cell, { width: nameW, textAlign: "left", paddingHorizontal: 3 }]}>
              <Text style={{ color: MUTED }}>Name / admission no.</Text>
            </View>
            {sheet.subjects.map((sub, j) =>
              codes.map((c, k) => (
                <View key={`${sub.id}-${k}`} style={[s.cell, { width: colW }, shade(j)]}>
                  <Text style={k >= n ? s.bold : { color: MUTED }}>{c}</Text>
                </View>
              )),
            )}
            {overall.map((o) => (
              <View key={o.key} style={[s.cell, { width: o.w }]}>
                <Text style={s.bold}>{o.label}</Text>
              </View>
            ))}
          </View>

          {sheet.students.map((st) => (
            <View key={st.id} style={[s.row, { minHeight: 0 }]} wrap={false}>
              <View style={[s.cell, { width: nameW, textAlign: "left", paddingHorizontal: 3, paddingVertical: 1 }]}>
                <Text style={[s.bold, { fontSize: 5.8 }]}>{st.name}</Text>
                <Text style={{ fontSize: 4.8, color: MUTED }}>{st.admissionNo}</Text>
              </View>
              {st.cells.map((cell, j) =>
                cell ? (
                  [...cell.scores, cell.total ?? "—", cell.grade ?? "—"].map((v, k) => (
                    <View key={`${j}-${k}`} style={[s.cell, { width: colW, paddingVertical: 1 }, shade(j)]}>
                      <Text
                        style={[
                          k === n ? (cell.complete ? s.bold : { fontFamily: "Helvetica-Oblique", color: MUTED }) : {},
                          k === n + 1 ? [s.bold, !cell.isPass && cell.grade ? { color: "#b91c1c" } : {}] : {},
                          v === "ABS" ? { fontSize: 4.6, color: MUTED } : {},
                        ].flat()}
                      >
                        {v}
                      </Text>
                    </View>
                  ))
                ) : (
                  <View key={j} style={[s.cell, { width: groupW }, shade(j)]}>
                    <Text style={{ color: MUTED }}>—</Text>
                  </View>
                ),
              )}
              {overall.map((o) => (
                <View key={o.key} style={[s.cell, { width: o.w }]}>
                  <Text style={o.key === "total" || o.key === "avg" ? s.bold : {}}>{overallValue(o.key, st)}</Text>
                </View>
              ))}
            </View>
          ))}

          {(
            [
              ["CLASS AVERAGE", "average"],
              ["HIGHEST", "highest"],
              ["LOWEST", "lowest"],
            ] as const
          ).map(([label, key]) => (
            <View key={key} style={s.row} wrap={false}>
              <View style={[s.cell, { width: nameW, textAlign: "left", paddingHorizontal: 3 }]}>
                <Text style={s.bold}>{label}</Text>
              </View>
              {sheet.subjects.map((sub, j) => (
                <View key={sub.id} style={[s.cell, { width: groupW }, shade(j)]}>
                  <Text style={s.bold}>{sub[key] ?? "—"}</Text>
                </View>
              ))}
              {overallW > 0 && (
                <View style={[s.cell, { width: overallW }]}>
                  <Text style={s.bold}>{key === "average" ? (sheet.classAverage ?? "—") : ""}</Text>
                </View>
              )}
            </View>
          ))}
        </View>

        {/* Key, signatures, generation stamp */}
        <View style={{ flexDirection: "row", marginTop: 6, alignItems: "flex-start" }} wrap={false}>
          <View style={{ flex: 1 }}>
            <Text style={s.small}>
              Columns:{" "}
              {[...sheet.components.map((c) => `${shortCode(c.code)} = ${c.name} (${c.max})`), "T = Total (100)", "G = Grade"].join(" · ")}
            </Text>
            <Text style={[s.small, { marginTop: 1 }]}>
              Totals in italics are incomplete: no grade, and not counted in the average or position. Grades in red are below the pass mark.
            </Text>
            <Text style={[s.small, { marginTop: 1 }]}>Generated by NERGY on {generatedAt}.</Text>
          </View>
          {[
            ["Class teacher", sheet.signatories.classTeacher],
            ["Principal", sheet.signatories.principal],
          ].map(([role, name]) => (
            <View key={role} style={{ width: 150, marginLeft: 16, alignItems: "center" }}>
              <View style={{ borderBottomWidth: 0.75, borderBottomColor: RULE, width: 140, height: 16 }} />
              <Text style={[s.bold, { fontSize: 6.5, marginTop: 2 }]}>{(name ?? "").toUpperCase()}</Text>
              <Text style={s.small}>{role}&apos;s signature &amp; date</Text>
            </View>
          ))}
        </View>
        <Text style={[s.small, { position: "absolute", bottom: 8, right: 20 }]} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} fixed />
      </Page>
    </Document>
  );
}
