/*
 * Personel paneli — iş kuralları (arayüzsüz). Tasarım: context/personel-paneli.md.
 *
 * Koleksiyonlar:
 *   talep     { no: TL-YYYY-NNNN, tur: 'izin' | 'malzeme' | 'ariza', sahip (ad), tarih (oluşturma günü),
 *               durum: 'bekliyor' | 'onaylandi' | 'reddedildi' | 'tamamlandi', karar: { kim, tarih, not },
 *               izin:    izinTur ('yillik' | 'mazeret' | 'raporlu' | 'ucretsiz' | 'saatlik'), bas, bit, gun, aciklama, rapor: [ek]
 *                        saatlik (2.6): tek iş günü (bit = bas = isbasi, gun 0), cikis ve donus 'SS:DD', saat (ondalık, en fazla 8)
 *               malzeme: kalemler: [{ ad, adet, birim, not }], acil (eski kayıtlarda neden)
 *               ariza:   yer, aciklama, foto: [ek], durdu
 *               diger:   konu, aciklama, acil (genel talep: satın alma, abonelik, eğitim, yazılım…; 2.1) }
 *   bildirim  { no: BD-YYYY-NNNN, tur: 'ramak' | 'oneri' | 'sikayet', isimsiz, sahip (isimsizde ''), takipKodu, tarih,
 *               metin, yer, foto: [ek], durum: BILDIRIM_DURUM anahtarları, cevap (2.1 öncesi tek cevap) }
 *   mesaj     { kayit (talep/bildirim anahtarı), koleksiyon, metin, kim (isimsizde ''), isimsiz, tarih } — kayıt üzerindeki yazışma (2.1).
 *             Onay yetkilisi her kayda, sahibi kendi kaydına yazar; isimsiz bildirimin sahibi takip koduyla (sunucu işlevi isimsiz_mesaj).
 *   kisi      { ad, iseBaslama }
 *
 * Yıllık izin hakkı (İş Kanunu 53): kıdem 1–5 yıl (5 dahil) 14 gün, 5–15 yıl 20 gün, 15 yıl ve üstü 26 gün.
 * Devreden izin ve yaş kuralı modellenmedi (İK ile doğrulanacak).
 */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  /* Ortak sözlük (dil.js) dondurulmuş olduğundan bu modülün İngilizcesi yanında durur: c('Türkçe', 'English'). */
  const c = (tr, en) => (NT.dil ? NT.dil.t(tr, en) : tr);
  const adi = (x, alan = 'ad') => c(x[alan], x[alan + 'En']);
  const { bugun } = NT.c;

  const TALEP_TURLERI = [
    { id: 'izin', ad: 'İzin talebi', adEn: 'Leave request', kisa: 'İzin', kisaEn: 'Leave', ikon: 'takvim' },
    { id: 'malzeme', ad: 'Malzeme isteği', adEn: 'Material request', kisa: 'Malzeme', kisaEn: 'Material', ikon: 'kutu' },
    { id: 'ariza', ad: 'Arıza bildirimi', adEn: 'Fault report', kisa: 'Arıza', kisaEn: 'Fault', ikon: 'ayar' },
    { id: 'numune', ad: 'Numune stok bildirimi', adEn: 'Sample stock report', kisa: 'Numune stoku', kisaEn: 'Sample stock', ikon: 'dolum' },
    { id: 'diger', ad: 'Genel talep', adEn: 'Other request', kisa: 'Genel', kisaEn: 'Other', ikon: 'liste' },
  ];
  const BIRIMLER = [
    { id: 'adet', ad: 'Adet', adEn: 'Piece' }, { id: 'kutu', ad: 'Kutu', adEn: 'Box' },
    { id: 'paket', ad: 'Paket', adEn: 'Pack' }, { id: 'kg', ad: 'Kilogram', adEn: 'Kilogram' },
    { id: 'm', ad: 'Metre', adEn: 'Metre' },
  ];
  const STOK_TURLERI = [
    { id: 'sise', ad: 'Eksik şişe', adEn: 'Missing bottles' },
    { id: 'numune', ad: 'Eksik numune', adEn: 'Missing samples' },
    { id: 'az', ad: 'Az stok', adEn: 'Low stock' },
  ];
  const BILDIRIM_TURLERI = [
    { id: 'ramak', ad: 'Ramak kala / tehlikeli durum', adEn: 'Near miss / hazard', kisa: 'Ramak kala', kisaEn: 'Near miss', ikon: 'uyari' },
    { id: 'oneri', ad: 'Öneri', adEn: 'Suggestion', kisa: 'Öneri', kisaEn: 'Suggestion', ikon: 'bilgi' },
    { id: 'sikayet', ad: 'Şikâyet', adEn: 'Complaint', kisa: 'Şikâyet', kisaEn: 'Complaint', ikon: 'yasak' },
  ];
  const IZIN_TURLERI = [
    { id: 'yillik', ad: 'Yıllık izin', adEn: 'Annual leave', yoklama: 'yillik' },
    { id: 'mazeret', ad: 'Mazeret izni', adEn: 'Excused leave', yoklama: 'izin' },
    { id: 'raporlu', ad: 'Raporlu', adEn: 'Sick leave', yoklama: 'rapor' },
    { id: 'ucretsiz', ad: 'Ücretsiz izin', adEn: 'Unpaid leave', yoklama: 'izin' },
    { id: 'saatlik', ad: 'Saatlik izin', adEn: 'Hourly leave', yoklama: 'saatlik', saatlik: true },
  ];
  /* Saatlik izin (2.6, Erkan Eser'in Öneri Postası önerisi): hastane randevusu, vizite gibi gün içindeki kısa çıkış.
     Tek iş günü; çıkış ve dönüş saati; süre dakikadan saate (2 ondalık). Daha uzun yokluk için mazeret izni seçilir. */
  const SAATLIK_EN_FAZLA = 8;
  const saatMi = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
  const dakika = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  function izinSaati(cikis, donus) {
    if (!saatMi(cikis) || !saatMi(donus)) return 0;
    const fark = dakika(donus) - dakika(cikis);
    return fark > 0 ? Math.round((fark / 60) * 100) / 100 : 0;
  }
  const saatYazi = (s) => (Number(s) || 0).toLocaleString(NT.dil ? NT.dil.yerel() : 'tr-TR', { maximumFractionDigits: 2 });
  const TALEP_DURUM = {
    bekliyor: { ad: 'Onay bekliyor', adEn: 'Awaiting approval', rozet: 'kritik', ikon: 'saat' },
    onaylandi: { ad: 'Onaylandı', adEn: 'Approved', rozet: 'iyi', ikon: 'daire_tik' },
    reddedildi: { ad: 'Reddedildi', adEn: 'Declined', rozet: 'yok', ikon: 'yasak' },
    tamamlandi: { ad: 'Tamamlandı', adEn: 'Done', rozet: 'iyi', ikon: 'tik' },
  };
  /* 2.1 (kullanıcı önerisi): "Okundu / Önlem alındı" dışında karar seçenekleri. 'okundu' eski kayıtlarda kalır, yeni seçimde yok.
     'onlem' anahtarı eski kayıtlarla uyum için korunur; adı "Uygulandı / önlem alındı". */
  const BILDIRIM_DURUM = {
    yeni: { ad: 'Yeni', adEn: 'New', rozet: 'kritik', ikon: 'saat' },
    okundu: { ad: 'Okundu', adEn: 'Read', rozet: 'bilgi', ikon: 'goz' },
    degerlendiriliyor: { ad: 'Değerlendiriliyor', adEn: 'Under review', rozet: 'bilgi', ikon: 'goz' },
    gundemde: { ad: 'Gündeme alındı', adEn: 'On the agenda', rozet: 'bilgi', ikon: 'liste' },
    kabul: { ad: 'Kabul edildi', adEn: 'Accepted', rozet: 'iyi', ikon: 'daire_tik' },
    devam: { ad: 'Devam ediyor', adEn: 'In progress', rozet: 'bilgi', ikon: 'saat' },
    onlem: { ad: 'Uygulandı / önlem alındı', adEn: 'Done / action taken', rozet: 'iyi', ikon: 'daire_tik' },
    reddedildi: { ad: 'Reddedildi', adEn: 'Declined', rozet: 'yok', ikon: 'yasak' },
    kapandi: { ad: 'Kapandı', adEn: 'Closed', rozet: '', ikon: 'tik' },
  };
  const BILDIRIM_KARARLARI = ['degerlendiriliyor', 'gundemde', 'kabul', 'devam', 'onlem', 'reddedildi', 'kapandi'];
  /* Bildirim artık "açık" sayılmaz: sonuçlanmış durumlar. */
  const BILDIRIM_SONUC = ['onlem', 'reddedildi', 'kapandi'];
  const bul = (liste, id) => liste.find((x) => x.id === id) || liste[0];
  const talepTuru = (id) => bul(TALEP_TURLERI, id);
  const bildirimTuru = (id) => bul(BILDIRIM_TURLERI, id);
  const izinTuru = (id) => bul(IZIN_TURLERI, id);
  const stokTuru = (id) => bul(STOK_TURLERI, id);
  const kalemYazi = (k) => [k.ad, k.adet ? '× ' + k.adet : '', k.birim ? adi(bul(BIRIMLER, k.birim)).toLocaleLowerCase(NT.dil?.yerel()) : ''].filter(Boolean).join(' ');

  /* --- tarih yardımcıları --- */
  const iki = (n) => String(n).padStart(2, '0');
  const gunEkle = (t, n) => { const d = new Date(t + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`; };
  const isGunu = (t) => (NT.tatil ? NT.tatil.isGunu(t) : ![0, 6].includes(new Date(t + 'T12:00:00').getDay()));

  /* bas–bit arasındaki iş günü sayısı (ikisi dahil). Raporlu izin takvim günüyle sayılır (rapor gün sayısı). */
  function gunSay(bas, bit, izinTur) {
    if (!bas || !bit || bit < bas) return 0;
    let n = 0;
    for (let t = bas; t <= bit; t = gunEkle(t, 1)) if (izinTur === 'raporlu' || isGunu(t)) n++;
    return n;
  }

  /* Tam kıdem yılı (işe başlama yıldönümleri). */
  function kidemYili(iseBaslama, tarih = bugun()) {
    if (!iseBaslama) return 0;
    let y = +tarih.slice(0, 4) - +iseBaslama.slice(0, 4);
    if (tarih.slice(5) < iseBaslama.slice(5)) y--;
    return Math.max(0, y);
  }
  const yillikHak = (kidem) => (kidem < 1 ? 0 : kidem <= 5 ? 14 : kidem < 15 ? 20 : 26);
  /* İçinde bulunulan izin yılı: son yıldönümünden bir sonrakine. */
  function izinYili(iseBaslama, tarih = bugun()) {
    const k = kidemYili(iseBaslama, tarih);
    const bas = `${+iseBaslama.slice(0, 4) + k}-${iseBaslama.slice(5)}`;
    const bit = gunEkle(`${+iseBaslama.slice(0, 4) + k + 1}-${iseBaslama.slice(5)}`, -1);
    return { bas, bit, kidem: k };
  }

  const kisiler = (d) => d.kayitlar('kisi').filter((k) => k.ad).sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  const kisiBul = (d, ad) => kisiler(d).find((k) => k.ad === ad);
  const talepler = (d) => d.kayitlar('talep').filter((t) => t.tur).sort((a, b) => b._olusturma - a._olusturma);
  const bildirimler = (d) => d.kayitlar('bildirim').filter((t) => t.tur).sort((a, b) => b._olusturma - a._olusturma);
  const benimTaleplerim = (d, ad) => talepler(d).filter((t) => t.sahip === ad);
  const bekleyenler = (d) => talepler(d).filter((t) => t.durum === 'bekliyor');
  const yeniBildirimler = (d) => bildirimler(d).filter((t) => t.durum === 'yeni');

  /* Kayıt üzerindeki yazışma (eskiden zamana göre). 2.1 öncesi tek "cevap" alanı ve talep kararı notu yazışmanın başında gösterilir. */
  const mesajlar = (d, kayitId) => d.kayitlar('mesaj').filter((m) => m.kayit === kayitId && m.metin).sort((a, b) => a._olusturma - b._olusturma);
  /* Kaydın sahibinden gelip yönetimin henüz cevaplamadığı son mesaj (onay yetkilisinin "cevap bekleyen" listesi için). */
  function sahipMesajiBekliyor(d, kayit, yonetimAdi) {
    const son = mesajlar(d, kayit.id).at(-1);
    return !!son && (son.isimsiz || (son.kim && son.kim !== yonetimAdi && son.kim === kayit.sahip));
  }

  /* Kişinin bu izin yılındaki yıllık izin durumu. kullanilan: onaylanmış; bekleyen: onay bekleyen. */
  function izinDurumu(d, ad, tarih = bugun()) {
    const k = kisiBul(d, ad);
    if (!k || !k.iseBaslama) return null;
    const y = izinYili(k.iseBaslama, tarih);
    const hak = yillikHak(y.kidem);
    const yillik = benimTaleplerim(d, ad).filter((t) => t.tur === 'izin' && t.izinTur === 'yillik' && t.bas >= y.bas && t.bas <= y.bit);
    const kullanilan = yillik.filter((t) => t.durum === 'onaylandi').reduce((s, t) => s + (t.gun || 0), 0);
    const bekleyen = yillik.filter((t) => t.durum === 'bekliyor').reduce((s, t) => s + (t.gun || 0), 0);
    return { ...y, hak, kullanilan, bekleyen, kalan: hak - kullanilan };
  }

  /* Takip kodu: isimsiz bildirimi gönderen kişi yalnız bununla izler (kimlik yazılmaz). */
  function takipKodu() {
    const h = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += h[Math.floor(Math.random() * h.length)];
    return `${s.slice(0, 3)}-${s.slice(3)}`;
  }

  /* Bir talebin bir satırlık özeti (listelerde). */
  function talepOzet(t) {
    if (t.tur === 'izin' && t.izinTur === 'saatlik')
      return `${adi(izinTuru(t.izinTur))} · ${NT.c.tarihYaz(t.bas)} · ${t.cikis}–${t.donus} (${saatYazi(t.saat)} ${c('sa', 'h')})`;
    if (t.tur === 'izin') {
      const ayni = t.bas === t.bit;
      const tarih = ayni ? NT.c.tarihYaz(t.bas) : `${NT.c.tarihYaz(t.bas)} – ${NT.c.tarihYaz(t.bit)}`;
      return `${adi(izinTuru(t.izinTur))} · ${tarih} · ${t.gun || 0} ${c('gün', t.gun === 1 ? 'day' : 'days')}`;
    }
    if (t.tur === 'malzeme') return (t.kalemler || []).map(kalemYazi).join(', ') || c('Malzeme', 'Material');
    if (t.tur === 'numune') return [adi(stokTuru(t.stokTur)), t.aciklama].filter(Boolean).join(' · ');
    if (t.tur === 'diger') return [t.konu, t.aciklama].filter(Boolean).join(' · ');
    return [t.yer, t.aciklama].filter(Boolean).join(' · ');
  }

  /* Yönetim kenar menüsü ve karşılama ekranı için sayaç: karar bekleyen talepler + okunmamış bildirimler. */
  const dikkatSayisi = (d, yonetimAdi) => bekleyenler(d).length + yeniBildirimler(d).length
    + [...talepler(d), ...bildirimler(d)].filter((x) => x.durum !== 'bekliyor' && x.durum !== 'yeni' && sahipMesajiBekliyor(d, x, yonetimAdi)).length;

  NT.personel = {
    c, adi, TALEP_TURLERI, BILDIRIM_TURLERI, IZIN_TURLERI, TALEP_DURUM, BILDIRIM_DURUM, BILDIRIM_KARARLARI, BILDIRIM_SONUC, BIRIMLER, STOK_TURLERI, talepTuru, bildirimTuru, izinTuru, stokTuru, kalemYazi,
    gunEkle, gunSay, kidemYili, yillikHak, izinYili, kisiler, kisiBul, talepler, bildirimler, benimTaleplerim, bekleyenler, yeniBildirimler,
    izinDurumu, takipKodu, talepOzet, dikkatSayisi, mesajlar, sahipMesajiBekliyor,
    SAATLIK_EN_FAZLA, saatMi, izinSaati, saatYazi,
  };
})(typeof window !== 'undefined' ? window : globalThis);
