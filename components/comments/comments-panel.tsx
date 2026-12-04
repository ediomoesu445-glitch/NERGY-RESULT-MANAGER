"use client";

import { Check, Loader2, Lock, Pencil, RefreshCw, Sparkles, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideSuggestionAction, suggestCommentsAction } from "@/app/actions/ai";
import { saveCommentAction } from "@/app/(app)/results/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type CommentTargetProp = { kind: "SUBJECT_TEACHER"; sheetId: string } | { kind: "CLASS_TEACHER" | "PRINCIPAL"; termId: string };
export type PanelStudent = { id: string; name: string; admissionNo: string; info?: string; comment: string; otherComment?: string | null };
export type PanelSuggestion = { aiOutputId: string; studentId: string; text: string; source: "ai" | "template" };
type Tone = "encouraging" | "formal" | "concise";

export function CommentsPanel({
  target,
  students,
  suggestions: initialSuggestions,
  locked,
  lockedReason,
  otherLabel,
  aiLabel,
}: {
  target: CommentTargetProp;
  students: PanelStudent[];
  suggestions: PanelSuggestion[];
  locked: boolean;
  lockedReason?: string;
  otherLabel?: string;
  /** e.g. "AI suggestions" or "Template suggestions (AI not set up)". */
  aiLabel: string;
}) {
  const [tone, setTone] = useState<Tone>("encouraging");
  const [comments, setComments] = useState(() => Object.fromEntries(students.map((s) => [s.id, s.comment])));
  const [suggestions, setSuggestions] = useState(() => new Map(initialSuggestions.map((s) => [s.studentId, s])));
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [bulk, startBulk] = useTransition();

  const mark = (ids: string[], on: boolean) =>
    setBusy((b) => {
      const next = new Set(b);
      ids.forEach((i) => (on ? next.add(i) : next.delete(i)));
      return next;
    });

  async function suggest(ids: string[]) {
    mark(ids, true);
    const res = await suggestCommentsAction({ target, studentIds: ids, tone });
    mark(ids, false);
    if (!res.ok) return void toast.error(res.error);
    setSuggestions((m) => {
      const next = new Map(m);
      for (const s of res.data) next.set(s.studentId, s);
      return next;
    });
    const note = res.data.find((d) => d.note)?.note;
    if (note) toast.info(note);
  }

  const withoutComment = students.filter((s) => !comments[s.id] && !suggestions.has(s.id)).map((s) => s.id);

  return (
    <div className="space-y-3">
      {locked ? (
        <p className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="size-4" /> {lockedReason ?? "Comments are locked."}
        </p>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border bg-brand-soft/40 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            <Sparkles className="mr-1 inline size-4 text-brand" />
            {aiLabel}: you review every suggestion, and the saved comment is yours.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
              <SelectTrigger className="h-9 w-40" aria-label="Tone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="encouraging">Encouraging</SelectItem>
                <SelectItem value="formal">Formal</SelectItem>
                <SelectItem value="concise">Concise</SelectItem>
              </SelectContent>
            </Select>
            <Button disabled={bulk || !withoutComment.length} onClick={() => startBulk(() => suggest(withoutComment))}>
              {bulk ? <Loader2 className="animate-spin" /> : <Sparkles />} Suggest for whole class
              {withoutComment.length > 0 && ` (${withoutComment.length})`}
            </Button>
          </div>
        </div>
      )}

      {students.map((s) => (
        <StudentRow
          key={s.id}
          student={s}
          target={target}
          locked={locked}
          otherLabel={otherLabel}
          comment={comments[s.id] ?? ""}
          suggestion={suggestions.get(s.id) ?? null}
          busy={busy.has(s.id)}
          onSuggest={() => suggest([s.id])}
          onSaved={(body) => setComments((c) => ({ ...c, [s.id]: body }))}
          onSuggestionDone={() =>
            setSuggestions((m) => {
              const next = new Map(m);
              next.delete(s.id);
              return next;
            })
          }
        />
      ))}
    </div>
  );
}

