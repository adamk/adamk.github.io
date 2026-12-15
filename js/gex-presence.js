(() => {
  "use strict";

  const target = document.getElementById("gex-online");
  if (!target) return;

  const url = "https://compute.foxchasetrading.com/api/community/presence";
  const refreshMs = 30_000;
  const timeoutMs = 8_000;

  function verifiedCount(data) {
    // Older servers mix chart/collector requests with browser heartbeats.
    // Never render their count under the browser-session label.
    if (!data || data.schema_version !== 2 ||
        data.metric !== "browser_heartbeats" || data.scope !== "shared_service" ||
        !Number.isSafeInteger(data.online) || data.online < 0 ||
        !Number.isSafeInteger(data.ttl_seconds) || data.ttl_seconds <= 0 ||
        typeof data.updated_at !== "string") {
      throw new Error("Unverified presence count");
    }
    const ageMs = Date.now() - Date.parse(data.updated_at);
    if (!Number.isFinite(ageMs) || ageMs < -30_000 || ageMs > data.ttl_seconds * 1_000) {
      throw new Error("Stale presence count");
    }
    return String(data.online);
  }

  async function refresh() {
    const controller = new AbortController();
    let timeoutId;
    try {
      const data = await Promise.race([
        (async () => {
          // Viewing this page observes presence; it never creates a heartbeat.
          const response = await fetch(url, {
            method: "GET", cache: "no-store", credentials: "omit", signal: controller.signal
          });
          if (!response.ok) throw new Error("Presence request failed");
          return response.json();
        })(),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            controller.abort();
            reject(new Error("Presence request timed out"));
          }, timeoutMs);
        })
      ]);
      target.textContent = verifiedCount(data);
    } catch {
      target.textContent = "—";
    } finally {
      clearTimeout(timeoutId);
      // Schedule after completion so slow requests do not accumulate.
      setTimeout(refresh, refreshMs);
    }
  }

  target.textContent = "—";
  refresh();
})();
