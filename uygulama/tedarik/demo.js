/* Kurmaca alım senaryosu. Tarihler ve rakamlar üç dönemi karşılaştırabilmek için sabittir. */
(function () {
  'use strict';
  const NT = window.NT, T = NT.tedarik;
  const kategoriler = ['Bakım ve nalburiye', 'Üretim sarfı', 'Teknik ofis', 'KKD', 'Ekipman'];
  const bolumler = ['Bakım', 'Üretim', 'Teknik Ofis', 'Laboratuvar', 'Depo'];
  const kisiler = ['Nurettin Durak', 'Yusuf Yılmaz', 'Onur Özdemir', 'Erkan Eser', 'Kamil Gülhan'];
  const alicilar = ['Barlas', 'Nejdet'];
  const tedarikciler = ['Örnek Teknik Hırdavat', 'Örnek Ofis Market', 'Örnek Endüstriyel Sarf', 'Örnek İş Güvenliği'];
  const aylar = ['2026-09', '2026-10', '2026-11'];
  const katalog = [
    ['FR-04','Tel fırça · 4 sıra',0,'adet',8800,0],
    ['KS-125','Kesme taşı · 125 mm',0,'adet',4500,0],
    ['TS-115','Taşlama diski · 115 mm',0,'adet',6800,0],
    ['RB-6204','Rulman · 6204-2RS',0,'adet',18500,0],
    ['CT-M8','Paslanmaz cıvata · M8×30',0,'adet',630,0],
    ['TB-12','Teflon bant · 12 mm',0,'adet',2900,0],
    ['MU-06','Matkap ucu · HSS 6 mm',0,'adet',9600,0],
    ['SU-50','Bakım spreyi · 500 ml',0,'adet',24200,0],
    ['AK-19','Alyan anahtar takımı',4,'takım',69000,0],
    ['TT-30','Tork anahtarı · 30–210 Nm',4,'adet',410000,0],
    ['HV-10','Basınçlı hava hortumu · 10 mm',1,'m',3800,2],
    ['KP-16','Hortum kelepçesi · 16–25 mm',1,'adet',1850,2],
    ['BN-48','Ambalaj bandı · 48 mm',1,'adet',3450,2],
    ['BZ-10','Endüstriyel temizlik bezi',1,'kg',8800,2],
    ['ET-50','Termal etiket · 50×30 mm',1,'rulo',13900,2],
    ['BG-20','Kablo bağı · 200 mm',1,'paket',9200,2],
    ['KM-01','Karton maket bıçağı',1,'adet',8200,2],
    ['KG-A4','A4 fotokopi kâğıdı · 80 g',2,'paket',18200,1],
    ['TN-85','Toner · 85A',2,'adet',67000,1],
    ['KL-A4','A4 evrak klasörü',2,'adet',10500,1],
    ['KT-12','İşaretleme kalemi · siyah',2,'adet',4100,1],
    ['PE-01','Pil · AA',2,'paket',6300,1],
    ['NU-01','Nitril eldiven · L',3,'kutu',18900,3],
    ['GO-01','Koruyucu gözlük',3,'adet',13200,3],
    ['KM-10','Kulak tıkacı · kutu',3,'kutu',41000,3],
    ['MS-02','Toz maskesi · FFP2',3,'adet',3100,3],
    ['IS-43','İş ayakkabısı · 43',3,'çift',125000,3],
    ['OL-01','Dijital multimetre',4,'adet',248000,0],
  ].map(([kod, ad, k, birim, fiyat, t]) => ({ kod, ad, kategori: kategoriler[k], birim, fiyat, tedarikci: tedarikciler[t] }));

  function senaryo() {
    const listeler = [], fisler = [], faturalar = [];
    function ornekAlim(ayId, gun, sira, kalemler, alan = alicilar[sira % 2]) {
      const tarih = ayId + '-' + String(gun).padStart(2, '0');
      const no = ayId.slice(5) + '-' + String(sira).padStart(2, '0');
      const id = 'al-' + no;
      const plan = kalemler.map((x, i) => ({ id: id + '-' + i, ...x, adet: x.istenen ?? x.adet }));
      listeler.push({ id, no: 'AL-' + no, tarih, baslik: sira ? 'Saha alımı' : 'Bakım atölyesi alımı', alan, kalemler: plan });
      const gercek = kalemler.map((x, i) => ({ ...plan[i], satir: plan[i].id, adet: x.adet })).filter((x) => x.adet > 0);
      let sayac = 0;
      for (const [tedarikci, kalemler] of T.grupla(gercek, (x) => katalog.find((u) => u.kod === x.urun).tedarikci)) {
        const fisNo = no + '-' + ++sayac;
        fisler.push({ id: 'fs-' + fisNo, no: 'FŞ-' + fisNo, tarih, liste: id, tedarikci, alan, kalemler });
      }
    }
    function satir(urun, adet, kisi, bolum, not = '', istenen) {
      const u = katalog.find((x) => x.kod === urun);
      return { urun, ad: u.ad, birim: u.birim, kategori: u.kategori, adet, kisi, bolum, not, istenen };
    }
    aylar.forEach((a, m) => {
      ornekAlim(a, m === 0 ? 8 : 15, 0, [
        satir('FR-04', [2, 1, 1][m], kisiler[0], bolumler[0], ['Kazan bağlantı temizliği', 'Reaktör hattı flanş temizliği', 'Atölye bakım seti'][m]),
        satir('KS-125', [12, 24, 15][m], kisiler[1], bolumler[1], 'Atölye kesim işi', m === 1 ? 30 : undefined),
      ], m === 1 ? 'Nejdet' : 'Barlas');
      for (let i = 1; i <= 22; i += 1) {
        const kalemler = [];
        for (let j = 0; j < 3 + i % 3; j += 1) {
          const u = katalog[2 + (i * 7 + j * 11 + m * 3) % (katalog.length - 2)];
          if ((m === 0 && u.kod === 'TT-30') || (m === 1 && u.kod === 'OL-01')) continue;
          const miktar = u.kategori === 'Ekipman' || u.kod === 'IS-43' ? 1 : 1 + (i * (j + 2) + m * 5 + j) % (m === 1 ? 27 : 19);
          const k = (i - 1) % kisiler.length;
          kalemler.push(satir(u.kod, miktar, kisiler[k], bolumler[k], i % 5 === 0 ? 'Aylık sarf ihtiyacı' : '', i % 9 === 0 && j === 1 ? miktar + 3 : undefined));
        }
        ornekAlim(a, 1 + ((i * 9 + m * 2) % 27), i, kalemler);
      }
    });
    for (const [k, fs] of T.grupla(fisler, (f) => T.ay(f.tarih) + '|' + f.tedarikci)) {
      const [ay, tedarikci] = k.split('|');
      const m = aylar.indexOf(ay), t = tedarikciler.indexOf(tedarikci);
      if (m === 2 && t === 3) continue;
      const kalemler = [...T.grupla(fs.flatMap((f) => f.kalemler), (x) => x.urun)].map(([urun, l]) => {
        const u = katalog.find((x) => x.kod === urun);
        const adet = T.toplam(l) + (ay === '2026-10' && urun === 'KS-125' ? 2 : 0);
        const fiyat = Math.round(u.fiyat * (1 + m * 0.035 + (m ? (parseInt(u.kod.match(/\d+/)?.[0] || '1', 10) % 6 - 1) / 35 : 0)));
        return { urun, ad: u.ad, birim: u.birim, kategori: u.kategori, adet, fiyat, tutar: adet * fiyat };
      });
      faturalar.push({ id: 'ft-' + ay + '-' + t, no: 'ÖF-' + ay.slice(5) + '-' + (t + 1), ay,
        tarih: ['2026-10-03','2026-11-03','2026-12-02'][m], tedarikci, kalemler });
    }
    return { listeler, fisler, faturalar };
  }
  async function doldur(d, { kaydet, kim }) {
    const { listeler, fisler, faturalar } = senaryo();
    kim('Farukcan Bey');
    await kaydet([
      ...listeler.map((v) => ({ c: 'liste', k: v.id, v })),
      ...fisler.map((v) => ({ c: 'fis', k: v.id, v })),
      ...faturalar.map((v) => ({ c: 'fatura', k: v.id, v })),
    ]);
    await kaydet(T.tedarikVerisi(d).eslesmeler.filter((e) => e.uyumlu && (e.ay !== '2026-11' || e.tedarikci === tedarikciler[1]))
      .map((e) => ({ c: 'mutabakat', k: e.id, v: { imza: e.imza } })));
  }
  async function personelHazirla(kullanici) {
    const p = await NT.personelDemo.depoAc(kullanici);
    try {
      await p.numuneIslem((guncel) => {
        const talepler = [
          [kisiler[0], 'Bakım', [['FR-04', 2, 'Kazan bölümü'], ['KS-125', 12, 'Atölye']], true],
          [kisiler[1], 'Üretim', [['KS-125', 18, 'Üretim hattı'], ['BN-48', 6, 'Ambalaj alanı']], true],
          [kisiler[2], 'Teknik Ofis', [['KG-A4', 5, 'Ofis'], ['TN-85', 2, 'Teknik ofis yazıcısı']], true],
          [kisiler[3], 'Laboratuvar', [['NU-01', 4, 'Numune hazırlığı'], ['GO-01', 3, 'Laboratuvar']], true],
          [kisiler[4], 'Depo', [['BN-48', 3, 'Sevk hazırlığı'], ['BG-20', 2, 'Depo']], true],
          [kisiler[0], 'Bakım', [['TT-30', 1, 'Bakım tezgâhı']], false],
        ];
        return talepler.flatMap(([sahip, bolum, kalemler, onayli], i) => {
          const k = 'tedarik-ornek-talep-' + i;
          if (guncel.kayit('talep', k, { silinmis: true })) return [];
          return [{ c: 'talep', k, v: { no: 'TL-ÖR-' + (i + 1), tur: 'malzeme', sahip, bolum,
            tarih: '2026-12-01', durum: onayli ? 'onaylandi' : 'bekliyor', acil: i === 1,
            ...(onayli ? { karar: { kim: 'Farukcan Bey', tarih: '2026-12-01', not: '' } } : {}),
            kalemler: kalemler.map(([kod, adet, not]) => {
              const u = katalog.find((x) => x.kod === kod);
              return { ad: u.ad, adet, birim: u.birim, not };
            }) } }];
        });
      });
      return p;
    } catch (e) { p.kapat(); throw e; }
  }
  const aktif = NT.c.tedarikSunumuAcik(new URLSearchParams(location.search));
  if (aktif) NT.kabuk.demoTanimla(doldur, { paylas: true });
  NT.tedarikDemo = { aktif, kategoriler, bolumler, alicilar, personelHazirla,
    katalog:aktif ? katalog : [], kisiler:aktif ? kisiler : [], tedarikciler:aktif ? tedarikciler : [], aylar:aktif ? aylar : [] };
})();
