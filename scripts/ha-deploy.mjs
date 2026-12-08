// Puts the built bundle on a real Home Assistant for a check there (`npm run ha:deploy`): copies
// dist/pro-cards.js over SSH (the Terminal & SSH app) into a folder under /config/www, then points
// the dashboard resource that loads it at the new bundle (`?v=` its hash: Home Assistant serves
// /local for 31 days, so only a new URL reaches every browser and the companion app). Node 22,
// no deps. Its settings, never committed, in .env.ha.local:
//
//   HA_DEPLOY_SSH=root@homeassistant.local            # where the SSH app listens
//   HA_DEPLOY_DIR=/config/www/community/pro-cards-dev # the folder the bundle goes into
//   HA_DEPLOY_URL=http://homeassistant.local:8123     # Home Assistant itself
//   HA_DEPLOY_TOKEN=…                                 # a long-lived access token (Profile → Security)
//
// The resource is the one whose URL is the folder's under /local (/config/www/x is /local/x);
// without a token the bundle is copied and the URL to set by hand is printed.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

try {
  process.loadEnvFile(new URL("../.env.ha.local", import.meta.url));
} catch {
  // (no file: the environment alone)
}
const env = (k) => process.env[k]?.trim() || undefined;
const SSH = env("HA_DEPLOY_SSH");
const DIR = env("HA_DEPLOY_DIR") ?? "/config/www/community/pro-cards-dev";
const BASE = env("HA_DEPLOY_URL");
const TOKEN = env("HA_DEPLOY_TOKEN");
if (!SSH) {
  console.error("HA_DEPLOY_SSH is not set (in .env.ha.local): e.g. root@homeassistant.local");
  process.exit(1);
}
if (!DIR.startsWith("/config/www/")) {
  console.error(`HA_DEPLOY_DIR must be a folder under /config/www/, not ${DIR}`);
  process.exit(1);
}
const RESOURCE = `/local/${DIR.slice("/config/www/".length).replace(/\/$/, "")}/pro-cards.js`;

const bundle = await readFile(new URL("../dist/pro-cards.js", import.meta.url));
const hash = createHash("sha256").update(bundle).digest("hex").slice(0, 8);
const url = `${RESOURCE}?v=${hash}`;

// the bundle through ssh's stdin into a file beside it, then renamed: Home Assistant never serves
// half a bundle (the app has no SFTP server, so no scp either)
const q = (s) => `'${s.replaceAll("'", `'\\''`)}'`;
const remote = `mkdir -p ${q(DIR)} && cat > ${q(`${DIR}/.pro-cards.js.part`)} && mv ${q(`${DIR}/.pro-cards.js.part`)} ${q(`${DIR}/pro-cards.js`)} && wc -c < ${q(`${DIR}/pro-cards.js`)}`;
const copied = await new Promise((resolve, reject) => {
  const p = spawn("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", SSH, remote], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.on("error", reject);
  p.on("close", (code) =>
    code === 0 ? resolve(Number(out.trim())) : reject(new Error(`ssh exited with ${code}`)),
  );
  p.stdin.end(bundle);
});
if (copied !== bundle.length) {
  console.error(`copied ${copied} bytes, the bundle has ${bundle.length}`);
  process.exit(1);
}
console.log(`bundle: ${bundle.length} bytes → ${SSH}:${DIR}/pro-cards.js`);

if (!BASE || !TOKEN) {
  console.log(`no HA_DEPLOY_URL / HA_DEPLOY_TOKEN: set the resource to ${url} by hand`);
  process.exit(0);
}

// the resource, through the websocket calls the frontend uses
const ws = new WebSocket(BASE.replace(/^http/, "ws").replace(/\/$/, "") + "/api/websocket");
const queue = [];
const waiters = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (waiters.length) waiters.shift()(m);
  else queue.push(m);
};
const next = () =>
  queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r));
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error(`cannot reach ${BASE}`));
});
await next(); // auth_required
ws.send(JSON.stringify({ type: "auth", access_token: TOKEN }));
const auth = await next();
if (auth.type !== "auth_ok") {
  console.error(`Home Assistant refused the token (${auth.message ?? auth.type})`);
  process.exit(1);
}
let id = 1;
const send = async (message) => {
  ws.send(JSON.stringify({ id: id++, ...message }));
  const res = await next();
  if (res.success === false) throw new Error(`${message.type}: ${res.error?.message}`);
  return res.result;
};
const resources = await send({ type: "lovelace/resources" });
const ours = resources.find((r) => r.url.split("?")[0] === RESOURCE);
if (!ours) {
  ws.close();
  console.error(
    `no resource loads ${RESOURCE} (Settings → Dashboards → Resources): add it, or point the one that loads Pro Cards there`,
  );
  process.exit(1);
}
if (ours.url === url) console.log(`resource ${url}: already`);
else {
  await send({ type: "lovelace/resources/update", resource_id: ours.id, res_type: "module", url });
  console.log(`resource ${url}: updated (reload the dashboard)`);
}
ws.close();
