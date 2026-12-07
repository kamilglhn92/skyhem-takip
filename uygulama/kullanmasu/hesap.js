/*
 * Kullanma Suyu — iş kuralları (arayüzsüz; karşılama ekranı da özet için yükler). Enerji modülünün kardeşi.
 *
 * Fabrikanın kullanma suyu (içme suyu değil) ve atık su faturaları. Faturayı DESBAŞ keser, tutar USD'dir; okuyucu Enerji'yle ortaktır (enerji/fatura.js › desbasOku, tur 'su').
 * Koleksiyonlar:
 *   kayit  { no: KS-YYYY-NNNN, tarih (son okuma günü; ayı dönemdir), m3 (temiz su), suUsd, atikUsd, tutar (toplam USD), notlar, belge: [dosyalar],
 *            fatura?: { donem, ilkOkuma, sonOkuma, sonOdeme, atikM3, suBirim, atikBirim, tesisat, sayaclar: [4 × { suIlk, suSon, suM3, suUsd, atikIlk, atikSon, atikM3, atikUsd }] } }
 *   okuma  { tarih, sayac: 'ana' | 'teras', deger (sayaçtaki m³), notlar, belge: [sayaç fotoğrafları] }
 *          Teras sayacı DESBAŞ'ındır (çatıdaki güneş panellerini yıkar) ve ana sayacımıza sıralı bağlıdır: suyu önce bizim sayaçtan geçer.
 *          Okumalar her ayın başı ve sonu elle girilir (personel fotoğraf atar, yönetim girer). Faturadaki m³ = ana − teras olmalıdır.
 *   ayar   'genel' { tedarikci, tesisat }
 * "Son 12 ay" bugüne göre değil, son kayıtlı aya göre sayılır (Enerji'deki gibi).
 */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  /* Üç dilli kısa metin: Node testlerinde dil modülü yoktur, Türkçe kalır. */
  const T3 = (tr, en, ru) => (NT.dil ? NT.dil.t(tr, en, ru) : tr);
  const M3 = (tr, en, ru, ...a) => T3(tr, en, ru).replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? ''));
  const yerel = () => NT.dil?.yerel() ?? 'tr-TR';
  const { sayi, bugun } = NT.c;

  const VARSAYILAN = { tedarikci: 'DESBAŞ', tesisat: '' };
  const AY_ADLARI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const ayAdi = (ay) => `${NT.dil?.t(AY_ADLARI[+ay.slice(5, 7) - 1]) ?? AY_ADLARI[+ay.slice(5, 7) - 1]} ${ay.slice(0, 4)}`;
  const ayKisa = (ay) => `${NT.dil?.t(AY_KISA[+ay.slice(5, 7) - 1]) ?? AY_KISA[+ay.slice(5, 7) - 1]} ${ay.slice(2, 4)}`;
  const ayNo = (ay) => +ay.slice(0, 4) * 12 + (+ay.slice(5, 7) - 1);
  const ayYaz = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  const ayKaydir = (ay, n) => ayYaz(ayNo(ay) + n);
  const gunFarki = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const yuvarla = (n, b = 2) => Math.round(n * 10 ** b) / 10 ** b;
  const bol = (a, b) => (b > 0 ? a / b : null);

  function ayar(d) {
    const a = d.kayit('ayar', 'genel') || {};
    const r = { ...VARSAYILAN };
    for (const k of Object.keys(VARSAYILAN)) if (a[k] !== undefined && a[k] !== '') r[k] = a[k];
    return r;
  }

  /* Kaydın su ve atık su payı: ayrı yazılmışsa onlar, yoksa toplamın tamamı su sayılır. */
  function paylar(k) {
    const usd = sayi(k.tutar);
    const su = k.suUsd != null && k.suUsd !== '' ? sayi(k.suUsd) : usd;
    const atik = k.atikUsd != null && k.atikUsd !== '' ? sayi(k.atikUsd) : Math.max(0, yuvarla(usd - su));
    return { usd, su, atik };
  }
  /* Okuma aralığının gün sayısı (faturadan; elle girilen kayıtta ayın gün sayısı). */
  function gunSayisi(k) {
    const f = k.fatura;
    if (f && f.ilkOkuma && f.sonOkuma) { const g = gunFarki(f.ilkOkuma, f.sonOkuma); if (g > 0) return g; }
    const [y, a] = k.tarih.slice(0, 7).split('-').map(Number);
    return new Date(Date.UTC(y, a, 0)).getUTCDate();
  }

  /* Hesaba giren kayıtlar (tarihi olanlar), tarih sırasıyla. */
  function satirlar(d) {
    return d.kayitlar('kayit').filter((k) => k.tarih)
      .sort((x, y) => (x.tarih < y.tarih ? -1 : x.tarih > y.tarih ? 1 : (x._olusturma || 0) - (y._olusturma || 0)))
      .map((k) => {
        const p = paylar(k), m3 = sayi(k.m3), gun = gunSayisi(k);
        return { k, ay: k.tarih.slice(0, 7), m3, ...p, gun, gunluk: gun > 0 ? m3 / gun : 0, fiyat: bol(p.usd, m3) };
      });
  }

  const bosAy = (ay) => ({ ay, m3: 0, usd: 0, su: 0, atik: 0, gun: 0, n: 0 });
  function ekle(x, s) { x.m3 += s.m3; x.usd += s.usd; x.su += s.su; x.atik += s.atik; x.gun += s.gun; x.n++; return x; }
  /* Ay ay döküm (yalnız kaydı olan aylar), eskiden yeniye. */
  function aylar(d, liste = satirlar(d)) {
    const m = new Map();
    for (const s of liste) { if (!m.has(s.ay)) m.set(s.ay, bosAy(s.ay)); ekle(m.get(s.ay), s); }
    return [...m.values()].sort((x, y) => (x.ay < y.ay ? -1 : 1));
  }
  const sonAy = (d, l = aylar(d)) => (l.length ? l[l.length - 1].ay : '');
  function pencere(l, bitis, n) {
    const sonuc = [];
    for (let i = n - 1; i >= 0; i--) { const ay = ayKaydir(bitis, -i); sonuc.push(l.find((x) => x.ay === ay) || bosAy(ay)); }
    return sonuc;
  }
  const topla = (liste) => liste.reduce((t, x) => { t.m3 += x.m3; t.usd += x.usd; t.su += x.su; t.atik += x.atik; t.gun += x.gun; t.n += x.n; return t; }, bosAy(''));

  /* Genel Bakış: son kayıtlı ayda biten 12 ay ve ondan önceki 12 ay. */
  function son12(d) {
    const l = aylar(d);
    const bitis = sonAy(d, l);
    if (!bitis) return null;
    const simdi = pencere(l, bitis, 12), once = pencere(l, ayKaydir(bitis, -12), 12);
    const t = topla(simdi), o = topla(once);
    const son = l[l.length - 1];
    return { bitis, baslangic: simdi[0].ay, aylar: simdi, oncekiAylar: once, toplam: t, onceki: o, son,
      degisim: o.usd > 0 ? t.usd / o.usd - 1 : null, fiyat: bol(t.usd, t.m3), gunluk: bol(t.m3, t.gun) };
  }
  function yillar(d) {
    const l = aylar(d);
    const m = new Map();
    for (const x of l) { const y = x.ay.slice(0, 4); if (!m.has(y)) m.set(y, []); m.get(y).push(x); }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([yil, liste]) => { const t = topla(liste); return { yil, ...t, fiyat: bol(t.usd, t.m3) }; });
  }
  /* Rapor: seçili yılın 12 ayı, geçen yılın aynı dönemi, en çok su kullanılan ay, atık su birim fiyatının seyri. */
  function yilOzeti(d, yil) {
    const l = aylar(d);
    const ayKayit = (ay) => l.find((x) => x.ay === ay) || bosAy(ay);
    const ayAdlari = (y) => AY_KISA.map((_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
    const buYil = ayAdlari(yil).map(ayKayit);
    const son = buYil.reduce((s, x, i) => (x.n ? i : s), -1);
    if (son < 0) return null;
    const oncekiAylar = ayAdlari(String(+yil - 1)).slice(0, son + 1).map(ayKayit);
    const t = topla(buYil), o = topla(oncekiAylar);
    const atik = satirlar(d).filter((s) => s.ay.startsWith(yil + '-') && sayi(s.k.fatura?.atikBirim) > 0).map((s) => sayi(s.k.fatura.atikBirim));
    return {
      yil, aylar: buYil, toplam: t, sonAy: son, onceki: o,
      degisim: o.usd > 0 ? t.usd / o.usd - 1 : null, m3Degisim: o.m3 > 0 ? t.m3 / o.m3 - 1 : null,
      enCok: buYil.reduce((m, x) => (x.m3 > m.m3 ? x : m), buYil[0]),
      enAz: buYil.filter((x) => x.n).reduce((m, x) => (x.m3 < m.m3 ? x : m)),
      fiyat: bol(t.usd, t.m3), atikPay: bol(t.atik, t.usd),
      atikBirim: atik.length ? { en: Math.min(...atik), enYuksek: Math.max(...atik), son: atik[atik.length - 1] } : null,
    };
  }
  /* Yıl yarışı: her yılın Ocak'tan itibaren birikmiş m³'ü ya da USD'si; yılın son kayıtlı ayında biter. */
  function yaris(d, alan = 'usd') {
    return yillar(d).map(({ yil }) => {
      const o = yilOzeti(d, yil);
      let birikim = 0;
      return { yil, noktalar: o.aylar.slice(0, o.sonAy + 1).map((x) => (birikim += x[alan])) };
    });
  }

  /* Elle girişte uyarılar (engellemez): aynı aya ikinci kayıt, alışılmadık tüketim. taslak: { id?, tarih, m3, tutar } */
  function uyarilar(d, taslak) {
    const u = [];
    if (!taslak.tarih) return u;
    const diger = satirlar(d).filter((s) => s.k.id !== taslak.id);
    const ayni = diger.find((s) => s.ay === taslak.tarih.slice(0, 7));
    if (ayni) u.push(M3('{0} için zaten bir kayıt var ({1}).', 'There is already a record for {0} ({1}).', 'За {0} уже есть запись ({1}).', ayAdi(ayni.ay), ayni.k.no || T3('numarasız')));
    const ort = bol(diger.reduce((t, s) => t + s.m3, 0), diger.length);
    if (ort && sayi(taslak.m3) > ort * 3) u.push(M3('Tüketim alışılmadık yüksek: {0} m³ (ortalama {1} m³). Sayacı ve kaçak olasılığını kontrol edin.', 'Unusually high consumption: {0} m³ (average {1} m³). Check the meter and possible leaks.', 'Необычно высокое потребление: {0} м³ (в среднем {1} м³). Проверьте счётчик и возможную утечку.',
      sayi(taslak.m3).toLocaleString(yerel()), ort.toLocaleString(yerel(), { maximumFractionDigits: 1 })));
    return u;
  }

  /* Faturadan okunan değerlerin denetimi (engellemez; onay ekranında gösterilir). o: desbasOku çıktısı (tur 'su'). */
  function faturaDenetimi(d, o) {
    const u = [];
    const sayac = o.sayaclar || [];
    const top = (k) => yuvarla(sayac.reduce((t, x) => t + (Number(x[k]) || 0), 0));
    if (top('suM3') !== o.m3) u.push(M3('Sayaçların su toplamı ({0} m³) faturadaki toplamla ({1} m³) tutmuyor.', 'The meters’ water total ({0} m³) does not match the bill total ({1} m³).', 'Сумма по счётчикам ({0} м³) не совпадает с итогом счёта ({1} м³).', top('suM3'), o.m3));
    if (top('atikM3') !== o.atikM3) u.push(M3('Sayaçların atık su toplamı ({0} m³) faturadaki toplamla ({1} m³) tutmuyor.', 'The meters’ waste water total ({0} m³) does not match the bill total ({1} m³).', 'Сумма стоков по счётчикам ({0} м³) не совпадает с итогом счёта ({1} м³).', top('atikM3'), o.atikM3));
    if (Math.abs(yuvarla(o.suUsd + o.atikUsd) - o.usd) > 0.011) u.push(M3('Su ve atık su tutarlarının toplamı ({0}) faturadaki toplamla ({1}) tutmuyor.', 'Water plus waste water ({0}) does not match the bill total ({1}).', 'Вода и стоки вместе ({0}) не совпадают с итогом счёта ({1}).', dolar(o.suUsd + o.atikUsd, 2), dolar(o.usd, 2)));
    /* Birim fiyat faturada 2 haneye yuvarlanır: m³ başına yarım sent pay bırakılır. */
    const pay = (m3) => m3 * 0.005 + 0.011;
    if (o.suBirim > 0 && Math.abs(o.m3 * o.suBirim - o.suUsd) > pay(o.m3)) u.push(M3('Su tutarı tüketim × birim fiyatla tutmuyor ({0} m³ × {1} ≠ {2}).', 'The water amount does not match consumption × unit price ({0} m³ × {1} ≠ {2}).', 'Сумма за воду не равна потреблению × цене ({0} м³ × {1} ≠ {2}).', o.m3, dolar(o.suBirim, 2), dolar(o.suUsd, 2)));
    if (o.atikBirim > 0 && Math.abs(o.atikM3 * o.atikBirim - o.atikUsd) > pay(o.atikM3)) u.push(M3('Atık su tutarı tüketim × birim fiyatla tutmuyor ({0} m³ × {1} ≠ {2}).', 'The waste water amount does not match consumption × unit price ({0} m³ × {1} ≠ {2}).', 'Сумма за стоки не равна объёму × цене ({0} м³ × {1} ≠ {2}).', o.atikM3, dolar(o.atikBirim, 2), dolar(o.atikUsd, 2)));
    sayac.forEach((x, i) => {
      if (x.suSon - x.suIlk !== x.suM3) u.push(M3('{0}. sayaç: son okuma − ilk okuma ({1}) tüketimle ({2} m³) tutmuyor.', 'Meter {0}: last − first reading ({1}) does not match consumption ({2} m³).', 'Счётчик {0}: последнее − первое показание ({1}) не равно потреблению ({2} м³).', i + 1, x.suSon - x.suIlk, x.suM3));
      if (x.suIlk < 0) u.push(M3('{0}. sayacın ilk okuması eksi ({1}): sayaç değişmiş ya da sıfırlanmış olabilir.', 'Meter {0} first reading is negative ({1}): the meter may have been replaced or reset.', 'Первое показание счётчика {0} отрицательное ({1}): возможно, счётчик заменили или обнулили.', i + 1, x.suIlk));
    });
    /* Önceki dönemin son okuması bu dönemin ilk okumasıdır. */
    const onceki = satirlar(d).filter((s) => s.ay === ayKaydir(o.donem, -1) && s.k.fatura?.sayaclar).pop();
    if (onceki) sayac.forEach((x, i) => {
      const e = onceki.k.fatura.sayaclar[i];
      if (e && (x.suIlk || x.suSon || e.suSon) && e.suSon !== x.suIlk) u.push(M3('{0}. sayacın ilk okuması ({1}) önceki ayın son okumasıyla ({2}) tutmuyor.', 'Meter {0} first reading ({1}) does not match last month’s final reading ({2}).', 'Первое показание счётчика {0} ({1}) не совпадает с последним показанием прошлого месяца ({2}).', i + 1, x.suIlk, e.suSon));
    });
    const a = ayar(d);
    if (a.tesisat && o.tesisat && a.tesisat !== o.tesisat) u.push(M3('Tesisat numarası ({0}) Ayarlar’daki numarayla ({1}) aynı değil.', 'The installation number ({0}) differs from the one in Settings ({1}).', 'Номер установки ({0}) не совпадает с номером в настройках ({1}).', o.tesisat, a.tesisat));
    return u;
  }

  /* ---------------- Sayaçlar: ana sayaç ve teras (DESBAŞ panel yıkama) ---------------- */
  const SAYACLAR = ['ana', 'teras'];
  const sayacAdi = (s) => (s === 'teras' ? T3('Teras · DESBAŞ panel yıkama', 'Terrace · DESBAŞ panel washing', 'Терраса · мойка панелей DESBAŞ') : T3('Ana sayaç', 'Main meter', 'Основной счётчик'));
  const ayinSonu = (ay) => `${ay}-${String(new Date(Date.UTC(+ay.slice(0, 4), +ay.slice(5, 7), 0)).getUTCDate()).padStart(2, '0')}`;
  /* Bir sayacın okumaları, tarih sırasıyla (aynı gün birden çoksa son girilen geçer). */
  function okumalar(d, sayac) {
    const m = new Map();
    d.kayitlar('okuma').filter((o) => o.sayac === sayac && o.tarih && o.deger !== '' && o.deger != null)
      .sort((a, b) => (a._olusturma || 0) - (b._olusturma || 0)).forEach((o) => m.set(o.tarih, o));
    return [...m.values()].sort((a, b) => (a.tarih < b.tarih ? -1 : 1)).map((o) => ({ k: o, tarih: o.tarih, deger: sayi(o.deger) }));
  }
  /* Sayacın bir gündeki değeri: o günün okuması, yoksa öncesi ve sonrasındaki iki okumadan gün oranıyla ara değer. Aralık dışı: null. */
  function degerBul(liste, tarih) {
    const tam = liste.find((x) => x.tarih === tarih);
    if (tam) return { deger: tam.deger, tahmini: false };
    let once = null, sonra = null;
    for (const x of liste) { if (x.tarih < tarih) once = x; else if (!sonra) sonra = x; }
    if (!once || !sonra) return null;
    const oran = gunFarki(once.tarih, tarih) / gunFarki(once.tarih, sonra.tarih);
    return { deger: yuvarla(once.deger + (sonra.deger - once.deger) * oran, 2), tahmini: true };
  }
  /* Kaydın okuma aralığı: faturadan, elle girilen kayıtta ayın başı ve sonu. */
  function donem(k) {
    const f = k.fatura;
    if (f && f.ilkOkuma && f.sonOkuma) return { ilk: f.ilkOkuma, son: f.sonOkuma };
    const ay = k.tarih.slice(0, 7);
    return { ilk: `${ay}-01`, son: ayinSonu(ay) };
  }
  /* Faturanın sayaç okumalarıyla mutabakatı. Teras sayacı ana sayacın arkasında olduğundan bize düşen = ana − teras.
     durum: 'dogru' (teras suyu bize yansıtılmamış) · 'yansitilmis' (fatura ana sayaçla tutuyor; teras suyu bize yazılmış)
            · 'tutarsiz' (ikisiyle de tutmuyor) · 'eksik' (okuma yok). fazla: faturadaki fazladan m³ (> 0 ise itiraz edilebilir). */
  function mutabakat(d, k) {
    const p = donem(k);
    const bul = (s) => { const l = okumalar(d, s); return { ilk: degerBul(l, p.ilk), son: degerBul(l, p.son) }; };
    const ana = bul('ana'), teras = bul('teras');
    const eksik = SAYACLAR.filter((s) => { const x = s === 'ana' ? ana : teras; return !x.ilk || !x.son; });
    const fatura = sayi(k.m3);
    const temel = { donem: p, fatura, ana, teras, eksik };
    if (eksik.length) return { ...temel, durum: 'eksik' };
    const anaM3 = yuvarla(ana.son.deger - ana.ilk.deger, 2), terasM3 = yuvarla(teras.son.deger - teras.ilk.deger, 2);
    const beklenen = yuvarla(anaM3 - terasM3, 2);
    const tahmini = [ana.ilk, ana.son, teras.ilk, teras.son].some((x) => x.tahmini);
    /* Sayaçlar tam m³ okunur; ara değer ve yuvarlama için 1 m³ + %2 pay. */
    const pay = 1 + Math.abs(anaM3) * 0.02;
    const durum = Math.abs(fatura - beklenen) <= pay ? 'dogru' : terasM3 > pay && Math.abs(fatura - anaM3) <= pay ? 'yansitilmis' : 'tutarsiz';
    const fazla = durum === 'dogru' ? 0 : yuvarla(fatura - beklenen, 2);
    const f = k.fatura;
    const birim = f && (sayi(f.suBirim) + sayi(f.atikBirim)) > 0 ? sayi(f.suBirim) + sayi(f.atikBirim) : bol(sayi(k.tutar), fatura) || 0;
    return { ...temel, durum, anaM3, terasM3, beklenen, fazla, fazlaUsd: fazla > 0 ? yuvarla(fazla * birim, 2) : 0, birim, tahmini, pay };
  }
  const mutabakatlar = (d, liste = satirlar(d)) => liste.map((s) => ({ s, m: mutabakat(d, s.k) }));
  const itirazEdilir = (m) => m.durum !== 'eksik' && m.durum !== 'dogru' && m.fazla > 0;
  /* Yıllık teras özeti: teras sayacından geçen su, bize yansıtılan fazla m³ ve USD. */
  function terasOzeti(d, yil) {
    const l = mutabakatlar(d, satirlar(d).filter((s) => s.ay.startsWith(yil + '-'))).filter((x) => x.m.durum !== 'eksik');
    const fazla = l.filter((x) => itirazEdilir(x.m));
    return { kontrol: l.length, teras: yuvarla(l.reduce((t, x) => t + x.m.terasM3, 0), 2), yansitilan: fazla.length,
      fazlaM3: yuvarla(fazla.reduce((t, x) => t + x.m.fazla, 0), 2), fazlaUsd: yuvarla(fazla.reduce((t, x) => t + x.m.fazlaUsd, 0), 2) };
  }
  /* Bir sayacın aylık tüketimi, faturadaki gibi önceki ayın son gününden bu ayın son gününe (yoksa ayın 1'inden). */
  function sayacAylik(d, sayac, ay) {
    const l = okumalar(d, sayac);
    const a = degerBul(l, ayinSonu(ayKaydir(ay, -1))) || degerBul(l, `${ay}-01`), b = degerBul(l, ayinSonu(ay));
    return a && b ? yuvarla(b.deger - a.deger, 2) : null;
  }
  /* Ay başı ve ay sonu okuması beklenen pencereler (ay sonu: son 3 gün ve sonraki ayın 1'i; ay başı: önceki ayın son günü ve ilk 3 gün). */
  function okumaVar(l, bas, son) { return l.some((x) => x.tarih >= bas && x.tarih <= son); }
  /* Girilmemiş okumalar: yalnız okuma girilmeye başlanmış sayaçlar için, bugüne kadar beklenen son iki pencere. */
  function eksikOkumalar(d, gun = bugun()) {
    const u = [];
    const ay = gun.slice(0, 7), onceki = ayKaydir(ay, -1);
    for (const s of SAYACLAR) {
      const l = okumalar(d, s);
      if (!l.length) continue;
      const basla = l[0].tarih;
      const sonPencere = [ayinSonu(onceki).slice(0, 8) + String(+ayinSonu(onceki).slice(8) - 2).padStart(2, '0'), `${ay}-01`];
      const basPencere = [ayinSonu(onceki), `${ay}-03`];
      if (basla <= sonPencere[0] && gun > sonPencere[1] && !okumaVar(l, ...sonPencere)) u.push({ sayac: s, ne: 'son', ay: onceki });
      if (basla <= basPencere[0] && gun > basPencere[1] && !okumaVar(l, ...basPencere)) u.push({ sayac: s, ne: 'bas', ay });
    }
    return u;
  }
  /* DESBAŞ'a itiraz metni (Türkçe: alıcı Türkçe okur). liste: mutabakat sonuçları ({ s, m }), imza: girenin adı. */
  function itirazMetni(d, liste, imza = '') {
    const a = ayar(d);
    const tr = (n, b = 2) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: b });
    const usdTr = (n) => `${(Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
    const gunTr = (t) => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
    const ayTr = (ay) => `${AY_ADLARI[+ay.slice(5, 7) - 1]} ${ay.slice(0, 4)}`;
    const toplamM3 = liste.reduce((t, x) => t + x.m.fazla, 0), toplamUsd = liste.reduce((t, x) => t + x.m.fazlaUsd, 0);
    const tesisat = a.tesisat ? `${a.tesisat} numaralı tesisatımıza` : 'Tesisatımıza';
    const satir = (ad, x) => `- ${ad}: ${tr(x.ilk.deger)} m³ (${gunTr(x.ilkT)}) → ${tr(x.son.deger)} m³ (${gunTr(x.sonT)})`;
    const bolumler = liste.map(({ s, m }) => [
      `${ayTr(s.ay)} dönemi (${gunTr(m.donem.ilk)} – ${gunTr(m.donem.son)}${s.k.no ? `, kayıt ${s.k.no}` : ''}):`,
      satir('Ana sayacımız', { ...m.ana, ilkT: m.donem.ilk, sonT: m.donem.son }) + ` = ${tr(m.anaM3)} m³`,
      satir('Teras sayacı (DESBAŞ panel yıkama)', { ...m.teras, ilkT: m.donem.ilk, sonT: m.donem.son }) + ` = ${tr(m.terasM3)} m³`,
      `- Bize ait tüketim: ${tr(m.anaM3)} − ${tr(m.terasM3)} = ${tr(m.beklenen)} m³; faturada ${tr(m.fatura)} m³.`,
      `- Fazla faturalanan: ${tr(m.fazla)} m³ ≈ ${usdTr(m.fazlaUsd)} (su ve atık su birim fiyatlarıyla).`,
    ].join('\n'));
    const tahmini = liste.some((x) => x.m.tahmini);
    return [
      `Konu: Kullanma suyu - atık su faturası, teras sayacı tüketiminin düşülmesi${liste.length === 1 ? ` (${ayTr(liste[0].s.ay)})` : ''}`,
      '',
      'Sayın DESBAŞ yetkilisi,',
      '',
      `${tesisat} ait kullanma suyu - atık su faturalarında, terasımızda bulunan ve DESBAŞ’ın çatıdaki güneş panellerinin yıkanmasında kullandığı sayaçtan geçen su da bize faturalandırılmıştır. Teras sayacı ana sayacımızın arkasına sıralı bağlıdır; bu nedenle bize ait tüketim, ana sayaç tüketiminden teras sayacı tüketimi düşülerek bulunur.`,
      '',
      ...bolumler.flatMap((b) => [b, '']),
      liste.length > 1 ? `Toplam fazla faturalanan: ${tr(toplamM3)} m³ ≈ ${usdTr(toplamUsd)}.\n` : '',
      tahmini ? 'Okuma günümüz faturanın okuma gününe denk gelmediğinde değer, öncesi ve sonrasındaki iki okumamızdan gün oranıyla hesaplanmıştır.\n' : '',
      `Belirtilen tutarın faturamızdan düşülmesini ve düzeltilmiş faturanın tarafımıza iletilmesini rica ederiz. Sayaç fotoğrafları ektedir.`,
      '',
      'Saygılarımızla,',
      imza || '',
      'SKYHEM',
    ].filter((x, i, l) => !(x === '' && l[i - 1] === '')).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* Son kayıttan sonra kaydı girilmemiş, bitmiş ay sayısı (içinde bulunulan ay sayılmaz). */
  function eksikAy(d, l = aylar(d)) {
    const son = sonAy(d, l);
    return son ? Math.max(0, ayNo(bugun().slice(0, 7)) - ayNo(son) - 1) : 0;
  }

  const dolar = (n, basamak = 0) => `$${(Number(n) || 0).toLocaleString(yerel(), { minimumFractionDigits: basamak, maximumFractionDigits: basamak })}`;
  /* Karşılama ekranı kartı için kısa özet. */
  function ozet(d) {
    const s = son12(d);
    if (!s) return [T3('Henüz kayıt yok'), T3('Kullanma suyu faturalarını girin', 'Enter the utility water bills', 'Внесите счета за техническую воду')];
    const eksik = eksikAy(d);
    return [M3('Son 12 ay {0} · {1} m³', 'Last 12 months {0} · {1} m³', 'За 12 месяцев {0} · {1} м³', dolar(s.toplam.usd), Math.round(s.toplam.m3).toLocaleString(yerel())),
      [M3('Son kayıt {0}', 'Last record {0}', 'Последняя запись {0}', ayAdi(s.bitis)), eksik && M3('{0} ay girilmedi', '{0} months not entered', 'Не внесено месяцев: {0}', eksik)].filter(Boolean).join(' · ')];
  }
  /* Karşılama ekranındaki "dikkat bekleyenler" şeridi; kural kenar menüsündeki Kayıtlar sayacıyla aynıdır. */
  function dikkat(d) {
    const eksik = eksikAy(d);
    const u = eksik ? [{ metin: M3('{0} ayın su faturası girilmedi', 'Water bills missing for {0} months', 'Не внесены счета за воду · месяцев: {0}', eksik), sekme: 'kayitlar' }] : [];
    const s = son12(d);
    const fazla = s ? mutabakatlar(d, satirlar(d).filter((x) => x.ay >= s.baslangic)).filter((x) => itirazEdilir(x.m)) : [];
    if (fazla.length) u.push({ metin: M3('{0} faturada teras suyu bize yansıtılmış', 'Terrace water billed to us on {0} bills', 'Вода террасы выставлена нам · счетов: {0}', fazla.length), sekme: 'sayaclar' });
    const okuma = eksikOkumalar(d).length;
    if (okuma) u.push({ metin: M3('{0} sayaç okuması girilmedi', '{0} meter readings missing', 'Не внесены показания счётчиков: {0}', okuma), sekme: 'sayaclar' });
    return u;
  }

  NT.kullanmasu = { VARSAYILAN, AY_ADLARI, AY_KISA, ayAdi, ayKisa, ayKaydir, ayar, paylar, satirlar, aylar, sonAy, pencere, topla, son12, yillar, yilOzeti, yaris, uyarilar, faturaDenetimi, eksikAy, dolar, ozet, dikkat,
    SAYACLAR, sayacAdi, ayinSonu, okumalar, degerBul, donem, mutabakat, mutabakatlar, itirazEdilir, terasOzeti, sayacAylik, eksikOkumalar, itirazMetni };
})(typeof window !== 'undefined' ? window : globalThis);
