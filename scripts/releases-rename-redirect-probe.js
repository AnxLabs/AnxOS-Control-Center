#!/usr/bin/env node
"use strict";

// Stage 0 of docs/anxhost/RELEASES_REPOSITORY_RENAME_PLAN.md: after a
// disposable repository has been renamed, check what its OLD name answers.
// Read-only: unauthenticated GET requests only, no token is read or sent,
// nothing is created, renamed or deleted. Each redirect hop is recorded.
//
//   node scripts/releases-rename-redirect-probe.js --old AnxLabs/rename-redirect-probe-2026 \
//        --tag v0.0.1 --file probe.txt [--manifest update-manifest.json] [--json]
//
// Go/no-go (from the plan): every download under the old name must end at
// the file with HTTP 200 (206 for the Range request). Exit code 0 only then.

const MAX_HOPS = 10;

function parseArgs(argv) {
  const args = { manifest: "update-manifest.json", json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (key === "--json") args.json = true;
    else if (["--old", "--tag", "--file", "--manifest"].includes(key)) args[key.slice(2)] = String(argv[++index] || "");
    else throw new Error(`Unknown argument ${key}`);
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(args.old || "")) throw new Error("--old must be owner/name");
  if (!/^[A-Za-z0-9_.-]+$/.test(args.tag || "")) throw new Error("--tag is required");
  if (!/^[A-Za-z0-9_.-]+$/.test(args.file || "")) throw new Error("--file is required");
  if (!/^[A-Za-z0-9_.-]+$/.test(args.manifest)) throw new Error("--manifest must be a file name");
  return args;
}

// Follows redirects by hand so every hop's status and host is visible.
async function follow(url, headers = {}) {
  const hops = [];
  let current = url;
  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    const response = await fetch(current, { redirect: "manual", headers: { "user-agent": "anxhost-rename-probe", ...headers } });
    const location = response.headers.get("location");
    hops.push({ status: response.status, url: redact(current) });
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, current).toString();
      await response.body?.cancel();
      continue;
    }
    const body = Buffer.from(await response.arrayBuffer());
    return { hops, status: response.status, bytes: body.length, finalUrl: redact(current) };
  }
  return { hops, status: 0, bytes: 0, finalUrl: redact(current), error: "too many redirects" };
}

// Signed asset URLs carry short-lived query tokens; keep host and path only.
function redact(value) {
  try {
    const parsed = new URL(value);
    return `${parsed.origin}${parsed.pathname}${parsed.search ? "?…" : ""}`;
  } catch {
    return "(invalid URL)";
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const old = args.old;
  const checks = [
    { id: "latest-download", want: [200], url: `https://github.com/${old}/releases/latest/download/${args.file}` },
    { id: "latest-manifest", want: [200], url: `https://github.com/${old}/releases/latest/download/${args.manifest}` },
    { id: "tag-download", want: [200], url: `https://github.com/${old}/releases/download/${args.tag}/${args.file}` },
    { id: "tag-download-range", want: [206], url: `https://github.com/${old}/releases/download/${args.tag}/${args.file}`, headers: { range: "bytes=0-3" } },
    { id: "api-releases", want: [200], url: `https://api.github.com/repos/${old}/releases?per_page=5`, headers: { accept: "application/vnd.github+json" } },
    { id: "api-latest", want: [200], url: `https://api.github.com/repos/${old}/releases/latest`, headers: { accept: "application/vnd.github+json" } },
    { id: "release-page", want: [200], url: `https://github.com/${old}/releases/tag/${args.tag}` },
  ];
  const results = [];
  for (const check of checks) {
    try {
      const result = await follow(check.url, check.headers);
      results.push({ id: check.id, ok: check.want.includes(result.status), want: check.want, ...result });
    } catch (error) {
      results.push({ id: check.id, ok: false, want: check.want, status: 0, error: error?.cause?.code || error?.message || String(error) });
    }
  }
  // The assets API is informative only: clients don't use it.
  const go = results.every((result) => result.ok);
  if (args.json) {
    console.log(JSON.stringify({ old, tag: args.tag, file: args.file, go, results }, null, 2));
  } else {
    for (const result of results) {
      const path = (result.hops || []).map((hop) => `${hop.status} ${hop.url}`).join(" -> ");
      console.log(`${result.ok ? "PASS" : "FAIL"} ${result.id}: ${result.status}${result.bytes !== undefined ? ` (${result.bytes} bytes)` : ""}${result.error ? ` ${result.error}` : ""}`);
      if (path) console.log(`     ${path}`);
    }
    console.log(go ? "GO: every old-name request ended at the file or answer." : "NO-GO: keep the Releases repository's name.");
  }
  process.exit(go ? 0 : 1);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(2);
});
