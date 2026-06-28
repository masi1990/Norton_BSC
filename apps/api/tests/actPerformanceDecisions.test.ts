import { describe, expect, it } from "vitest";
import {
  canSubmitManagerActDecision,
  isMidYearAdopted,
  midYearGateError,
  suggestDecisionFromScore
} from "../src/actPerformanceDecisions.js";

describe("suggestDecisionFromScore", () => {
  it("suggests Reward for scores 80 and above", () => {
    expect(suggestDecisionFromScore(100)).toBe("REWARD");
    expect(suggestDecisionFromScore(80)).toBe("REWARD");
  });

  it("suggests IDP for scores from 60 to 79", () => {
    expect(suggestDecisionFromScore(79)).toBe("IDP");
    expect(suggestDecisionFromScore(60)).toBe("IDP");
  });

  it("suggests PIP for scores below 60", () => {
    expect(suggestDecisionFromScore(59)).toBe("PIP");
    expect(suggestDecisionFromScore(0)).toBe("PIP");
  });
});

describe("canSubmitManagerActDecision", () => {
  const managerEmployee = { userId: "mgr-1", role: "Manager" };
  const staffEmployee = { userId: "emp-1", role: "Employee" };

  it("allows managers to submit for other employees", () => {
    expect(
      canSubmitManagerActDecision(
        { id: "mgr-2", role: "Manager" },
        staffEmployee,
        "PendingManager"
      )
    ).toBe(true);
  });

  it("blocks self-submission for managers", () => {
    expect(
      canSubmitManagerActDecision(
        { id: "mgr-1", role: "Manager" },
        managerEmployee,
        "PendingManager"
      )
    ).toBe(false);
  });

  it("allows the CEO to submit for manager-tier employees", () => {
    expect(
      canSubmitManagerActDecision({ id: "ceo-1", role: "CEO" }, managerEmployee, "PendingManager")
    ).toBe(true);
    expect(
      canSubmitManagerActDecision(
        { id: "ceo-1", role: "CEO" },
        managerEmployee,
        "ReturnedForAmendments"
      )
    ).toBe(true);
  });

  it("blocks the CEO from submitting for non-manager employees", () => {
    expect(
      canSubmitManagerActDecision({ id: "ceo-1", role: "CEO" }, staffEmployee, "PendingManager")
    ).toBe(false);
  });

  it("blocks submission when not awaiting manager review", () => {
    expect(
      canSubmitManagerActDecision(
        { id: "mgr-2", role: "Manager" },
        staffEmployee,
        "ManagerSubmitted"
      )
    ).toBe(false);
  });
});

describe("isMidYearAdopted", () => {
  it("requires CeoApproved status", () => {
    expect(isMidYearAdopted(null)).toBe(false);
    expect(isMidYearAdopted({ managerDecision: "REWARD", status: "ManagerSubmitted", ceoApprovedAt: null })).toBe(
      false
    );
    expect(
      isMidYearAdopted({
        managerDecision: "REWARD",
        status: "CeoApproved",
        ceoApprovedAt: "2026-01-01T00:00:00.000Z"
      })
    ).toBe(true);
  });
});

describe("midYearGateError", () => {
  it("describes the half-year prerequisite", () => {
    expect(midYearGateError()).toContain("CEO-adopted");
  });
});
