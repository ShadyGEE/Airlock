import { NativeConnection, Worker } from "@temporalio/worker";
import { workerEnv } from "./env.js";
import * as activities from "./activities.js";

export async function startWorker() {
  const connection = await NativeConnection.connect({
    address: workerEnv.TEMPORAL_ADDRESS,
  });

  const worker = await Worker.create({
    connection,
    taskQueue: workerEnv.TEMPORAL_TASK_QUEUE,
    workflowsPath: new URL("./workflows.ts", import.meta.url).pathname,
    activities,
  });

  await worker.run();
}
