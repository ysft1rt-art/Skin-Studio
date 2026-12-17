import { spawn } from "node:child_process";
const url = "http://127.0.0.1:" + (process.env.SKIN_PORT || 37164);
async function running() {
  try {
    const r = await fetch(url + "/api", {
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    });
    return r.ok && Boolean(r.headers.get("x-skin-studio"));
  } catch {
    return false;
  }
}
if (!(await running())) await import("./src/web.ts");
if (await running())
  spawn("explorer.exe", [url], { stdio: "ignore", windowsHide: true }).unref();
