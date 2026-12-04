-- CreateEnum
CREATE TYPE "TraitDomain" AS ENUM ('AFFECTIVE', 'PSYCHOMOTOR');

-- CreateEnum
CREATE TYPE "TraitRatingValue" AS ENUM ('A', 'B', 'C', 'D', 'E');

-- AlterTable
ALTER TABLE "Term" ADD COLUMN     "nextTermEnds" DATE;

-- CreateTable
CREATE TABLE "Trait" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "domain" "TraitDomain" NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "Trait_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TraitRating" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "traitId" TEXT NOT NULL,
    "rating" "TraitRatingValue" NOT NULL,
    "ratedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TraitRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Trait_schoolId_domain_name_key" ON "Trait"("schoolId", "domain", "name");

-- CreateIndex
CREATE INDEX "TraitRating_termId_idx" ON "TraitRating"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "TraitRating_studentId_termId_traitId_key" ON "TraitRating"("studentId", "termId", "traitId");

-- AddForeignKey
ALTER TABLE "Trait" ADD CONSTRAINT "Trait_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TraitRating" ADD CONSTRAINT "TraitRating_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TraitRating" ADD CONSTRAINT "TraitRating_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TraitRating" ADD CONSTRAINT "TraitRating_traitId_fkey" FOREIGN KEY ("traitId") REFERENCES "Trait"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TraitRating" ADD CONSTRAINT "TraitRating_ratedById_fkey" FOREIGN KEY ("ratedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

