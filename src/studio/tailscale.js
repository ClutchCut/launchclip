// launchclip studio --tailscale: the studio behind an HTTPS address that only
// the person's own devices can reach, so a phone's browser will let the Shoot
// pages use its camera (browsers refuse the camera on a plain http:// address
// of another machine). Tailscale Serve does the work: it puts a local port
// behind a trusted certificate at the machine's name on the tailnet. This
// file asks the `tailscale` command what is there, turns one Serve mapping on,
// and turns that same mapping off again; it never touches a mapping it did
// not make, and never uses Funnel (which is the public internet).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";

export const HTTPS_DOC = "https://tailscale.com/kb/1153/enabling-https";
export const SERVE_DOC = "https://tailscale.com/kb/1312/serve";
export const INSTALL_DOC = "https://tailscale.com/download";
const MAC_APP = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
// 443 first (no port in the address); the others are the ports Tailscale documents for HTTPS.
const HTTPS_PORTS = [443, 8443, 10000];

/** Run the tailscale command → {code, stdout, stderr, timedOut}; code is null when it is not installed. */
export function runTailscale(args, { timeout = 15000 } = {}) {
  const attempt = (command) => new Promise((resolve) => {
    // The app's own binary is a CLI only when told so.
    execFile(command, args, { timeout, maxBuffer: 1 << 24, env: { ...process.env, TAILSCALE_BE_CLI: "1" } }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code === "ENOENT" ? null : typeof error.code === "number" ? error.code : 1) : 0, stdout: String(stdout), stderr: String(stderr), timedOut: Boolean(error?.killed) });
    });
  });
  return attempt("tailscale").then((result) => (result.code === null && existsSync(MAC_APP) ? attempt(MAC_APP) : result));
}

// The command prints warnings (a client older than its daemon, say) around what was asked for: take the JSON object and nothing else.
function jsonIn(text) {
  const from = text.indexOf("{"), to = text.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try { const value = JSON.parse(text.slice(from, to + 1)); return value && typeof value === "object" ? value : null; } catch { return null; }
}
const NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * Where this machine stands with Tailscale, from `tailscale status --json`.
 * → {state: "ready", name} | {state: "missing" | "stopped" | "no-https" | "unknown", problem}
 * `name` is the machine's name on the tailnet, the one its certificate is for. `problem` says what to do, in a line or two.
 */
export async function tailnetStatus(run = runTailscale) {
  const result = await run(["status", "--json"]);
  if (result.code === null) return { state: "missing", problem: `Tailscale is not installed on this computer (no tailscale command was found).\nInstall it here and on your phone, sign both in to the same account, then start the studio again: ${INSTALL_DOC}` };
  const status = jsonIn(result.stdout);
  if (!status) return { state: "unknown", problem: `tailscale status --json could not be read (${(result.stderr || result.stdout).trim().split("\n")[0] || `it exited with ${result.code}`}).\nCheck that Tailscale is running, then start the studio again.` };
  if (status.BackendState !== "Running") return { state: "stopped", problem: `Tailscale is installed but not connected (it says "${String(status.BackendState ?? "unknown")}").\nOpen Tailscale and sign in, or run: tailscale up` };
  const domains = Array.isArray(status.CertDomains) ? status.CertDomains.filter((entry) => typeof entry === "string") : [];
  const dns = typeof status.Self?.DNSName === "string" ? status.Self.DNSName.replace(/\.$/, "").toLowerCase() : "";
  // The certificate is for this name: with none, HTTPS is not switched on for the tailnet.
  const name = (domains.find((entry) => entry.toLowerCase() === dns) ?? domains[0] ?? "").toLowerCase();
  if (!name || !NAME.test(name)) return { state: "no-https", problem: `HTTPS certificates are not switched on for your tailnet, and a phone's browser gives the camera to HTTPS pages only.\nIn the admin console's DNS page, enable MagicDNS and then HTTPS Certificates: ${HTTPS_DOC}` };
  return { state: "ready", name };
}

