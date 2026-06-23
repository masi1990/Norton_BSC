import { StandardsStage } from "#prisma";

/** ARSO procedural stages 0–7 with canonical document names (reporting template). */
export const STANDARDS_STAGE_CATALOG: Array<{
  stage: StandardsStage;
  index: number;
  stageName: string;
  documentName: string;
  abbreviation: string;
}> = [
  {
    stage: StandardsStage.Preliminary,
    index: 0,
    stageName: "Preliminary Stage",
    documentName: "Preliminary Work Item",
    abbreviation: "PWI"
  },
  {
    stage: StandardsStage.Proposal,
    index: 1,
    stageName: "Proposal Stage",
    documentName: "New Work Item Proposal",
    abbreviation: "NWIP"
  },
  {
    stage: StandardsStage.Preparatory,
    index: 2,
    stageName: "Preparatory Stage",
    documentName: "Working Draft",
    abbreviation: "WD-ARS"
  },
  {
    stage: StandardsStage.Committee,
    index: 3,
    stageName: "Committee Stage",
    documentName: "Committee Draft",
    abbreviation: "CD-ARS"
  },
  {
    stage: StandardsStage.Enquiry,
    index: 4,
    stageName: "Enquiry Stage",
    documentName: "Enquiry Draft African Regional Standard",
    abbreviation: "EDARS"
  },
  {
    stage: StandardsStage.Ballot,
    index: 5,
    stageName: "Ballot Stage",
    documentName: "Final Draft African Regional Standard",
    abbreviation: "FDARS"
  },
  {
    stage: StandardsStage.Approval,
    index: 6,
    stageName: "Approval Stage",
    documentName: "Approved Draft African Regional Standard",
    abbreviation: "DARS"
  },
  {
    stage: StandardsStage.PublishedStandard,
    index: 7,
    stageName: "Publication Stage",
    documentName: "African Regional Standard",
    abbreviation: "ARS"
  }
];

export const PIPELINE_STAGE_CATALOG = STANDARDS_STAGE_CATALOG.filter((row) => row.index <= 6);
export const PUBLISHED_STAGE_CATALOG = STANDARDS_STAGE_CATALOG.filter((row) => row.index === 7);

export const STANDARDS_DOCUMENT_TYPES = STANDARDS_STAGE_CATALOG.map((row) => row.abbreviation);

export function defaultDocumentTypeForStage(stage: StandardsStage): string {
  return STANDARDS_STAGE_CATALOG.find((row) => row.stage === stage)?.abbreviation ?? "NWIP";
}

export function stageLabel(index: number, stageName: string) {
  return `${index}. ${stageName}`;
}
