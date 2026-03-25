import type { StepKind } from "@airlock/contracts";
import { type AdapterRegistry, MockConnectorAdapter } from "./base";

class GmailAdapter extends MockConnectorAdapter {
  protected readonly providerLabel = "gmail";
}

class CalendarAdapter extends MockConnectorAdapter {
  protected readonly providerLabel = "gcal";
}

class SlackAdapter extends MockConnectorAdapter {
  protected readonly providerLabel = "slack";
}

class BrowserAdapter extends MockConnectorAdapter {
  protected readonly providerLabel = "browser";
}

export function createMockAdapterRegistry(_allowedDomains: string[]): AdapterRegistry {
  const gmail = new GmailAdapter();
  const calendar = new CalendarAdapter();
  const slack = new SlackAdapter();
  const browser = new BrowserAdapter();

  return {
    get(stepKind: StepKind) {
      if (stepKind.startsWith("gmail.")) return gmail;
      if (stepKind.startsWith("gcal.")) return calendar;
      if (stepKind.startsWith("slack.")) return slack;
      return browser;
    },
  };
}
