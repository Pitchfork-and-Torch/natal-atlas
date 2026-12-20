#!/usr/bin/env node
// Static checks on the published tree: pages, metadata, headers, and assets.
// No dependencies. Run: node scripts/test_site.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
const read = (rel) => fs.readFileSync(path.join(pub, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(pub, rel));

let passed = 0;
const failures = [];
function check(name, ok, detail = "") {
  if (ok) passed += 1;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

const version = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
const origin = "https://astrochart.jonbailey.xyz";
const pages = ["index.html", "404.html"];

/** Local path for a reference in a page, or null if it points off the site. */
function localPath(ref) {
  if (/^(data:|mailto:|#)/.test(ref)) return null;
  let url = ref;
  if (/^https?:\/\//.test(url)) {
    if (!url.startsWith(origin + "/")) return null;
    url = url.slice(origin.length);
  }
  url = url.split("#")[0].split("?")[0].replace(/^\.?\//, "");
  return url === "" ? "index.html" : url;
}

// Versions agree everywhere.
check("public/VERSION matches VERSION", read("VERSION").trim() === version);
check("version looks like semver", /^\d+\.\d+\.\d+$/.test(version), version);
const sources = [
  ...pages,
  "llms.txt",
  "sitemap.xml",
  ...fs.readdirSync(path.join(pub, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`),
];
for (const rel of sources) {
  const stale = [...read(rel).matchAll(/[?&]v=(\d+\.\d+\.\d+)/g)].map((m) => m[1]).filter((v) => v !== version);
  check(`${rel} cache keys use ${version}`, stale.length === 0, `found ${[...new Set(stale)].join(", ")}`);
}

// Pages: references resolve, nothing inline that the content policy would block.
for (const page of pages) {
  const html = read(page);
  const refs = [...html.matchAll(/\s(?:src|href|poster)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    const rel = localPath(ref);
    if (rel === null) continue;
    check(`${page} reference ${ref}`, exists(rel), "file is missing");
  }
  check(`${page} has no inline style attributes`, !/\sstyle="/.test(html));
  check(`${page} has no inline style blocks`, !/<style[\s>]/i.test(html));
  check(`${page} has no inline event handlers`, !/\son[a-z]+="/i.test(html));
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter((m) => !/\ssrc=/.test(m[1]) && !/type="application\/ld\+json"/.test(m[1]) && m[2].trim());
  check(`${page} has no inline scripts`, inline.length === 0);
  check(`${page} declares a language`, /<html lang="en">/.test(html));
  check(`${page} has a title`, /<title>[^<]{10,70}<\/title>/.test(html));
  check(`${page} has a description`, /<meta name="description" content="[^"]{50,170}">/.test(html));
  check(`${page} has one h1`, (html.match(/<h1[\s>]/g) || []).length === 1);
  check(`${page} has one main landmark`, (html.match(/<main[\s>]/g) || []).length === 1);
  check(`${page} links the manifest`, /<link rel="manifest" href="[^"]+">/.test(html));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  check(`${page} ids are unique`, dupes.length === 0, dupes.join(", "));
  for (const m of html.matchAll(/\s(?:aria-controls|aria-labelledby|aria-describedby|for)="([^"]+)"/g)) {
    for (const id of m[1].split(/\s+/)) check(`${page} id reference ${id}`, ids.includes(id), "no element with that id");
  }
  for (const m of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
    check(`${page} new-tab link is isolated`, /rel="[^"]*noopener/.test(m[0]), m[0]);
  }
}

const index = read("index.html");
check("index.html is indexable", /<meta name="robots" content="index, follow/.test(index));
check("404.html is not indexable", /<meta name="robots" content="noindex">/.test(read("404.html")));
check("canonical points at the live site", index.includes(`<link rel="canonical" href="${origin}/">`));
for (const key of ["og:title", "og:description", "og:image", "og:image:alt", "og:url", "og:type"]) {
  check(`index.html has ${key}`, new RegExp(`<meta property="${key}" content="[^"]+">`).test(index));
}
for (const key of ["twitter:card", "twitter:title", "twitter:description", "twitter:image"]) {
  check(`index.html has ${key}`, new RegExp(`<meta name="${key}" content="[^"]+">`).test(index));
}
check("no personal default chart", !/#c=/.test(index) && /<body class="[^"]*is-waiting/.test(index));

// Structured data parses and matches the visible questions.
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const ld = index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
check("index.html carries structured data", Boolean(ld));
if (ld) {
  let graph = [];
  try {
    graph = JSON.parse(ld[1])["@graph"] || [];
    check("structured data parses", true);
  } catch (err) {
    check("structured data parses", false, err.message);
  }
  const app = graph.find((n) => n["@type"] === "WebApplication");
  const faq = graph.find((n) => n["@type"] === "FAQPage");
  check("structured data describes the app", Boolean(app) && app.url === `${origin}/`);
  check("structured data version matches", Boolean(app) && (!app.softwareVersion || app.softwareVersion === version));
  const visible = [...index.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map((m) => [text(m[1]), text(m[2])]);
  const listed = (faq?.mainEntity || []).map((q) => [q.name, q.acceptedAnswer?.text]);
  check("questions in structured data match the page", visible.length > 0 && JSON.stringify(visible) === JSON.stringify(listed));
}

// Manifest.
let manifest = {};
try {
  manifest = JSON.parse(read("site.webmanifest"));
  check("manifest parses", true);
} catch (err) {
  check("manifest parses", false, err.message);
}
for (const key of ["name", "short_name", "start_url", "display", "background_color", "theme_color"]) {
  check(`manifest has ${key}`, Boolean(manifest[key]));
}
const icons = manifest.icons || [];
check("manifest has 192 and 512 icons", ["192x192", "512x512"].every((s) => icons.some((i) => i.sizes === s)));
check("manifest has a maskable icon", icons.some((i) => i.purpose === "maskable"));
for (const icon of icons) check(`manifest icon ${icon.src}`, exists(localPath(icon.src)), "file is missing");

/** Width and height from a PNG header. */
function pngSize(rel) {
  const buf = fs.readFileSync(path.join(pub, rel));
  if (buf.readUInt32BE(0) !== 0x89504e47) return null;
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}
for (const [rel, size] of [
  ["favicon-32.png", "32x32"],
  ["apple-touch-icon.png", "180x180"],
  ["icon-192.png", "192x192"],
  ["icon-512.png", "512x512"],
  ["icon-maskable-512.png", "512x512"],
]) {
  check(`${rel} is ${size}`, exists(rel) && pngSize(rel) === size, exists(rel) ? String(pngSize(rel)) : "file is missing");
}
check("favicon.ico is an icon file", exists("favicon.ico") && fs.readFileSync(path.join(pub, "favicon.ico")).readUInt16LE(2) === 1);

// Response headers.
const headers = read("_headers");
const blocks = new Map();
let current = null;
for (const line of headers.split("\n")) {
  if (!line.trim() || line.trim().startsWith("#")) continue;
  if (!/^\s/.test(line)) {
    current = line.trim();
    blocks.set(current, new Map());
  } else if (current) {
    const at = line.indexOf(":");
    blocks.get(current).set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
  }
}
const all = blocks.get("/*") || new Map();
for (const name of [
  "content-security-policy",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
  "strict-transport-security",
  "cross-origin-opener-policy",
]) {
  check(`every response sends ${name}`, all.has(name));
}
const csp = Object.fromEntries(
  (all.get("content-security-policy") || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const [name, ...values] = part.split(/\s+/);
    return [name, values];
  }),
);
const allows = (directive, source) => (csp[directive] || []).includes(source);
check("policy defaults to same origin", allows("default-src", "'self'"));
check("scripts allow Cloudflare Web Analytics", allows("script-src", "https://static.cloudflareinsights.com"));
check("connections allow Cloudflare Web Analytics", allows("connect-src", "https://cloudflareinsights.com") && allows("connect-src", "https://static.cloudflareinsights.com"));
for (const directive of ["script-src", "style-src"]) {
  check(`${directive} has no unsafe sources`, !(csp[directive] || []).some((v) => /unsafe|\*|^data:$|^https:$/.test(v)));
}
check("plugins are blocked", allows("object-src", "'none'"));
check("base tag is pinned", allows("base-uri", "'self'"));
check("framing is blocked", allows("frame-ancestors", "'none'"));
check("forms stay on the site", allows("form-action", "'self'"));

// Every outside host a page loads from is allowed by the policy.
for (const page of pages) {
  for (const m of read(page).matchAll(/<script\b[^>]*\ssrc="(https?:\/\/[^"/]+)[^"]*"/g)) {
    check(`${page} script host ${m[1]} is allowed`, allows("script-src", m[1]));
  }
}

// One rule per header per path, so values are never joined into a conflict.
const matches = (pattern, file) => {
  if (/^https?:/.test(pattern)) return false;
  if (pattern.endsWith("*")) return file.startsWith(pattern.slice(0, -1));
  return pattern === file;
};
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : ["/" + path.relative(pub, full).split(path.sep).join("/")];
});
const files = walk(pub);
for (const file of files) {
  const seen = new Map();
  for (const [pattern, set] of blocks) {
    if (!matches(pattern, file)) continue;
    for (const name of set.keys()) seen.set(name, (seen.get(name) || 0) + 1);
  }
  const twice = [...seen].filter(([, n]) => n > 1).map(([name]) => name);
  if (twice.length) check(`${file} headers set once`, false, twice.join(", "));
}
check("header rules checked against every file", files.length > 20);
for (const pattern of blocks.keys()) {
  if (/^https?:/.test(pattern) || pattern.endsWith("*")) continue;
  check(`header rule ${pattern} names a real file`, exists(pattern.slice(1)));
}

// Crawl files.
check("robots.txt points at the sitemap", read("robots.txt").includes(`${origin}/sitemap.xml`));
check("sitemap lists the home page", read("sitemap.xml").includes(`<loc>${origin}/</loc>`));

if (failures.length) {
  console.error(`FAIL ${failures.length} of ${passed + failures.length}`);
  for (const f of failures) console.error("  " + f);
  process.exit(1);
}
console.log(`ok ${passed} checks`);
