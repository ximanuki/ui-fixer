// Zero-dependency Node.js suite (node:test + node:assert/strict) for the dual-runtime CLI.
//   node --test tests/node/dual-runtime.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { connect, createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { deflateSync, gunzipSync } from "node:zlib";

const REPO = join(import.meta.dirname, "..", "..");
const CLI = join(REPO, "src", "cli.mjs");
const cli = await import(pathToFileURL(CLI).href);
const require = createRequire(import.meta.url);
const Format = require("../../public/format.js");

// ---------------------------------------------------------------- fixtures

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function makePng(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3, 40);
  row[0] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const pngDataUrl = (w, h) => `data:image/png;base64,${makePng(w, h).toString("base64")}`;

/** node:http request so Host / Origin / Sec-Fetch-* are sent exactly as given. */
function send(port, path, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { host: `127.0.0.1:${port}`, ...(payload ? { "content-type": "application/json", "content-length": payload.length } : {}), ...headers },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** Raw WebSocket handshake + optional masked text frame, over node:net. */
function wsHandshake(port, path, headers, message) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1");
    let buffer = Buffer.alloc(0);
    let head = "";
    const frames = [];
    let sent = false;
    const done = () => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ head, frames });
    };
    const timer = setTimeout(done, 3000);
    socket.on("connect", () => {
      const lines = [`GET ${path} HTTP/1.1`];
      if (!("Host" in headers)) lines.push(`Host: 127.0.0.1:${port}`);
      lines.push("Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version: 13");
      for (const [key, value] of Object.entries(headers)) lines.push(`${key}: ${value}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    socket.on("data", (data) => {
      buffer = Buffer.concat([buffer, data]);
      if (!head) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) return;
        head = buffer.subarray(0, end).toString("latin1");
        buffer = buffer.subarray(end + 4);
        if (!head.startsWith("HTTP/1.1 101")) return done();
      }
      while (buffer.length >= 2 && buffer.length >= 2 + (buffer[1] & 0x7f)) {
        const length = buffer[1] & 0x7f;
        frames.push(buffer.subarray(2, 2 + length).toString("utf8"));
        buffer = buffer.subarray(2 + length);
      }
      if (message && !sent && frames.length >= 1) {
        sent = true;
        const payload = Buffer.from(message);
        const mask = Buffer.from([9, 8, 7, 6]);
        socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))]));
      }
      if (frames.length >= (message ? 2 : 1)) done();
    });
    socket.on("error", (error) => (head ? done() : reject(error)));
    socket.on("close", () => {
      clearTimeout(timer);
      resolve({ head, frames });
    });
  });
}

/**
 * A loopback dev server standing in for Vite / Next.js: plain HTTP via node:http, WebSocket echo
 * via a node:net front (Bun's node:http cannot write to upgraded sockets, so this works on both).
 */
async function startUpstream() {
  const seen = { posts: [], connections: 0 };
  const http = createServer((req, res) => {
    if (req.url === "/page") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "x-frame-options": "DENY",
        "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
      });
      res.end("<!doctype html><html><head><title>Up</title></head><body><button>Go</button></body></html>");
      return;
    }
    if (req.url === "/escape") {
      res.writeHead(302, { location: "https://example.com/" });
      res.end();
      return;
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.posts.push({ url: req.url, origin: req.headers.origin ?? null, token: req.headers["x-ui-fixer-token"] ?? null, body });
      res.end(`upstream ${req.method} ${req.url}`);
    });
  });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const httpPort = http.address().port;
  const sockets = new Set();
  const front = createNetServer((socket) => {
    seen.connections++;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let buffer = Buffer.alloc(0);
    const onData = (data) => {
      buffer = Buffer.concat([buffer, data]);
      const end = buffer.indexOf("\r\n\r\n");
      if (end < 0) return;
      socket.off("data", onData);
      const lines = buffer.subarray(0, end).toString("latin1").split("\r\n");
      const headers = Object.fromEntries(lines.slice(1).map((line) => [line.slice(0, line.indexOf(":")).trim().toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]));
      if ((headers.upgrade || "").toLowerCase() !== "websocket") {
        const inner = connect(httpPort, "127.0.0.1");
        sockets.add(inner);
        inner.on("close", () => sockets.delete(inner));
        inner.write(buffer);
        socket.pipe(inner).pipe(socket);
        inner.on("error", () => socket.destroy());
        return;
      }
      const accept = createHash("sha1").update(`${headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      const protocol = headers["sec-websocket-protocol"];
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n` +
          (protocol ? `Sec-WebSocket-Protocol: ${protocol.split(",")[0].trim()}\r\n` : "") +
          "\r\n",
      );
      const info = Buffer.from(JSON.stringify({ path: lines[0].split(" ")[1], host: headers.host, origin: headers.origin ?? null, protocol: protocol ?? null, token: headers["x-ui-fixer-token"] ?? null }));
      socket.write(Buffer.concat([Buffer.from([0x81, info.length]), info]));
      socket.on("data", (frame) => {
        if ((frame[0] & 0x0f) !== 1) return;
        const length = frame[1] & 0x7f;
        const mask = frame.subarray(2, 6);
        const text = Buffer.from(frame.subarray(6, 6 + length).map((b, i) => b ^ mask[i % 4])).toString("utf8");
        const reply = Buffer.from(`echo:${text}`);
        socket.write(Buffer.concat([Buffer.from([0x81, reply.length]), reply]));
      });
    };
    socket.on("data", onData);
  });
  await new Promise((resolve) => front.listen(0, "127.0.0.1", resolve));
  return {
    port: front.address().port,
    seen,
    close() {
      for (const socket of sockets) socket.destroy();
      front.close();
      http.close();
      http.closeAllConnections?.();
    },
  };
}

let root;
let shots;
let studio;

before(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ui-fixer-node-")));
  shots = join(root, "shots");
  mkdirSync(shots);
  writeFileSync(join(shots, "01_main.png"), makePng(120, 80));
  writeFileSync(join(shots, "02_proto.html"), "<!doctype html><html><head><title>Proto</title></head><body><button>Save</button></body></html>");
  studio = await cli.startServer({ ...cli.parseArgs(["--dir", shots, "--out", join(root, "out"), "--no-open"]) });
});

after(async () => {
  await studio?.stop();
  rmSync(root, { recursive: true, force: true });
});

// ---------------------------------------------------------------- tests

describe("CLI on Node", () => {
  test("--version prints 0.2.0 with zero warnings", () => {
    const result = spawnSync(process.execPath, [CLI, "--version"], { encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), "ui-fixer 0.2.0");
    assert.equal(result.stderr, "");
  });

  test("package metadata is pure ESM with zero dependencies", () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
    assert.equal(pkg.type, "module");
    assert.equal(pkg.version, "0.2.0");
    assert.deepEqual(pkg.dependencies, {});
    assert.equal(pkg.bin["ui-fixer"], "./src/cli.mjs");
    assert.deepEqual(pkg.engines, { node: ">=22.18.0", bun: ">=1.1.0" });
    assert.equal(existsSync(join(REPO, "src", "cli.ts")), false);
    assert.equal(cli.VERSION, "0.2.0");
    assert.equal(cli.isSupportedNode(process.versions.node), true);
    assert.equal(cli.isSupportedNode("22.17.1"), false);
  });

  test("bad arguments exit with status 2", () => {
    const result = spawnSync(process.execPath, [CLI, "--dir", join(root, "missing")], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--dir is not a directory/);
  });

  test("boots a real server process and stops on SIGTERM", async () => {
    const child = spawn(process.execPath, [CLI, "--dir", shots, "--out", join(root, "proc-out"), "--no-open"], { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    const line = await new Promise((resolve, reject) => {
      let buffer = "";
      child.stdout.on("data", (d) => {
        buffer += d;
        if (buffer.includes("\n")) resolve(buffer.split("\n")[0]);
      });
      child.once("exit", (code) => reject(new Error(`exited ${code}: ${stderr}`)));
    });
    const match = /ui-fixer: http:\/\/127\.0\.0\.1:(\d+)\/ {2}\(preview=http:\/\/127\.0\.0\.1:(\d+) /.exec(line);
    assert.ok(match, line);
    assert.notEqual(match[1], match[2]);
    const page = await send(Number(match[1]), "/");
    assert.equal(page.status, 200);
    assert.match(page.text, /window\.__UI_FIXER__/);
    const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
    child.kill("SIGTERM");
    const result = await exited;
    assert.ok(result.code === 0 || result.signal === "SIGTERM", JSON.stringify(result));
    assert.equal(stderr, "");
  });
});

describe("2-origin isolation", () => {
  test("Studio and Preview are distinct loopback origins", async () => {
    assert.notEqual(studio.port, studio.previewPort);
    assert.equal(studio.previewOrigin, `http://127.0.0.1:${studio.previewPort}`);
    const page = await send(studio.port, "/");
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(studio.token));
    assert.ok(page.text.includes(`"previewOrigin":"${studio.previewOrigin}"`));
    assert.match(page.headers["content-security-policy"], new RegExp(`frame-src 'self' blob: ${studio.previewOrigin.replace(/\./g, "\\.")}`));
    assert.match(page.headers["content-security-policy"], /frame-ancestors 'none'/);
  });

  test("Studio never serves preview routes", async () => {
    for (const path of ["/__ui-fixer-bridge__.js", "/__ui-fixer__/local/02_proto.html", "/local/02_proto.html"]) {
      assert.equal((await send(studio.port, path)).status, 404, path);
    }
  });

  test("Preview serves prototypes with the bridge but never the Studio, its API or token", async () => {
    const listing = JSON.parse((await send(studio.port, "/api/screens")).text);
    const proto = listing.screens.find((screen) => screen.kind === "html");
    assert.equal(proto.url, "/__ui-fixer__/local/02_proto.html");
    const page = await send(studio.previewPort, proto.url);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`<head><script src="/__ui-fixer-bridge__.js" data-studio-origin="${studio.studioOrigin}"></script>`));
    assert.equal(page.headers["x-frame-options"], undefined);
    assert.equal(page.headers["content-security-policy"], `frame-ancestors ${studio.studioOrigin} http://localhost:${studio.port}`);
    for (const path of ["/", "/index.html", "/api/screens", "/app.js", "/api/image/dir/01_main.png"]) {
      const res = await send(studio.previewPort, path);
      assert.equal(res.status, 404, path);
      assert.ok(!res.text.includes(studio.token), path);
    }
    for (const path of ["/api/export", "/api/upload"]) {
      const res = await send(studio.previewPort, path, { method: "POST", headers: { "x-ui-fixer-token": studio.token }, body: { annotations: [] } });
      assert.equal(res.status, 404, path);
    }
    assert.equal((await send(studio.previewPort, "/__ui-fixer-bridge__.js")).status, 200);
    assert.equal((await send(studio.previewPort, "/__ui-fixer-bridge__.js", { headers: { host: `127.0.0.1:${studio.port}` } })).status, 403);
    assert.equal((await send(studio.port, "/api/screens", { headers: { host: "evil.example" } })).status, 403);
  });
});

