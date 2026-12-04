-- CreateIndex
CREATE INDEX "AiOutput_termId_targetType_targetId_idx" ON "AiOutput"("termId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "AuditLog_schoolId_action_createdAt_idx" ON "AuditLog"("schoolId", "action", "createdAt");

