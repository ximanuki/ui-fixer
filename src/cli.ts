#!/usr/bin/env bun
/**
 * UI Fixer: a local, dependency-free tool for marking up screenshots with fix instructions.
 *
 *   ui-fixer <images-dir|file.html|loopback-url> [--out <dir>] [--viewport WxH] [--lang en|ja]
 *   ui-fixer --dir <images-dir>|--html <file.html> --build-static <out.html>
 *
 * The server binds to 127.0.0.1 only. Every POST needs the per-run X-UI-Fixer-Token header,
 * and every file it reads or writes must resolve inside --dir or --out.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";

export const VERSION = "0.1.0";
const PUBLIC_DIR = join(import.meta.dir, "..", "public");
// biome-ignore lint: format.js is a UMD script shared with the browser.
const Format = require("../public/format.js") as {
  buildMarkdown(input: unknown): string;
};

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"] as const;
const LOCAL_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_REQUEST_BYTES = 256 * 1024 * 1024;
const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export interface Options {
  dir: string | null;
  html: string | null;
  url: string | null;
  viewport: { width: number; height: number };
  out: string;
  title: string;
  port: number;
  open: boolean | null;
  buildStatic: string | null;
  lang: "en" | "ja";
  langExplicit: boolean;
  version?: boolean;
  help?: boolean;
}

export class UsageError extends Error {}

export function validateLoopbackUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UsageError(`invalid --url: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UsageError("--url must use http or https");
  if (url.username || url.password) throw new UsageError("--url must not include credentials");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new UsageError("--url must target localhost, 127.0.0.1, or ::1");
  }
  return url;
}

export function parseArgs(argv: string[]): Options {
  let dir: string | null = null;
  let html: string | null = null;
  let url: string | null = null;
  let urlProvided = false;
  let viewport = { width: 1440, height: 900 };
  let out: string | null = null;
  let title = "UI Fixer";
  let port = 0;
  let open: boolean | null = null;
  let buildStatic: string | null = null;
  let lang: "en" | "ja" = "en";
  let langExplicit = false;
  let version = false;
  let help = false;
  const positional: string[] = [];
  const value = (index: number, flag: string): string => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) throw new UsageError(`${flag} needs a value`);
    return next;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--dir":
        dir = value(i++, arg);
        break;
      case "--html":
        html = value(i++, arg);
        break;
      case "--url":
        url = value(i++, arg);
        urlProvided = true;
        break;
      case "--viewport": {
        const raw = value(i++, arg);
        const match = /^(\d+)x(\d+)$/i.exec(raw);
        const width = match ? Number(match[1]) : 0;
        const height = match ? Number(match[2]) : 0;
        if (!match || !Number.isInteger(width) || !Number.isInteger(height) || width < 240 || width > 4096 || height < 240 || height > 4096) {
          throw new UsageError(`invalid --viewport: ${raw}`);
        }
        viewport = { width, height };
        break;
      }
      case "--out":
        out = value(i++, arg);
        break;
      case "--title":
        title = value(i++, arg);
        break;
      case "--port": {
        const raw = value(i++, arg);
        port = Number(raw);
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError(`invalid --port: ${raw}`);
        break;
      }
      case "--open":
        open = true;
        break;
      case "--no-open":
        open = false;
        break;
      case "--build-static":
        buildStatic = value(i++, arg);
        break;
      case "--lang": {
        const raw = value(i++, arg);
        if (raw !== "en" && raw !== "ja") throw new UsageError(`invalid --lang: ${raw}`);
        lang = raw;
        langExplicit = true;
        break;
      }
      case "--version":
      case "-v":
        version = true;
        break;
      case "--help":
      case "-h":
        help = true;
        break;
      default:
        if (arg.startsWith("-")) throw new UsageError(`unknown argument: ${arg}\n${USAGE}`);
        positional.push(arg);
        break;
    }
  }
  if (positional.length > 1) throw new UsageError(`unexpected positional arguments: ${positional.slice(1).join(" ")}\n${USAGE}`);
  if (positional.length) {
    const candidate = positional[0];
    if (/^https?:\/\//i.test(candidate)) {
      if (urlProvided) throw new UsageError(`provide the URL either positionally or with --url, not both\n${USAGE}`);
      url = candidate;
    } else if (/\.(html?|HTML?)$/i.test(candidate) || (existsSync(candidate) && statSync(candidate).isFile())) {
      if (html) throw new UsageError(`provide the HTML file either positionally or with --html, not both\n${USAGE}`);
      html = candidate;
    } else {
      if (dir) throw new UsageError(`provide the images directory either positionally or with --dir, not both\n${USAGE}`);
      dir = candidate;
    }
  }
  if (urlProvided || url !== null) url = validateLoopbackUrl(url ?? "").toString();
  if (!dir && !html && !url && !version && !help) throw new UsageError(`provide --dir, --html, or --url\n${USAGE}`);
  if (buildStatic && url) throw new UsageError("--build-static cannot embed a live --url dev server; use --dir or --html");
  const resolvedDir = dir ? resolve(dir) : null;
  const resolvedHtml = html ? resolve(html) : null;
  const resolvedOut = out ? resolve(out) : resolvedDir
    ? join(resolvedDir, ".ui-fixer-session")
    : resolvedHtml
      ? join(dirname(resolvedHtml), ".ui-fixer-session")
      : join(process.cwd(), ".ui-fixer-session");
  return {
    dir: resolvedDir,
    html: resolvedHtml,
    url,
    viewport,
    out: resolvedOut,
    title,
    port,
    open,
    buildStatic: buildStatic ? resolve(buildStatic) : null,
    lang,
    langExplicit,
    version,
    help,
  };
}

const USAGE = `usage: ui-fixer <images-dir|file.html|loopback-url> [--out <dir>] [--title <label>] [--port <n>] [--viewport WxH] [--open|--no-open] [--lang en|ja]
       ui-fixer --dir <images-dir> | --html <file.html> | --url <loopback-url>
       ui-fixer --dir <images-dir>|--html <file.html> --build-static <out.html>
       ui-fixer --version`;

// ---------------------------------------------------------------------------
// Paths

export class PathError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404,
  ) {
    super(message);
  }
}

/** A single file name: no separators, no `..`, no NUL, not absolute, not hidden. */
export function assertSafeName(name: string): string {
  if (
    !name ||
    name.length > 255 ||
    name.includes("/") ||
    name.includes("\\") ||
    name.includes(":") ||
    name.includes("\0") ||
    name === "." ||
    name === ".." ||
    name.includes("..") ||
    name.startsWith(".") ||
    isAbsolute(name)
  ) {
    throw new PathError(`invalid file name: ${JSON.stringify(name)}`, 400);
  }
  return name;
}

