/*
 * Karşılama ekranı: bütün sistemlerin düğmeleri ve her birinin kısa durumu.
 * Burada kayıt yazılmaz; her modülün tablosu yalnızca özet için okunur. Modüller bağımsızdır, burada sadece yan yana durur.
 */
(function () {
  'use strict';
  const NT = window.NT;
  const { html, render, useState, useEffect } = window.htmPreact;
  const { Ikon, Avatar, GlobalKatman } = NT.ui;
  const K = NT.kabuk;
  const b = NT.baglanti;
  const { t: cevir, DilSecimi, useDil } = NT.dil;
  const { bugun } = NT.c;
  const q = new URLSearchParams(location.search);
  const demo = q.has('demo');
  const demoKim = q.get('kullanici') || 'Farukcan Bey';
  const yonetici = () => demo ? NT.hesap.emirAcabilir(demoKim) : K.yetkili();
  const demoAdres = (adres, ad = q.get('kullanici')) => adres + (ad ? '&kullanici=' + encodeURIComponent(ad) : '');
  const personelTalepleri = () => (demo ? demoAdres(NT.c.adres('personel', { demo: true }) + '&gorunum=yonetim', demoKim) : NT.c.adres('personel') + '&gorunum=yonetim');
  const personelRolu = NT.c.personelRolu();

  /* Numune özeti numune/hesap.js'in kurallarıyla hesaplanır (numune koduna dokunmadan). */
  function numuneOzet(d) {
    const H = NT.hesap;
    const st = H.stok(d);
    const dolu = [...st.dolu.values()].reduce((t, x) => t + (H.buyukKap(x.ambalaj) ? 0 : Math.max(0, x.mevcut)), 0);
    const yolda = d.kayitlar('sevk').filter((s) => s.durum !== 'Gönderildi' && H.sevkEtkili(s)).length;
    return [(NT.dil?.m("Rafta {0} dolu numune", dolu) ?? `Rafta ${dolu} dolu numune`), yolda ? (NT.dil?.m("{0} gönderi hazırlanıyor", yolda) ?? `${yolda} gönderi hazırlanıyor`) : (NT.dil?.t('Bekleyen gönderi yok') ?? 'Bekleyen gönderi yok')];
  }
  function numuneDikkat(d) {
    const n = d.kayitlar('sevk').filter((s) => s.durum === 'Etiket Bekliyor' && NT.hesap.sevkEtkili(s)).length;
    return n ? [{ metin: (NT.dil?.m("{0} gönderi etiket bekliyor", n) ?? `${n} gönderi etiket bekliyor`), sekme: 'gonderiler' }] : [];
  }

  /* dikkat(d): karşılama ekranındaki "dikkat bekleyenler" şeridi için [{ metin, sekme }] (her modülün hesap.js'inde). */
  const MODULLER = [
    ...((demo ? NT.c.tedarikSunumuAcik(q) : NT.c.tedarikYetkili()) ? [{ id: 'tedarik', ad: 'Tedarik Takip', aciklama: 'Sipariş havuzu, alışveriş fişleri, ay sonu faturaları ve ürün karşılaştırması', ikon: 'kutu', hazir: true, sunum: demo,
      ozet: (d) => demo ? [cevir('Yoğun örnek verilerle açılır')] : [NT.dil.m('{0} alışveriş listesi', d.kayitlar('liste').length)] }] : []),
    { id: 'numune', ad: 'Numune Takip', aciklama: 'Numune şişeleri: dolum, müşteriye gönderi, raf sayımı', ikon: 'dolum', hazir: true, ozet: numuneOzet, dikkat: numuneDikkat },
    { id: 'satis', ad: 'Satış Takip', aciklama: 'Sevkiyatlar, müşteriler, partiler, gümrük klipsleri ve satış raporu', ikon: 'sevk', hazir: true, ozet: (d) => NT.satis.ozet(d), dikkat: (d) => NT.satis.dikkat(d) },
    { id: 'su', ad: 'İçme Suyu', aciklama: 'Damacana ve bardak su siparişi, teslimat, fatura kontrolü', ikon: 'damacana', hazir: true, ozet: (d) => NT.su.ozet(d), dikkat: (d) => NT.su.dikkat(d) },
    { id: 'yemek', ad: 'Yemek', aciklama: 'Günlük öğün sayısı, Desbaş menüsü ve ay sonu fatura kontrolü', ikon: 'yemek', hazir: true, ozet: (d) => NT.yemek.ozet(d), dikkat: (d) => NT.yemek.dikkat(d) },
    { id: 'yoklama', ad: 'Yoklama', aciklama: 'Raporlu, izinli günler ve fazla mesai; İK için aylık çizelge', ikon: 'takvim', hazir: true, ozet: (d) => NT.yoklama.ozet(d), dikkat: (d) => NT.yoklama.dikkat(d) },
    { id: 'enerji', ad: 'Enerji', aciklama: 'Elektrik ve doğalgaz: tüketim, maliyet ve birim fiyat karşılaştırması', ikon: 'simsek', hazir: true, ozel: true, ozet: (d) => NT.enerji.ozet(d), dikkat: (d) => NT.enerji.dikkat(d) },
    { id: 'kullanmasu', ad: 'Kullanma Suyu', aciklama: 'Kullanma suyu ve atık su faturaları: tüketim, maliyet ve birim fiyat', ikon: 'dolum', hazir: true, ozel: true, ozet: (d) => NT.kullanmasu.ozet(d), dikkat: (d) => NT.kullanmasu.dikkat(d) },
    /* sunum: bulut tablosu yok; kart doğrudan sunum modunu açar, özet sabittir (context/personel-paneli.md). Personel panelindeki taleplerin yönetim tarafı. */
    { id: 'personel', ad: 'Personel talepleri', aciklama: 'İzin, malzeme, arıza talepleri ve ramak kala / öneri bildirimleri; onaylar ve izin durumu', ikon: 'kisi', hazir: true, sunum: demo,
      adres: personelTalepleri,
      ozet: (d) => (demo || !d ? [cevir('Sunum · örnek verilerle açılır', 'Demo · opens with sample data')]
        : !NT.c.hesap()?.onay ? [cevir('Kendi talepleriniz ve bildirimleriniz', 'Your own requests and reports')]
        : [NT.personel.bekleyenler(d).length ? NT.dil.m('{0} talep karar bekliyor', NT.personel.bekleyenler(d).length) : cevir('Karar bekleyen talep yok', 'No requests awaiting a decision'),
          NT.personel.yeniBildirimler(d).length ? NT.dil.m('{0} yeni bildirim', NT.personel.yeniBildirimler(d).length) : ''].filter(Boolean)) },
  ];
  /* Karşılamanın 1. seviyesi: panel seçimi. Kişisel hesaplar gelince herkes yalnız kendi panelini görecek (context/personel-paneli.md). */
  const panel = new URLSearchParams(location.search).get('panel');
  if (demo && panel === 'yonetim' && NT.personelDemo.personelMi(demoKim)) {
    location.replace(NT.c.adres('personel', { kullanici: demoKim }));
    return;
  }
  // Canlıda personel rolü (mimar değil) yönetim karşılamasına giremez; panel seçimine döner (yetkiyi asıl sunucu uygular).
  if (!demo && panel === 'yonetim' && personelRolu) {
    location.replace(NT.c.adres('portal'));
    return;
  }
  const PANELLER = [
    { id: 'personel', ad: 'Personel', aciklama: 'İzin, malzeme isteği, arıza, ramak kala, öneri ve numune işleri', adres: () => NT.c.adres('personel', { kullanici: demo && NT.personelDemo.personelMi(demoKim) ? demoKim : '' }), sunum: demo },
    { id: 'uretim', ad: 'Üretim', aciklama: 'Üretim kayıtları, hammadde ve son ürün stoku', adres: () => NT.c.adres('portal', { panel: 'uretim', kullanici: q.get('kullanici') }), sunum: demo },
    { id: 'yonetim', ad: 'Yönetim', aciklama: 'Numune, satış, içme suyu, yemek, yoklama, enerji, kullanma suyu ve personel talepleri',
      adres: () => NT.c.adres('portal', { panel: 'yonetim', kullanici: demo && NT.personelDemo.personelMi(demoKim) ? 'Kamil' : q.get('kullanici') }) },
  ].filter((p) => !(p.id === 'yonetim' && personelRolu));

  /* ozel: yalnız yetkililerin (Kamil, Farukcan) gördüğü sistem; diğerlerinde kartı, özeti ve uyarıları hiç yüklenmez. */
  // Sunum modunda yalnız örnek içerik vardır; yeni modülün görseli de incelenebilir.
  /* Kişiye özel yetki (2.2): "yok" olan modülün kartı hiç görünmez; "personel" olan kart personel görünümünü açar ve yönetim
     özeti yerine sabit bir not gösterir (sunucu da bu hesaba yalnız personel düzeyinde veri verir). */
  const kisiyeGore = (m) => (NT.c.modulYetki(m.id) !== 'personel' ? m : {
    ...m, adres: () => NT.c.adres(m.id) + '&gorunum=personel', dikkat: () => [],
    ozet: () => [cevir('Personel görünümü: günün menüsü ve kendi öğününüz', 'Staff view: today’s menu and your own meals')],
  });
  const gorunen = () => MODULLER.filter((m) => (!m.ozel || K.yetkili() || demo) && (demo || NT.c.modulYetki(m.id) !== 'yok')).map((m) => (demo ? m : kisiyeGore(m)));

  /* Sunum modunda şerit nasıl göründüğü anlaşılsın diye örnek uyarılar (gerçek veri değildir). */
  function demoDikkat() {
    const gecen = new Date(); gecen.setDate(1); gecen.setMonth(gecen.getMonth() - 1);
    const ay = gecen.toLocaleDateString(NT.dil.yerel(), { month: 'long', year: 'numeric' }).replace(/^./, (h) => h.toLocaleUpperCase('tr'));
    return { satis: [{ metin: '1 sevkiyatta eksik belge', sekme: 'sevkiyatlar' }], su: [{ metin: '2 ayın su faturası girilmedi', sekme: 'faturalar' }],
      yemek: [{ metin: NT.dil.m("{0} yemek faturası girilmedi", ay), sekme: 'faturalar' }] };
  }

  /* Bayramlarda ve millî günlerde selam değişir (tatil listesi ortak/tatiller.js'ten). */
  const MILLI = {
    '04-23': 'Ulusal Egemenlik ve Çocuk Bayramımız kutlu olsun', '05-01': 'Emek ve Dayanışma Günü kutlu olsun',
    '05-19': 'Atatürk’ü Anma, Gençlik ve Spor Bayramımız kutlu olsun', '07-15': '15 Temmuz Demokrasi ve Millî Birlik Günü',
    '08-30': 'Zafer Bayramımız kutlu olsun', '10-29': 'Cumhuriyet Bayramımız kutlu olsun', '11-10': '10 Kasım · Atatürk’ü saygı ve özlemle anıyoruz',
  };
  function ozelGun(t) {
    const T = NT.tatil;
    const ad = T.tatil(t) || '';
    const arife = T.yarimGun(t);
    const dini = (ad.match(/(Ramazan|Kurban) Bayramı \d+\. gün/) || [])[0];
    if (dini) return { selam: 'İyi bayramlar', not: dini };
    if (t.slice(5) === '01-01') return { selam: 'Mutlu yıllar', not: 'Yeni yılınız kutlu olsun' };
    if (MILLI[t.slice(5)]) return { not: MILLI[t.slice(5)] };
    if (arife) return { not: /Ramazan|Kurban/.test(arife) ? `${cevir(arife)} · ${cevir('Şimdiden iyi bayramlar', 'Happy holidays in advance')}` : arife };
    return null;
  }

  /* Uyarı hesabı bozulursa kartın özeti yine görünsün. */
  function ozetAl(m, d) {
    try { return m.ozet(d); } catch (e) { console.warn(m.id, 'özet', e); return []; }
  }
  function dikkatAl(m, d) {
    try { return m.dikkat ? m.dikkat(d) : []; } catch (e) { console.warn(m.id, 'dikkat', e); return []; }
  }

  /* Her hazır modülün deposunu salt okunur açar; önce bu bilgisayardaki son kopyayla, sonra buluttan güncel özet. */
  function useOzetler() {
    const [ozet, setOzet] = useState({});
    useEffect(() => {
      if (demo || !b.kod) return undefined;
      let bitti = false;
      const yaz = (id, v) => !bitti && setOzet((o) => ({ ...o, [id]: v }));
      for (const m of gorunen().filter((x) => x.hazir && x.ozet && !x.sunum)) {
        (async () => {
          const d = b.depoOlustur(m.id, b.kod, b.kullanici);
          try {
            const kayitli = await d.onbellek.al().catch(() => null);
            if (kayitli && kayitli.olaylar) { for (const e of kayitli.olaylar) d.ekle(e); d.sonSira = kayitli.sonSira || 0; d.yenidenHesapla(); yaz(m.id, { d, eski: true }); }
            d.cevrimici = true;
            await d.tara();
            yaz(m.id, d.hata && !d.olaylar.size ? { hata: d.hata } : { d, eski: !!d.hata });
          } catch (e) { yaz(m.id, { hata: e.message }); }
        })();
      }
      return () => { bitti = true; };
    }, [b.kod]);
    return ozet;
  }

  /* Banttaki saat: dakikada bir yenilenir (selam da saate göre değiştiği için onu da tazeler). */
  function useSimdi() {
    const [simdi, setSimdi] = useState(() => new Date());
    useEffect(() => { const t = setInterval(() => setSimdi(new Date()), 15000); return () => clearInterval(t); }, []);
    return simdi;
  }

  /* Bantın arka planındaki süs: yumuşak dalgalar ve yaprak çizgileri (yalnızca görünüm). */
  const BANT_SUS = html`<svg class="pt-bant-sus" viewBox="0 0 1440 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 250 C 260 190 520 300 780 240 S 1240 170 1440 220 L1440 320 L0 320 Z" fill="currentColor" opacity=".07" />
    <path d="M0 285 C 320 240 640 320 960 270 S 1300 250 1440 265 L1440 320 L0 320 Z" fill="currentColor" opacity=".06" />
    <g fill="none" stroke="currentColor" stroke-width="1.4" opacity=".16">
      <path d="M1180 40 C 1270 40 1330 100 1330 190 C 1240 190 1180 130 1180 40 Z" />
      <path d="M1180 40 L1330 190" />
      <path d="M1300 -10 C 1370 -10 1420 40 1420 110 C 1350 110 1300 60 1300 -10 Z" />
      <path d="M1300 -10 L1420 110" />
    </g>
    <g fill="currentColor" opacity=".12"><circle cx="1090" cy="70" r="5" /><circle cx="1130" cy="150" r="3" /><circle cx="1040" cy="190" r="4" /><circle cx="1400" cy="200" r="3" /></g>
  </svg>`;

  /* Bandın altındaki şerit: bütün sistemlerde dikkat bekleyen işler; tıklanınca ilgili sistemin ilgili sayfası açılır. */
  function DikkatSeridi({ ozet, talepler }) {
    const acik = gorunen();
    const listeler = demo ? demoDikkat() : Object.fromEntries(acik.map((m) => [m.id, ozet[m.id]?.d ? dikkatAl(m, ozet[m.id].d) : []]));
    const isler = acik.flatMap((m) => (listeler[m.id] || []).map((x) => ({ ...x, m })));
    const hepsiGeldi = demo || acik.every((m) => m.sunum || (ozet[m.id] && !ozet[m.id].hata));
    const sayi = isler.length + Number(talepler.length > 0);
    if (!sayi && !hepsiGeldi) return null;
    return html`<div class="pt-dikkat" role="status">
      ${sayi ? html`<span class="pt-dikkat-bas"><${Ikon} ad="uyari" boyut=${15} />${cevir("Dikkat bekleyen")} ${sayi}</span>
        ${talepler.length > 0 && html`<a class="pt-dikkat-cip pt-dikkat-oncelik" href=${personelTalepleri() + '#/onaylar'}
          title=${talepler.slice(0, 3).map((t) => `${t.sahip} · ${NT.personel.talepOzet(t)}`).join('\n')}>
          <span class="pt-dikkat-ikon"><${Ikon} ad="uyari" boyut=${15} /></span>
          ${cevir('{0} personel talebi karar bekliyor', 'Staff requests awaiting a decision: {0}').replace('{0}', talepler.length)}
          <${Ikon} ad="ok" boyut=${15} />
        </a>`}
        ${isler.map((x, i) => html`<a class="pt-dikkat-cip" style=${{ '--i': i }} href=${NT.c.adres(x.m.id, { kullanici: q.get('kullanici') }) + '#/' + x.sekme} title=${cevir(x.m.ad) + ' › ' + cevir(x.metin)}>
          <span class=${'pt-dikkat-ikon pt-' + x.m.id}><${Ikon} ad=${x.m.ikon} boyut=${14} /></span>${cevir(x.metin)}<${Ikon} ad="ok" boyut=${14} /></a>`)}`
      : html`<span class="pt-dikkat-bas tamam"><${Ikon} ad="tik" boyut=${15} />${cevir("Her şey yolunda · dikkat bekleyen bir iş yok")}</span>`}
    </div>`;
  }

  /* Personel tablosu: sunumda paylaşılan örnek depo, canlıda bulut deposu (salt okunur açılır, 30 sn'de bir taranır; duyuru yazılabilir). */
  function personelDeposuAc() {
    if (demo) return NT.personelDemo.depoAc(demoKim);
    const d = b.depoOlustur('personel', b.kod, b.kullanici);
    let zaman;
    const asilKapat = d.kapat ? d.kapat.bind(d) : () => {};
    d.kapat = () => { clearTimeout(zaman); asilKapat(); };
    return (async () => {
      const kayitli = await d.onbellek.al().catch(() => null);
      if (kayitli && kayitli.olaylar) { for (const e of kayitli.olaylar) d.ekle(e); d.sonSira = kayitli.sonSira || 0; d.yenidenHesapla(); }
      d.cevrimici = true;
      const dongu = async () => { await d.tara().catch(() => {}); zaman = setTimeout(dongu, 30000); };
      dongu();
      return d;
    })();
  }

  function useDuyurular(talepleriGoster = false) {
    const [depo, setDepo] = useState(null);
    const [sonuc, setSonuc] = useState({ liste: [], bekleyenTalepler: [] });
    useEffect(() => {
      if (!demo && b.durum !== 'hazir') return undefined;
      let aktif = true;
      let kapat;
      personelDeposuAc().then((d) => {
        if (!aktif) { d.kapat(); return; }
        const yenile = () => {
          const aktifler = d.kayitlar('duyuru').filter(duyuruYayinda).sort((a, b) => b._olusturma - a._olusturma);
          setSonuc({
            liste: aktifler,
            bekleyenTalepler: talepleriGoster ? NT.personel.bekleyenler(d) : [],
          });
        };
        const birak = d.abone(yenile);
        kapat = () => { birak(); d.kapat(); };
        yenile();
        setDepo(d);
      }).catch(console.error);
      return () => { aktif = false; kapat?.(); };
    }, [talepleriGoster]);
    return { depo, ...sonuc };
  }

  /* Süreli duyuru (2.1): yönetici yayın süresini seçer. Bitiş günü dahil yayında kalır; "3 gün" bugün + 2 gün demektir.
     bitis boşsa duyuru süresizdir (eski duyurular da böyle okunur). Süresi dolan duyuru kayıttan silinmez, yalnız panoda gösterilmez. */
  const SURE_SECENEKLERI = [
    { id: '3gun', tr: '3 Gün', en: '3 Days', gun: 3 },
    { id: '1hafta', tr: '1 Hafta', en: '1 Week', gun: 7 },
    { id: '2hafta', tr: '2 Hafta', en: '2 Weeks', gun: 14 },
    { id: '1ay', tr: '1 Ay', en: '1 Month', gun: 30 },
    { id: 'suresiz', tr: 'Süresiz', en: 'No expiry' },
    { id: 'ozel', tr: 'Özel tarih', en: 'Custom date' },
  ];
  /* Sunucu kuralı (olay_ekle): duyuruyu yönetim kadrosu, sistem mimarı ve onay yetkilisi yazar. */
  const duyuruYazabilir = () => { const h = NT.c.hesap(); return demo ? !NT.c.personelGorunumu() : !!h && (h.rol === 'yonetici' || h.mimar || h.onay); };
  const duyuruBitis = (x) => (Array.isArray(x.bitis) ? x.bitis[0] : x.bitis) || '';
  const duyuruYayinda = (x) => { const bit = duyuruBitis(x); return !bit || bit >= bugun(); };

  function bitisHesapla(sure, ozel) {
    const s = SURE_SECENEKLERI.find((x) => x.id === sure);
    if (s?.gun) return NT.c.gunEkle(bugun(), s.gun - 1);
    return sure === 'ozel' ? ozel || '' : '';
  }

  function duyuruKalanBilgisi(duyuru) {
    const bitis = duyuruBitis(duyuru);
    if (!bitis) return { tip: 'suresiz', metin: cevir('Süresiz', 'No expiry') };
    const fark = NT.c.gunFarki(bugun(), bitis);
    if (fark < 0) return { tip: 'doldu', metin: cevir('Süresi doldu', 'Expired') };
    if (fark === 0) return { tip: 'son-gun', metin: cevir('Bugün son gün', 'Last day today') };
    if (fark === 1) return { tip: 'yarin', metin: cevir('Yarın son gün', 'Last day tomorrow') };
    return { tip: 'kalan', metin: NT.dil.m('{0} gün kaldı', fark + 1) };
  }

  /* Süre düğmeleri: yeni duyuru formunda ve yöneticinin duyuru ayrıntısındaki "Süreyi değiştir" bölümünde ortak. */
  function SureSecimi({ sure, setSure, ozelTarih, setOzelTarih }) {
    const bitis = bitisHesapla(sure, ozelTarih);
    return html`<div class="alan s12 pt-sure-alan">
      <span id="pt-sure-etiket">${cevir('Yayın süresi', 'Publication duration')}</span>
      <div class="pt-duyuru-sure-secimi" role="group" aria-labelledby="pt-sure-etiket">
        ${SURE_SECENEKLERI.map((s) => html`<button type="button" key=${s.id} aria-pressed=${sure === s.id}
          class=${'pt-sure-dugme' + (sure === s.id ? ' aktif' : '')} onClick=${() => setSure(s.id)}>${cevir(s.tr, s.en)}</button>`)}
      </div>
      ${sure === 'ozel' && html`<label class="pt-duyuru-ozel-kutu">${cevir('Bitiş tarihi', 'End date')}
        <input type="date" class="girdi" min=${bugun()} value=${ozelTarih} onInput=${(e) => setOzelTarih(e.target.value)} /></label>`}
      <small class="soluk pt-duyuru-sure-bilgi">
        ${sure === 'suresiz' ? cevir('Duyuru siz kaldırana kadar panoda yayında kalır.', 'The announcement stays on the board until removed.')
          : bitis ? html`<${Ikon} ad="takvim" boyut=${13} /> ${cevir('Son yayında kalma tarihi:', 'Expires on:')} <b>${NT.c.tarihYaz(bitis)}</b>`
          : cevir('Lütfen bir bitiş tarihi belirleyin.', 'Please select an end date.')}
      </small>
    </div>`;
  }

  /* Yöneticinin duyuru ayrıntısındaki süre düzenleme: alan bazında yazılır (yalnız bitis ve sure değişir). Erken kaldırma bitişi düne çeker. */
  function DuyuruSureDuzenle({ duyuru, depo, kapat }) {
    const [acik, setAcik] = useState(false);
    const ilkSure = (Array.isArray(duyuru.sure) ? duyuru.sure[0] : duyuru.sure) || (duyuruBitis(duyuru) ? 'ozel' : 'suresiz');
    const [sure, setSure] = useState(SURE_SECENEKLERI.some((x) => x.id === ilkSure) ? ilkSure : 'ozel');
    const [ozelTarih, setOzelTarih] = useState(duyuruBitis(duyuru));
    const [kaldirSor, setKaldirSor] = useState(false);
    const [bekle, setBekle] = useState(false);
    const [hata, setHata] = useState('');
    async function yaz(v, sonra) {
      setBekle(true); setHata('');
      try { await depo.kaydet([{ c: 'duyuru', k: duyuru.id, v }]); sonra(); }
      catch { setHata(cevir('Duyuru kaydedilemedi. Tekrar deneyin.', 'Could not save the announcement. Try again.')); }
      finally { setBekle(false); }
    }
    const bitis = bitisHesapla(sure, ozelTarih);
    const gecerli = sure !== 'ozel' || !!ozelTarih;
    return html`<div class="pt-duyuru-yonetim">
      ${acik ? html`<div class="form-izgara">
          <${SureSecimi} sure=${sure} setSure=${setSure} ozelTarih=${ozelTarih} setOzelTarih=${setOzelTarih} />
          <div class="pt-duyuru-yonetim-dugmeler s12">
            <button type="button" class="d" onClick=${() => setAcik(false)} disabled=${bekle}>${cevir('Vazgeç', 'Cancel')}</button>
            <button type="button" class="d ana-d" disabled=${bekle || !gecerli} onClick=${() => yaz({ sure, bitis }, kapat)}>${cevir('Süreyi kaydet', 'Save duration')}</button>
          </div></div>`
        : html`<div class="pt-duyuru-yonetim-dugmeler">
          <button type="button" class="d" onClick=${() => { setAcik(true); setKaldirSor(false); }}><${Ikon} ad="takvim" boyut=${15} />${cevir('Süreyi değiştir', 'Change duration')}</button>
          ${kaldirSor
            ? html`<button type="button" class="d tehlike" disabled=${bekle} onClick=${() => yaz({ bitis: NT.c.gunEkle(bugun(), -1) }, kapat)}>${cevir('Evet, panodan kaldır', 'Yes, remove from board')}</button>`
            : html`<button type="button" class="d" onClick=${() => setKaldirSor(true)}>${cevir('Yayından kaldır', 'Remove from board')}</button>`}
        </div>`}
      ${hata && html`<p role="alert" class="hata-yazi">${hata}</p>`}
    </div>`;
  }

  function DuyuruFormu({ depo, kapat }) {
    const [baslik, setBaslik] = useState('');
    const [metin, setMetin] = useState('');
    const [sure, setSure] = useState('1hafta');
    const [ozelTarih, setOzelTarih] = useState('');
    const [hata, setHata] = useState('');
    const [bekle, setBekle] = useState(false);
    const [gorsel, setGorsel] = useState(null);
    function gorselSec(e) {
      const dosya = e.target.files[0];
      setHata('');
      if (dosya && !/^image\/(jpeg|png|webp)$/.test(dosya.type)) {
        e.target.value = '';
        setGorsel(null);
        setHata(cevir('JPG, PNG veya WebP görseli seçin.', 'Choose a JPG, PNG or WebP image.'));
        return;
      }
      setGorsel(dosya || null);
    }
    async function kaydet(e) {
      e.preventDefault();
      if (bekle || !baslik.trim() || !metin.trim()) return;
      if (sure === 'ozel' && !ozelTarih) {
        setHata(cevir('Lütfen bir bitiş tarihi seçin.', 'Please choose an expiry date.'));
        return;
      }
      setBekle(true);
      try {
        const kucuk = gorsel && await NT.ui.resimKucult(gorsel, 1600);
        if (kucuk && kucuk.size > 8 * 1024 * 1024) {
          setHata(cevir('Görsel en fazla 8 MB olabilir.', 'The image can be up to 8 MB.'));
          return;
        }
        const ek = kucuk && await depo.ekYaz(kucuk);
        const bitis = bitisHesapla(sure, ozelTarih);
        const ozet = metin.trim().replace(/\s+/g, ' ');
        await depo.kaydet([{ c: 'duyuru', k: NT.c.uid(), v: {
          baslik: [baslik.trim()], ozet: [ozet.length > 100 ? ozet.slice(0, 99) + '…' : ozet],
          metin: [metin.trim()], tarih: bugun(), sure, ...(bitis && { bitis }), ...(ek && { gorsel: ek }),
        } }]);
        kapat();
      } catch {
        setHata(cevir('Duyuru kaydedilemedi. Tekrar deneyin.', 'Could not save the announcement. Try again.'));
      } finally { setBekle(false); }
    }
    return html`<${NT.ui.Modal} baslik=${cevir('Yeni duyuru', 'New announcement')} kapat=${kapat}
      alt=${html`<button type="submit" form="pt-duyuru-form" class="d ana-d" disabled=${bekle || !baslik.trim() || !metin.trim()}>${cevir('Duyuruyu yayınla', 'Post announcement')}</button>`}>
      <form class="modal-ic form-izgara" id="pt-duyuru-form" onSubmit=${kaydet}>
        <label class="alan s12">${cevir('Başlık', 'Title')}<input class="girdi" maxLength="100" value=${baslik} onInput=${(e) => setBaslik(e.target.value)} required /></label>
        <${SureSecimi} sure=${sure} setSure=${setSure} ozelTarih=${ozelTarih} setOzelTarih=${setOzelTarih} />
        <label class="alan s12">${cevir('Duyuru metni', 'Announcement text')}<textarea class="girdi" rows="5" maxLength="2000" value=${metin} onInput=${(e) => setMetin(e.target.value)} required /></label>
        <label class="alan s12">${cevir('Görsel (isteğe bağlı)', 'Image (optional)')}<input class="girdi" type="file" accept="image/jpeg,image/png,image/webp" disabled=${bekle} onChange=${gorselSec} /></label>
        ${hata && html`<p role="alert" class="hata-yazi s12">${hata}</p>`}
      </form><//>`;
  }

  function PanelBandi({ baslik, soru, acilisBasligi, children }) {
    const simdi = useSimdi();
    const saat = simdi.getHours();
    const ad = (b.kullanici || '').split(' ')[0];
    const ozel = ozelGun(bugun());
    const tarih = simdi.toLocaleDateString(NT.dil.yerel(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const saatYazi = simdi.toLocaleTimeString(NT.dil.yerel(), { hour: '2-digit', minute: '2-digit' });
    return html`<header class="pt-bant">
        ${BANT_SUS}
        <div class="pt-bant-ic">
          <div class="pt-ust">
            <a class="pt-marka" href=${NT.ui.panelSecimiAdresi()} title=${cevir('Paneller', 'Panels')}>
              <span class="pt-logo-kutu"><img src="uygulama/ortak/logo.svg" alt="SKYHEM" class="pt-logo" /></span>
              <span class="pt-marka-yazi"><b>${cevir("SKYHEM Takip")}</b><small>${cevir("Kimya · İş takip sistemleri")}</small></span>
            </a>
            <span style="flex:1" />
            <span class="pt-saat" title=${tarih}><${Ikon} ad="saat" boyut=${15} />${saatYazi}</span>
            <${DilSecimi} /><${K.TemaDugmesi} />
            <span class="pt-kisi"><${Avatar} ad=${(demo ? demoKim : b.kullanici) || '?'} kucuk />${demo ? demoKim : b.kullanici}</span>
          </div>
          <div class="pt-selam">
            <a class="pt-panel-geri" href=${NT.c.adres('portal', { kullanici: q.get('kullanici') })}><${Ikon} ad="geri" boyut=${14} />${cevir('Paneller', 'Panels')} · <b>${baslik}</b></a>
            ${ozel && html`<span class="pt-ozel-gun"><${Ikon} ad="takvim" boyut=${14} />${cevir(ozel.not)}</span>`}
            <h1>${acilisBasligi || (cevir((ozel && ozel.selam) || (saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar')) + (ad && !demo ? ', ' + ad : '') + '.')}</h1>
            <p>${tarih} ${soru}</p>
          </div>
          ${children}
        </div>
      </header>`;
  }

  function ModulKarti({ modul: m, sira, ac, children }) {
    return html`<button type="button" class=${'pt-kart' + (m.hazir ? '' : ' yakinda')} data-modul=${m.id} style=${{ '--i': sira }} onClick=${ac} disabled=${!m.hazir}>
      <span class=${'pt-ikon pt-' + m.id}><${Ikon} ad=${m.ikon} boyut=${30} /></span>
      <span class="pt-baslik">${cevir(m.ad)}${!m.hazir && html`<span class="rozet">${cevir('Hazırlanıyor')}</span>`}</span>
      <span class="pt-aciklama">${cevir(m.aciklama)}</span>
      <span class="pt-ozet">${children}</span>
      ${m.hazir && html`<span class="pt-git">${cevir('Aç')} <${Ikon} ad="ok" boyut=${16} /></span>`}
    </button>`;
  }

  function Portal() {
    // 2.1: bekleyen personel talepleri yalnız onay yetkilisine gösterilir (sunucu da yalnız ona verir).
    const { depo: duyuruDeposu, bekleyenTalepler } = useDuyurular(demo ? yonetici() : !!NT.c.hesap()?.onay);
    const [yeniDuyuru, setYeniDuyuru] = useState(false);
    const ozet = useOzetler();
    const git = (m) => { if (m.hazir) location.href = m.adres ? m.adres() : demo ? demoAdres(NT.c.adres(m.id)) : NT.c.adres(m.id); };
    return html`<div class="pt-sayfa pt-yonetim">
      ${demo && html`<div class="sunum-seridi" role="alert"><${Ikon} ad="uyari" boyut=${16} /><span><b>${cevir("SUNUM MODU")}</b> ${cevir('· Sistemler örnek verilerle açılır.', '· Trackers open with sample data.')}</span><a href=${NT.c.adres(b.modul.id, { demo: false })}>${cevir("Gerçek verilerle aç →")}</a></div>`}
      <${PanelBandi} baslik=${cevir('Yönetim paneli', 'Management panel')} soru=${cevir('· Hangi sisteme gireceksiniz?')}>
        <${DikkatSeridi} ozet=${ozet} talepler=${bekleyenTalepler} /><//>
      <main class="pt-icerik">
        ${duyuruDeposu && html`<div class="pt-duyuru-eylem"><button class="d" onClick=${() => setYeniDuyuru(true)}><${Ikon} ad="arti" boyut=${16} />${cevir('Yeni duyuru', 'New announcement')}</button></div>`}
        <div class="pt-kartlar">${gorunen().map((m, i) => {
          const o = ozet[m.id];
          return html`<${ModulKarti} key=${m.id} modul=${m} sira=${i} ac=${() => git(m)}>
            ${!m.hazir ? '' : demo || m.sunum ? html`<span class="soluk">${m.sunum ? m.ozet()[0] : cevir("Örnek verilerle açılır")}</span>`
              : !o ? html`<span class="soluk">${cevir("Yükleniyor…")}</span>` : o.hata ? html`<span class="pt-hata">${o.hata}</span>`
              : ozetAl(m, o.d).map((s, i) => html`<span class=${i ? 'soluk' : ''}>${cevir(s)}</span>`)}
          <//>`;
        })}</div>
        <p class="pt-not">${cevir('Tek hesapla bütün sistemlere girersiniz: ad soyad ve şifreniz her yerde geçerlidir, yalnız yetkili olduğunuz sistemleri görürsünüz. Kayıtlar bulutta tutulur, bütün cihazlarda eşitlenir.', 'One account for every tracker: sign in with your name and password, and you see only the trackers you are authorised for. Records are kept in the cloud and sync across all devices.')}${window.NT_SURUM_AKTIF ? ` · ${cevir('Program sürümü')} ${NT.c.surumYaz(window.NT_SURUM_AKTIF.surum)}` : ''}</p>
      </main>
      ${yeniDuyuru && html`<${DuyuruFormu} depo=${duyuruDeposu} kapat=${() => setYeniDuyuru(false)} />`}
    </div>`;
  }

  function UretimPaneli() {
    const moduller = [
      { id: 'uretim-kayit', modul: 'uretim', ad: 'Üretim Kayıtları', aciklama: 'Partiler, üretim formları, hammadde kabulü ve vardiya devri',
        ikon: 'belge', hazir: true, ozet: 'Üretim formları ve partiler' },
      { id: 'uretim-stok', modul: 'uretimstok', ad: 'Üretim Stoku', aciklama: 'İsotank bakiyeleri, batch’ler, IBC’ler ve variller',
        ikon: 'stok', hazir: true, ozet: 'CTO · Gliserin · Son ürün' },
    ];
    return html`<div class="pt-sayfa pt-yonetim pt-uretim">
      ${demo && html`<div class="sunum-seridi" role="alert"><${Ikon} ad="uyari" boyut=${16} /><span><b>${cevir('SUNUM MODU')}</b></span></div>`}
      <${PanelBandi} baslik=${cevir('Üretim paneli')} acilisBasligi=${cevir('Üretim')} soru=${cevir('· Hangi modülü açacaksınız?')} />
      <main class="pt-icerik"><div class="pt-kartlar pt-uretim-kartlar">
        ${moduller.map((m, i) => html`<${ModulKarti} key=${m.id} modul=${m} sira=${i}
          ac=${() => { location.href = NT.c.adres(m.modul, { kullanici: q.get('kullanici') }); }}>
          <span class="soluk">${cevir(m.ozet)}</span><//>`)}
      </div></main>
    </div>`;
  }

  /* 1. seviye: Personel / Yönetim seçimi (aynı bant ve kart görünümü). */
  /* Örnek duyurular personel/demo.js'te (personel paneli de aynı listeyi gösterir). */
  const ORNEK_DUYURULAR = NT.personelDemo.ORNEK_DUYURULAR;

  function DuyuruGorseli({ duyuru, depo, detay = false }) {
    const [url, setUrl] = useState('');
    const dosya = duyuru.gorsel?.dosya;
    useEffect(() => {
      if (!depo || !dosya) return undefined;
      let aktif = true;
      let adres;
      setUrl('');
      depo.ekOku(dosya).then((blob) => {
        if (!aktif || !blob) return;
        adres = URL.createObjectURL(blob);
        setUrl(adres);
      }).catch(() => {});
      return () => { aktif = false; if (adres) URL.revokeObjectURL(adres); };
    }, [depo, dosya]);
    const sinif = detay ? 'pt-duyuru-tam-gorsel' : 'pt-duyuru-onizleme';
    if (duyuru.ornekGorsel) return html`<span class=${sinif + ' pt-duyuru-ornek-gorsel'} aria-hidden="true" />`;
    if (!url) return null;
    return html`<img class=${sinif} src=${url} alt=${detay ? duyuru.gorsel.ad : ''} decoding="async" />`;
  }

  function PanelSecimi() {
    const { depo, liste } = useDuyurular();
    const [duyuru, setDuyuru] = useState(null);
    const simdi = useSimdi();
    const saat = simdi.getHours();
    const ad = (b.kullanici || '').split(' ')[0];
    const tarih = simdi.toLocaleDateString(NT.dil.yerel(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const gorunenDuyurular = [...liste, ...(demo ? ORNEK_DUYURULAR : [])].filter(duyuruYayinda);
    return html`<div class="pt-sayfa pt-paneller">
      ${demo && html`<div class="sunum-seridi" role="alert"><${Ikon} ad="uyari" boyut=${16} /><span><b>${cevir("SUNUM MODU")}</b> ${cevir('· Sistemler örnek verilerle açılır.', '· Trackers open with sample data.')}</span><a href=${NT.c.adres('portal', { demo: false })}>${cevir("Gerçek verilerle aç →")}</a></div>`}
      <header class="pt-bant">${BANT_SUS}<div class="pt-bant-ic">
        <div class="pt-ust"><a class="pt-marka" href=${NT.ui.panelSecimiAdresi()} title=${cevir('Paneller', 'Panels')}><span class="pt-logo-kutu"><img src="uygulama/ortak/logo.svg" alt="SKYHEM" class="pt-logo" /></span>
          <span class="pt-marka-yazi"><b>${cevir("SKYHEM Takip")}</b><small>${cevir("Kimya · İş takip sistemleri")}</small></span></a>
          <span style="flex:1" /><${DilSecimi} /><${K.TemaDugmesi} />${!demo && html`<span class="pt-kisi"><${Avatar} ad=${b.kullanici || '?'} kucuk />${b.kullanici}</span>`}</div>
        <div class="pt-selam"><h1>${cevir(saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar')}${ad && !demo ? ', ' + ad : ''}.</h1>
          <p>${tarih} ${cevir('· Hangi panele gireceksiniz?', '· Which panel do you want to open?')}</p></div>
      </div></header>
      <main class="pt-icerik"><div class="pt-kartlar pt-panel-kartlar">${PANELLER.map((p, i) => html`<button class="pt-kart" data-modul=${'panel-' + p.id} style=${{ '--i': i }} onClick=${() => { location.href = p.adres(); }}>
          <span class="pt-baslik">${cevir(p.ad, { personel: 'Staff', uretim: 'Production', yonetim: 'Management' }[p.id])}${p.sunum && html` <span class="rozet">${cevir('Sunum', 'Demo')}</span>`}</span>
          <span class="pt-aciklama">${cevir(p.aciklama)}</span>
          <span class="pt-ozet"><span class="soluk">${p.sunum ? cevir('Örnek verilerle açılır', 'Opens with sample data') : { personel: cevir('Talepleriniz, bildirimleriniz ve işleriniz', 'Your requests, reports and tasks'), uretim: cevir('Üretim formları ve partiler', 'Production forms and batches') }[p.id] || cevir('Bugün kullandığınız sistemler', 'The trackers you use today')}</span></span>
          <span class="pt-git">${cevir("Aç")} <${Ikon} ad="ok" boyut=${16} /></span></button>`)}</div>
        <section class="pt-duyurular" aria-labelledby="pt-duyuru-baslik">
          <div class="pt-duyurular-ust-bar">
            <div class="pt-duyurular-baslik-sarmal">
              <h2 id="pt-duyuru-baslik"><${Ikon} ad="bilgi" boyut=${18} />${cevir('Duyuru panosu', 'Notice board')}</h2>
              ${gorunenDuyurular.length ? html`<span class="pt-duyuru-adet-rozet">${NT.dil.m('{0} duyuru', gorunenDuyurular.length)}</span>` : ''}
            </div>
          </div>
          ${gorunenDuyurular.length ? html`<ul>${gorunenDuyurular.map((x) => {
            const kalan = duyuruKalanBilgisi(x);
            return html`<li key=${x.id || (Array.isArray(x.baslik) ? x.baslik[0] : x.baslik)}>
              <button type="button" class="pt-duyuru-kart" onClick=${() => setDuyuru(x)}>
                <div class="pt-duyuru-kart-ust">
                  <span class="pt-duyuru-tarih"><time dateTime=${x.tarih}>${NT.c.tarihYaz(x.tarih)}</time></span>
                  <span class=${'pt-duyuru-kalan ' + kalan.tip}>${kalan.metin}</span>
                </div>
                <div class="pt-duyuru-govde">
                  <span class="pt-duyuru-metinler">
                    <b class="pt-duyuru-baslik">${cevir(...(Array.isArray(x.baslik) ? x.baslik : [x.baslik]))}</b>
                    <small class="pt-duyuru-ozet">${cevir(...(Array.isArray(x.ozet) ? x.ozet : [x.ozet || x.metin || '']))}</small>
                  </span>
                  <${DuyuruGorseli} duyuru=${x} depo=${depo} />
                </div>
                <div class="pt-duyuru-kart-alt">
                  <span class="pt-duyuru-git">${cevir('Görüntüle', 'View')} <${Ikon} ad="ok" boyut=${14} /></span>
                </div>
              </button>
            </li>`;
          })}</ul>`
          : html`<div class="pt-duyuru-bos"><${Ikon} ad="bilgi" boyut=${22} /><p>${cevir('Henüz duyuru yok.', 'No announcements yet.')}</p></div>`}
        </section>
      </main>
      <footer class="pt-not">${cevir('Paneller aynı kayıtlarla çalışır; herkes hesabının yetkisindeki panelleri görür.', 'The panels share the same records; everyone sees the panels their account allows.')}${window.NT_SURUM_AKTIF ? ` · ${cevir('Program sürümü')} ${NT.c.surumYaz(window.NT_SURUM_AKTIF.surum)}` : ''}</footer>
      ${duyuru && html`<${NT.ui.Modal} baslik=${cevir(...(Array.isArray(duyuru.baslik) ? duyuru.baslik : [duyuru.baslik]))} kapat=${() => setDuyuru(null)}>
        <div class="modal-ic pt-duyuru-detay-icerik">
          <div class="pt-duyuru-detay-bilgi">
            <time class="soluk kucuk" dateTime=${duyuru.tarih}><${Ikon} ad="takvim" boyut=${13} /> ${NT.c.tarihYaz(duyuru.tarih)}</time>
            <span class=${'pt-duyuru-kalan ' + duyuruKalanBilgisi(duyuru).tip}>${duyuruKalanBilgisi(duyuru).metin}</span>
          </div>
          <p class="pt-duyuru-metin">${cevir(...(Array.isArray(duyuru.metin) ? duyuru.metin : [duyuru.metin || duyuru.ozet]))}</p>
          <${DuyuruGorseli} key=${duyuru.id || (Array.isArray(duyuru.baslik) ? duyuru.baslik[0] : duyuru.baslik)} duyuru=${duyuru} depo=${depo} detay />
          ${depo && duyuruYazabilir() && !String(duyuru.id || '').startsWith('ornek-') && html`<${DuyuruSureDuzenle} key=${duyuru.id} duyuru=${duyuru} depo=${depo} kapat=${() => setDuyuru(null)} />`}
        </div><//>`}
    </div>`;
  }

  function Kok() {
    useDil();
    const [, y] = useState(0);
    // Abone olduktan sonra bir kez yenile: baslat() bu effect'ten önce bitmiş olabilir (kodu kayıtlı bilgisayarda hemen "hazır" olur).
    useEffect(() => { const birak = b.abone(() => y((x) => x + 1)); y((x) => x + 1); return birak; }, []);
    const Sayfa = panel === 'yonetim' ? Portal : panel === 'uretim' ? UretimPaneli : PanelSecimi;
    const ic = demo || b.durum === 'hazir' ? html`<${Sayfa} />`
      : b.durum === 'basliyor' ? html`<div style="display:grid;place-items:center;height:100vh;color:var(--soluk)">${cevir("Yükleniyor…")}</div>` : html`<${K.Kurulum} />`;
    return html`${ic}<${GlobalKatman} />`;
  }

  render(html`<${Kok} />`, document.getElementById('uygulama'));
  if (!demo) b.baslat();
})();
