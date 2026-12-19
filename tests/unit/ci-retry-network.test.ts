import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isTransientRegistryError, parseRetryArgs } from "../../scripts/ci-retry-network.mjs";

const RETRY_SCRIPT = path.resolve(process.cwd(), "scripts/ci-retry-network.mjs");

describe("ci-retry-network classifier, parser, and CLI behavior", () => {
  it("retries transient network errors (ETIMEDOUT, ECONNRESET, EAI_AGAIN, registry 5xx)", () => {
    expect(isTransientRegistryError("ERR_PNPM_FETCH_503  503 Service Unavailable")).toBe(true);
    expect(
      isTransientRegistryError(
        "request to https://registry.npmjs.org/next failed, reason: ETIMEDOUT",
      ),
    ).toBe(true);
    expect(isTransientRegistryError("read ECONNRESET at TLSWrap.onStreamRead")).toBe(true);
    expect(isTransientRegistryError("getaddrinfo EAI_AGAIN registry.npmjs.org")).toBe(true);
    expect(isTransientRegistryError("GET https://registry.npmjs.org/foo - 502 Bad Gateway")).toBe(
      true,
    );
  });

  it("does NOT retry lockfile mismatches or non-network build failures", () => {
    expect(
      isTransientRegistryError(
        'ERR_PNPM_OUTDATED_LOCKFILE Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date',
      ),
    ).toBe(false);
    expect(isTransientRegistryError("ERR_PNPM_NO_MATCHING_VERSION No matching version found")).toBe(
      false,
    );
    expect(isTransientRegistryError("Type error: Cannot find name 'foo'")).toBe(false);
    expect(isTransientRegistryError("")).toBe(false);
  });

  it("parses optional --cwd flag before the target command", () => {
    expect(
      parseRetryArgs(["--cwd", "progresseye-api", "pnpm", "install", "--frozen-lockfile"]),
    ).toEqual({
      cwd: "progresseye-api",
      command: "pnpm",
      args: ["install", "--frozen-lockfile"],
    });
    expect(parseRetryArgs(["pnpm", "install", "--frozen-lockfile"])).toEqual({
      cwd: undefined,
      command: "pnpm",
      args: ["install", "--frozen-lockfile"],
    });
  });

  it("retries transient CLI failures and succeeds on the second attempt", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-retry-pass-"));
    const markerFile = path.join(tmpDir, "count.txt");
    const childCode = `
      const fs = require("node:fs");
      const n = fs.existsSync(${JSON.stringify(markerFile)})
        ? Number(fs.readFileSync(${JSON.stringify(markerFile)}, "utf8")) + 1
        : 1;
      fs.writeFileSync(${JSON.stringify(markerFile)}, String(n));
      if (n === 1) { console.error("request failed: ETIMEDOUT"); process.exit(1); }
      console.log("ok");
    `;
    try {
      execFileSync(process.execPath, [RETRY_SCRIPT, process.execPath, "-e", childCode], {
        env: { ...process.env, CI_RETRY_MAX_ATTEMPTS: "3", CI_RETRY_SLEEP_MS: "10" },
        stdio: "pipe",
      });
      expect(fs.readFileSync(markerFile, "utf8")).toBe("2");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("fails immediately on attempt 1 when lockfile is broken without retrying", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-retry-fail-"));
    const markerFile = path.join(tmpDir, "count.txt");
    const childCode = `
      const fs = require("node:fs");
      const n = fs.existsSync(${JSON.stringify(markerFile)})
        ? Number(fs.readFileSync(${JSON.stringify(markerFile)}, "utf8")) + 1
        : 1;
      fs.writeFileSync(${JSON.stringify(markerFile)}, String(n));
      console.error("ERR_PNPM_OUTDATED_LOCKFILE Cannot install with \\"frozen-lockfile\\"");
      process.exit(1);
    `;
    let exitCode = 0;
    try {
      execFileSync(process.execPath, [RETRY_SCRIPT, process.execPath, "-e", childCode], {
        env: { ...process.env, CI_RETRY_MAX_ATTEMPTS: "3", CI_RETRY_SLEEP_MS: "10" },
        stdio: "pipe",
      });
    } catch (err) {
      exitCode = (err as { status?: number }).status ?? 1;
    } finally {
      const attempts = fs.existsSync(markerFile) ? fs.readFileSync(markerFile, "utf8") : "0";
      fs.rmSync(tmpDir, { recursive: true, force: true });
      expect(exitCode).toBe(1);
      expect(attempts).toBe("1");
    }
  });
});