/** Joins `name` onto `base` and checks that the real path (after symlinks) stays inside `base`. */
export function containedPath(base: string, name: string, mustExist: boolean): string {
  assertSafeName(name);
  const realBase = realpathSync(base);
  const candidate = join(realBase, name);
  if (!existsSync(candidate)) {
    if (mustExist) throw new PathError("not found", 404);
    try {
      if (lstatSync(candidate).isSymbolicLink()) throw new PathError("path escapes its directory", 403);
    } catch (error) {
      if (error instanceof PathError) throw error;
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return candidate;
  }
  // Symlinks are followed, and must land inside the base.
  const real = realpathSync(candidate);
  const rel = relative(realBase, real);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new PathError("path escapes its directory", 403);
  }
  return real;
}

export function containedSubpath(base: string, relPath: string, mustExist: boolean): string {
  if (!relPath || relPath.startsWith("/") || relPath.includes("\\") || relPath.includes("\0")) {
    throw new PathError("invalid relative path", 400);
  }
  const segments = relPath.split("/");
  if (segments.some((segment) => !segment)) throw new PathError("invalid relative path", 400);
  for (const segment of segments) assertSafeName(segment);
  const realBase = realpathSync(base);
  const candidate = join(realBase, ...segments);
  if (!existsSync(candidate)) {
    if (mustExist) throw new PathError("not found", 404);
    let ancestor = candidate;
    while (!existsSync(ancestor)) {
      try {
        if (lstatSync(ancestor).isSymbolicLink()) throw new PathError("path escapes its directory", 403);
      } catch (error) {
        if (error instanceof PathError) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const parent = dirname(ancestor);
      if (parent === ancestor) break;
      ancestor = parent;
    }
    const realAncestor = realpathSync(ancestor);
    const ancestorRel = relative(realBase, realAncestor);
    if (ancestorRel.startsWith("..") || isAbsolute(ancestorRel)) throw new PathError("path escapes its directory", 403);
    return candidate;
  }
  const real = realpathSync(candidate);
  const rel = relative(realBase, real);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new PathError("path escapes its directory", 403);
  return real;
}

// ---------------------------------------------------------------------------
// Images

export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + length));
  // PNG
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(1, 3) === "PNG") {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  // JPEG: walk the markers to the first SOFn.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = view.getUint16(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
      }
      offset += 2 + length;
    }
    return null;
  }
  // WebP
  if (bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 ") {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }
    if (chunk === "VP8L") {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      const w = bytes[24] | (bytes[25] << 8) | (bytes[26] << 16);
      const h = bytes[27] | (bytes[28] << 8) | (bytes[29] << 16);
      return { width: w + 1, height: h + 1 };
    }
  }
  return null;
}

