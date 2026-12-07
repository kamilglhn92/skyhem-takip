/* SKYHEM Takip telefon sürümü: kurulabilmesi ve internetsiz açılabilmesi için basit hizmet çalışanı.
 * Yalnız bu sitenin dosyaları: önce ağ, ağ yoksa son kopya. Supabase istekleri (kayıtlar, güncellemeler) hiç ellenmez.
 * 2.7: iş emri bildirimleri (push) de burada karşılanır; bu dosya Supabase güncellemesiyle değil, telefon sitesi (Pages) yayınıyla değişir. */
const ONBELLEK = 'skyhem-kabuk';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const istek = e.request;
  if (istek.method !== 'GET' || new URL(istek.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(istek)
      .then((yanit) => {
        if (yanit.ok) { const kopya = yanit.clone(); caches.open(ONBELLEK).then((c) => c.put(istek, kopya)); }
        return yanit;
      })
      .catch(() => caches.match(istek, { ignoreSearch: true }).then((y) => y || Response.error()))
  );
});

/* 2.7 iş emri telefon bildirimi: sunucu (Edge Function "is-emri-bildirim") yeni emri gönderir; uygulama kapalıyken de gösterilir.
 * Dokununca açık bir SKYHEM penceresi varsa o emir sayfasına gider, yoksa yeni pencere açar. Adres bu sitenin dışına çıkamaz. */
self.addEventListener('push', (e) => {
  let v = {};
  try { v = e.data ? e.data.json() : {}; } catch { v = { govde: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(v.baslik || 'SKYHEM Takip', {
    body: v.govde || 'Yeni iş emri var.',
    icon: 'simge-192.png',
    badge: 'simge-192.png',
    tag: v.etiket || 'skyhem-is-emri',
    renotify: true,
    data: { adres: v.adres || 'SKYHEM%20Takip.html' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const kapsam = self.registration.scope;
  let hedef = new URL((e.notification.data && e.notification.data.adres) || 'SKYHEM%20Takip.html', kapsam).href;
  if (!hedef.startsWith(kapsam)) hedef = kapsam;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pencereler) => {
    const acik = pencereler.find((p) => p.url.startsWith(kapsam) && 'navigate' in p);
    if (acik) return acik.focus().then((p) => (p || acik).navigate(hedef)).catch(() => self.clients.openWindow(hedef));
    return self.clients.openWindow(hedef);
  }));
});
