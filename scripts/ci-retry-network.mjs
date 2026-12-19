import { spawn } from "node:child_process";

const TRANSIENT_NETWORK_PATTERN =
  /ETIMEDOUT|ECONNRESET|EAI_AGAIN|ECONNREFUSED|ENOTFOUND|EPIPE|ERR_SOCKET_TIMEOUT|ERR_PNPM_FETCH_|ERR_PNPM_META_FETCH_FAIL|Received malformed response from registry|HTTP[/0-9. ]*(429|500|502|503|504)|status(?: code)? (429|500|502|503|504)|50[0-4] (?:Bad Gateway|Service Unavailable|Gateway Timeout|Internal Server Error)/i;

const NON_RETRYABLE_PATTERN =
  /ERR_PNPM_OUTDATED_LOCKFILE|ERR_PNPM_NO_MATCHING_VERSION|LOCKFILE_CONFIG_MISMATCH|ERR_PNPM_LOCKFILE_|Cannot install with "frozen-lockfile"/i;

export function isTransientRegistryError(output) {
  if (!output) return false;
  if (NON_RETRYABLE_PATTERN.test(output)) {
    return false;
  }
  return TRANSIENT_NETWORK_PATTERN.test(output);
}

export function parseRetryArgs(argv) {
  let cwd;
  let rest = [...argv];
  if (rest[0] === "--cwd") {
    cwd = rest[1];
    rest = rest.slice(2);
  }
  return { cwd, command: rest[0], args: rest.slice(1) };
}

function runCommand(command, args, cwd) {
  return new Promise((resolve) => {
    let combined = "";
    const child = spawn(command, args, {
      cwd,
      stdio: ["inherit", "pipe", "pipe"],
      shell: false,
    });

    child.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      combined += chunk.toString();
      if (combined.length > 65536) {
        combined = combined.slice(-65536);
      }
    });

    child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
      combined += chunk.toString();
      if (combined.length > 65536) {
        combined = combined.slice(-65536);
      }
    });

    child.on("error", (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(msg);
      resolve({ code: 1, output: `${combined}\n${msg}` });
    });

    child.on("close", (code) => {
      resolve({ code: code ?? 1, output: combined });
    });
  });
}

async function main() {
  const maxAttempts = Number.parseInt(process.env.CI_RETRY_MAX_ATTEMPTS || "3", 10);
  const sleepMs = Number.parseInt(process.env.CI_RETRY_SLEEP_MS || "10000", 10);
  const { cwd, command, args } = parseRetryArgs(process.argv.slice(2));

  if (!command) {
    console.error("Usage: node scripts/ci-retry-network.mjs [--cwd <dir>] <command> [args...]");
    process.exit(2);
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const result = await runCommand(command, args, cwd);
    if (result.code === 0) {
      process.exit(0);
    }

    if (isTransientRegistryError(result.output) && attempt < maxAttempts) {
      console.warn(
        `::warning::Transient registry/network failure on attempt ${attempt}/${maxAttempts}; retrying in ${sleepMs}ms...`,
      );
      await new Promise((r) => setTimeout(r, sleepMs));
      continue;
    }

    process.exit(result.code || 1);
  }
}

const isEntrypoint =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop() || "");
if (isEntrypoint) {
  void main();
}