function sniffExtension(bytes: Uint8Array): ".png" | ".jpg" | ".webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return ".png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ".jpg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return ".webp";
  }
  return null;
}

/** Decodes a `data:image/...;base64,` URL. */
export function decodeDataUrl(dataUrl: unknown, maxBytes: number): Uint8Array {
  if (typeof dataUrl !== "string") throw new PathError("data URL expected", 400);
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw new PathError("unsupported data URL", 400);
  // base64 is 4/3 the size of the bytes.
  if ((match[2].length * 3) / 4 > maxBytes + 4) throw new PathError("image too large", 400);
  const bytes = new Uint8Array(Buffer.from(match[2], "base64"));
  if (bytes.length > maxBytes) throw new PathError("image too large", 400);
  if (!sniffExtension(bytes)) throw new PathError("not an image", 400);
  return bytes;
}

export interface ElementsDocument {
  width?: number;
  height?: number;
  scale?: number;
  elements: Array<{
    id?: string;
    role?: string;
    subrole?: string;
    label?: string;
    title?: string;
    identifier?: string;
    value?: string;
    frame: [number, number, number, number];
  }>;
}

export interface Screen {
  id: string;
  source: "dir" | "upload";
  kind: "image" | "html" | "url";
  name: string;
  stem: string;
  url: string;
  width: number;
  height: number;
  elements: ElementsDocument | null;
  html?: string;
  originLabel?: string;
}

function readElements(dir: string, stem: string): ElementsDocument | null {
  const name = `${stem}.elements.json`;
  let path: string;
  try {
    path = containedPath(dir, name, true);
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || !Array.isArray(parsed.elements)) return null;
    const elements = parsed.elements.filter(
      (element: { frame?: unknown }) =>
        Array.isArray(element?.frame) &&
        element.frame.length === 4 &&
        element.frame.every((value: unknown) => typeof value === "number" && Number.isFinite(value)),
    );
    return { width: parsed.width, height: parsed.height, scale: parsed.scale, elements };
  } catch {
    return null;
  }
}

export function listScreens(base: string | null, source: "dir" | "upload", viewport = { width: 1440, height: 900 }): Screen[] {
  if (!base || !existsSync(base)) return [];
  const screens: Screen[] = [];
  for (const name of readdirSync(base).sort()) {
    const ext = extname(name).toLowerCase();
    if (!(IMAGE_EXTENSIONS as readonly string[]).includes(ext)) continue;
    let path: string;
    try {
      path = containedPath(base, name, true);
    } catch {
      continue;
    }
    if (!statSync(path).isFile()) continue;
    const head = new Uint8Array(readFileSync(path).subarray(0, 64 * 1024));
    const size = imageSize(head);
    if (!size) continue;
    const stem = basename(name, extname(name));
    screens.push({
      id: `${source}:${name}`,
      source,
      kind: "image",
      name,
      stem,
      url: `/api/image/${source}/${encodeURIComponent(name)}`,
      width: size.width,
      height: size.height,
      elements: readElements(base, stem),
    });
  }
  if (source === "dir") {
    for (const name of readdirSync(base).sort()) {
      if (!/\.(html?|HTML?)$/i.test(name)) continue;
      let path: string;
      try {
        path = containedPath(base, name, true);
      } catch {
        continue;
      }
      if (!statSync(path).isFile()) continue;
      screens.push({
        id: `dir:${name}`,
        source,
        kind: "html",
        name,
        stem: basename(name, extname(name)),
        url: `/__ui-fixer__/local/${encodeURIComponent(name)}`,
        width: viewport.width,
        height: viewport.height,
        elements: null,
      });
    }
  }
  return screens;
}

// ---------------------------------------------------------------------------
// Export

export interface Annotation {
  id: string;
  n: number;
  screenId: string;
  kind: "element" | "pin" | "rect" | "square";
  rect: [number, number, number, number];
  element?: Record<string, string> | null;
  tags?: string[];
  comment?: string;
  route?: string;
  viewport?: string;
  motion?: string;
}

