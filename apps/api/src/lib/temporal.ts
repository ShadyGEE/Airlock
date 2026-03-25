import { Connection, Client } from "@temporalio/client";
import { apiEnv } from "./env";

declare global {
  // eslint-disable-next-line no-var
  var __airlockTemporalConnection__: Connection | undefined;
  // eslint-disable-next-line no-var
  var __airlockTemporalClient__: Client | undefined;
}

async function getTemporalConnection() {
  if (globalThis.__airlockTemporalConnection__) {
    return globalThis.__airlockTemporalConnection__;
  }

  const connection = await Connection.connect({
    address: apiEnv.TEMPORAL_ADDRESS,
  });

  if (process.env["NODE_ENV"] !== "production") {
    globalThis.__airlockTemporalConnection__ = connection;
  }

  return connection;
}

export async function getTemporalClient() {
  if (globalThis.__airlockTemporalClient__) {
    return globalThis.__airlockTemporalClient__;
  }

  const client = new Client({
    connection: await getTemporalConnection(),
  });

  if (process.env["NODE_ENV"] !== "production") {
    globalThis.__airlockTemporalClient__ = client;
  }

  return client;
}