describe("CSRF, Origin and Sec-Fetch-Site", () => {
  const upload = { name: "x.png", dataUrl: pngDataUrl(4, 4) };

  test("token is required", async () => {
    assert.equal((await send(studio.port, "/api/upload", { method: "POST", body: upload })).status, 403);
    assert.equal((await send(studio.port, "/api/upload", { method: "POST", body: upload, headers: { "x-ui-fixer-token": "nope" } })).status, 403);
  });

  test("Origin must be the Studio origin", async () => {
    for (const origin of [studio.previewOrigin, "http://evil.example", `http://127.0.0.1:${studio.port + 1}`]) {
      const res = await send(studio.port, "/api/upload", { method: "POST", body: upload, headers: { "x-ui-fixer-token": studio.token, origin } });
      assert.equal(res.status, 403, origin);
    }
  });

  test("Sec-Fetch-Site must be same-origin when present", async () => {
    for (const site of ["cross-site", "same-site"]) {
      const res = await send(studio.port, "/api/export", {
        method: "POST",
        body: { annotations: [] },
        headers: { "x-ui-fixer-token": studio.token, origin: studio.studioOrigin, "sec-fetch-site": site },
      });
      assert.equal(res.status, 403, site);
    }
    const ok = await send(studio.port, "/api/upload", {
      method: "POST",
      body: upload,
      headers: { "x-ui-fixer-token": studio.token, origin: studio.studioOrigin, "sec-fetch-site": "same-origin" },
    });
    assert.equal(ok.status, 200);
    const read = await send(studio.port, "/api/screens", { headers: { "sec-fetch-site": "same-site", "sec-fetch-mode": "cors" } });
    assert.equal(read.status, 403);
  });

  test("bodies over 256 MiB get HTTP 413", async () => {
    const raw = await new Promise((resolve, reject) => {
      const socket = connect(studio.port, "127.0.0.1", () => {
        socket.write(`POST /api/export HTTP/1.1\r\nHost: 127.0.0.1:${studio.port}\r\nContent-Length: ${300 * 1024 * 1024}\r\nX-UI-Fixer-Token: ${studio.token}\r\n\r\n{}`);
      });
      let data = "";
      socket.on("data", (d) => {
        data += d;
        if (data.includes("\r\n\r\n")) socket.destroy();
      });
      socket.on("close", () => resolve(data));
      socket.on("error", reject);
    });
    assert.match(raw, /^HTTP\/1\.1 413/);
  });
});

