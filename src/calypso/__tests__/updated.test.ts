import { afterEach, expect, it, vi } from "vitest";
// @ts-expect-error plain JS
import { wireUpdated } from "../site/updated";

afterEach(() => vi.useRealTimers());

it("says how long ago Argo was asked, from text or ms, and keeps counting", () => {
  vi.useFakeTimers({ now: Date.parse("2026-12-14T09:12:45Z") });
  const el = { textContent: "", title: "" };
  for (const at of ["2026-12-14T08:12:45Z", Date.parse("2026-12-14T08:12:45Z")]) {
    const stop = wireUpdated(el, at, "Checked with Argo");
    expect(el.textContent).toBe("Checked with Argo 1 hour ago");
    stop();
    expect(el.textContent).toBe("");
  }
  wireUpdated(el, "2026-12-14T09:10:45Z", "Checked with Argo");
  vi.advanceTimersByTime(60_000);
  expect(el.textContent).toBe("Checked with Argo 3 min ago");
});
