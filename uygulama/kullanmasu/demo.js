/* Kullanma Suyu — sunum modu (?demo): örnek faturalar (gerçek veri değildir); hiçbir şey kaydedilmez. */
(function () {
  'use strict';
  const NT = window.NT;
  const { uid, bugun } = NT.c;
  const K = NT.kabuk;
  const S = NT.kullanmasu;

  K.demoTanimla(async (d, { kim, kaydet }) => {
    const buAy = bugun().slice(0, 7);
    kim('Kamil Gülhan');
    await kaydet([{ c: 'ayar', k: 'genel', v: { tedarikci: 'DESBAŞ', tesisat: '' } }], `${S.ayKaydir(buAy, -24)}-01`);
    /* 23 ay; son kayıt iki ay önce (bir ayın faturası eksik görünsün). Su fiyatı sabit, atık su fiyatı her ay oynar. */
    const m3ler = [18, 9, 31, 7, 20, 16, 27, 11, 9, 10, 12, 14, 24, 6, 44, 5, 21, 15, 26, 8, 8, 9, 10];
    let endeks = 40;
    /* Sayaç okumaları son 12 fatura için: ana ve teras (DESBAŞ panel yıkama) her ay sonu. Teras tüketimi panel yıkandıkça; iki ayda teras suyu faturaya yansımış. */
    const terasler = [0, 4, 0, 7, 11, 6, 0, 3, 9, 5, 0, 2];
    const yansiyan = new Set([5, 9]);
    let ana = 1268, teras = 352;
    const okumaYaz = (sayac, tarih, deger) => ({ c: 'okuma', k: uid(), v: { tarih, sayac, deger, notlar: '', belge: [] } });
    for (let i = 24; i >= 2; i--) {
      const n = 24 - i, ay = S.ayKaydir(buAy, -i), onceki = S.ayKaydir(ay, -1);
      const son = `${ay}-${String(new Date(+ay.slice(0, 4), +ay.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
      const ilkGun = `${onceki}-${String(new Date(+onceki.slice(0, 4), +onceki.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
      const m3 = m3ler[n], suBirim = 2.9, atikBirim = Math.round((1.45 + ((n * 7) % 9) * 0.04) * 100) / 100;
      const suUsd = Math.round(m3 * suBirim * 100) / 100, atikUsd = Math.round(m3 * atikBirim * 100) / 100;
      const bosSayac = { suIlk: 0, suSon: 0, suM3: 0, suUsd: 0, atikIlk: 0, atikSon: 0, atikM3: 0, atikUsd: 0 };
      const fatura = { donem: ay, ilkOkuma: ilkGun, sonOkuma: son, sonOdeme: `${S.ayKaydir(ay, 1)}-10`, atikM3: m3, suUsd, atikUsd, suBirim, atikBirim, tesisat: '4-000_0000',
        sayaclar: [{ suIlk: endeks, suSon: endeks + m3, suM3: m3, suUsd, atikIlk: endeks, atikSon: endeks + m3, atikM3: m3, atikUsd }, bosSayac, bosSayac, bosSayac] };
      endeks += m3;
      const j = n - 11; /* son 12 fatura: j = 0..11 */
      if (j >= 0) {
        kim('Kamil Gülhan');
        if (j === 0) await kaydet([okumaYaz('ana', ilkGun, ana), okumaYaz('teras', ilkGun, teras)], ilkGun);
        const tr = terasler[j];
        ana += yansiyan.has(j) ? m3 : m3 + tr;
        teras += tr;
        await kaydet([okumaYaz('ana', son, ana), okumaYaz('teras', son, teras)], son);
      }
      kim(n % 4 === 1 ? 'Farukcan' : 'Kamil Gülhan');
      await kaydet([{ c: 'kayit', k: uid(), v: { no: K.yeniNo(d, 'kayit', 'KS', son), tarih: son, m3, suUsd, atikUsd, tutar: Math.round((suUsd + atikUsd) * 100) / 100,
        notlar: m3 > 40 ? 'Bahçe sulaması' : '', belge: [], fatura } }], son);
    }
    /* Faturası henüz gelmeyen geçen ay: ana sayaç okundu, teras okuması unutuldu. */
    const gecen = S.ayKaydir(buAy, -1), gecenSon = S.ayinSonu(gecen);
    kim('Farukcan');
    await kaydet([okumaYaz('ana', gecenSon, ana + 12)], gecenSon);
  });
})();
