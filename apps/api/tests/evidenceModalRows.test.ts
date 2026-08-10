import { describe, expect, it } from "vitest";
import { buildEvidenceDetailRows, findEditableEvidenceRow } from "@/components/EvidenceModal";

describe("EvidenceModal row helpers", () => {
  it("finds the current user's existing contribution row for editing", () => {
    const rows = buildEvidenceDetailRows(
      [
        {
          id: "file-1",
          scorecardId: "scorecard-1",
          fileName: "proof.pdf",
          fileUrl: "/api/evidence-files/proof.pdf",
          mimeType: "application/pdf",
          confidence: 0.85,
          createdAt: "2026-07-01T00:00:00.000Z",
          owner: { id: "user-1", name: "Asha" },
          canEdit: true
        }
      ],
      [
        {
          scorecardId: "scorecard-1",
          summary: "Initial evidence",
          correctiveAction: "Monitor",
          timeline: "Q2",
          updatedAt: "2026-07-02T00:00:00.000Z",
          owner: { id: "user-1", name: "Asha" },
          canEdit: true
        },
        {
          scorecardId: "scorecard-2",
          summary: "Peer evidence",
          correctiveAction: "",
          timeline: "",
          updatedAt: "2026-07-03T00:00:00.000Z",
          owner: { id: "user-2", name: "Ben" },
          canEdit: false
        }
      ]
    );

    expect(rows).toHaveLength(2);
    expect(findEditableEvidenceRow(rows)?.scorecardId).toBe("scorecard-1");
    expect(findEditableEvidenceRow(rows)?.narrative?.summary).toBe("Initial evidence");
  });
});
