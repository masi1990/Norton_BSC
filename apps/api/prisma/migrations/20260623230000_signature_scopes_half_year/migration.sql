-- Half-year vs year-end moderated card signatures (separate from plan signing).

CREATE TYPE "ScorecardSignatureScope" AS ENUM ('Plan', 'MidYearModerated', 'YearEndModerated');

ALTER TABLE "IndividualCardSignature" ADD COLUMN "signatureScope" "ScorecardSignatureScope" NOT NULL DEFAULT 'Plan';

DROP INDEX "IndividualCardSignature_userId_fiscalYearId_key";

CREATE UNIQUE INDEX "IndividualCardSignature_userId_fiscalYearId_signatureScope_key"
  ON "IndividualCardSignature"("userId", "fiscalYearId", "signatureScope");

ALTER TABLE "CorporateCardSignature" ADD COLUMN "signatureScope" "ScorecardSignatureScope" NOT NULL DEFAULT 'YearEndModerated';

DROP INDEX "CorporateCardSignature_fiscalYearId_key";

CREATE UNIQUE INDEX "CorporateCardSignature_fiscalYearId_signatureScope_key"
  ON "CorporateCardSignature"("fiscalYearId", "signatureScope");
