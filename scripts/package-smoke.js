#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const output = execFileSync("npm", ["pack", "--dry-run", "--json"], {
  encoding: "utf8"
});
const [pack] = JSON.parse(output);
const files = new Set(pack.files.map((file) => file.path));

const required = [
  "package.json",
  "bin/postmaker-skill.js",
  "src/index.js",
  "scripts/check-engine-lock.js",
  "scripts/check.js",
  "scripts/package-smoke.js",
  "test/index.test.js",
  "test/node-support.test.js",
  "fixtures/release-evidence.json",
  "SKILL.md",
  "README.md",
  "LICENSE",
  "SECURITY.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md"
];

const missing = required.filter((file) => !files.has(file));
if (missing.length) {
  console.error(`Package smoke failed; missing files:\n${missing.join("\n")}`);
  process.exit(1);
}

console.log(`package smoke ok: ${pack.filename} includes ${pack.files.length} files`);

const consumer = mkdtempSync(join(tmpdir(), "postmaker-skill-consumer-"));
try {
  const [artifact] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", consumer], {
    encoding: "utf8"
  }));
  const tarball = resolve(consumer, artifact.filename);
  execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball], {
    cwd: consumer,
    stdio: "pipe"
  });
  execFileSync(process.execPath, ["--input-type=module", "--eval",
    'import { validateEvidence } from "postmaker-skill"; if (typeof validateEvidence !== "function") process.exit(1);'
  ], { cwd: consumer, stdio: "pipe" });
  const installedPackage = JSON.parse(readFileSync(
    join(consumer, "node_modules", "postmaker-skill", "package.json"), "utf8"
  ));
  if (installedPackage.exports?.["."] !== "./src/index.js") {
    throw new Error("installed package root export metadata is missing or incorrect");
  }
  if (installedPackage.bin?.["postmaker-skill"] !== "./bin/postmaker-skill.js") {
    throw new Error("installed package CLI bin metadata is missing or incorrect");
  }
  execFileSync(join(consumer, "node_modules", ".bin", "postmaker-skill"), ["--help"], {
    cwd: consumer,
    stdio: "pipe"
  });
  console.log("installed package smoke ok: root import and CLI are available");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
