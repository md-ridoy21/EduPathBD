ALTER TABLE "StudentProfile"
  ADD COLUMN IF NOT EXISTS "sscTotalMarks" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "hscTotalMarks" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "hscMathMarks" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "hscPhyMarks" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "hscChemMarks" DOUBLE PRECISION;

-- Some deployments removed the legacy labels while retaining historical rows elsewhere.
ALTER TYPE "EvidenceDataset" ADD VALUE IF NOT EXISTS 'SCHOLARSHIP';
ALTER TYPE "SavedItemType" ADD VALUE IF NOT EXISTS 'SCHOLARSHIP' BEFORE 'OPPORTUNITY';
CREATE INDEX IF NOT EXISTS "Media_languageCode_type_verificationStatus_idx"
  ON "Media"("languageCode", "type", "verificationStatus");
ALTER TABLE "Media" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- Restore the Prisma model on installations where the retired feature's table was removed.
-- On other installations CREATE IF NOT EXISTS preserves historical records.
CREATE TABLE IF NOT EXISTS "Scholarship" (
  "id" TEXT PRIMARY KEY,
  "institutionId" TEXT REFERENCES "Institution"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "programId" TEXT REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "dataSourceId" TEXT REFERENCES "DataSource"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "sourceRecordId" TEXT,
  "sourceCandidateIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "sourceEvidence" JSONB,
  "title" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "description" TEXT,
  "eligibility" JSONB NOT NULL,
  "amountDescription" TEXT,
  "deadline" TIMESTAMP(3),
  "sourceUrl" TEXT NOT NULL,
  "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Scholarship_dataSourceId_sourceRecordId_key"
  ON "Scholarship"("dataSourceId","sourceRecordId");
CREATE INDEX IF NOT EXISTS "Scholarship_deadline_idx" ON "Scholarship"("deadline");
CREATE INDEX IF NOT EXISTS "Scholarship_verificationStatus_idx" ON "Scholarship"("verificationStatus");
