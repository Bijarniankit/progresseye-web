import { notFound } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DevPlatformPage from "@/app/dev/platform/page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
}));

describe("Dev Platform Route Production Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("calls notFound() in production mode", () => {
    vi.stubEnv("NODE_ENV", "production");
    DevPlatformPage();
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("does not call notFound() in development mode", () => {
    vi.stubEnv("NODE_ENV", "development");
    DevPlatformPage();
    expect(notFound).not.toHaveBeenCalled();
  });
});
