/**
 * One-command local dev: (re)starts the Next dev server and the Telegram
 * polling bridge together, with prefixed output in one terminal.
 *
 *   npm run dev:all            (port 4200)
 *   PORT=4300 npm run dev:all
 *
 * "Re" is the point: anything already listening on the port and any running
 * telegram-poll.mjs are killed first — two pollers on one bot token make
 * Telegram reject both (409 Conflict), so the bot silently stops answering.
 * Ctrl+C stops both; if either one dies, the other is stopped too.
 */
import { spawn, execSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PORT ?? "4200";
const isWin = process.platform === "win32";

function run(cmd) {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

function killTree(pid) {
  if (!pid) return;
  if (isWin) run(`taskkill /PID ${pid} /T /F`);
  else run(`kill -TERM ${pid}`);
}

function pidsOnPort(port) {
  const out = isWin
    ? run(
        `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`,
      )
    : run(`lsof -ti tcp:${port} -sTCP:LISTEN`);
  return [...new Set(out.split(/\s+/).filter(Boolean))];
}

function pollerPids() {
  const out = isWin
    ? run(
        `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='node.exe'\\" | Where-Object { $_.CommandLine -like '*telegram-poll.mjs*' } | Select-Object -ExpandProperty ProcessId"`,
      )
    : run(`pgrep -f telegram-poll.mjs`);
  return out.split(/\s+/).filter((p) => p && p !== String(process.pid));
}

// --- stop whatever is already running -----------------------------------
const stale = [...pidsOnPort(PORT), ...pollerPids()];
if (stale.length) {
  console.log(`[dev] stopping previous processes: ${stale.join(", ")}`);
  stale.forEach(killTree);
}

// --- one-time data migration (a no-op once nursery.db exists) ----------
try {
  execSync("npm run db:migrate", { cwd: root, stdio: "inherit" });
} catch {
  console.error("[dev] database migration failed — fix the error above and run again");
  process.exit(1);
}

// --- start both, prefixing each output line -----------------------------
const children = [];
let shuttingDown = false;

function start(name, args, env = {}) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = (stream, out) => {
    let buf = "";
    stream.on("data", (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) out.write(`[${name}] ${line}\n`);
    });
  };
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on("exit", (code) => {
    if (shuttingDown) return;
    console.log(`[dev] ${name} exited (${code ?? "signal"}) — stopping the rest`);
    shutdown(code ?? 1);
  });
  children.push(child);
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  children.forEach((c) => killTree(c.pid));
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start("site", ["node_modules/next/dist/bin/next", "dev", "-p", PORT]);
start("bot", ["scripts/telegram-poll.mjs"], { LOCAL_SITE_URL: `http://localhost:${PORT}` });
