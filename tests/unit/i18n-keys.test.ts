import fs from "node:fs";
import path from "node:path";
import enMessages from "@messages/en.json";
import hiMessages from "@messages/hi.json";
import { describe, expect, it } from "vitest";

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !full.includes("src\\lib\\api\\generated") &&
      !full.includes("src/lib/api/generated")
    ) {
      acc.push(full);
    }
  }
  return acc;
}

function getByDottedPath(obj: Record<string, unknown>, dotted: string): unknown {
  let cur: unknown = obj;
  for (const part of dotted.split(".")) {
    if (!cur || typeof cur !== "object" || !(part in (cur as Record<string, unknown>))) {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function collectLeafPaths(obj: Record<string, unknown>, prefix = ""): string[] {
  const paths: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      paths.push(...collectLeafPaths(v as Record<string, unknown>, next));
    } else {
      paths.push(next);
    }
  }
  return paths;
}

describe("i18n message completeness", () => {
  it("resolves every useTranslations namespace and literal t() call in src against messages/en.json", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const files = walkFiles(srcDir);
    const missing: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const bindingRegex = /const\s+(\w+)\s*=\s*useTranslations\(\s*["']([^"']+)["']\s*\)/g;
      const bindings: Array<{ varName: string; ns: string }> = [];
      for (const m of content.matchAll(bindingRegex)) {
        if (m[1] && m[2]) bindings.push({ varName: m[1], ns: m[2] });
      }

      for (const { varName, ns } of bindings) {
        const callRegex = new RegExp(`\\b${varName}\\(\\s*["']([^"']+)["']`, "g");
        for (const c of content.matchAll(callRegex)) {
          const key = c[1];
          if (!key) continue;
          const fullKey = `${ns}.${key}`;
          const val = getByDottedPath(enMessages as unknown as Record<string, unknown>, fullKey);
          if (typeof val !== "string") {
            missing.push(`${path.relative(process.cwd(), file)}: ${fullKey}`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("contains a Hindi entry in messages/hi.json for every English key in messages/en.json", () => {
    const enKeys = collectLeafPaths(enMessages as unknown as Record<string, unknown>);
    const missingInHi = enKeys.filter(
      (k) =>
        typeof getByDottedPath(hiMessages as unknown as Record<string, unknown>, k) !== "string",
    );
    expect(missingInHi).toEqual([]);
  });
});
