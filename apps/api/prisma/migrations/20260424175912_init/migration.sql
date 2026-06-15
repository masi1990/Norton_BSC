-- CreateEnum
CREATE TYPE "ReminderDigestMode" AS ENUM ('single', 'daily_digest', 'weekly_digest');

-- CreateEnum
CREATE TYPE "ReminderFrequency" AS ENUM ('daily', 'weekly', 'monthly', 'custom');

-- CreateEnum
CREATE TYPE "ReminderDeliveryStatus" AS ENUM ('queued', 'sent', 'failed');

-- CreateTable
CREATE TABLE "EvidenceArtifact" (
    "id" TEXT NOT NULL,
    "scorecardId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "mimeType" TEXT,
    "fileHash" TEXT,
    "valid" BOOLEAN NOT NULL DEFAULT false,
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "timely" BOOLEAN NOT NULL DEFAULT false,
    "independent" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvidenceArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenceNarrative" (
    "id" TEXT NOT NULL,
    "scorecardId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "blockers" TEXT NOT NULL,
    "correctiveAction" TEXT NOT NULL,
    "timeline" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvidenceNarrative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'email',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "language" TEXT NOT NULL DEFAULT 'en',
    "digestMode" "ReminderDigestMode" NOT NULL DEFAULT 'daily_digest',
    "frequency" "ReminderFrequency" NOT NULL DEFAULT 'daily',
    "triggerTypes" TEXT[],
    "sendTimeLocal" TEXT NOT NULL DEFAULT '09:00',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderSchedule" (
    "id" TEXT NOT NULL,
    "reminderPreferenceId" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "triggerOffsetDays" INTEGER NOT NULL DEFAULT 0,
    "templateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderDispatchLog" (
    "id" TEXT NOT NULL,
    "reminderPreferenceId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "renderedTemplateVersion" TEXT,
    "deliveryStatus" "ReminderDeliveryStatus" NOT NULL DEFAULT 'queued',
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderDispatchLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EvidenceNarrative_scorecardId_key" ON "EvidenceNarrative"("scorecardId");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderPreference_userId_key" ON "ReminderPreference"("userId");

-- AddForeignKey
ALTER TABLE "EvidenceArtifact" ADD CONSTRAINT "EvidenceArtifact_scorecardId_fkey" FOREIGN KEY ("scorecardId") REFERENCES "IndividualScorecardSelfAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenceNarrative" ADD CONSTRAINT "EvidenceNarrative_scorecardId_fkey" FOREIGN KEY ("scorecardId") REFERENCES "IndividualScorecardSelfAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderPreference" ADD CONSTRAINT "ReminderPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_reminderPreferenceId_fkey" FOREIGN KEY ("reminderPreferenceId") REFERENCES "ReminderPreference"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDispatchLog" ADD CONSTRAINT "ReminderDispatchLog_reminderPreferenceId_fkey" FOREIGN KEY ("reminderPreferenceId") REFERENCES "ReminderPreference"("id") ON DELETE CASCADE ON UPDATE CASCADE;