const KINDS = new Set(["element", "pin", "rect", "square"]);

function sanitizeAnnotations(input: unknown): Annotation[] {
  if (!Array.isArray(input)) throw new PathError("annotations must be an array", 400);
  if (input.length > 5000) throw new PathError("too many annotations", 400);
  return input.map((raw, index) => {
    const a = raw as Record<string, unknown>;
    if (typeof a?.screenId !== "string" || !KINDS.has(a.kind as string)) {
      throw new PathError(`annotation ${index} is malformed`, 400);
    }
    const rect = a.rect;
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every((v) => typeof v === "number" && Number.isFinite(v))) {
      throw new PathError(`annotation ${index} has a bad rect`, 400);
    }
    const id = typeof a.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(a.id) ? a.id : `a${index + 1}`;
    const element =
      a.element && typeof a.element === "object"
        ? Object.fromEntries(
            Object.entries(a.element as Record<string, unknown>)
              .filter(([, v]) => typeof v === "string")
              .map(([k, v]) => [k, String(v).slice(0, 500)]),
          )
        : null;
    return {
      id,
      n: typeof a.n === "number" && Number.isFinite(a.n) ? a.n : index + 1,
      screenId: a.screenId,
      kind: a.kind as Annotation["kind"],
      rect: rect.map((v) => Math.round(v as number)) as Annotation["rect"],
      element,
      tags: Array.isArray(a.tags) ? a.tags.filter((t) => typeof t === "string").map((t) => String(t).slice(0, 40)) : [],
      comment: typeof a.comment === "string" ? a.comment.slice(0, 20000) : "",
      route: typeof a.route === "string" ? a.route.slice(0, 500) : undefined,
      viewport: typeof a.viewport === "string" ? a.viewport.slice(0, 40) : undefined,
      motion: typeof a.motion === "string" ? a.motion.trim().slice(0, 500) : "",
    };
  });
}

function safeStem(text: string): string {
  const stem = text.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return (stem || "screen").slice(0, 120);
}

