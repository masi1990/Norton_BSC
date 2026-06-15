DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'CorporateKpiInitiativeResponsibleUser_corporateKpiInitiativeId_'
  ) THEN
    ALTER TABLE "CorporateKpiInitiativeResponsibleUser"
      RENAME CONSTRAINT "CorporateKpiInitiativeResponsibleUser_corporateKpiInitiativeId_"
      TO "CorporateKpiInitiativeResponsibleUser_corporateKpiInitiati_fkey";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class
    WHERE relkind = 'i'
      AND relname = 'DepartmentKPICascaded_corporateKpiId_departmentId_corporateKpiI'
  ) THEN
    ALTER INDEX "DepartmentKPICascaded_corporateKpiId_departmentId_corporateKpiI"
      RENAME TO "DepartmentKPICascaded_corporateKpiId_departmentId_corporate_key";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class
    WHERE relkind = 'i'
      AND relname = 'StrategicKPI_keyStrategicActionId_parentStrategicKpiId_title_ke'
  ) THEN
    ALTER INDEX "StrategicKPI_keyStrategicActionId_parentStrategicKpiId_title_ke"
      RENAME TO "StrategicKPI_keyStrategicActionId_parentStrategicKpiId_titl_key";
  END IF;
END $$;
