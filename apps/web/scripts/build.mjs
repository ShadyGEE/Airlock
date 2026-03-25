import { spawnSync } from "node:child_process";
import { existsSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const env = {
  ...process.env,
  ESLINT_USE_FLAT_CONFIG: "false",
};

const currentDir = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(currentDir, "..");
const workspaceRoot = resolve(webRoot, "..", "..");
const pathDelimiter = process.platform === "win32" ? ";" : ":";
const nodeBin = dirname(process.execPath);
const webBin = resolve(webRoot, "node_modules", ".bin");
const workspaceBin = resolve(workspaceRoot, "node_modules", ".bin");
const nextBin = resolve(webRoot, "node_modules", "next", "dist", "bin", "next");

env.PATH = [nodeBin, webBin, workspaceBin, env.PATH ?? ""].filter(Boolean).join(pathDelimiter);

const configsToHide = [
  resolve(webRoot, "eslint.config.mjs"),
  resolve(workspaceRoot, "eslint.config.mjs"),
];

const renamedConfigs = [];
let exitCode = 0;
let executionError;

try {
  for (const configPath of configsToHide) {
    if (!existsSync(configPath)) {
      continue;
    }

    const hiddenPath = `${configPath}.next-build-backup`;
    renameSync(configPath, hiddenPath);
    renamedConfigs.push([hiddenPath, configPath]);
  }

  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: webRoot,
    env,
    stdio: "inherit",
  });

  if (typeof result.status === "number" && result.status !== 0) {
    exitCode = result.status;
  }

  if (result.error) {
    executionError = result.error;
  }
} finally {
  for (const [fromPath, toPath] of renamedConfigs.reverse()) {
    if (existsSync(fromPath)) {
      renameSync(fromPath, toPath);
    }
  }
}

if (executionError) {
  throw executionError;
}

if (exitCode !== 0) {
  process.exit(exitCode);
}