function hashKey(prefix: string, seed: string): string {
  return `ui-fixer:${prefix}:${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

// ---------------------------------------------------------------------------
// HTML

function readPublic(name: "index.html" | "style.css" | "app.js" | "format.js"): string {
  return readFileSync(join(PUBLIC_DIR, name), "utf8");
}

/** JSON that is safe inside a <script> element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .split(String.fromCharCode(0x2028))
    .join("\\u2028")
    .split(String.fromCharCode(0x2029))
    .join("\\u2029");
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function renderIndex(config: Record<string, unknown>, nonce: string | null, inline: boolean): string {
  let html = readPublic("index.html");
  const nonceAttr = nonce ? ` nonce="${nonce}"` : "";
  const configTag = `<script id="ui-fixer-config"${nonceAttr}>window.__UI_FIXER__ = ${scriptJson(config)};</script>`;
  html = html.replace("<!--UI_FIXER_TITLE-->", () => escapeHtml(String(config.title ?? "UI Fixer")));
  if (inline) {
    const safe = (code: string) => code.replace(/<\/script/gi, "<\\/script");
    html = html
      .replace('<link rel="stylesheet" href="style.css" />', () => `<style>${readPublic("style.css")}</style>`)
      .replace('<script src="format.js"></script>', () => `<script>${safe(readPublic("format.js"))}</script>`)
      .replace('<script src="app.js"></script>', () => `<script>${safe(readPublic("app.js"))}</script>`);
  }
  return html.replace("<!--UI_FIXER_CONFIG-->", () => configTag);
}

export function buildStatic(options: Options): { path: string; screens: number; bytes: number } {
  if (!options.buildStatic) throw new UsageError("--build-static needs a path");
  if (options.url) throw new UsageError("--build-static cannot embed a live --url dev server; use --dir or --html");
  const screens: Screen[] = [];
  if (options.dir) {
    screens.push(...listScreens(options.dir, "dir", options.viewport).map((screen) => {
      const path = containedPath(options.dir as string, screen.name, true);
      if (screen.kind === "html") return { ...screen, url: "", html: readFileSync(path, "utf8") };
      const ext = extname(screen.name).toLowerCase();
      const data = readFileSync(path).toString("base64");
      return { ...screen, url: `data:${MIME[ext]};base64,${data}` };
    }));
  }
  if (options.html) {
    screens.push({
      id: `html:${basename(options.html)}`,
      source: "dir",
      kind: "html",
      name: basename(options.html),
      stem: basename(options.html, extname(options.html)),
      url: "",
      width: options.viewport.width,
      height: options.viewport.height,
      elements: null,
      html: readFileSync(options.html, "utf8"),
    });
  }
  const staticSeed = `${options.title}\0${screens.map((s) => `${s.name}:${s.kind}:${s.width}x${s.height}`).join("\0")}`;
  const html = renderIndex(
    {
      mode: "static",
      title: options.title,
      token: null,
      screens: screens.map((screen) => ({ ...screen, url: screen.kind === "image" ? screen.url : "", html: screen.html })),
      apiBase: "",
      lang: options.lang,
      langExplicit: options.langExplicit,
      storageKey: hashKey("static", staticSeed),
    },
    null,
    true,
  );
  mkdirSync(dirname(options.buildStatic), { recursive: true });
  writeFileSync(options.buildStatic, html);
  return { path: options.buildStatic, screens: screens.length, bytes: Buffer.byteLength(html) };
}

// ---------------------------------------------------------------------------
// Server

export interface RunningServer {
  url: string;
  port: number;
  token: string;
  stop(): void;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function errorResponse(error: unknown): Response {
  if (error instanceof PathError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: "invalid JSON" }, 400);
  console.error(error);
  return json({ error: "internal error" }, 500);
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cache-control": "no-store",
};

async function proxyRequest(request: Request, incoming: URL, upstream: URL, studioOrigin: string): Promise<Response> {
  const headers = new Headers();
  const stripped = new Set(["host", "x-ui-fixer-token", "connection", "keep-alive", "transfer-encoding", "accept-encoding"]);
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (stripped.has(lower)) return;
    if (lower === "origin" || lower === "referer") {
      const localHosts = [studioOrigin, studioOrigin.replace("127.0.0.1", "localhost")];
      let rewritten = value;
      for (const local of localHosts) {
        if (rewritten === local || rewritten.startsWith(`${local}/`)) rewritten = upstream.origin + rewritten.slice(local.length);
      }
      headers.set(key, rewritten);
      return;
    }
    headers.set(key, value);
  });
  if (incoming.pathname.startsWith("//") || incoming.pathname.startsWith("/\\")) {
    return json({ error: "invalid proxy path" }, 400);
  }
  const target = new URL(upstream.origin);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  if (target.origin !== upstream.origin) return json({ error: "invalid proxy target" }, 400);
  try {
    const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      redirect: "manual",
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = await request.arrayBuffer();
      init.duplex = "half";
    }
    const response = await fetch(target, init);
    const location = response.headers.get("location");
    let redirected: URL | null = null;
    if (response.status >= 300 && response.status < 400 && location) {
      try {
        redirected = new URL(location, upstream.origin);
      } catch {
        return json({ error: "upstream redirect outside loopback target blocked" }, 403);
      }
      if (
        redirected.origin !== upstream.origin ||
        redirected.pathname.startsWith("//") ||
        redirected.pathname.startsWith("/\\")
      ) {
        return json({ error: "upstream redirect outside loopback target blocked" }, 403);
      }
    }
    const responseHeaders = new Headers(response.headers);
    for (const name of ["content-encoding", "content-length", "transfer-encoding", "x-frame-options"]) {
      responseHeaders.delete(name);
    }
    const csp = responseHeaders.get("content-security-policy");
    if (csp) {
      const updated = csp.replace(/(?:^|;)\s*frame-ancestors\s+[^;]*(?=;|$)/gi, "");
      if (updated.trim()) responseHeaders.set("content-security-policy", updated);
      else responseHeaders.delete("content-security-policy");
    }
    if (redirected) {
      responseHeaders.set("location", `${redirected.pathname}${redirected.search}${redirected.hash}`);
    }
    return new Response(request.method === "HEAD" || response.status === 204 || response.status === 304 ? null : response.body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return json({ error: `upstream dev server unreachable: ${error instanceof Error ? error.message : String(error)}` }, 502);
  }
}

export function startServer(options: Options): RunningServer {
  if (!options.dir && !options.html && !options.url) throw new UsageError("provide --dir, --html, or --url");
  if (options.dir && (!existsSync(options.dir) || !statSync(options.dir).isDirectory())) {
    throw new UsageError(`--dir is not a directory: ${options.dir}`);
  }
  if (options.html && (!existsSync(options.html) || !statSync(options.html).isFile())) {
    throw new UsageError(`--html is not a file: ${options.html}`);
  }
  const upstream = options.url ? validateLoopbackUrl(options.url) : null;
  const htmlBaseDir = options.dir ?? (options.html ? dirname(options.html) : null);
  const htmlOutsideDir = Boolean(
    options.dir &&
      options.html &&
      (() => {
        const rel = relative(resolve(options.dir as string), resolve(options.html as string));
        return rel.startsWith("..") || isAbsolute(rel);
      })(),
  );
  mkdirSync(options.out, { recursive: true });
  mkdirSync(join(options.out, "uploads"), { recursive: true });
  const uploads = join(options.out, "uploads");
  const token = randomBytes(24).toString("hex");

  const allScreens = () => {
    const screens = [...listScreens(options.dir, "dir", options.viewport), ...listScreens(uploads, "upload")].map((screen) =>
      upstream && screen.url.startsWith("/api/") ? { ...screen, url: `/__ui-fixer__${screen.url}` } : screen,
    );
    if (options.html) {
      screens.unshift({
        id: `html:${basename(options.html)}`,
        source: "dir",
        kind: "html",
        name: basename(options.html),
        stem: basename(options.html, extname(options.html)),
        url: `/__ui-fixer__/local/${encodeURIComponent(basename(options.html))}`,
        width: options.viewport.width,
        height: options.viewport.height,
        elements: null,
      });
    }
    if (upstream) {
      const liveUrl = new URL(upstream.pathname + upstream.search + upstream.hash, `http://127.0.0.1:${server.port}`);
      screens.push({
        id: "url:live",
        source: "dir",
        kind: "url",
        name: upstream.host,
        stem: "live",
        url: liveUrl.pathname + liveUrl.search + liveUrl.hash,
        width: options.viewport.width,
        height: options.viewport.height,
        elements: null,
        originLabel: upstream.origin,
      });
    }
    return screens;
  };

  const loadSession = (): unknown => {
    try {
      const path = containedPath(options.out, "feedback.json", true);
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return null;
    }
  };

  const readBody = async (request: Request, limit: number): Promise<Record<string, unknown>> => {
    const length = Number(request.headers.get("content-length") ?? "0");
    if (length > limit) throw new PathError("request too large", 400);
    const text = await request.text();
    if (text.length > limit) throw new PathError("request too large", 400);
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") throw new PathError("JSON object expected", 400);
    return parsed as Record<string, unknown>;
  };

  let server: ReturnType<typeof Bun.serve>;
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: options.port,
    maxRequestBodySize: MAX_REQUEST_BYTES,
    async fetch(request) {
      let url = new URL(request.url);
      const origin = `http://127.0.0.1:${server.port}`;
      // DNS rebinding: only our own host name.
      const host = request.headers.get("host");
      if (host !== `127.0.0.1:${server.port}` && host !== `localhost:${server.port}`) {
        return json({ error: "bad host" }, 403);
      }
      try {
        if (upstream) {
          if (url.pathname === "/__ui-fixer__" && request.method === "GET") {
            return new Response(null, { status: 302, headers: { location: "/__ui-fixer__/" } });
          }
          if (url.pathname === "/__ui-fixer__" || url.pathname.startsWith("/__ui-fixer__/")) {
            url = new URL(url);
            url.pathname = url.pathname === "/__ui-fixer__" ? "/" : url.pathname.slice("/__ui-fixer__".length);
          } else {
            return await proxyRequest(request, url, upstream, origin);
          }
        } else if (url.pathname.startsWith("/__ui-fixer__/local/")) {
          url = new URL(url);
          url.pathname = url.pathname.slice("/__ui-fixer__".length);
        }
        if (url.pathname.startsWith("/local/")) {
          if (request.method !== "GET" && request.method !== "HEAD") {
            return json({ error: "method not allowed" }, 405);
          }
          if (!htmlBaseDir) return json({ error: "not found" }, 404);
          const encodedPath = url.pathname.slice("/local/".length);
          let relPath: string;
          try {
            relPath = decodeURIComponent(encodedPath);
          } catch {
            return json({ error: "bad path" }, 400);
          }
          let path: string;
          if (htmlOutsideDir && options.html && relPath === basename(options.html)) {
            path = realpathSync(options.html);
          } else {
            try {
              path = containedSubpath(htmlBaseDir, relPath, true);
            } catch (error) {
              if (!htmlOutsideDir || !options.html || !(error instanceof PathError) || error.status !== 404) throw error;
              path = containedSubpath(dirname(options.html), relPath, true);
            }
          }
          const extension = extname(path).toLowerCase();
          const type = LOCAL_MIME[extension];
          if (!type) return json({ error: "unsupported local file type" }, 403);
          if (!lstatSync(path).isFile()) return json({ error: "not a file" }, 400);
          const localHeaders = { ...SECURITY_HEADERS, "content-type": type };
          if (extension === ".html" || extension === ".htm") delete localHeaders["x-frame-options"];
          return new Response(request.method === "HEAD" ? null : Bun.file(path), { headers: localHeaders });
        }
        if (request.method === "GET") {
          if (url.pathname === "/" || url.pathname === "/index.html") {
            const nonce = randomBytes(16).toString("base64");
            const html = renderIndex(
              {
                mode: "server",
                title: options.title,
                token,
                lang: options.lang,
                langExplicit: options.langExplicit,
                storageKey: hashKey("session", options.out),
                apiBase: upstream ? "/__ui-fixer__" : "",
                screens: upstream ? allScreens().filter((screen) => screen.kind === "url") : undefined,
              },
              nonce,
              false,
            );
            return new Response(html, {
              headers: {
                ...SECURITY_HEADERS,
                "content-type": "text/html; charset=utf-8",
                "content-security-policy": `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
              },
            });
          }
          if (url.pathname === "/favicon.ico") {
            return new Response(null, { status: 204, headers: SECURITY_HEADERS });
          }
          const asset = { "/style.css": "text/css", "/app.js": "text/javascript", "/format.js": "text/javascript" }[
            url.pathname
          ];
          if (asset) {
            const name = url.pathname.slice(1) as "style.css" | "app.js" | "format.js";
            return new Response(readPublic(name), {
              headers: { ...SECURITY_HEADERS, "content-type": `${asset}; charset=utf-8` },
            });
          }
          if (url.pathname === "/api/screens") {
            return json({ title: options.title, screens: allScreens(), session: loadSession() });
          }
          const image = /^\/api\/image\/([^/]+)\/([^/]+)$/.exec(url.pathname);
          if (image) {
            const source = image[1];
            if (source !== "dir" && source !== "upload") return json({ error: "unknown source" }, 400);
            let name: string;
            try {
              name = decodeURIComponent(image[2]);
            } catch {
              return json({ error: "bad name" }, 400);
            }
            const ext = extname(name).toLowerCase();
            if (!MIME[ext]) return json({ error: "not an image" }, 400);
            const imageBase = source === "dir" ? options.dir : uploads;
            if (!imageBase) return json({ error: "not found" }, 404);
            const path = containedPath(imageBase, name, true);
            if (!lstatSync(path).isFile()) return json({ error: "not a file" }, 400);
            return new Response(Bun.file(path), { headers: { ...SECURITY_HEADERS, "content-type": MIME[ext] } });
          }
          if (url.pathname.startsWith("/api/image/")) return json({ error: "bad path" }, 400);
          return json({ error: "not found" }, 404);
        }

        if (request.method === "POST") {
          if (request.headers.get("x-ui-fixer-token") !== token) return json({ error: "bad token" }, 403);
          const requestOrigin = request.headers.get("origin");
          if (requestOrigin && requestOrigin !== origin && requestOrigin !== `http://localhost:${server.port}`) {
            return json({ error: "bad origin" }, 403);
          }
          if (url.pathname === "/api/upload") {
            const body = await readBody(request, Math.ceil(MAX_UPLOAD_BYTES * 1.4) + 4096);
            const bytes = decodeDataUrl(body.dataUrl, MAX_UPLOAD_BYTES);
            const ext = sniffExtension(bytes) ?? ".png";
            const original = typeof body.name === "string" ? basename(body.name, extname(body.name)) : "pasted";
            const name = `${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}-${safeStem(original).slice(0, 60)}${ext}`;
            const path = containedPath(uploads, name, false);
            writeFileSync(path, bytes);
            const foundScreen = listScreens(uploads, "upload").find((s) => s.name === name);
            const screen = foundScreen && upstream && foundScreen.url.startsWith("/api/")
              ? { ...foundScreen, url: `/__ui-fixer__${foundScreen.url}` }
              : foundScreen;
            if (!screen) return json({ error: "unreadable image" }, 400);
            return json({ screen });
          }
          if (url.pathname === "/api/export") {
            const body = await readBody(request, MAX_REQUEST_BYTES);
            if (body.lang !== undefined && body.lang !== "en" && body.lang !== "ja") {
              throw new PathError("lang must be en or ja", 400);
            }
            const lang = (body.lang ?? options.lang) as "en" | "ja";
            const annotations = sanitizeAnnotations(body.annotations);
            const screens = allScreens();
            const byId = new Map(screens.map((s) => [s.id, s]));
            const annotatedDir = join(options.out, "annotated");
            const cropsDir = join(options.out, "crops");
            mkdirSync(annotatedDir, { recursive: true });
            mkdirSync(cropsDir, { recursive: true });
            const paths = { annotated: {} as Record<string, string>, crops: {} as Record<string, string> };
            const images = (body.images ?? {}) as Record<string, unknown>;
            for (const [screenId, dataUrl] of Object.entries(images)) {
              const screen = byId.get(screenId);
              if (!screen) continue;
              const bytes = decodeDataUrl(dataUrl, 64 * 1024 * 1024);
              const name = `${safeStem(screen.stem)}${screen.source === "upload" ? "_upload" : ""}_annotated.png`;
              const path = containedPath(annotatedDir, name, false);
              writeFileSync(path, bytes);
              paths.annotated[screenId] = path;
            }
            const known = new Set(annotations.map((a) => a.id));
            const crops = (body.crops ?? {}) as Record<string, unknown>;
            for (const [id, dataUrl] of Object.entries(crops)) {
              if (!known.has(id)) continue;
              const bytes = decodeDataUrl(dataUrl, 32 * 1024 * 1024);
              const path = containedPath(cropsDir, `${safeStem(id)}.png`, false);
              writeFileSync(path, bytes);
              paths.crops[id] = path;
            }
            const createdAt = new Date().toISOString();
            const usedScreens = screens
              .filter((s) => annotations.some((a) => a.screenId === s.id))
              .map(({ id, name, width, height, source, kind }) => ({ id, name, width, height, source, kind }));
            const markdown = Format.buildMarkdown({
              title: options.title,
              createdAt,
              screens: usedScreens,
              annotations,
              paths,
              lang,
            });
            const feedback = {
              version: 1,
              title: options.title,
              lang,
              createdAt,
              dir: options.dir,
              out: options.out,
              screens: usedScreens,
              annotations,
              paths,
            };
            const jsonPath = containedPath(options.out, "feedback.json", false);
            const mdPath = containedPath(options.out, "feedback.md", false);
            writeFileSync(jsonPath, `${JSON.stringify(feedback, null, 2)}\n`);
            writeFileSync(mdPath, markdown);
            return json({ markdown, files: { json: jsonPath, markdown: mdPath, ...paths } });
          }
          return json({ error: "not found" }, 404);
        }
        return json({ error: "method not allowed" }, 405);
      } catch (error) {
        return errorResponse(error);
      }
    },
  });
  const url = upstream
    ? `http://127.0.0.1:${server.port}/__ui-fixer__/`
    : `http://127.0.0.1:${server.port}/`;
  return { url, port: server.port, token, stop: () => server.stop(true) };
}

