/// <reference types="firefox-webext-browser" />

import "@wxt-dev/browser";

type FirefoxStreamFilter = browser.webRequest.StreamFilter;

declare module "@wxt-dev/browser" {
  namespace Browser {
    namespace webRequest {
      function filterResponseData(requestId: string): FirefoxStreamFilter;
    }
  }
}
