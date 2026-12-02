import { endpointPermission } from "./client";
import { CompanionService } from "./service";
import {
  BACKGROUND_REFRESH_MINUTES,
  CONFIG_KEY,
  type CompanionCommand,
  type CompanionConfig,
} from "./types";

const ALARM = "vlrext-companion-refresh";
export function startCompanionBackground() {
  const service = new CompanionService(
    browser.storage.local,
    undefined,
    (endpoint) =>
      browser.permissions.contains({ origins: [endpointPermission(endpoint)] }),
  );
  const schedule = async () => {
    const saved = await browser.storage.local.get(CONFIG_KEY);
    const config = saved[CONFIG_KEY] as CompanionConfig | undefined;
    if (!config?.endpoint) {
      await browser.alarms.clear(ALARM);
      return;
    }
    if (!(await browser.alarms.get(ALARM)))
      await browser.alarms.create(ALARM, {
        periodInMinutes: BACKGROUND_REFRESH_MINUTES,
      });
  };
  browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return;
    if (request?.channel === "vlrext:open-options") {
      void browser.tabs
        .create({ url: browser.runtime.getURL("options.html") })
        .then(() => sendResponse({ ok: true }))
        .catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (request?.channel !== "vlrext:companion") return;
    void service
      .handle(request.command as CompanionCommand)
      .then(async (reply) => {
        if (request.command?.type !== "team-name-mapping") await schedule();
        sendResponse(reply);
      })
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void service.handle({ type: "refresh" });
  });
  browser.runtime.onStartup.addListener(() => {
    void schedule();
    void service.handle({ type: "refresh" });
  });
  browser.runtime.onInstalled.addListener(() => {
    void schedule();
    void service.handle({ type: "refresh" });
  });
  const action = browser.action ?? browser.browserAction;
  action?.onClicked.addListener(() => {
    void browser.tabs.create({ url: browser.runtime.getURL("options.html") });
  });
  void schedule();
}
