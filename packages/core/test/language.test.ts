import { describe, expect, it } from "vitest";
import { detectLanguage } from "../src/language";

describe("detectLanguage", () => {
  it("detects English", () => {
    expect(detectLanguage("The plant opened in 2019 and it has about 120 staff.")).toBe("en");
  });

  it("detects German", () => {
    expect(detectLanguage("Das Werk wurde 2019 eröffnet und hat etwa 120 Mitarbeiter.")).toBe("de");
  });

  it("falls back to English without a signal", () => {
    expect(detectLanguage("2019 · 120 · Bremen")).toBe("en");
  });
});
