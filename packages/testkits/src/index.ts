import type { ActionPlanInput } from "@airlock/contracts";

export const lowRiskPlanFixture: ActionPlanInput = {
  actor: {
    type: "agent",
    id: "agent-demo-1",
    displayName: "Demo Agent",
  },
  source: {
    type: "agent_sdk",
    vendor: "openai",
    model: "gpt-5.4",
  },
  orgId: "org_demo",
  goal: "Create a draft follow-up email",
  steps: [
    {
      clientStepId: "step-1",
      kind: "gmail.create_draft",
      connectorId: "conn_gmail_demo",
      input: {
        recipients: ["teammate@example.internal"],
        subject: "Follow-up",
        body: "Checking in on the status of the review.",
      },
    },
  ],
};

export const highRiskPlanFixture: ActionPlanInput = {
  actor: {
    type: "agent",
    id: "agent-demo-1",
    displayName: "Demo Agent",
  },
  source: {
    type: "agent_sdk",
    vendor: "openai",
    model: "gpt-5.4",
  },
  orgId: "org_demo",
  goal: "Submit a browser form and send an external email",
  steps: [
    {
      clientStepId: "step-1",
      kind: "browser.submit",
      connectorId: "conn_browser_demo",
      input: {
        url: "https://example.com/form",
        resourceCount: 1,
      },
    },
    {
      clientStepId: "step-2",
      kind: "gmail.send_email",
      connectorId: "conn_gmail_demo",
      input: {
        recipients: ["outside@example.com"],
        subject: "Action completed",
        body: "The form has been submitted.",
      },
    },
  ],
};
