export type StandardsStageKey =
  | "Preliminary"
  | "Proposal"
  | "Preparatory"
  | "Committee"
  | "Enquiry"
  | "Ballot"
  | "Approval"
  | "PublishedStandard";

export const STANDARDS_STAGE_CATALOG: Array<{
  stage: StandardsStageKey;
  index: number;
  stageName: string;
  documentName: string;
  abbreviation: string;
}> = [
  {
    stage: "Preliminary",
    index: 0,
    stageName: "Preliminary Stage",
    documentName: "Preliminary Work Item",
    abbreviation: "PWI"
  },
  {
    stage: "Proposal",
    index: 1,
    stageName: "Proposal Stage",
    documentName: "New Work Item Proposal",
    abbreviation: "NWIP"
  },
  {
    stage: "Preparatory",
    index: 2,
    stageName: "Preparatory Stage",
    documentName: "Working Draft",
    abbreviation: "WD-ARS"
  },
  {
    stage: "Committee",
    index: 3,
    stageName: "Committee Stage",
    documentName: "Committee Draft",
    abbreviation: "CD-ARS"
  },
  {
    stage: "Enquiry",
    index: 4,
    stageName: "Enquiry Stage",
    documentName: "Enquiry Draft African Regional Standard",
    abbreviation: "EDARS"
  },
  {
    stage: "Ballot",
    index: 5,
    stageName: "Ballot Stage",
    documentName: "Final Draft African Regional Standard",
    abbreviation: "FDARS"
  },
  {
    stage: "Approval",
    index: 6,
    stageName: "Approval Stage",
    documentName: "Approved Draft African Regional Standard",
    abbreviation: "DARS"
  },
  {
    stage: "PublishedStandard",
    index: 7,
    stageName: "Publication Stage",
    documentName: "African Regional Standard",
    abbreviation: "ARS"
  }
];

export const STANDARDS_DOCUMENT_TYPES = STANDARDS_STAGE_CATALOG.map((row) => row.abbreviation);

export function defaultDocumentTypeForStage(stage: StandardsStageKey): string {
  return STANDARDS_STAGE_CATALOG.find((row) => row.stage === stage)?.abbreviation ?? "NWIP";
}

export function stageLabel(index: number, stageName: string) {
  return `${index}. ${stageName}`;
}

export type StandardsMonthlyMatrixRow = {
  stage: StandardsStageKey;
  index: number;
  stageLabel: string;
  documentName: string;
  abbreviation: string;
  months: number[];
  total: number;
};

export type StandardsMonthlyMatrixReport = {
  fiscalYear: { year: number; startMonth: number; endMonth: number };
  monthLabels: string[];
  pipeline: StandardsMonthlyMatrixRow[];
  published: StandardsMonthlyMatrixRow[];
  pipelineTotals: number[];
  publishedTotals: number[];
};
