import { describe, expect, it } from "vitest";
import { teamFromResponsibilityRow } from "../src/lib/kpiResponsibility";

describe("teamFromResponsibilityRow", () => {
  it("loads all assignee join rows when KPI has no owner", () => {
    const team = teamFromResponsibilityRow({
      ownerUserId: null,
      supervisorUserId: null,
      responsibleUsers: [
        { user: { id: "u1", name: "Alice" } },
        { user: { id: "u2", name: "Bob" } },
        { user: { id: "u3", name: "Carol" } }
      ]
    });
    expect(team.assigneeUserIds).toEqual(["u1", "u2", "u3"]);
  });

  it("excludes owner and supervisor from assignees", () => {
    const team = teamFromResponsibilityRow({
      ownerUserId: "owner",
      supervisorUserId: "super",
      responsibleUsers: [
        { user: { id: "owner", name: "Owner" } },
        { user: { id: "a1", name: "Assignee 1" } },
        { user: { id: "a2", name: "Assignee 2" } },
        { user: { id: "super", name: "Super" } }
      ]
    });
    expect(team.assigneeUserIds).toEqual(["a1", "a2"]);
  });
});
