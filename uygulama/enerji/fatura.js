/*
 * Enerji — fatura okuyucu. DESBAŞ doğalgaz bilgilendirme belgesi (metin katmanlı PDF) okunur; yazı tanıma ve yapay zekâ yoktur, veri dışarı çıkmaz.
 *  - ogeleriOku(dosya): pdf.js ile ilk sayfanın metin öğeleri [x, y, metin] (pdf.js ilk kullanımda internetten indirilir; Üretim'deki adres).
 *  - desbasOku(ogeler): etiket → aynı satırdaki değer. Tanınmayan belge null döner.
 *  - Kullanma suyu belgesi de tanınır (tur: 'su'; suKayitAlanlari → Kullanma Suyu kaydı).
 *  - kayitAlanlari(okunan): Enerji kaydının alanları. Miktar sayaç farkı (Nm³), tutar ödenecek USD; faturadaki diğer değerler `fatura` alanında.
 * Tarayıcıda ve Node testlerinde ortak (araclar/test/enerji-fatura.spec.js).
 */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_ISCI = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const AYLAR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

  function betik(src, hazir) {
    if (hazir()) return Promise.resolve();
    return new Promise((ok, hata) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => hata(new Error(NT.dil.t('Gerekli araç indirilemedi (internet bağlantısını kontrol edin).', 'Could not download a required tool (check the internet connection).')));
      document.head.appendChild(s);
    });
  }
  async function ogeleriOku(dosya, { tumSayfalar = false } = {}) {
    await betik(PDFJS, () => kok.pdfjsLib);
    kok.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_ISCI;
    const belge = await kok.pdfjsLib.getDocument({ data: await dosya.arrayBuffer(), isEvalSupported:false }).promise;
    try {
      const ogeler = [];
      for (let sayfa = 1; sayfa <= (tumSayfalar ? belge.numPages : 1); sayfa++) {
        const metin = await (await belge.getPage(sayfa)).getTextContent();
        ogeler.push(...metin.items.filter((i) => i.str?.trim()).map((i) => [i.transform[4], i.transform[5] - (sayfa-1)*10000, i.str]));
      }
      return ogeler;
    } finally { await belge.destroy(); }
  }

  const temiz = (s) => String(s).replace(/\s+/g, ' ').trim();
  const SAYI = /^-?[\d.]+(,\d+)?(\s*(TL|USD|KWh|KCal|BAR))?$/i;
  const sayi = (s) => Number(temiz(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  const TARIH = /^(\d{2})\.(\d{2})\.(\d{4})$/;
  const tarih = (s) => { const m = TARIH.exec(temiz(s)); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

  /* DESBAŞ bilgilendirme belgesi: doğalgaz ("DOĞALGAZ TÜKETİM BİLGİLERİ") ya da elektrik ("ELEKTRİK TÜKETİMİ"). Başlık (dönem, okuma ve son ödeme tarihleri) ikisinde aynı yerdedir. */
  function desbasOku(ham) {
    const ogeler = (ham || []).map(([x, y, s]) => ({ x, y, s: temiz(s) }));
    const bul = (etiket) => ogeler.find((o) => o.s === etiket);
    const gaz = !!(bul('DOĞALGAZ TÜKETİM BİLGİLERİ') && bul('ÖDENECEK TUTAR (USD)'));
    const elektrik = !gaz && !!(bul('ELEKTRİK TÜKETİMİ') && bul('TOPLAM ($)'));
    const su = !gaz && !elektrik && !!(bul('KULLANMA SUYU - ATIK SU TÜKETİMİ') && bul('TOPLAM USD'));
    if (!gaz && !elektrik && !su) return null;
    /* Etiketin satırında (|Δy| ≤ 4), sağında kalan ve koşula uyan öğeler, soldan sağa. */
    const satir = (etiket, kosul) => {
      const e = bul(etiket);
      if (!e) return [];
      return ogeler.filter((o) => o !== e && Math.abs(o.y - e.y) <= 4 && o.x > e.x && kosul(o.s)).sort((a, b) => a.x - b.x);
    };
    const sayilar = (etiket) => satir(etiket, (s) => SAYI.test(s)).map((o) => sayi(o.s));
    const deger = (etiket) => sayilar(etiket)[0] || 0;
    const gun = (etiket) => { const [o] = satir(etiket, (s) => TARIH.test(s)); return o ? tarih(o.s) : ''; };
    const yazi = (etiket) => { const [o] = satir(etiket, (s) => s !== ':'); return o ? o.s : ''; };
    const toplam = (etiket) => sayilar(etiket).reduce((t, n) => t + n, 0);
    const [donemYazi] = satir('Fatura dönemi', (s) => /^\S+ \d{4}$/.test(s));
    const donemParca = donemYazi ? donemYazi.s.toLocaleUpperCase('tr-TR').split(' ') : [];
    const ay = AYLAR.indexOf(donemParca[0]);
    if (ay < 0) return null;
    const bas = { donem: `${donemParca[1]}-${String(ay + 1).padStart(2, '0')}`, ilkOkuma: gun('Önceki'), sonOkuma: gun('Son'), sonOdeme: gun('Son ödeme tarihi') };
    if (su) return { tur: 'su', ...bas, ...suOku(ogeler, satir) };
    if (elektrik) {
      const [kwh = 0, birimUsd = 0, aktifUsd = 0] = sayilar('Aktif Tüketim (kWh) :');
      const reaktif = satir('Reaktif Tüketim (kVARh):', (s) => SAYI.test(s));
      return {
        tur: 'elektrik', ...bas, kwh, usd: deger('TOPLAM ($)'), kur: deger('Son Okuma Tarihi'), birimUsd, aktifUsd,
        reaktifKvarh: reaktif[0] ? sayi(reaktif[0].s) : 0, reaktifUsd: reaktif.length > 1 ? sayi(reaktif[reaktif.length - 1].s) : 0,
        yekdem: deger('Yekdem Fiyat Farkı -$ (²)'), tesisat: yazi('Tesisat no'), sayac: yazi('Sayaç no'),
      };
    }
    const [tesisat] = satir('Tesisat No', (s) => /^[\d_]+$/.test(s));
    const kwhOge = ogeler.find((o) => /DOĞALGAZ TÜKETİMİ \(KWh\)$/.test(o.s));
    return {
      tur: 'dogalgaz', ...bas,
      nm3: toplam('TÜKETİM (Nm³)'),
      sm3: toplam('DÜZELTİLMİŞ TÜKETİM (Sm³)'),
      kwh: kwhOge ? deger(kwhOge.s) : 0,
      tl: deger('ÖDENECEK TUTAR (TL)'),
      kur: deger('DOLAR KURU'),
      usd: deger('ÖDENECEK TUTAR (USD)'),
      tlSm3: deger('ÜYE D.G. TL/ Sm³'),
      tesisat: tesisat ? tesisat.s : '',
      devir: deger('ÖNCEKİ AYDAN DEVİR'),
    };
  }

  /* Kullanma suyu - atık su belgesi (Kullanma Suyu modülü): 4 sayaç yuvası, her birinde su ve atık su sütunu; tutarlar "$ 75,40", m³ "26 m³". */
  const DOLAR = /^-?\$\s*-?[\d.]+(,\d+)?$/;
  const TAM = /^-?\d+$/;
  const dolarOku = (s) => Number(temiz(s).replace(/[^\d,-]/g, '').replace(',', '.'));
  function suOku(ogeler, satir) {
    const ilk = (etiket, kosul, oku) => { const [o] = satir(etiket, kosul); return o ? oku(o.s) : 0; };
    const sira = (etiket, kosul, oku) => satir(etiket, kosul).slice(0, 8).map((o) => oku(o.s));
    const ilkler = sira('İLK OKUMA', (s) => TAM.test(s), Number);
    const sonlar = sira('SON OKUMA', (s) => TAM.test(s), Number);
    const m3ler = sira('Tüketim (m³)', (s) => TAM.test(s), Number);
    const usdler = sira('Tutar USD', (s) => DOLAR.test(s), dolarOku);
    const sayaclar = [0, 1, 2, 3].map((i) => ({
      suIlk: ilkler[2 * i] ?? 0, suSon: sonlar[2 * i] ?? 0, suM3: m3ler[2 * i] ?? 0, suUsd: usdler[2 * i] ?? 0,
      atikIlk: ilkler[2 * i + 1] ?? 0, atikSon: sonlar[2 * i + 1] ?? 0, atikM3: m3ler[2 * i + 1] ?? 0, atikUsd: usdler[2 * i + 1] ?? 0,
    }));
    const m3Oku = (etiket) => ilk(etiket, (s) => /^-?\d+(,\d+)?\s*m³$/.test(s), (s) => Number(s.replace(/\s*m³$/, '').replace(',', '.')));
    const t = (k) => Math.round(sayaclar.reduce((a, x) => a + x[k], 0) * 100) / 100;
    return {
      usd: ilk('TOPLAM USD', (s) => DOLAR.test(s), dolarOku),
      m3: m3Oku('TOPLAM TEMİZ SU (m³)'), atikM3: m3Oku('TOPLAM ATIK SU (m³)'),
      suUsd: t('suUsd'), atikUsd: t('atikUsd'),
      suBirim: ilk('SU BİRİM FİYATI :', (s) => DOLAR.test(s), dolarOku),
      atikBirim: ilk('ATIK SU BİRİM FİYATI', (s) => DOLAR.test(s), dolarOku),
      tesisat: ilk('Tesisat no', (s) => s !== ':', (s) => s),
      sayaclar,
    };
  }
  /* Kullanma Suyu kaydının alanları (dönemin son okuma günü; faturanın geri kalanı `fatura`'da). */
  function suKayitAlanlari(o) {
    const { tur, usd, m3, ...fatura } = o;
    return {
      tarih: o.sonOkuma && o.sonOkuma.slice(0, 7) === o.donem ? o.sonOkuma : ayinSonGunu(o.donem),
      m3, tutar: usd, notlar: '', fatura,
    };
  }

  const ayinSonGunu = (donem) => { const [y, a] = donem.split('-').map(Number); return `${donem}-${String(new Date(Date.UTC(y, a, 0)).getUTCDate()).padStart(2, '0')}`; };
  function kayitAlanlari(o) {
    const { tur, usd, ...fatura } = o;
    const gaz = tur === 'dogalgaz';
    return {
      tarih: o.sonOkuma && o.sonOkuma.slice(0, 7) === o.donem ? o.sonOkuma : ayinSonGunu(o.donem),
      tip: tur, miktar: gaz ? o.nm3 : o.kwh, birim: gaz ? 'm3' : 'kWh', tutar: usd,
      notlar: o.devir ? `Önceki aydan devir ₺${o.devir.toLocaleString('tr-TR')}` : '',
      fatura,
    };
  }

  NT.enerjiFatura = { ogeleriOku, desbasOku, kayitAlanlari, suKayitAlanlari };
})(typeof window !== 'undefined' ? window : globalThis);