/** The Serve mappings there now, from `tailscale serve status --json` → {ports: [443, …], proxies: [{name, port, path, to}]}. */
export async function serveMappings(run = runTailscale) {
  const config = jsonIn((await run(["serve", "status", "--json"])).stdout) ?? {};
  const ports = Object.keys(config.TCP && typeof config.TCP === "object" ? config.TCP : {}).map(Number).filter(Number.isInteger);
  const proxies = [];
  for (const [host, entry] of Object.entries(config.Web && typeof config.Web === "object" ? config.Web : {})) {
    const at = host.lastIndexOf(":");
    for (const [route, handler] of Object.entries(entry?.Handlers && typeof entry.Handlers === "object" ? entry.Handlers : {})) proxies.push({ name: host.slice(0, at).toLowerCase(), port: Number(host.slice(at + 1)), path: route, to: typeof handler?.Proxy === "string" ? handler.Proxy : null });
  }
  return { ports, proxies };
}

/**
 * The HTTPS port for the studio: the mapping that already points at it, or a port nothing is mapped on.
 * → {port, ours: false} (already there: left alone, and left on at exit) | {port, ours: true} (to turn on) | null (every port is taken)
 */
export function chooseServePort({ ports, proxies }, name, studioPort) {
  const target = new RegExp(`^http://(127\\.0\\.0\\.1|localhost):${studioPort}/?$`);
  const there = proxies.find((proxy) => proxy.name === name && proxy.path === "/" && proxy.to && target.test(proxy.to));
  if (there) return { port: there.port, ours: false };
  const free = HTTPS_PORTS.find((port) => !ports.includes(port));
  return free ? { port: free, ours: true } : null;
}

/** https://name[:port] as a browser writes it: the default port is left out, in the address and in the Host it sends. */
export const tailnetOrigin = (name, port) => `https://${name}${port === 443 ? "" : `:${port}`}`;
export const serveCommand = (httpsPort, studioPort) => `tailscale serve --bg --https=${httpsPort} http://127.0.0.1:${studioPort}`;
export const serveOffCommand = (httpsPort) => `tailscale serve --https=${httpsPort} off`;

/**
 * Put the studio's port behind the tailnet's HTTPS.
 * → {ok: true, name, port, origin, host, started, stop} | {ok: false, problem}
 * `started` says the mapping was made here; `stop()` turns off that mapping and no other.
 */
export async function serveStudio(studioPort, run = runTailscale) {
  const status = await tailnetStatus(run);
  if (status.state !== "ready") return { ok: false, problem: status.problem };
  const choice = chooseServePort(await serveMappings(run), status.name, studioPort);
  if (!choice) return { ok: false, problem: `Tailscale Serve already has something on ports ${HTTPS_PORTS.join(", ")} of this computer, and the studio will not replace it.\nFree one (tailscale serve status shows them), then start the studio again: ${SERVE_DOC}` };
  if (choice.ours) {
    const made = await run(["serve", "--bg", `--https=${choice.port}`, `http://127.0.0.1:${studioPort}`], { timeout: 20000 });
    // With Serve not yet allowed for the tailnet the command waits on a page in the browser instead of finishing.
    if (made.code !== 0) return { ok: false, problem: `Tailscale did not start serving the studio (${made.timedOut ? "it was still waiting after 20 seconds, which usually means Serve or HTTPS has to be allowed for your tailnet first" : (made.stderr || made.stdout).trim().split("\n").pop() || `it exited with ${made.code}`}).\nRun this yourself to see what it asks for: ${serveCommand(choice.port, studioPort)}\n${SERVE_DOC}` };
  }
  const origin = tailnetOrigin(status.name, choice.port);
  return {
    ok: true, name: status.name, port: choice.port, origin, host: origin.slice("https://".length), started: choice.ours,
    stop: async () => { if (choice.ours) await run(["serve", `--https=${choice.port}`, "off"]); }
  };
}