function StudentRow({
  student,
  target,
  locked,
  otherLabel,
  comment,
  suggestion,
  busy,
  onSuggest,
  onSaved,
  onSuggestionDone,
}: {
  student: PanelStudent;
  target: CommentTargetProp;
  locked: boolean;
  otherLabel?: string;
  comment: string;
  suggestion: PanelSuggestion | null;
  busy: boolean;
  onSuggest: () => void;
  onSaved: (body: string) => void;
  onSuggestionDone: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [editingSuggestion, setEditingSuggestion] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const saveManual = () =>
    start(async () => {
      const body = editing ?? "";
      const res = await saveCommentAction({ target, studentId: student.id, body });
      if (!res.ok) return void toast.error(res.error);
      onSaved(body.trim());
      setEditing(null);
    });

  const decide = (decision: "accept" | "reject") =>
    start(async () => {
      if (!suggestion) return;
      const res = await decideSuggestionAction({ aiOutputId: suggestion.aiOutputId, decision, body: decision === "accept" ? (editingSuggestion ?? suggestion.text) : undefined });
      if (!res.ok) return void toast.error(res.error);
      if (decision === "accept") {
        onSaved(res.data.body ?? "");
        toast.success("Comment saved");
      }
      setEditingSuggestion(null);
      onSuggestionDone();
    });

  return (
    <Card className="gap-0 py-3">
      <CardContent className="grid gap-3 px-4 md:grid-cols-[13rem_1fr]">
        <div className="min-w-0">
          <p className="truncate font-medium">{student.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{student.admissionNo}</p>
          {student.info && <p className="mt-1 text-xs text-muted-foreground">{student.info}</p>}
        </div>
        <div className="min-w-0 space-y-2">
          {editing !== null ? (
            <div className="space-y-2">
              <Textarea value={editing} onChange={(e) => setEditing(e.target.value)} rows={2} maxLength={600} aria-label={`Comment for ${student.name}`} autoFocus />
              <div className="flex gap-2">
                <Button size="sm" disabled={pending} onClick={saveManual}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <p className={comment ? "text-sm" : "text-sm italic text-muted-foreground"}>{comment || "No comment yet."}</p>
              {!locked && (
                <div className="flex shrink-0 gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label={`Write comment for ${student.name}`} onClick={() => setEditing(comment)}>
                    <Pencil />
                  </Button>
                  {!suggestion && (
                    <Button size="sm" variant="outline" disabled={busy} onClick={onSuggest}>
                      {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Suggest
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {suggestion && !locked && (
            <div className="rounded-lg border border-dashed border-brand/40 bg-brand-soft/30 p-3">
              <div className="mb-1 flex items-center gap-2">
                <Badge variant="outline" className="font-normal">
                  {suggestion.source === "ai" ? "AI suggestion" : "Template suggestion"}
                </Badge>
              </div>
              {editingSuggestion !== null ? (
                <Textarea value={editingSuggestion} onChange={(e) => setEditingSuggestion(e.target.value)} rows={2} maxLength={600} aria-label="Edit suggestion" autoFocus />
              ) : (
                <p className="text-sm">{suggestion.text}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" disabled={pending} onClick={() => decide("accept")}>
                  <Check /> {editingSuggestion !== null ? "Save edited" : "Accept"}
                </Button>
                {editingSuggestion === null && (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditingSuggestion(suggestion.text)}>
                    <Pencil /> Edit
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={pending || busy} onClick={onSuggest}>
                  {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Regenerate
                </Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => decide("reject")}>
                  <X /> Reject
                </Button>
              </div>
            </div>
          )}
          {student.otherComment && otherLabel && (
            <p className="truncate text-xs text-muted-foreground">
              {otherLabel}: &ldquo;{student.otherComment}&rdquo;
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
