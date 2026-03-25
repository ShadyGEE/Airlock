import { spawn } from "node:child_process";

function getCorepackCommand() {
  return process.platform === "win32" ? "C:\\Program Files\\nodejs\\corepack.cmd" : "corepack";
}

function quote(value) {
  return value.includes(" ") ? `"${value}"` : value;
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn([quote(command), ...args.map(quote)].join(" "), {
      cwd: process.cwd(),
      env,
      stdio: "inherit",
      shell: true,
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`Command failed: ${command} ${args.join(" ")} (${code ?? "unknown"})`));
    });

    child.on("error", reject);
  });
}

async function main() {
  const env = { ...process.env };
  const corepack = getCorepackCommand();

  await run(corepack, ["pnpm", "--filter", "@airlock/web", "build"], env);

  const start = spawn(
    [quote(corepack), "pnpm", "--filter", "@airlock/web", "exec", "next", "start", "--port", "3001"].join(" "),
    {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    shell: true,
    },
  );

  const stop = () => {
    if (!start.killed) {
      start.kill("SIGTERM");
    }
  };

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  start.on("exit", (code) => {
    process.exit(code ?? 0);
  });

  start.on("error", (error) => {
    throw error;
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