// ---------------------------------------------------------------------------
// CLI

export function openBrowserCommand(platform: NodeJS.Platform, url: string): string[] | null {
  switch (platform) {
    case "darwin":
      return ["open", url];
    case "linux":
      return ["xdg-open", url];
    case "win32":
      return ["cmd", "/c", "start", "", url];
    default:
      return null;
  }
}

async function main(): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(Bun.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 2;
  }
  if (options.version) {
    console.log(`ui-fixer ${VERSION}`);
    return 0;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (options.dir && (!existsSync(options.dir) || !statSync(options.dir).isDirectory())) {
    console.error(`--dir is not a directory: ${options.dir}`);
    return 2;
  }
  if (options.html && (!existsSync(options.html) || !statSync(options.html).isFile())) {
    console.error(`--html is not a file: ${options.html}`);
    return 2;
  }
  if (options.buildStatic) {
    try {
      const result = buildStatic(options);
      console.log(`ui-fixer: wrote ${result.path} (${result.screens} screens, ${result.bytes} bytes)`);
      return 0;
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      return 2;
    }
  }
  let running: RunningServer;
  try {
    running = startServer(options);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 2;
  }
  console.log(`ui-fixer: ${running.url}  (dir=${options.dir ?? ""}  out=${options.out})`);
  const shouldOpen = options.open ?? Boolean(process.stdout.isTTY);
  if (shouldOpen) {
    const command = openBrowserCommand(process.platform, running.url);
    if (command) {
      try {
        Bun.spawn(command, { stdout: "ignore", stderr: "ignore" });
      } catch {}
    }
  }
  await new Promise<void>((done) => {
    const stop = () => {
      running.stop();
      done();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
