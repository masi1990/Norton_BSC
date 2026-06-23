import { Prisma } from "#prisma";

export const corporateKpiInitiativeInclude = Prisma.validator<Prisma.CorporateKpiInitiativeInclude>()({
  department: true,
  technicalCommittee: {
    select: {
      id: true,
      code: true,
      name: true,
      tcManagerUserId: true,
      tcManager: { select: { id: true, name: true, email: true } }
    }
  },
  responsibleUsers: {
    include: { user: { select: { id: true, name: true, email: true } } }
  }
});

export const corporateKpiInclude = Prisma.validator<Prisma.CorporateKPIInclude>()({
  fiscalYear: true,
  owningDepartment: true,
  technicalCommittee: { include: { tcManager: { select: { id: true, name: true, email: true } } } },
  parentCorporateKpi: { select: { id: true, title: true, specificObjective: true } },
  applicableDepartments: { include: { department: true } },
  responsibleUsers: { include: { user: { select: { id: true, name: true, email: true } } } },
  initiatives: {
    orderBy: { sortOrder: "asc" },
    include: corporateKpiInitiativeInclude
  },
  risks: { orderBy: { sortOrder: "asc" } }
});

export const standardsTcLineInitiativeInclude = Prisma.validator<Prisma.CorporateKpiInitiativeInclude>()({
  technicalCommittee: {
    include: { tcManager: { select: { id: true, name: true } } }
  }
});

export const standardsTcLineDepartmentKpiInclude = Prisma.validator<Prisma.DepartmentKPICascadedInclude>()({
  corporateKpi: {
    include: {
      technicalCommittee: {
        include: { tcManager: { select: { id: true, name: true } } }
      }
    }
  },
  department: true,
  initiative: {
    include: standardsTcLineInitiativeInclude
  }
});
