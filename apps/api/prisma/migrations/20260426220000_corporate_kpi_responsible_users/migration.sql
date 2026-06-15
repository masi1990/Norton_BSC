-- Link corporate KPIs to responsible users (many-to-many).

CREATE TABLE "CorporateKpiResponsibleUser" (
    "corporateKpiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "CorporateKpiResponsibleUser_pkey" PRIMARY KEY ("corporateKpiId","userId"),
    CONSTRAINT "CorporateKpiResponsibleUser_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CorporateKpiResponsibleUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
