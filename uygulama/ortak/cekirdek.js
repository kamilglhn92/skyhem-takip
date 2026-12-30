/* Çekirdek yardımcılar: kimlik, tarih, metin, CSV, indirme. Tarayıcı ve Node testlerinde ortak. */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  const sunumKapali = kok.NT_MODUL?.sunumKapali === true;
  if (sunumKapali && kok.location) {
    const adres = new URL(kok.location.href);
    if (adres.searchParams.has('demo') || adres.searchParams.has('ornek')) {
      adres.searchParams.delete('demo');
      adres.searchParams.delete('ornek');
      adres.searchParams.delete('kullanici');
      try { kok.history.replaceState(kok.history.state, '', adres.href); }
      catch { kok.location.replace(adres.href); }
    }
  }

  const ALFABE = 'abcdefghijkmnpqrstuvwxyz23456789';
  function uid(n = 10) {
    const b = new Uint8Array(n);
    (kok.crypto || require('crypto').webcrypto).getRandomValues(b);
    let s = '';
    for (const x of b) s += ALFABE[x % ALFABE.length];
    return s;
  }

  const iki = (n) => String(n).padStart(2, '0');
  function bugun(d = new Date()) {
    return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
  }
  function gunEkle(tarih, gun) {
    const d = new Date(tarih + 'T12:00:00');
    d.setDate(d.getDate() + gun);
    return bugun(d);
  }
  function gunFarki(a, b) {
    return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  }
  const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  function tarihYaz(t) {
    if (!t) return '—';
    const [y, m, d] = t.split('-');
    if (NT.dil?.yerel() === 'ru-RU') return `${d}.${m}.${y}`;
    return `${+d} ${(NT.dil?.t(AYLAR[+m - 1]) ?? AYLAR[+m - 1])} ${y}`;
  }
  function zamanYaz(ms) {
    const d = new Date(ms);
    return `${tarihYaz(bugun(d))} ${iki(d.getHours())}:${iki(d.getMinutes())}`;
  }
  function onceYaz(ms, simdi = Date.now()) {
    const s = Math.round((simdi - ms) / 1000);
    if (s < 45) return NT.dil?.t('az önce') ?? 'az önce';
    if (s < 3600) return NT.dil?.m('{0} dk önce', Math.round(s / 60)) ?? `${Math.round(s / 60)} dk önce`;
    if (s < 86400) return NT.dil?.m('{0} sa önce', Math.round(s / 3600)) ?? `${Math.round(s / 3600)} sa önce`;
    const g = Math.round(s / 86400);
    if (g === 1) return NT.dil?.t('1 gün önce') ?? '1 gün önce'; // İngilizcede tekil ("1 day ago")
    return g < 30 ? (NT.dil?.m('{0} gün önce', g) ?? `${g} gün önce`) : tarihYaz(bugun(new Date(ms)));
  }

  const kucuk = (s) => String(s ?? '').toLocaleLowerCase('tr-TR');
  const trSirala = (a, b) => String(a).localeCompare(String(b), 'tr', { numeric: true, sensitivity: 'base' });
  /* Numara aramasında boşluk, tire, nokta ve eğik çizgi farkı önemsizdir (2.9): "NTTU2501752" ile "NTTU 250175-2" eşleşir.
     Türkçe küçültme "SIMU"yu "sımu" yapar; aramada ı ile i aynı sayılır ki "simu" yazan da bulsun. */
  const sikistir = (s) => s.replace(/[\s\-–—./_]+/g, '');
  const aramaBicimi = (s) => kucuk(s).replace(/ı/g, 'i');
  function ara(metin, sorgu) {
    const q = aramaBicimi(sorgu).trim();
    if (!q) return true;
    const m = aramaBicimi(metin);
    if (q.split(/\s+/).every((p) => m.includes(p))) return true;
    const sq = sikistir(q);
    return sq.length > 0 && sikistir(m).includes(sq);
  }
  const sayi = (v) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };
  const adetYaz = (n) => new Intl.NumberFormat(NT.dil?.yerel() ?? 'tr-TR').format(n);
  function basHarfler(ad) {
    return String(ad || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toLocaleUpperCase('tr-TR');
  }

  /* Excel (Türkçe) uyumlu CSV: ; ayraç, UTF-8 BOM */
  function csv(satirlar, kolonlar) {
    const kacis = (v) => {
      const s = v == null ? '' : String(v);
      return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const bas = kolonlar.map((k) => kacis(k.baslik)).join(';');
    const govde = satirlar.map((r) => kolonlar.map((k) => kacis(k.deger(r))).join(';'));
    return '﻿' + [bas, ...govde].join('\r\n');
  }

  function indir(ad, icerik, tur = 'text/plain;charset=utf-8') {
    const blob = icerik instanceof Blob ? icerik : new Blob([icerik], { type: tur });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ad;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* Sistemler arası geçiş: hepsi tek giriş dosyasından açılır (SKYHEM Takip.html?modul=satis). Sunum modu korunur. */
  /* panel: karşılama ekranında hangi panel ('yonetim' | boş = panel seçimi). Modüllerden dönüş yönetim karşılamasına gider. */
  function adres(modul, { demo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo'), panel, kullanici } = {}) {
    demo = demo && !sunumKapali;
    const p = [];
    if (modul && modul !== 'portal') p.push('modul=' + encodeURIComponent(modul));
    if (panel) p.push('panel=' + encodeURIComponent(panel));
    if (demo) {
      p.push('demo');
      if (['portal','satis','personel','uretimstok'].includes(modul) && typeof location !== 'undefined' && new URLSearchParams(location.search).get('ornek') === 'yogun') p.push('ornek=yogun');
    }
    if (demo && kullanici) p.push('kullanici=' + encodeURIComponent(kullanici));
    return 'SKYHEM Takip.html' + (p.length ? '?' + p.join('&') : '');
  }

  /* Kullanıcıya gösterilen sürüm. İç sayaç (surum.js) güncelleme sırası için sürer: 12 ve 13 = 1.0 (ilk genel dağıtım ve
     aynı günkü düzeltmesi), 14 = 1.1, 15 = 1.2 … */
  /* Sessiz düzeltmeler (yayin-sureci.md › Sessiz düzeltme): iç sayacı artırır ama kullanıcıya önceki sürüm numarasıyla görünür;
     sonraki sürümlerin numarası da kaymaz. Her sessiz düzeltmede o iç sürüm numarası buraya eklenir. */
  /* 38 (klips, 2.10) kullanıcıya duyurulmadı; 39 herkesin 2.11 dediği paket olduğundan 38 sayılır ve 39 = 2.11 görünür. */
  const SESSIZ_DUZELTMELER = [27, 28, 31, 33, 37, 40, 41];
  const surumYaz = (sayac) => {
    const n = sayac - SESSIZ_DUZELTMELER.filter((s) => s <= sayac).length;
    if (n >= 23) return `2.${n - 23}`;
    return n >= 12 ? `1.${Math.max(0, n - 13)}` : `0.${n}`;
  };

  /* Kişisel hesap bilgisi (oturum bu tarayıcıda nt.oturum'da; sayfa açılır açılmaz okunabilir). Yetkiyi asıl sunucu (RLS) uygular;
     burası yalnız doğru ekranı açmak içindir. Sunum modunda hesap yok sayılır. */
  /* app_metadata → hesap. yetki (2.2): rolün verdiğini modül modül değiştirir { modül: 'tam' | 'personel' | 'yok' }
     (sunucu kuralı araclar/supabase/surum-2-2-modul-yetki.sql). */
  const hesapYap = (a) => (a && a.rol ? { ad: a.ad || '', rol: a.rol, mimar: !!a.mimar, onay: !!a.onay, kullanici: a.kullanici || '',
    yetki: a.yetki && typeof a.yetki === 'object' ? a.yetki : {} } : null);
  /* Cihaz görünümü (2.2, SÜRÜM 2.2 NOTLARI 2. madde): yönetim yetkili bir hesap bu cihazda programı personel gibi kullanabilir
     (Kamil'in telefonu). Yalnız bu cihazda tutulur, sunucudaki yetki değişmez; ekranlar personel hesabındaki gibi açılır. */
  const CIHAZ_GORUNUMU = 'nt.cihazGorunumu';
  const cihazPersonel = () => { try { return localStorage.getItem(CIHAZ_GORUNUMU) === 'personel'; } catch { return false; } };
  const salPersonel = (h) => !!h && h.rol === 'personel' && !h.mimar;
  /* Cihaz görünümü seçilebilen hesap: yalnız personel olmayan (yönetim kadrosu, onay yetkilisi, sistem mimarı). */
  const gorunumSecilebilir = (h = gercekHesap()) => !!h && !salPersonel(h);
  function etkinHesap(h) {
    if (!h || !cihazPersonel() || !gorunumSecilebilir(h)) return h;
    return { ...h, rol: 'personel', mimar: false, onay: false, yetki: {}, cihazPersonel: true };
  }
  function cihazGorunumuAyarla(personel) {
    try { if (personel) localStorage.setItem(CIHAZ_GORUNUMU, 'personel'); else localStorage.removeItem(CIHAZ_GORUNUMU); } catch { /* yoksay */ }
  }
  function gercekHesap() {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')) return null;
    try {
      const o = JSON.parse(localStorage.getItem('nt.oturum') || 'null');
      return hesapYap((o && o.user && o.user.app_metadata) || null);
    } catch { return null; }
  }
  /* Ekranları belirleyen hesap: cihaz görünümü personel ise personel gibi. */
  const hesap = () => etkinHesap(gercekHesap());
  /* Modülün kişiye özel yetkisi ('' = rolün verdiği). */
  const modulYetki = (modul) => { const h = hesap(); return (h && h.yetki && h.yetki[modul]) || ''; };
  // Cihaz görünümü değişse de hesaba atanmış Personel aracı kısıtı geçerlidir.
  const personelAraciAcik = (arac) => gercekHesap()?.yetki['personel_' + arac] !== 'yok';
  /* Personel rolü (mimar değilse): yalnız Personel ve Üretim panelleri; Numune, Yemek, Yoklama personel görünümünde açılır. */
  const personelRolu = () => salPersonel(hesap());
  /* Sunucunun personel saydığı hesap (cihaz görünümü hesaba katılmaz). Sunucuda yalnız personele veri döndüren görünümler
     (numune_personel_olaylari, numune_personel_fotograflari) buna göre seçilir. */
  const sunucudaPersonel = () => salPersonel(gercekHesap());
  /* Modül personel düzeyinde mi: personel rolü ya da modülü kişiye özel olarak "personel" / "yok" olan hesap. */
  const personelDuzeyi = (modul) => personelRolu() || ['personel', 'yok'].includes(modulYetki(modul));
  const tedarikYetkili = () => {
    const h = hesap();
    return h?.kullanici === 'farukcan.bicer' && h.rol === 'yonetici';
  };
  function tedarikSunumuAcik(q) {
    const ad = kucuk(q.get('kullanici')).trim().replace(/\s+/g, ' ');
    return q.has('demo') && q.get('gorunum') !== 'personel' &&
      ['farukcan', 'farukcan bey', 'farukcan biçer', 'farukcan.bicer'].includes(ad);
  }
  function personelGorunumu() {
    const q = new URLSearchParams(location.search);
    if (q.has('demo')) return q.get('gorunum') === 'personel' || /^(ahmet|ali|hasan|mehmet)(\s|$)/i.test((q.get('kullanici') || '').trim());
    const modul = (typeof window !== 'undefined' && window.NT_MODUL && window.NT_MODUL.id) || q.get('modul') || '';
    return q.get('gorunum') === 'personel' || personelRolu() || (!!modul && modulYetki(modul) === 'personel');
  }

  NT.c = { hesap, gercekHesap, etkinHesap, hesapYap, modulYetki, personelAraciAcik, personelRolu, sunucudaPersonel, personelDuzeyi, personelGorunumu, tedarikYetkili, tedarikSunumuAcik, cihazPersonel, cihazGorunumuAyarla, gorunumSecilebilir,
    sunumKapali, surumYaz, adres, uid, bugun, gunEkle, gunFarki, tarihYaz, zamanYaz, onceYaz, kucuk, trSirala, ara, sayi, adetYaz, basHarfler, csv, indir, AYLAR };
})(typeof window !== 'undefined' ? window : globalThis);
