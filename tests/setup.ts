import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type {} from "vitest/jsdom";

beforeEach(() => {
  // Node's native Web Storage can shadow jsdom's storage in Vitest.
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

if (typeof window.PointerEvent === "undefined")
  Object.defineProperty(window, "PointerEvent", {
    value: MouseEvent,
    configurable: true,
  });

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: {
    value(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    configurable: true,
  },
  close: {
    value(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
    configurable: true,
  },
});
