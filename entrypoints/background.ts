import { browser, type Browser } from "wxt/browser";
import { startCompanionBackground } from "@/utils/companion/background";
import {
  alphabetizeBarracksResponse,
  isBarracksAlphabetizedList,
} from "@/utils/barracksAlphabetizer";
export default defineBackground(() => {
  startCompanionBackground();
  if (import.meta.env.BROWSER !== "firefox") return;

  const webRequest = browser.webRequest;
  if (!webRequest || typeof webRequest.filterResponseData !== "function") {
    return;
  }
  const targetUrls = [
    "https://*.barracks.gg/v4/Val/resources/GetAgentsList*",
    "https://*.barracks.gg/v4/Val/resources/GetValorantMapsList*",
    "https://*.barracks.gg/v4/Val/creation/ValorantTeams*",
    "https://*.barracks.gg/v4/Val/creation/Teams*",
    "https://*.barracks.gg/v4/Val/creation/Players*",
    "https://*.barracks.gg/v4/Val/settings/Teams*",
    "https://*.barracks.gg/v4/Val/gameday/GetTeamsBySplit*",
  ];

  webRequest.onBeforeRequest.addListener(
    (details) => {
      if (!isBarracksAlphabetizedList(details.url)) return;

      let filter: ReturnType<typeof Browser.webRequest.filterResponseData>;
      try {
        filter = webRequest.filterResponseData(details.requestId);
      } catch {
        return;
      }

      const chunks: ArrayBuffer[] = [];

      filter.ondata = (event) => {
        chunks.push(event.data);
      };
      filter.onerror = () => {
        filter.disconnect();
      };
      filter.onstop = () => {
        const bytes = new Uint8Array(
          chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
        );
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(new Uint8Array(chunk), offset);
          offset += chunk.byteLength;
        }

        try {
          const body = new TextDecoder().decode(bytes);
          const parsed = JSON.parse(body);
          const sorted = alphabetizeBarracksResponse(details.url, parsed);
          const encoded = new TextEncoder().encode(JSON.stringify(sorted));
          filter.write(encoded.buffer);
        } catch {
          filter.write(bytes.buffer);
        }
        filter.close();
      };
    },
    {
      urls: targetUrls,
      types: ["xmlhttprequest"],
    },
    ["blocking"],
  );
});
