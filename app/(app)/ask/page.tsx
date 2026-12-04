import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { aiConfigured, aiFeatureEnabled } from "@/lib/ai";
import { askHistory, PRESETS } from "@/lib/ai/ask";
import { requireUser } from "@/lib/current-user";
import { can } from "@/lib/permissions";
import { AskChat } from "./ask-chat";

export const metadata: Metadata = { title: "Ask NERGY" };

export default async function AskPage() {
  const user = await requireUser();
  if (!can(user, "ai.ask")) return <NoAccess what="Ask NERGY" />;
  const [history, enabled] = await Promise.all([askHistory(user), aiFeatureEnabled(user.schoolId, "ask")]);
  const available = enabled && aiConfigured();
  return (
    <>
      <PageHeader
        title="Ask NERGY"
        description="Ask about results, attendance and students who may need support. Answers come from the school's own records; NERGY only phrases them."
      />
      <AskChat
        available={available}
        unavailableReason={!enabled ? "Ask NERGY is switched off in school settings." : "AI isn't set up yet, so typed questions are off."}
        presets={PRESETS.map((p) => ({ id: p.id, label: p.label }))}
        history={history.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() }))}
      />
    </>
  );
}
