"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const GEX_URL = "https://compute.foxchasetrading.com/api/community/presence";
const EXZ_URL = "https://exz-api.foxchasetrading.com/api/public/exz-presence";
const NOW = Date.parse("2026-12-15T21:00:00Z");

function presence(online, overrides = {}) {
  return {
    online,
    updated_at: new Date(NOW).toISOString(),
    ttl_seconds: 90,
    schema_version: 2,
    metric: "browser_heartbeats",
    scope: "shared_service",
    ...overrides
  };
}

function harness(replies, {includeGex = true} = {}) {
  let now = NOW;
  let nextTimerId = 0;
  const timers = new Map();
  const calls = [];
  const elements = new Map([["exz-online", {textContent: "0"}]]);
  if (includeGex) elements.set("gex-online", {textContent: "—"});
  class ClockDate extends Date {
    static now() { return now; }
  }
  const context = {
    document: {getElementById: id => elements.get(id) || null},
    Date: ClockDate,
    AbortController,
    setTimeout(callback, delay) {
      const id = ++nextTimerId;
      timers.set(id, {callback, at: now + delay});
      return id;
    },
    clearTimeout: id => timers.delete(id),
    fetch: async (url, options) => {
      calls.push({url, options});
      if (url === EXZ_URL) return {ok: true, json: async () => ({online: 2})};
      assert.equal(url, GEX_URL);
      const reply = replies.shift();
      assert.notEqual(reply, undefined, "every GEX request has a test response");
      if (typeof reply === "function") return reply(options);
      if (reply instanceof Error) throw reply;
      return {ok: true, json: async () => reply};
    }
  };
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .flatMap(([, attributes, contents]) => {
      if (/src="\/js\/gex-presence\.js"/.test(attributes)) {
        return [fs.readFileSync(path.join(__dirname, "../js/gex-presence.js"), "utf8")];
      }
      return contents.includes("presenceSources") ? [contents] : [];
    });
  assert.ok(scripts.length, "homepage loads the presence display scripts");
  for (const script of scripts) vm.runInNewContext(script, context);

  const flush = () => new Promise(resolve => setImmediate(resolve));
  return {
    calls,
    elements,
    flush,
    async advance(milliseconds) {
      const end = now + milliseconds;
      while (true) {
        const next = [...timers.entries()]
          .filter(([, timer]) => timer.at <= end)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        timers.delete(id);
        now = timer.at;
        timer.callback();
        await flush();
      }
      now = end;
      await flush();
    }
  };
}

test("GEX copy explains the count's scope and starts with an unavailable value", () => {
  assert.match(html, /Connected GEX browser sessions:\s*<span id="gex-online">—<\/span>/);
  assert.match(html, /Local-only dashboards are excluded/);
  assert.match(html, /one person can have multiple sessions/);
  assert.match(html, /href="https:\/\/github\.com\/adamk\/foxchase-gex"/);
  assert.match(html, /Self-run SPX and NDX 0DTE gamma-exposure dashboard/);
  assert.match(html, /Requires an approved Schwab\s+Individual Developer app/);
  assert.match(html, /Your Schwab credentials and OAuth token stay on your computer\./);
});

test("old mixed-count responses never appear as browser sessions", async () => {
  const app = harness([{online: 5, ttl_seconds: 90, updated_at: new Date(NOW).toISOString()}]);
  await app.flush();
  assert.equal(app.elements.get("gex-online").textContent, "—");
  assert.equal(app.elements.get("exz-online").textContent, "2");
});

test("verified counts including zero refresh without registering a session", async () => {
  const app = harness([presence(0), presence(2)]);
  await app.flush();
  assert.equal(app.elements.get("gex-online").textContent, "0");
  await app.advance(30_000);
  assert.equal(app.elements.get("gex-online").textContent, "2");
  const calls = app.calls.filter(call => call.url === GEX_URL);
  assert.equal(calls.length, 2);
  for (const {options} of calls) {
    assert.equal(options.method, "GET");
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "omit");
    assert.equal(options.body, undefined);
    assert.equal(options.headers, undefined);
  }
  assert.equal(app.calls.filter(call => call.url === EXZ_URL).length, 1);
  assert.equal(app.elements.get("exz-online").textContent, "2");
});

test("unqualified, malformed, and stale replies clear a previously valid count", async () => {
  const invalid = [
    presence(5, {schema_version: 1}),
    presence(5, {metric: "compute_requests"}),
    presence(5, {scope: "local_process"}),
    presence("5"),
    presence(null),
    presence(-1),
    presence(1.5),
    presence(Number.MAX_SAFE_INTEGER + 1),
    presence(5, {ttl_seconds: 0}),
    presence(5, {ttl_seconds: "90"}),
    presence(5, {updated_at: "invalid"}),
    presence(5, {updated_at: new Date(NOW - 91_000).toISOString()}),
    presence(5, {updated_at: new Date(NOW + 61_000).toISOString()}),
    null
  ];
  for (const reply of invalid) {
    const app = harness([presence(3), reply]);
    await app.flush();
    assert.equal(app.elements.get("gex-online").textContent, "3");
    await app.advance(30_000);
    assert.equal(app.elements.get("gex-online").textContent, "—", JSON.stringify(reply));
  }
});

test("network, HTTP, and JSON failures clear the count and the next poll recovers", async () => {
  const failures = [
    new Error("network unavailable"),
    () => ({ok: false, json: async () => presence(9)}),
    () => ({ok: true, json: async () => { throw new Error("invalid JSON"); }})
  ];
  for (const failure of failures) {
    const app = harness([presence(3), failure, presence(1)]);
    await app.flush();
    await app.advance(30_000);
    assert.equal(app.elements.get("gex-online").textContent, "—");
    await app.advance(30_000);
    assert.equal(app.elements.get("gex-online").textContent, "1");
  }
});

test("a timed-out request cannot overlap or overwrite the later count", async () => {
  let resolveLate;
  let signal;
  const app = harness([
    presence(3),
    options => {
      signal = options.signal;
      return new Promise(resolve => { resolveLate = resolve; });
    },
    presence(1)
  ]);
  await app.flush();
  await app.advance(30_000);
  await app.advance(7_999);
  assert.equal(app.elements.get("gex-online").textContent, "3");
  assert.equal(app.calls.filter(call => call.url === GEX_URL).length, 2);
  await app.advance(1);
  assert.equal(signal.aborted, true);
  assert.equal(app.elements.get("gex-online").textContent, "—");
  await app.advance(30_000);
  assert.equal(app.elements.get("gex-online").textContent, "1");
  resolveLate({ok: true, json: async () => presence(9)});
  await app.flush();
  assert.equal(app.elements.get("gex-online").textContent, "1");
});

test("a missing GEX display starts no GEX polling", async () => {
  const app = harness([], {includeGex: false});
  await app.flush();
  await app.advance(60_000);
  assert.deepEqual(app.calls.map(call => call.url), [EXZ_URL]);
});
