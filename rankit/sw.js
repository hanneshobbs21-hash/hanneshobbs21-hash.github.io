/* rankit service worker — install + offline shell + notifications */
const CACHE = "rankit-v94";
/* Die Bibliothek fuer Datenbank und Anmeldung liegt woanders. Ohne sie startet
   die App nicht, also gehoert sie in den Vorrat. Die Nummer in der Adresse
   steht fest, darum kann die Datei nie veralten. */
const BIBLIOTHEK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-180.png"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" }))).then(() => c.add(BIBLIOTHEK).catch(() => {}))).catch(() => {}));
});

// Nur eigene Speicher raeumen: unter derselben Adresse liegen auch andere Projekte.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("rankit-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

/* Die App selbst kommt IMMER frisch vom Server, der Zwischenspeicher ist
   nur das Netz von unten. Vorher lief es andersherum — wer die App einmal
   geöffnet hatte, bekam denselben Stand bis in alle Ewigkeit, auch nach
   einem neuen Hochladen. Auf einem Startbildschirm-Symbol schließt man
   die App nie ganz, also löste sich das auch nie von selbst.

   Bilder und das Manifest dürfen aus dem Speicher kommen — die ändern
   sich praktisch nie und sparen so Ladezeit. */
function istAppKern(anfrage, url) {
  if (anfrage.mode === "navigate") return true;
  return /\.(html?)$/i.test(url.pathname) || url.pathname === "/" || url.pathname.endsWith("/");
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (e.request.url === BIBLIOTHEK) {
    e.respondWith(caches.match(BIBLIOTHEK).then((da) => da || fetch(BIBLIOTHEK).then((a) => {
      if (a.ok) { const kopie = a.clone(); caches.open(CACHE).then((c) => c.put(BIBLIOTHEK, kopie)).catch(() => {}); }
      return a;
    })));
    return;
  }
  if (url.origin !== self.location.origin) return;   // Supabase & Co. gehen uns nichts an
  if (url.pathname.endsWith(".apk")) return;          // sonst laege fuer immer das erste APK im Speicher

  if (istAppKern(e.request, url)) {
    e.respondWith(
      // no-cache: GitHub erlaubt sonst zehn Minuten alten Stand aus dem Browserspeicher
      fetch(e.request, { cache: "no-cache" })
        .then((antwort) => {
          const kopie = antwort.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie)).catch(() => {});
          return antwort;
        })
        .catch(() => caches.match(e.request).then((c) => c || caches.match("./index.html")))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((cached) => {
      const ausDemNetz = fetch(e.request)
        .then((antwort) => {
          const kopie = antwort.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie)).catch(() => {});
          return antwort;
        })
        .catch(() => cached);
      return cached || ausDemNetz;
    })
  );
});

// Klick auf eine Benachrichtigung öffnet/fokussiert die App
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cl) => {
      for (const c of cl) { if ("focus" in c) return c.focus(); }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});

// Push vom Server. Die Edge Function schickt { titel, text } —
// ältere Nachrichten kamen als { title, body }. Beides annehmen.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = { titel: "rankit", text: e.data ? e.data.text() : "" }; }
  const titel = d.titel || d.title || "rankit";
  const text  = d.text  || d.body  || "";
  e.waitUntil(self.registration.showNotification(titel, {
    body: text, icon: "icon-192.png", badge: "icon-192.png", tag: "rankit", data: d
  }));
});
