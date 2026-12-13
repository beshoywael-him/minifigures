/* Mini Figures Hub background helper (step 4). It only shows phone notifications and opens the hub when one
   is tapped. It does not cache anything, so the hub keeps loading fresh every time. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Mini Figures Hub", {
    body: d.body || "",
    icon: "/hub/app/icon-192.png",
    badge: "/hub/app/badge-96.png",
    tag: d.tag || undefined,          // the same item twice replaces itself instead of stacking
    data: { url: d.url || "/hub/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/hub/", self.location.origin);
  const room = url.pathname;                       // /hub/ or /hub/den-7k2q/ or /hub/hq-ops-m4r9/
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const same = wins.find((w) => new URL(w.url).pathname === room);
    if (same) {                                     // the hub is already open: bring it forward and go to the screen
      await same.focus();
      same.postMessage({ hubOpen: url.hash.replace(/^#/, "") });
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
