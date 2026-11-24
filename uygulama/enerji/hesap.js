/*
 * Enerji — iş kuralları (arayüzsüz; karşılama ekranı da özet için yükler).
 *
 * Koleksiyonlar:
 *   kayit  { no: EN-YYYY-NNNN, tarih (fatura / sayaç okuma tarihi; ayı dönemdir), tip: 'elektrik' | 'dogalgaz',
 *            miktar, birim: 'kWh' | 'm3' (elektrik hep kWh; doğalgaz faturadaki birimle), tutar (USD), notlar, belge: [dosyalar] }
 *   ayar   'genel' { tedarikci, katsayi }   — katsayi: sayaçtaki 1 m³ (Nm³) doğalgaz kaç kWh (varsayılan 14,41, DESBAŞ 2026 faturaları)
 *
 * Doğalgaz hangi birimle girilirse diğeri katsayıyla hesaplanır; iki kaynak kWh üzerinden karşılaştırılır.
 * "Son 12 ay" bugüne göre değil, son kayıtlı aya göre sayılır (eksik aylar girildikçe kendiliğinden kayar).
 */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  /* Arayüz dili (Node testlerinde dil modülü yoktur; Türkçe kalır). */
  const M_ = (k, ...a) => (NT.dil ? NT.dil.m(k, ...a) : k.replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? '')));
  const T_ = (k) => (NT.dil ? NT.dil.t(k) : k);
  const { sayi, bugun } = NT.c;

  const TIPLER = [
    { id: 'elektrik', ad: 'Elektrik', birim: 'kWh', renk: 'var(--gr-1)', ikon: 'simsek' },
    { id: 'dogalgaz', ad: 'Doğalgaz', birim: 'm3', renk: 'var(--gr-2)', ikon: 'alev' },
  ];
  const tipBul = (id) => TIPLER.find((t) => t.id === id) || TIPLER[0];
  const BIRIM_YAZ = { kWh: 'kWh', m3: 'Nm³' }; // doğalgazda m3 = sayaç değeri (Nm³); faturalanan tüketim Sm³ `fatura.sm3`'tedir
  const VARSAYILAN = { tedarikci: 'DESBAŞ', katsayi: 14.41 }; // 1 Nm³ (sayaç m³'ü) = 14,41 kWh: 2026 DESBAŞ faturalarının ortalaması (basınç düzeltmeli)
  const AY_ADLARI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const ayAdi = (ay) => `${NT.dil?.t(AY_ADLARI[+ay.slice(5, 7) - 1]) ?? AY_ADLARI[+ay.slice(5, 7) - 1]} ${ay.slice(0, 4)}`;
  const ayKisa = (ay) => `${NT.dil?.t(AY_KISA[+ay.slice(5, 7) - 1]) ?? AY_KISA[+ay.slice(5, 7) - 1]} ${ay.slice(2, 4)}`;
  const ayNo = (ay) => +ay.slice(0, 4) * 12 + (+ay.slice(5, 7) - 1);
  const ayYaz = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  const ayKaydir = (ay, n) => ayYaz(ayNo(ay) + n);

  function ayar(d) {
    const a = d.kayit('ayar', 'genel') || {};
    const r = { ...VARSAYILAN };
    for (const k of Object.keys(VARSAYILAN)) if (a[k] !== undefined && a[k] !== '') r[k] = a[k];
    if (!(sayi(r.katsayi) > 0)) r.katsayi = VARSAYILAN.katsayi;
    return r;
  }

  /* Kaydın geçerli birimi: elektrik her zaman kWh; doğalgaz kWh seçilmediyse m³. */
  const birimi = (k) => (k.tip === 'dogalgaz' ? (k.birim === 'kWh' ? 'kWh' : 'm3') : 'kWh');
  /* Faturadan okunan kayıtta gerçek kWh faturada yazar (basınç düzeltmeli); diğerlerinde katsayıyla hesaplanır. */
  const kwh = (k, katsayi) => (sayi(k.fatura?.kwh) > 0 ? sayi(k.fatura.kwh) : birimi(k) === 'm3' ? sayi(k.miktar) * katsayi : sayi(k.miktar));
  const m3 = (k, katsayi) => (k.tip !== 'dogalgaz' ? null : birimi(k) === 'm3' ? sayi(k.miktar) : sayi(k.miktar) / katsayi);

  /* Hesaba giren kayıtlar (tarihi ve tipi olanlar), tarih sırasıyla; her biri hesaplanmış değerleriyle. */
  function satirlar(d, a = ayar(d)) {
    const kat = sayi(a.katsayi);
    return d.kayitlar('kayit').filter((k) => k.tarih && (k.tip === 'elektrik' || k.tip === 'dogalgaz'))
      .sort((x, y) => (x.tarih < y.tarih ? -1 : x.tarih > y.tarih ? 1 : x.tip < y.tip ? 1 : x.tip > y.tip ? -1 : x._olusturma - y._olusturma))
      .map((k) => {
        const e = kwh(k, kat);
        const usd = sayi(k.tutar);
        const sm3 = k.tip === 'dogalgaz' && k.fatura && k.fatura.sm3 != null ? sayi(k.fatura.sm3) : null;
        return { k, ay: k.tarih.slice(0, 7), kwh: e, m3: m3(k, kat), sm3, usd, fiyat: e > 0 ? usd / e : null };
      });
  }

  const bosAy = (ay) => ({ ay, elektrik: { kwh: 0, usd: 0, n: 0 }, dogalgaz: { kwh: 0, m3: 0, sm3: 0, sm3Eksik: 0, usd: 0, n: 0 }, kwh: 0, usd: 0, n: 0 });
  function ekle(x, s) {
    const t = x[s.k.tip];
    t.kwh += s.kwh; t.usd += s.usd; t.n++;
    if (s.k.tip === 'dogalgaz') { t.m3 += s.m3; if (s.sm3 == null) t.sm3Eksik++; else t.sm3 += s.sm3; }
    x.kwh += s.kwh; x.usd += s.usd; x.n++;
    return x;
  }
  /* Ay ay döküm (yalnız kaydı olan aylar), eskiden yeniye. */
  function aylar(d, liste = satirlar(d)) {
    const m = new Map();
    for (const s of liste) { if (!m.has(s.ay)) m.set(s.ay, bosAy(s.ay)); ekle(m.get(s.ay), s); }
    return [...m.values()].sort((x, y) => (x.ay < y.ay ? -1 : 1));
  }
  const sonAy = (d, l = aylar(d)) => (l.length ? l[l.length - 1].ay : '');

  /* bitis ayında biten n aylık pencere; kaydı olmayan aylar sıfırla (n: 0) doldurulur. */
  function pencere(l, bitis, n) {
    const sonuc = [];
    for (let i = n - 1; i >= 0; i--) { const ay = ayKaydir(bitis, -i); sonuc.push(l.find((x) => x.ay === ay) || bosAy(ay)); }
    return sonuc;
  }
  function topla(liste) {
    const t = bosAy('');
    for (const x of liste) {
      for (const tip of ['elektrik', 'dogalgaz']) { t[tip].kwh += x[tip].kwh; t[tip].usd += x[tip].usd; t[tip].n += x[tip].n; }
      t.dogalgaz.m3 += x.dogalgaz.m3; t.dogalgaz.sm3 += x.dogalgaz.sm3; t.dogalgaz.sm3Eksik += x.dogalgaz.sm3Eksik; t.kwh += x.kwh; t.usd += x.usd; t.n += x.n;
    }
    return t;
  }
  const bol = (a, b) => (b > 0 ? a / b : null);

  /* Genel Bakış sayıları: son kayıtlı ayda biten 12 ay ve ondan önceki 12 ay. */
  function son12(d) {
    const l = aylar(d);
    const bitis = sonAy(d, l);
    if (!bitis) return null;
    const simdi = pencere(l, bitis, 12);
    const once = pencere(l, ayKaydir(bitis, -12), 12);
    const t = topla(simdi), o = topla(once);
    return {
      bitis, baslangic: simdi[0].ay, aylar: simdi, oncekiAylar: once, toplam: t, onceki: o,
      degisim: o.usd > 0 ? t.usd / o.usd - 1 : null,
      elFiyat: bol(t.elektrik.usd, t.elektrik.kwh), gazFiyat: bol(t.dogalgaz.usd, t.dogalgaz.kwh), gazFiyatM3: bol(t.dogalgaz.usd, t.dogalgaz.m3),
    };
  }

  /* Yıl yıl karşılaştırma. */
  function yillar(d) {
    const l = aylar(d);
    const m = new Map();
    for (const x of l) { const y = x.ay.slice(0, 4); if (!m.has(y)) m.set(y, []); m.get(y).push(x); }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([yil, liste]) => {
      const t = topla(liste);
      return { yil, ...t, elFiyat: bol(t.elektrik.usd, t.elektrik.kwh), gazFiyatM3: bol(t.dogalgaz.usd, t.dogalgaz.m3), gazFiyat: bol(t.dogalgaz.usd, t.dogalgaz.kwh) };
    });
  }
  /* Yıl × ay tablosu: al(ayKaydı) → değer ya da null (o ay o türde kayıt yok). Satır: { yil, aylar: [12], toplam }. */
  function matris(d, al) {
    const l = aylar(d);
    const ys = [...new Set(l.map((x) => x.ay.slice(0, 4)))].sort();
    return ys.map((yil) => {
      const hucre = AY_KISA.map((_, i) => { const x = l.find((y) => y.ay === `${yil}-${String(i + 1).padStart(2, '0')}`); return x ? al(x) : null; });
      return { yil, aylar: hucre, toplam: hucre.reduce((t, v) => t + (v || 0), 0) };
    });
  }

  /* Rapor "yılın hikâyesi": seçili yılın 12 ayı, geçen yılın aynı dönemi (yılın son kayıtlı ayına kadar), en pahalı ay, birim fiyatlar ve faturadan okunan doğalgaz TL/Sm³. */
  function yilOzeti(d, yil) {
    const l = aylar(d);
    const ayKayit = (ay) => l.find((x) => x.ay === ay) || bosAy(ay);
    const ayAdlari = (y) => AY_KISA.map((_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
    const buYil = ayAdlari(yil).map(ayKayit);
    const sonAy = buYil.reduce((s, x, i) => (x.n ? i : s), -1);
    if (sonAy < 0) return null;
    const oncekiAylar = ayAdlari(String(+yil - 1)).slice(0, sonAy + 1).map(ayKayit);
    const t = topla(buYil), o = topla(oncekiAylar);
    const gaz = satirlar(d).filter((s) => s.ay.startsWith(yil + '-') && sayi(s.k.fatura?.tlSm3) > 0);
    return {
      yil, aylar: buYil, toplam: t, sonAy, onceki: o,
      degisim: o.usd > 0 ? t.usd / o.usd - 1 : null,
      enPahali: buYil.reduce((m, x) => (x.usd > m.usd ? x : m), buYil[0]),
      elFiyat: bol(t.elektrik.usd, t.elektrik.kwh), elFiyatOnceki: bol(o.elektrik.usd, o.elektrik.kwh),
      gazTl: gaz.length ? { ilk: sayi(gaz[0].k.fatura.tlSm3), son: sayi(gaz[gaz.length - 1].k.fatura.tlSm3), ilkAy: gaz[0].ay, sonAy: gaz[gaz.length - 1].ay } : null,
    };
  }
  /* Yıl yarışı: her yılın Ocak'tan itibaren birikmiş USD'si; yılın son kayıtlı ayında biter. */
  function yaris(d) {
    return yillar(d).map(({ yil }) => {
      const o = yilOzeti(d, yil);
      let birikim = 0;
      return { yil, noktalar: o.aylar.slice(0, o.sonAy + 1).map((x) => (birikim += x.usd)) };
    });
  }

  /* Kaydederken gösterilen uyarılar (engellemez): aynı aya çift kayıt, alışılmadık birim fiyat. taslak: { id?, tarih, tip, miktar, birim, tutar } */
  function uyarilar(d, taslak) {
    const u = [];
    if (!taslak.tarih || !taslak.tip) return u;
    const a = ayar(d);
    const diger = satirlar(d, a).filter((s) => s.k.id !== taslak.id && s.k.tip === taslak.tip);
    const ayni = diger.find((s) => s.ay === taslak.tarih.slice(0, 7));
    if (ayni) u.push(M_('{0} için zaten bir {1} kaydı var ({2}).', ayAdi(ayni.ay), T_(tipBul(taslak.tip).ad).toLocaleLowerCase(NT.dil?.yerel() ?? 'tr'), ayni.k.no || T_('numarasız')));
    const e = kwh(taslak, sayi(a.katsayi));
    const ort = bol(diger.reduce((t, s) => t + s.usd, 0), diger.reduce((t, s) => t + s.kwh, 0));
    if (e > 0 && sayi(taslak.tutar) > 0 && ort) {
      const f = sayi(taslak.tutar) / e;
      if (f > ort * 1.5 || f < ort * 0.5) u.push(M_('Birim fiyat alışılmadık: {0} $/kWh (ortalama {1}). Tüketimi, birimi ve tutarı kontrol edin.', f.toLocaleString(NT.dil?.yerel() ?? 'tr-TR', { maximumFractionDigits: 3 }), ort.toLocaleString(NT.dil?.yerel() ?? 'tr-TR', { maximumFractionDigits: 3 })));
    }
    return u;
  }

  /* Son kayıttan sonra kaydı girilmemiş, bitmiş ay sayısı (içinde bulunulan ay sayılmaz). */
  function eksikAy(d, l = aylar(d)) {
    const son = sonAy(d, l);
    return son ? Math.max(0, ayNo(bugun().slice(0, 7)) - ayNo(son) - 1) : 0;
  }

  const dolar = (n, basamak = 0) => `$${(Number(n) || 0).toLocaleString(NT.dil?.yerel() ?? 'tr-TR', { minimumFractionDigits: basamak, maximumFractionDigits: basamak })}`;
  /* Karşılama ekranı kartı için kısa özet. */
  function ozet(d) {
    const s = son12(d);
    if (!s) return [(NT.dil?.t('Henüz kayıt yok') ?? 'Henüz kayıt yok'), (NT.dil?.t('Elektrik ve doğalgaz faturalarını girin') ?? 'Elektrik ve doğalgaz faturalarını girin')];
    const eksik = eksikAy(d);
    return [(NT.dil?.m("Son 12 ay {0} · {1} kWh", dolar(s.toplam.usd), Math.round(s.toplam.kwh).toLocaleString(NT.dil?.yerel() ?? 'tr-TR')) ?? `Son 12 ay ${dolar(s.toplam.usd)} · ${Math.round(s.toplam.kwh).toLocaleString(NT.dil?.yerel() ?? 'tr-TR')} kWh`),
      [(NT.dil?.m("Son kayıt {0}", ayAdi(s.bitis)) ?? `Son kayıt ${ayAdi(s.bitis)}`), eksik && (NT.dil?.m("{0} ay girilmedi", eksik) ?? `${eksik} ay girilmedi`)].filter(Boolean).join(' · ')];
  }
  /* Karşılama ekranındaki "dikkat bekleyenler" şeridi; kural kenar menüsündeki Kayıtlar sayacıyla aynıdır. */
  function dikkat(d) {
    const eksik = eksikAy(d);
    return eksik ? [{ metin: (NT.dil?.m("{0} ayın enerji kaydı girilmedi", eksik) ?? `${eksik} ayın enerji kaydı girilmedi`), sekme: 'kayitlar' }] : [];
  }

  NT.enerji = { TIPLER, tipBul, BIRIM_YAZ, VARSAYILAN, AY_ADLARI, AY_KISA, ayAdi, ayKisa, ayKaydir, ayar, birimi, kwh, m3, satirlar, aylar, sonAy, pencere, topla, son12, yillar, matris, yilOzeti, yaris, uyarilar, eksikAy, dolar, ozet, dikkat };
})(typeof window !== 'undefined' ? window : globalThis);