describe("--url proxy and WebSocket HMR relay", () => {
  let upstream;
  let relay;

  before(async () => {
    upstream = await startUpstream();
    relay = await cli.startServer({ ...cli.parseArgs(["--url", `http://localhost:${upstream.port}/`, "--out", join(root, "relay-out"), "--no-open"]) });
  });

  after(async () => {
    await relay?.stop();
    upstream?.close();
  });

  test("HTTP proxy runs on PreviewPort only and injects the bridge", async () => {
    assert.equal((await send(relay.port, "/page")).status, 404);
    const page = await send(relay.previewPort, "/page");
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`<head><script src="/__ui-fixer-bridge__.js" data-studio-origin="${relay.studioOrigin}"></script><title>Up`));
    assert.equal(page.headers["x-frame-options"], undefined);
    assert.equal(page.headers["content-security-policy"], `default-src 'self'; frame-ancestors ${relay.studioOrigin} http://localhost:${relay.port}`);
    const posted = await send(relay.previewPort, "/api/ping", {
      method: "POST",
      body: "payload",
      headers: { origin: relay.previewOrigin, "x-ui-fixer-token": relay.token, "content-type": "text/plain" },
    });
    assert.equal(posted.text, "upstream POST /api/ping");
    assert.deepEqual(upstream.seen.posts.at(-1), { url: "/api/ping", origin: `http://localhost:${upstream.port}`, token: null, body: "payload" });
    assert.equal((await send(relay.previewPort, "/escape")).status, 403);
  });

  test("relays Vite and Next.js HMR upgrades, rewriting Host / Origin and keeping path, query and protocol", async () => {
    const vite = await wsHandshake(relay.previewPort, "/?token=v1&lang=ja", { Origin: relay.previewOrigin, "Sec-WebSocket-Protocol": "vite-hmr", "X-UI-Fixer-Token": relay.token }, "ping");
    assert.match(vite.head, /^HTTP\/1\.1 101/);
    assert.match(vite.head, /Sec-WebSocket-Protocol: vite-hmr/i);
    assert.deepEqual(JSON.parse(vite.frames[0]), {
      path: "/?token=v1&lang=ja",
      host: `localhost:${upstream.port}`,
      origin: `http://localhost:${upstream.port}`,
      protocol: "vite-hmr",
      token: null,
    });
    assert.equal(vite.frames[1], "echo:ping");
    const next = await wsHandshake(relay.previewPort, "/_next/webpack-hmr?page=%2F", { Origin: relay.previewOrigin });
    assert.equal(JSON.parse(next.frames[0]).path, "/_next/webpack-hmr?page=%2F");
  });

  test("a real WebSocket client works through the relay", { skip: typeof WebSocket !== "function" && "global WebSocket unavailable" }, async () => {
    const socket = new WebSocket(`ws://127.0.0.1:${relay.previewPort}/_next/hmr`, ["vite-hmr"]);
    const messages = await new Promise((resolve, reject) => {
      const got = [];
      const timer = setTimeout(() => reject(new Error("no echo")), 3000);
      socket.onmessage = (event) => {
        got.push(String(event.data));
        if (got.length === 1) socket.send("hi");
        else {
          clearTimeout(timer);
          resolve(got);
        }
      };
      socket.onerror = () => reject(new Error("websocket error"));
    });
    socket.close();
    assert.equal(socket.protocol, "vite-hmr");
    assert.equal(JSON.parse(messages[0]).path, "/_next/hmr");
    assert.equal(messages[1], "echo:hi");
  });

  test("rejects foreign Host, protocol-relative paths, the Studio port and missing upstreams", async () => {
    assert.match((await wsHandshake(relay.previewPort, "/", { Host: "evil.example" })).head, /^HTTP\/1\.1 403/);
    assert.match((await wsHandshake(relay.previewPort, "//evil.example/x", {})).head, /^HTTP\/1\.1 400/);
    assert.doesNotMatch((await wsHandshake(relay.port, "/", {})).head, /^HTTP\/1\.1 101/);
    assert.match((await wsHandshake(studio.previewPort, "/", {})).head, /^HTTP\/1\.1 404/);
  });

  test("refuses foreign or duplicate Origins and malformed heads without dialing the upstream", async () => {
    const p = relay.previewPort;
    const refused = [
      ["foreign origin", { Origin: "https://evil.example" }, 403],
      ["foreign loopback port (Studio)", { Origin: `http://127.0.0.1:${relay.port}` }, 403],
      ["foreign loopback port (upstream)", { Origin: `http://localhost:${upstream.port}` }, 403],
      ["opaque origin", { Origin: "null" }, 403],
      ["duplicate origin", { Origin: relay.previewOrigin, "X-Pad": "1\r\nOrigin: https://evil.example" }, 400],
      ["duplicate identical origin", { Origin: relay.previewOrigin, "X-Pad": `1\r\nOrigin: ${relay.previewOrigin}` }, 400],
      ["bare LF", { Origin: relay.previewOrigin, "X-Pad": "a\nOrigin: https://evil.example" }, 400],
      ["bare CR", { Origin: relay.previewOrigin, "X-Pad": "a\rOrigin: https://evil.example" }, 400],
      ["NUL", { Origin: relay.previewOrigin, "X-Pad": "a\0b" }, 400],
      ["obs-fold", { Origin: relay.previewOrigin, "X-Pad": `1\r\n Host: 127.0.0.1:${p}` }, 400],
    ];
    const before = upstream.seen.connections;
    for (const [label, headers, status] of refused) {
      const result = await wsHandshake(p, "/_next/webpack-hmr?x=1", headers);
      assert.match(result.head, new RegExp(`^HTTP/1\\.1 ${status} `), label);
      assert.deepEqual(result.frames, [], label);
    }
    assert.equal(upstream.seen.connections - before, 0, "the relay must not dial the upstream for refused handshakes");

    for (const origin of [`http://127.0.0.1:${p}`, `http://localhost:${p}`]) {
      const ok = await wsHandshake(p, "/?token=abc&x=1", { Origin: origin, "Sec-WebSocket-Protocol": "vite-hmr" });
      assert.match(ok.head, /^HTTP\/1\.1 101/, origin);
      assert.match(ok.head, /Sec-WebSocket-Protocol: vite-hmr/i);
      assert.deepEqual(JSON.parse(ok.frames[0]), { path: "/?token=abc&x=1", host: `localhost:${upstream.port}`, origin: `http://localhost:${upstream.port}`, protocol: "vite-hmr", token: null });
    }
    assert.equal(upstream.seen.connections - before, 2);
  });

  test("parseRequestHead rejects bare CR / LF, NUL and obs-fold; rewriteUpgradeHead keeps foreign Origins", () => {
    for (const bad of ["GET / HTTP/1.1\r\nHost: a\nX: 1", "GET / HTTP/1.1\r\nHost: a\rX: 1", "GET / HTTP/1.1\r\nHost: a\0b", "GET / HTTP/1.1\r\nX: 1\r\n Host: evil", "GET / HTTP/1.1\r\nHost : a"]) {
      assert.equal(cli.parseRequestHead(bad), null, JSON.stringify(bad));
    }
    const head = cli.parseRequestHead("GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:9\r\nOrigin: https://evil.example");
    const previews = ["http://127.0.0.1:9", "http://localhost:9"];
    assert.ok(cli.rewriteUpgradeHead(head, new URL("http://localhost:5173"), previews).includes("\r\nOrigin: https://evil.example\r\n"));
    const preview = cli.parseRequestHead("GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:9\r\nOrigin: http://localhost:9");
    assert.ok(cli.rewriteUpgradeHead(preview, new URL("http://localhost:5173"), previews).includes("\r\nOrigin: http://localhost:5173\r\n"));
  });

  test("non-loopback upstreams are refused", async () => {
    for (const target of ["http://192.168.1.10:5173", "https://example.com", "http://localhost.evil.com"]) {
      assert.throws(() => cli.parseArgs(["--url", target]), cli.UsageError);
      await assert.rejects(cli.startServer({ url: target, out: join(root, "never") }), cli.UsageError);
    }
  });
});

