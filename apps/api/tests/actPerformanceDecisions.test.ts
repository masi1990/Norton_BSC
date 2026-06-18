import { describe, expect, it } from "vitest";
import { canSubmitManagerActDecision } from "../src/actPerformanceDecisions.js";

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
