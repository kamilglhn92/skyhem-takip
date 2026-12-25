/* Personel paneli — sunum modu (?demo): örnek kişiler ve talepler. Kişi adları UYDURMADIR (bu dosya herkese açık depoda yayınlanır). */
(function () {
  'use strict';
  const NT = window.NT;
  const { uid, bugun } = NT.c;
  const K = NT.kabuk;
  const P = NT.personel;

  const PERSONEL = 'Ahmet Kaya';
  const personelMi = (ad) => ['ahmet', 'mehmet', 'ali', 'hasan'].includes(NT.c.kucuk(String(ad || '').trim().split(/\s+/)[0]));
  async function senaryo(d) {
    const kim = (ad) => { d.kullanici = ad; };
    const zamanli = [];
    const kaydet = async (ops, tarih) => {
      const olaylar = await d.kaydet(ops);
      zamanli.push(...olaylar.map((e) => [e, tarih]));
    };
    const bg = bugun();
    const g = (n) => P.gunEkle(bg, n);
    /* Bir sonraki iş günü (n'inci) — izin aralıkları hafta sonuna düşmesin. */
    const isg = (n) => { let t = bg, k = 0; while (k < n) { t = P.gunEkle(t, 1); if (NT.tatil.isGunu(t)) k++; } return t; };

    kim('Kamil Gülhan');
    const kisiler = [['Ahmet Kaya', P.gunEkle(bg, -(365 * 3 + 40))], ['Mehmet Demir', P.gunEkle(bg, -(365 * 7 + 100))], ['Ali Şahin', P.gunEkle(bg, -(365 + 200))],
      ['Hasan Çelik', P.gunEkle(bg, -(365 * 16 + 10))], ['Kamil Gülhan', P.gunEkle(bg, -(365 * 4))], ['Farukcan Bey', P.gunEkle(bg, -(365 * 6))]];
    for (const [ad, iseBaslama] of kisiler) await kaydet([{ c: 'kisi', k: uid(), v: { ad, iseBaslama } }], g(-200));

    const talep = async (sahip, gun, v, karar) => {
      kim(sahip);
      const no = K.yeniNo(d, 'talep', 'TL', g(gun));
      const k = uid();
      await kaydet([{ c: 'talep', k, v: { no, sahip, tarih: g(gun), durum: 'bekliyor', ...v } }], g(gun));
      if (karar) {
        kim(karar.kim);
        await kaydet([{ c: 'talep', k, v: { no, sahip, tarih: g(gun), ...v, durum: karar.durum, karar: { kim: karar.kim, tarih: g(gun + 1), not: karar.not || '' } } }], g(gun + 1));
      }
      return k;
    };
    const mesaj = async (kayit, koleksiyon, ad, metin, gun) => {
      kim(ad);
      await kaydet([{ c: 'mesaj', k: uid(), v: { kayit, koleksiyon, metin, kim: ad, isimsiz: false, tarih: g(gun) } }], g(gun));
    };
    const izin = (izinTur, bas, bit, aciklama) => ({ tur: 'izin', izinTur, bas, bit, gun: P.gunSay(bas, bit, izinTur), aciklama: aciklama || 'Örnek raporlu izin', rapor: [], bolum: 'Örnek üretim', pozisyon: 'Örnek operatör', isbasi: isGunuSonrasi(bit) });
    function isGunuSonrasi(t) { do { t=P.gunEkle(t,1); } while (!NT.tatil.isGunu(t)); return t; }

    /* Ahmet Kaya (telefon görünümündeki kişi): bir onaylı, bir bekleyen izin; onaylı ve bekleyen malzeme. */
    await talep('Ahmet Kaya', -35, izin('yillik', g(-30), g(-26), 'Memleket ziyareti'), { kim: 'Farukcan Bey', durum: 'onaylandi' });
    await talep('Ahmet Kaya', -9, { tur: 'malzeme', kalemler: [{ ad: 'Nitril eldiven (L)', adet: 2, birim: 'kutu', not: 'Eldivenler yırtıldı' }, { ad: 'Koruyucu gözlük', adet: 1, birim: 'adet' }], acil: false }, { kim: 'Kamil Gülhan', durum: 'onaylandi', not: 'Depodan alınabilir' });
    await talep('Ahmet Kaya', -1, izin('yillik', isg(6), isg(8), 'Düğün'));

    /* Diğerleri: yönetim ekranında bekleyenler. */
    await talep('Mehmet Demir', -2, izin('mazeret', isg(2), isg(2), 'Çocuğumun okul toplantısı'));
    await talep('Ali Şahin', -1, { tur: 'malzeme', kalemler: [{ ad: 'İş ayakkabısı (43)', adet: 1 }], neden: 'Tabanı delindi', acil: true });
    await talep('Hasan Çelik', 0, { tur: 'ariza', yer: 'Dolum alanı', aciklama: 'Varil pompası hortum bağlantısından damlatıyor.', foto: [], durdu: false });
    await talep('Mehmet Demir', -20, izin('raporlu', g(-18), g(-17), ''), { kim: 'Farukcan Bey', durum: 'onaylandi' });
    await talep('Ali Şahin', -30, { tur: 'malzeme', kalemler: [{ ad: 'Akülü matkap', adet: 1 }], neden: 'Atölye için', acil: false }, { kim: 'Kamil Gülhan', durum: 'reddedildi', not: 'Mevcut matkap tamirde, bu hafta dönüyor' });

    /* Bildirimler: isimsiz ramak kala (kimlik yok), adlı öneri. */
    kim('İsimsiz');
    await kaydet([{ c: 'bildirim', k: uid(), v: { no: K.yeniNo(d, 'bildirim', 'BD', g(-1)), tur: 'ramak', isimsiz: true, sahip: '', takipKodu: 'KMP-4R7', tarih: g(-1),
      metin: 'Forklift yolunda dökülmüş yağ vardı, az kalsın kayıyordum. Temizlendi ama kaynağı belli değil.', yer: 'Depo girişi', foto: [], durum: 'yeni' } }], g(-1));
    kim('Ali Şahin');
    await kaydet([{ c: 'bildirim', k: uid(), v: { no: K.yeniNo(d, 'bildirim', 'BD', g(-12)), tur: 'oneri', isimsiz: false, sahip: 'Ali Şahin', takipKodu: P.takipKodu(), tarih: g(-12),
      metin: 'Dolum alanına ikinci bir göz duşu konulabilir; mevcut olan uzak kalıyor.', yer: 'Dolum alanı', foto: [], durum: 'onlem', cevap: 'Sipariş verildi, ay sonuna kadar takılacak.' } }], g(-12));
    /* 2.1: genel talep ve kayıt üzerinde yazışma örneği */
    const genel = await talep('Ahmet Kaya', -3, { tur: 'diger', konu: 'Forklift eğitimi', aciklama: 'Forklift ehliyeti için eğitime katılmak istiyorum. Bir sonraki dönem ne zaman açılıyor?', acil: false });
    await mesaj(genel, 'talep', 'Farukcan Bey', 'Ocak döneminde açılıyor; kontenjanı sorup döneceğim.', -2);
    await mesaj(genel, 'talep', 'Ahmet Kaya', 'Teşekkürler, haber bekliyorum.', -1);
    for (const [e, tarih] of zamanli) {
      const z = Date.parse(tarih + 'T09:00:00') + ((e.id.charCodeAt(0) * 7919) % (8 * 3600e3));
      e.t = tarih >= bg ? Math.min(z, Date.now() - 60e3) : z;
    }
    d.yenidenHesapla();
  }

  async function depoAc(kullanici) {
    const d = new NT.SunumDepo('personel', kullanici);
    await d.baslat(senaryo);
    d.kullanici = kullanici;
    return d;
  }

  /* Sunumun sabit örnek duyuruları (kayda yazılmaz; portal ve personel paneli birlikte gösterir). */
  const ORNEK_DUYURULAR = [
    { id: 'ornek-duyuru-1', tarih: '2026-11-13', bitis: '2026-11-30', sure: '1ay', baslik: ['Kasım yemek menüsü', 'November meal menu'], ozet: ['Günlük ve aylık menü personel panelinde.', 'Daily and monthly menus are in the staff panel.'],
      metin: ['Personel panelinde Yemek menüsü kartını açın. Üst bölümde bugünün öğle ve akşam yemekleri, altında aylık menü yer alır. Aylık tablodan istediğiniz güne dokunarak ayrıntısını görebilirsiniz.', 'Open Meal menu in the staff panel. Today’s lunch and dinner appear at the top, followed by the monthly menu. Select a day to see its details.'] },
    { id: 'ornek-duyuru-2', tarih: '2026-11-12', bitis: '2026-11-28', sure: '2hafta', ornekGorsel: true, baslik: ['Numune raf sayımı', 'Sample stocktake'], ozet: ['Boş şişeleri ve dolu numuneleri kontrol edin.', 'Check empty bottles and filled samples.'],
      metin: ['Numune Takip’te Raf sayımı’nı açıp saydığınız rafı seçin. Boş şişe adedini, tam dolu kapları ve varsa açık kapta kalan litreyi girin. Kaydettiğiniz fark iki panelde de stoğa yansır.', 'Open Stocktake in Sample Tracking and select the shelf. Enter empty bottles, full containers, and any litres remaining in an open container. Saved adjustments appear in both panels.'] },
    { id: 'ornek-duyuru-3', tarih: '2026-11-11', bitis: '', sure: 'suresiz', baslik: ['Malzeme taleplerinde kalem notu', 'Notes on material request items'], ozet: ['Her malzeme için birim ve isteğe bağlı not girilebilir.', 'Each item can have its own unit and optional note.'],
      metin: ['Malzeme isteğinde her kalemin birimini seçin. Beden, ölçü veya kullanım yeri gibi bilgiler için kalemin altındaki Not ekle düğmesini kullanın. Yönetim notu ilgili kalemin yanında görür.', 'Choose a unit for each item in a material request. Use Add note for details such as size, dimensions, or where it will be used. Management sees the note beside the item.'] },
  ];

  /* 2.11 Formlar sunumu: canlıdaki listenin kod, ad ve grupları (dosyalar ve önizlemeler yalnız canlıda). */
  const FORMLAR = [
    ['FR-031', 'Sevkiyat Kontrol Formu'], ['FR-003', 'DÖF Formu (Düzeltici ve Önleyici Faaliyet)'], ['FR-007', 'Malzeme İstek Formu'],
    ['FR-011', 'Reaksiyon Takip Formu', 2], ['FR-035', 'Proses Takip Formu', 2], ['FR-032', 'Vardiya Devir-Teslim Formu'],
    ['FR-027', 'Risk Ramak Kala Formu'], ['FR-041', 'İş İzni Formu'], ['FR-033', 'Taşeron-Ziyaretçi Giriş Formu'],
    ['FR-061', 'Kazan Dairesi Günlük ve Vardiya Kontrol Takvimi', 2],
  ].map(([kod, ad, sayfa = 1], i) => ({ kod, ad, grup: 'genel', sira: i + 1, kaynak_adi: kod + ' ' + ad + '.xlsx', sayfa_sayisi: sayfa, onizleme_veri: '' }))
    .concat([
      ['FR-010', 'Arıza Bildirim Formu'], ['FR-012', 'Bağlantı Ekipmanları Günlük Bakım'], ['FR-013', 'Bağlantı Ekipmanları Periyodik Bakım'],
      ['FR-016', 'Chiller Günlük Bakım Formu'], ['FR-017', 'Chiller Periyodik Bakım Formu'], ['FR-020', 'Kompresör Günlük Bakım Formu'],
      ['FR-021', 'Kompresör Periyodik Bakım Formu'], ['FR-022', 'Reaktör Periyodik Bakım Formu'], ['FR-047', 'Ekipman Bakım Formu'],
    ].map(([kod, ad], i) => ({ kod, ad, grup: 'bakim', sira: 11 + i, kaynak_adi: kod + ' ' + ad + '.xlsx', sayfa_sayisi: 1, onizleme_veri: '' })));
  NT.personelDemo = { PERSONEL, personelMi, depoAc, ORNEK_DUYURULAR, FORMLAR };
  NT.demo = {
    aktif: new URLSearchParams(location.search).has('demo'),
    async kur(bag) {
      const q = new URLSearchParams(location.search);
      bag.kullanici = q.get('kullanici') || (q.get('gorunum') === 'yonetim' ? 'Farukcan Bey' : PERSONEL);
      bag.depo = await depoAc(bag.kullanici);
      bag.mod = 'demo';
      bag.durumYap('hazir');
    },
  };
})();