describe("/api/export rounds", () => {
  test("archives round-001, round-002 and updates root feedback with the round", async () => {
    const out = join(root, "rounds-out");
    const exporter = await cli.startServer({ dir: shots, out, title: "Rounds" });
    const headers = { "x-ui-fixer-token": exporter.token, origin: exporter.studioOrigin, "sec-fetch-site": "same-origin" };
    try {
      const annotations = [
        { id: "a3", n: 3, screenId: "dir:01_main.png", kind: "rect", rect: [1, 2, 30, 20], motion: "opacity 180ms ease · speed=0.25x · frozen", comment: "fade" },
      ];
      const first = JSON.parse((await send(exporter.port, "/api/export", { method: "POST", headers, body: { annotations, nextN: 4, crops: { a3: pngDataUrl(4, 4) } } })).text);
      const second = JSON.parse((await send(exporter.port, "/api/export", { method: "POST", headers, body: { annotations, nextN: 4, lang: "ja" } })).text);
      assert.equal(first.round, 1);
      assert.equal(second.round, 2);
      assert.deepEqual(readdirSync(join(out, "rounds")).sort(), ["round-001", "round-002"]);
      assert.ok(statSync(join(out, "rounds", "round-001", "crops", "a3.png")).size > 0);
      const archived = JSON.parse(readFileSync(join(out, "rounds", "round-001", "feedback.json"), "utf8"));
      assert.equal(archived.round, 1);
      assert.equal(archived.annotations[0].n, 3);
      assert.equal(archived.annotations[0].motion, "opacity 180ms ease · speed=0.25x · frozen");
      const root2 = JSON.parse(readFileSync(join(out, "feedback.json"), "utf8"));
      assert.equal(root2.round, 2);
      assert.equal(root2.nextN, 4);
      assert.match(readFileSync(join(out, "feedback.md"), "utf8"), /^【UI Fixer 修正指示】\n対象: Rounds\n作成: .+\nラウンド: 2\n/);
      assert.match(readFileSync(join(out, "rounds", "round-001", "feedback.md"), "utf8"), /\nRound: 1\n[\s\S]*### #3 Area/);
    } finally {
      await exporter.stop();
    }
  });

  test("Markdown formatter adds Round only when provided", () => {
    const input = { screens: [{ id: "s", name: "s.png", width: 2, height: 2 }], annotations: [{ id: "a", n: 9, screenId: "s", kind: "pin", rect: [1, 1, 0, 0] }], createdAt: "t" };
    assert.ok(Format.buildMarkdown({ ...input, round: 7 }).includes("Created: t\nRound: 7\n"));
    assert.ok(!Format.buildMarkdown(input).includes("Round"));
    assert.ok(Format.buildMarkdown(input).includes("### #9 Pin"));
  });
});

describe("--build-static", () => {
  test("bundles everything inline with an opaque srcdoc sandbox and the inline bridge", () => {
    const target = join(root, "static", "demo.html");
    const result = spawnSync(process.execPath, [CLI, "--html", join(REPO, "examples", "demo", "02_motion_prototype.html"), "--build-static", target], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    const html = readFileSync(target, "utf8");
    assert.ok(!html.includes('src="app.js"'));
    assert.ok(!html.includes('href="style.css"'));
    assert.ok(html.includes("UIFixerFormat"));
    assert.ok(html.includes('sandbox="allow-scripts" hidden'));
    assert.ok(!html.includes("allow-same-origin allow-scripts"));
    const marker = '<script id="ui-fixer-config">window.__UI_FIXER__ = ';
    const start = html.indexOf(marker) + marker.length;
    const config = JSON.parse(html.slice(start, html.indexOf(";</script>", start)));
    assert.equal(config.mode, "static");
    assert.equal(config.staticMode, true);
    assert.equal(config.token, null);
    assert.equal(config.previewOrigin, null);
    assert.match(config.bridgeSource, /data-static-mode/);
    assert.match(config.screens[0].html, /cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
    assert.ok(Buffer.byteLength(html) < 300 * 1024);
  });
});

// Lists entry names of a .tgz in pure Node (ustar + pax `path`), so no external `tar` is needed.
// Git Bash's GNU tar on Windows reads `C:\...` as a remote host `C:` and exits with status 2.
function listTarGz(file) {
  const data = gunzipSync(readFileSync(file));
  const field = (block, start, length) => {
    const text = block.subarray(start, start + length).toString("utf8");
    const nul = text.indexOf("\0");
    return nul < 0 ? text : text.slice(0, nul);
  };
  const names = [];
  let paxPath = null;
  for (let offset = 0; offset + 512 <= data.length; ) {
    const header = data.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const size = parseInt(field(header, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 0x30);
    const body = data.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") {
      const match = body.toString("utf8").match(/(?:^|\n)\d+ path=([^\n]*)\n/);
      paxPath = match ? match[1] : null;
      continue;
    }
    if (type === "g") continue;
    const prefix = field(header, 257, 5) === "ustar" ? field(header, 345, 155) : "";
    const name = field(header, 0, 100);
    names.push(paxPath ?? (prefix ? `${prefix}/${name}` : name));
    paxPath = null;
  }
  return names;
}

// Runs a command without `shell: true` (Node 24+ emits DEP0190 for shell + args). On Windows,
// npm and the `.bin/*.cmd` shims are batch files, so they go through `cmd.exe /d /s /c "<line>"`.
function run(command, args, options = {}) {
  if (process.platform !== "win32") return spawnSync(command, args, { encoding: "utf8", ...options });
  const quote = (value) => (/[\s"&|<>^()]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const line = [command, ...args].map(quote).join(" ");
  return spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${line}"`], { encoding: "utf8", ...options, windowsVerbatimArguments: true });
}

function runOk(command, args, options) {
  const result = run(command, args, options);
  assert.equal(result.error, undefined, String(result.error));
  assert.equal(result.status, 0, `${command} ${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  return result;
}

describe("npm pack -> npm install -> node_modules/.bin/ui-fixer", () => {
  test("the packed tarball installs and runs with zero warnings", { timeout: 180_000 }, () => {
    const work = realpathSync(mkdtempSync(join(tmpdir(), "ui-fixer-pack-")));
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    try {
      const packed = runOk(npm, ["pack", "--silent", "--pack-destination", work], { cwd: REPO }).stdout.trim().split(/\r?\n/).pop();
      const tarball = join(work, packed);
      assert.ok(existsSync(tarball), tarball);
      const listing = listTarGz(tarball);
      for (const file of ["package/src/cli.mjs", "package/public/preview-bridge.js", "package/public/package.json", "package/public/format.js", "package/adapters/playwright-elements.mjs"]) {
        assert.ok(listing.includes(file), file);
      }
      assert.ok(!listing.some((name) => name.startsWith("package/tests/")));
      const app = join(work, "app");
      mkdirSync(app);
      writeFileSync(join(app, "package.json"), JSON.stringify({ name: "smoke", private: true }));
      runOk(npm, ["install", "--no-save", "--no-audit", "--no-fund", "--ignore-scripts", tarball], { cwd: app });
      const bin = join(app, "node_modules", ".bin", process.platform === "win32" ? "ui-fixer.cmd" : "ui-fixer");
      const result = run(bin, ["--version"]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), "ui-fixer 0.2.0");
      assert.equal(result.stderr, "");
      const viaNode = spawnSync(process.execPath, [join(app, "node_modules", "ui-fixer", "src", "cli.mjs"), "--help"], { encoding: "utf8" });
      assert.equal(viaNode.status, 0);
      assert.equal(viaNode.stderr, "");
      const installed = join(app, "node_modules", "ui-fixer", "package.json");
      assert.deepEqual(JSON.parse(readFileSync(installed, "utf8")).dependencies, {});
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
