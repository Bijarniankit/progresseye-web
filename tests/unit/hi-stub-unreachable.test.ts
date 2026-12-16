import fs from "node:fs";
import path from "node:path";
import enMessages from "@messages/en.json";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isHiLocaleEnabled } from "@/lib/navigation/nav-registry";

describe("Production [HI STUB] unreachability", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("disables Hindi locale toggle when NEXT_PUBLIC_ENABLE_HI_LOCALE is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_HI_LOCALE", "");
    expect(isHiLocaleEnabled()).toBe(false);
  });

  it("contains zero [HI STUB] strings in en.json and pins server locale to en in i18n/request.ts", () => {
    expect(JSON.stringify(enMessages)).not.toContain("[HI STUB]");
    const requestSrc = fs.readFileSync(path.resolve(process.cwd(), "src/i18n/request.ts"), "utf8");
    expect(requestSrc).toContain('const locale = "en"');
  });
});
