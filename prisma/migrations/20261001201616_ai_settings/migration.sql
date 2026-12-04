-- AlterTable
ALTER TABLE "School" ADD COLUMN     "aiCommentsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "aiSummaryEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "askNergyEnabled" BOOLEAN NOT NULL DEFAULT true;

