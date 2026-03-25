import type { StepKind } from "@airlock/contracts";
import type { AdapterRegistry } from "./base";
import { GmailConnectorAdapter } from "./providers/gmail";
import { GoogleCalendarConnectorAdapter } from "./providers/gcal";
import { BrowserConnectorAdapter } from "./providers/browser";
import { SlackConnectorAdapter } from "./providers/slack";
import { MockConnectorAdapter } from "./base";
import type { GoogleRefreshConfig } from "./google-client";
import type { BrowserRunnerConfig } from "./browser-client";

class BrowserAdapter extends MockConnectorAdapter {
  protected readonly providerLabel = "browser";
}

export function createAdapterRegistry(config: { google: GoogleRefreshConfig; browser: BrowserRunnerConfig }): AdapterRegistry {
  const gmail = new GmailConnectorAdapter(config.google);
  const calendar = new GoogleCalendarConnectorAdapter(config.google);
  const slack = new SlackConnectorAdapter();
  const browser = new BrowserConnectorAdapter(config.browser);

  return {
    get(stepKind: StepKind) {
      if (stepKind.startsWith("gmail.")) return gmail;
      if (stepKind.startsWith("gcal.")) return calendar;
      if (stepKind.startsWith("slack.")) return slack;
      return browser;
    },
  };
}
