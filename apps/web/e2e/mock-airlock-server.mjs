import http from "node:http";

const port = 4011;

function createState() {
  return {
    plans: [
      {
        id: "plan-1",
        goal: "Send release update to the ops channel",
        status: "awaiting_approval",
        riskScore: 82,
        riskLevel: "critical",
        policyDecision: "require_approval",
        planHash: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
        approvalRequired: true,
        actor: { displayName: "Release Agent", type: "agent" },
        steps: [{ id: "step-1" }, { id: "step-2" }],
      },
      {
        id: "plan-2",
        goal: "Archive resolved inbox threads",
        status: "rollback_available",
        riskScore: 18,
        riskLevel: "low",
        policyDecision: "allow",
        planHash: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
        approvalRequired: false,
        actor: { displayName: "Inbox Agent", type: "agent" },
        steps: [{ id: "step-3" }],
      },
    ],
    approvals: [
      {
        id: "approval-1",
        planId: "plan-1",
        planHash: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
        stepUpRequired: true,
        stepUpVerified: false,
        expiresAt: "2026-03-24T23:59:00.000Z",
        createdAt: "2026-03-24T20:00:00.000Z",
      },
    ],
    auditEvents: [
      {
        id: "audit-1",
        entityType: "plan",
        entityId: "plan-1",
        eventType: "plan.created",
        sequenceNo: 1,
        occurredAt: "2026-03-24T20:00:00.000Z",
        hash: "sha256:audit1",
      },
      {
        id: "audit-2",
        entityType: "approval",
        entityId: "approval-1",
        eventType: "approval.requested",
        sequenceNo: 2,
        occurredAt: "2026-03-24T20:01:00.000Z",
        hash: "sha256:audit2",
      },
    ],
    executions: {
      "execution-1": {
        execution: {
          id: "execution-1",
          planId: "plan-2",
          workflowId: "plan-execution-execution-1",
          runNumber: 1,
          status: "succeeded",
          startedAt: "2026-03-24T19:00:00.000Z",
          finishedAt: "2026-03-24T19:02:00.000Z",
        },
        plan: {
          id: "plan-2",
          goal: "Archive resolved inbox threads",
          planHash: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
          status: "rollback_available",
          riskScore: 18,
          riskLevel: "low",
          actor: { type: "agent", id: "agent-2", displayName: "Inbox Agent" },
          approvalRequired: false,
        },
        steps: [
          {
            actionStepId: "step-3",
            stepIndex: 0,
            kind: "gmail.archive_threads",
            connectorId: "connector-gmail",
            reversible: "reversible",
            attempts: [
              {
                id: "attempt-1",
                actionStepId: "step-3",
                attempt: 1,
                status: "succeeded",
                beforeSnapshot: { archived: false },
                afterSnapshot: { archived: true },
                providerResponseExcerpt: "Archived 3 threads.",
                createdAt: "2026-03-24T19:01:00.000Z",
                updatedAt: "2026-03-24T19:01:00.000Z",
              },
            ],
          },
        ],
        artifacts: [
          {
            id: "artifact-1",
            objectKey: "executions/execution-1/steps/step-3/attempt-1/summary.json",
            mediaType: "application/json",
            metadata: { status: "succeeded" },
            createdAt: "2026-03-24T19:01:00.000Z",
          },
        ],
        rollback: {
          available: true,
          status: "rollback_available",
          events: [],
        },
        audit: [
          {
            id: "execution-audit-1",
            eventType: "execution.finished",
            occurredAt: "2026-03-24T19:02:00.000Z",
            payload: { executionId: "execution-1", status: "succeeded" },
          },
        ],
      },
    },
  };
}

let state = createState();

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function notFound(res) {
  sendJson(res, 404, {
    error: {
      code: "NOT_FOUND",
      message: "Mock route not found.",
    },
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (req.method === "POST" && url.pathname === "/__reset") {
    state = createState();
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/v1/plans") {
    sendJson(res, 200, { data: state.plans });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/v1/plans/plan-1") {
    sendJson(res, 200, {
      data: {
        plan: {
          id: "plan-1",
          goal: "Send release update to the ops channel",
          planHash: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
          status: "awaiting_approval",
          riskScore: 82,
          riskLevel: "critical",
          policyDecision: "require_approval",
          approvalRequired: true,
          actor: { id: "agent-1", displayName: "Release Agent", type: "agent" },
          source: { type: "agent_sdk" },
          steps: [
            {
              id: "step-1",
              index: 0,
              kind: "slack.post_message",
              provider: "slack",
              reversible: "reversible",
              status: "simulated",
              connectorId: "connector-slack",
              input: { channel: "#ops", text: "Release complete" },
            },
            {
              id: "step-2",
              index: 1,
              kind: "gmail.send_email",
              provider: "gmail",
              reversible: "non_reversible",
              status: "simulated",
              connectorId: "connector-gmail",
              input: { recipients: ["outside@example.com"] },
            },
          ],
        },
        simulation: {
          id: "simulation-1",
          summary: "Would post the release update and notify an external recipient.",
          warnings: ["External recipient detected."],
          blastRadius: { resourceCount: 2 },
          reversible: "compensatable",
          createdAt: "2026-03-24T20:02:00.000Z",
        },
        approvals: state.approvals,
        executions: [],
        audit: [
          {
            id: "audit-1",
            eventType: "plan.created",
            occurredAt: "2026-03-24T20:00:00.000Z",
          },
          {
            id: "audit-2",
            eventType: "approval.requested",
            occurredAt: "2026-03-24T20:01:00.000Z",
          },
        ],
      },
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/v1/approvals") {
    sendJson(res, 200, { data: state.approvals });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/v1/audit/events") {
    sendJson(res, 200, { data: state.auditEvents });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/v1/auth/login") {
    const body = await readBody(req);
    sendJson(res, 200, {
      data: {
        userId: "user-1",
        displayName: "Approver",
        email: body.email ?? "approver@airlock.local",
        orgSlug: body.orgSlug ?? "demo-org",
        hasPasskeys: true,
      },
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/v1/executions/execution-1/rollback") {
    state.executions["execution-1"].rollback = {
      available: false,
      status: "rollback_requested",
      events: [
        {
          id: "rollback-event-1",
          eventType: "rollback.requested",
          occurredAt: "2026-03-24T20:05:00.000Z",
          payload: { executionId: "execution-1" },
        },
      ],
    };
    state.executions["execution-1"].plan.status = "rollback_requested";
    sendJson(res, 200, {
      data: {
        executionId: "execution-1",
        workflowId: "plan-rollback-execution-1",
        runId: "rollback-run-1",
        status: "queued",
      },
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/v1/executions/execution-1") {
    sendJson(res, 200, { data: state.executions["execution-1"] });
    return;
  }

  notFound(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Mock Airlock API listening on http://127.0.0.1:${port}`);
});
