/* Tedarik sunumu: alım miktarları fişten, maliyetler onaylanan fatura kalemlerinden. */
(function (root) {
  'use strict';
  const NT = root.NT ||= {};
  const ay = (t) => t.slice(0, 7);
  const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[·()]/g, ' ').trim().replace(/\s+/g, ' ');
  const tl = (k) => k == null ? '—' : (k / 100).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: k % 100 ? 2 : 0, minimumFractionDigits: k % 100 ? 2 : 0 });
  const ayYaz = (a, yil = false) => new Date(a + '-15T12:00:00').toLocaleDateString('tr-TR', yil ? { month: 'long', year: 'numeric' } : { month: 'long' });
  const toplam = (l, f = (x) => x.adet) => l.reduce((n, x) => n + f(x), 0);
  const miktar = (adet, birim) => paraKesir(adet) + ' ' + birim;
  const paraKesir = (n) => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
  const miktarEsit = (a, b) => Math.abs(a - b) < 1e-8;
  function grupla(liste, anahtar) {
    const sonuc = new Map();
    for (const x of liste) {
      const k = anahtar(x);
      if (!sonuc.has(k)) sonuc.set(k, []);
      sonuc.get(k).push(x);
    }
    return sonuc;
  }
  const malzemeAnahtari = (x) => [x.urun || norm(x.ad), norm(x.birim || 'adet')].join('|');
  const faturaAnahtari = (x) => [x.ay, norm(x.tedarikci), malzemeAnahtari(x)].join('|');
  const talepAnahtari = (x) => x.talep + ':' + x.talepSatir;
  function tedarikVerisi(d) {
    const listeler = d.kayitlar('liste');
    const fisler = d.kayitlar('fis');
    const faturalar = d.kayitlar('fatura');
    const fisSatirlari = fisler.flatMap((f) => f.kalemler.map((x) => ({
      ...x, fis: f.id, fisNo: f.no, liste: f.liste, tarih: f.tarih, ay: ay(f.tarih),
      tedarikci: f.tedarikci, alan: f.alan,
    })));
    const faturaSatirlari = faturalar.flatMap((f) => f.kalemler.map((x, i) => ({
      ...x, belgeSatir: f.id + ':' + i, fatura: f.id, faturaNo: f.no, ay: f.ay, tedarikci: f.tedarikci,
    })));
    const fisGruplari = grupla(fisSatirlari, faturaAnahtari);
    const faturaGruplari = grupla(faturaSatirlari, faturaAnahtari);
    const bulunan = new Map();
    for (const id of new Set([...fisGruplari.keys(), ...faturaGruplari.keys()])) {
      const gercek = fisGruplari.get(id) || [], belge = faturaGruplari.get(id) || [];
      const ornek = gercek[0] || belge[0];
      const alinan = toplam(gercek), faturalanan = toplam(belge);
      const tutar = toplam(belge, (x) => x.tutar);
      const imza = JSON.stringify([
        gercek.map((x) => [x.fis, x.id, x.adet]).sort(),
        belge.map((x) => [x.belgeSatir, x.adet, x.tutar]).sort(),
      ]);
      const uyumlu = alinan > 0 && miktarEsit(alinan, faturalanan);
      const onay = uyumlu && d.kayit('mutabakat', id)?.imza === imza;
      const durum = !belge.length ? 'Fatura bekliyor' : !gercek.length ? 'Fiş bulunamadı'
        : !uyumlu ? 'Adet farkı' : onay ? 'Eşleşti' : 'Onay bekliyor';
      bulunan.set(id, { ...ornek, id, gercek, belge, alinan, faturalanan, tutar, imza, onay, uyumlu, durum });
    }
    const giderler = fisSatirlari.map((x) => {
      const e = bulunan.get(faturaAnahtari(x));
      // Faturada yalnız toplam koli/ürün satırı varsa ilgili fiş payı gerçekleşen adetle dağıtılır.
      return { ...x, tutar: e.onay ? (e.tutar * x.adet / e.alinan) : null, durum: e.durum };
    });
    return { listeler, fisler, faturalar, giderler, eslesmeler: [...bulunan.values()] };
  }
  function talepSatirlari(guncel, tedarik) {
    const plan = grupla(tedarik.listeler.flatMap((l) => l.kalemler.filter((x) => x.talep).map((x) => ({ ...x, listeNo: l.no }))), talepAnahtari);
    const alinan = grupla(tedarik.giderler.filter((x) => x.talep), talepAnahtari);
    return (guncel?.kayitlar('talep') || []).filter((t) => t.tur === 'malzeme' && t.durum === 'onaylandi')
      .flatMap((t) => (t.kalemler || []).map((x, i) => {
        const id = t.id + ':' + i;
        const kalemPlanlari = plan.get(id) || [];
        return { id, talep: t.id, talepSatir: i, talepNo: t.no, tarih: t.tarih, kisi: t.sahip,
          ad: x.ad, birim: x.birim || 'adet', adet: x.adet, bolum: t.bolum || '', not: x.not || t.neden || '',
          acil: !!t.acil, ayrilan: toplam(kalemPlanlari), alinan: toplam(alinan.get(id) || []),
          listeler: [...new Set(kalemPlanlari.map((l) => l.listeNo))] };
      }));
  }
  function donemOzeti(giderler) {
    const net = giderler.filter((x) => x.tutar != null);
    return {
      tutar: Math.round(toplam(net, (x) => x.tutar)),
      urunler: new Set(giderler.map(malzemeAnahtari)).size,
      fisler: new Set(giderler.map((x) => x.fis)).size,
      maliyetli: net.length, satir: giderler.length,
    };
  }
  function karsilastir(once, sonra, anahtar) {
    const a = grupla(once, anahtar), b = grupla(sonra, anahtar);
    return [...new Set([...a.keys(), ...b.keys()])].map((id) => ({
      id, once: a.get(id) || [], sonra: b.get(id) || [],
    }));
  }
  function fiyatFarki(once, sonra) {
    let miktar = 0, fiyat = 0, diger = 0;
    for (const x of karsilastir(once, sonra, (g) => g.tedarikci + '|' + malzemeAnahtari(g))) {
      const a = x.once.filter((g) => g.tutar != null), b = x.sonra.filter((g) => g.tutar != null);
      const qa = toplam(a), qb = toplam(b), ta = toplam(a, (g) => g.tutar), tb = toplam(b, (g) => g.tutar);
      if (!qa || !qb || a.length !== x.once.length || b.length !== x.sonra.length) {
        diger += tb - ta;
        continue;
      }
      miktar += (qb - qa) * ta / qa;
      fiyat += qb * (tb / qb - ta / qa);
    }
    return { miktar, fiyat, diger };
  }
  NT.tedarik = { ay, ayYaz, norm, tl, miktar, paraKesir, toplam, grupla, donemOzeti, karsilastir,
    faturaAnahtari, malzemeAnahtari, tedarikVerisi, talepSatirlari, fiyatFarki };
})(typeof window !== 'undefined' ? window : globalThis);
