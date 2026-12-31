import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Sin `globals: true`, Testing Library no desmonta automáticamente entre tests
afterEach(cleanup);

if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverPolyfill {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverPolyfill;
}

if (typeof Element !== "undefined" && typeof Element.prototype.getAnimations === "undefined") {
  Element.prototype.getAnimations = () => [];
}
