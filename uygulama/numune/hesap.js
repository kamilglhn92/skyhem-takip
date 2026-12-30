/* İş kuralları: stok hesabı, alarm, kayıt numarası, WhatsApp sayım metni, eski sistemden aktarım. */
(function (kok) {
  'use strict';
  const NT = (kok.NT = kok.NT || {});
  /* Arayüz dili (Node testlerinde dil modülü yoktur; Türkçe kalır). */
  const M_ = (k, ...a) => (NT.dil ? NT.dil.m(k, ...a) : k.replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? '')));
  const T_ = (k) => (NT.dil ? NT.dil.t(k) : k);
  const { trSirala, sayi, bugun } = NT.c;

  const AMBALAJLAR = [
    { id: '250ml', ad: '250 ml', litre: 0.25 },
    { id: '500ml', ad: '500 ml', litre: 0.5 },
    { id: '1L', ad: '1 L', litre: 1 },
    { id: '5L', ad: '5 L', litre: 5 },
    { id: '10L', ad: '10 L', litre: 10 },
    { id: '20L', ad: '20 L', litre: 20 },
    /* Büyük numune kapları (2.12): yalnız dolum kaynağıdır. Boş ambalaj stoku tutulmaz, dolum hedefi olmaz, müşteriye gönderilmez. */
    { id: 'Varil', ad: 'Varil (200 L)', litre: 200, buyuk: true },
    { id: 'IBC', ad: 'IBC (1000 L)', litre: 1000, buyuk: true },
  ];
  const buyukKap = (id) => AMBALAJLAR.some((a) => a.id === id && a.buyuk);
  const URUNLER = [
    { ad: 'Ecosky 3103', partili: true, alarm: true, kritik: 5 },
    { ad: 'Ecosky 2801', partili: false, alarm: false, kritik: 5 },
    { ad: 'Ecophalt', partili: false, alarm: false, kritik: 5 },
    { ad: 'Ecotall', partili: false, alarm: false, kritik: 5 },
    { ad: 'Talloil pich', partili: false, alarm: false, kritik: 5 },
  ];
  const SEVK_DURUMLARI = ['Karar Aşaması', 'Beklemede', 'Etiket Bekliyor', 'Gönderildi'];
  const GONDERI_SEKILLERI = ['Kargo', 'Elden', 'Kurye'];
  /* Dolumun kaynağı (dolum kaydında kaynakTur + kaynakNo). "Numune": daha büyük bir numune şişesi küçük şişelere bölündü
     (büyük şişenin stoku kendiliğinden düşmez). */
  const DOLUM_KAYNAKLARI = [
    { id: 'IBC', ad: 'IBC', no: 'IBC no / açıklama' },
    { id: 'AcikIBC', ad: 'Açık IBC', no: 'Kaynak IBC' },
    { id: 'Varil', ad: 'Varil', no: 'Varil no / açıklama' },
    { id: 'İsotank', ad: 'İsotank', no: 'İsotank no' },
    { id: 'Numune', ad: 'Büyük numuneden', no: 'Hangi numune? (örn. 5 L, GN-2026-0012)' },
    // Açık kabın üstünü tamamlamada da bu liste kullanılır (Numune hariç).
    { id: 'Diğer', ad: 'Diğer', no: 'Nereden? (örn. reaktör, tank)' },
  ];
  const dolumKaynagi = (r) => {
    const k = DOLUM_KAYNAKLARI.find((x) => x.id === r.kaynakTur);
    return k ? `${k.ad}${r.kaynakNo ? ' · ' + r.kaynakNo : ''}` : '';
  };
  /* Dolumu yapan kişiler (dolum kaydında dolduranlar: [ad, …], 2026-10-15). Liste Yoklama personeli + önceki dolumlarda
     elle eklenen adlar; eski kayıtlarda alan yoktur. */
  const DOLUM_KISILERI = ['Nurettin Durak', 'Kamil Gülhan', 'Onur Özdemir', 'Yusuf Yılmaz', 'Erkan Eser'];
  const dolumKisileri = (depo) => {
    const ek = [...depo.kayitlar('dolum').flatMap((r) => r.dolduranlar || []),
      ...depo.kayitlar('isemri').flatMap((r) => r.yapanlar || [])].filter((a) => a && !DOLUM_KISILERI.includes(a));
    return [...DOLUM_KISILERI, ...[...new Set(ek)].sort((a, b) => a.localeCompare(b, 'tr'))];
  };
  const dolduranYaz = (r) => (r.dolduranlar || []).join(', ');

  /* Stoku etkileyen gönderi mi? İptal edilenler ve açılış sayımından önceki kayıtlar (gecmis: true) etkilemez. */
  const sevkEtkili = (s) => !s.gecmis && !s.iptal;
  const labSevkMi = (s) => s.gonderimAmaci === 'lab';
  const musteriSevkleri = (depo) => depo.kayitlar('sevk').filter((s) => !labSevkMi(s));
  const bosCikisMi = (r) => r?.tur === 'bos' && r.islem === 'bos-cikis';
  /* Dışarıdan gelen numune (2.12): başka bir firmanın gönderdiği dolu kap. Boş şişe ve üretim stokuna dokunmaz.
     Tam dolu geldiyse `fark` kap sayısı kadar artar; kısmen doluysa fark 0 kalır ve `litre` açık kap olarak başlar. */
  const disNumuneMi = (r) => r?.tur === 'dis' && r.islem === 'dis-numune';
  function fiiliTarihGecerli(tarih) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || tarih > bugun()) return false;
    const gun = new Date(tarih + 'T00:00:00Z');
    return !Number.isNaN(gun.getTime()) && gun.toISOString().slice(0, 10) === tarih;
  }
  /* Aynı firmaya yeni gönderide doldurulacak alıcı bilgileri: her alan, o alanı dolu olan en son gönderiden. */
  function firmaBilgisi(depo, firma, haricId) {
    const l = musteriSevkleri(depo).filter((r) => r.firma === firma && r.id !== haricId)
      .sort((a, b) => (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : b._olusturma - a._olusturma));
    const al = (k) => l.find((r) => String(r[k] || '').trim())?.[k] || '';
    return { var: l.length > 0, yetkili: al('yetkili'), telefon: al('telefon'), irtibatDetay: al('irtibatDetay'), adres: al('adres'), ulke: al('ulke') };
  }
  /* Gönderilen toplam hacim (litre): adet × ambalaj litresi. */
  function sevkLitre(depo, kalemler) {
    const amb = new Map(ambalajlar(depo, { hepsi: true }).map((a) => [a.id, sayi(a.litre)]));
    return (kalemler || []).reduce((t, k) => t + sayi(k.adet) * (amb.get(k.ambalaj) || 0), 0);
  }

  /* Ülke listesi: ISO kodlarından tarayıcının Türkçe adlarıyla üretilir. Kayıtta ülkenin Türkçe adı saklanır. */
  /* ISO kodu:uluslararası telefon kodu */
  const ULKE_TEL = Object.fromEntries((
    'AD:376 AE:971 AF:93 AG:1 AL:355 AM:374 AO:244 AR:54 AT:43 AU:61 AZ:994 BA:387 BB:1 BD:880 BE:32 BF:226 BG:359 BH:973 BI:257 BJ:229 ' +
    'BN:673 BO:591 BR:55 BS:1 BT:975 BW:267 BY:375 BZ:501 CA:1 CD:243 CF:236 CG:242 CH:41 CI:225 CL:56 CM:237 CN:86 CO:57 CR:506 CU:53 ' +
    'CV:238 CY:357 CZ:420 DE:49 DJ:253 DK:45 DM:1 DO:1 DZ:213 EC:593 EE:372 EG:20 ER:291 ES:34 ET:251 FI:358 FJ:679 FM:691 FR:33 GA:241 ' +
    'GB:44 GD:1 GE:995 GH:233 GM:220 GN:224 GQ:240 GR:30 GT:502 GW:245 GY:592 HK:852 HN:504 HR:385 HT:509 HU:36 ID:62 IE:353 IL:972 IN:91 ' +
    'IQ:964 IR:98 IS:354 IT:39 JM:1 JO:962 JP:81 KE:254 KG:996 KH:855 KI:686 KM:269 KN:1 KP:850 KR:82 KW:965 KZ:7 LA:856 LB:961 LC:1 ' +
    'LI:423 LK:94 LR:231 LS:266 LT:370 LU:352 LV:371 LY:218 MA:212 MC:377 MD:373 ME:382 MG:261 MH:692 MK:389 ML:223 MM:95 MN:976 MR:222 MT:356 ' +
    'MU:230 MV:960 MW:265 MX:52 MY:60 MZ:258 NA:264 NE:227 NG:234 NI:505 NL:31 NO:47 NP:977 NR:674 NZ:64 OM:968 PA:507 PE:51 PG:675 PH:63 ' +
    'PK:92 PL:48 PS:970 PT:351 PW:680 PY:595 QA:974 RO:40 RS:381 RU:7 RW:250 SA:966 SB:677 SC:248 SD:249 SE:46 SG:65 SI:386 SK:421 SL:232 ' +
    'SM:378 SN:221 SO:252 SR:597 SS:211 ST:239 SV:503 SY:963 SZ:268 TD:235 TG:228 TH:66 TJ:992 TL:670 TM:993 TN:216 TO:676 TR:90 TT:1 TV:688 ' +
    'TW:886 TZ:255 UA:380 UG:256 US:1 UY:598 UZ:998 VA:39 VC:1 VE:58 VN:84 VU:678 WS:685 XK:383 YE:967 ZA:27 ZM:260 ZW:263'
  ).split(' ').map((x) => x.split(':')));
  const ULKE_KODLARI = Object.keys(ULKE_TEL);
  /* Aynı telefon kodunu paylaşan ülkelerde (+1, +7, +39) numaradan ülke çözülürken tercih edilen. */
  const TEL_TERCIH = { 1: 'US', 7: 'RU', 39: 'IT' };
  let ulkeAdlari;
  function tumUlkeler() {
    if (!ulkeAdlari) {
      let ad = (k) => k;
      try { const dn = new Intl.DisplayNames(['tr'], { type: 'region' }); ad = (k) => (k === 'XK' ? 'Kosova' : dn.of(k)); } catch { /* eski tarayıcı: kodlar */ }
      ulkeAdlari = [...new Set(ULKE_KODLARI.map(ad))].sort(trSirala);
    }
    return ulkeAdlari;
  }
  /* Telefon kodu seçimi için: [{ iso, ad (Türkçe), tel }] ada göre sıralı. */
  let telListesi;
  function ulkeTelefonlari() {
    if (!telListesi) {
      let ad = (k) => k;
      try { const dn = new Intl.DisplayNames(['tr'], { type: 'region' }); ad = (k) => (k === 'XK' ? 'Kosova' : dn.of(k)); } catch { /* eski tarayıcı */ }
      telListesi = ULKE_KODLARI.map((iso) => ({ iso, ad: ad(iso), tel: ULKE_TEL[iso] })).sort((a, b) => trSirala(a.ad, b.ad));
    }
    return telListesi;
  }
  /* Kayıtlı telefonu "+<kod> <numara>" olarak çözer. tercihUlke (Türkçe ad) aynı kodu paylaşan ülkelerde seçimi belirler.
     Kodsuz eski numaralarda iso boş döner, numara olduğu gibi kalır. */
  function telefonCoz(metin, tercihUlke) {
    const s = String(metin || '').trim();
    const liste = ulkeTelefonlari();
    const tercih = liste.find((u) => u.ad === tercihUlke);
    const m = /^\+\s*(\d{1,3})\s*(.*)$/.exec(s.replace(/^00/, '+'));
    if (!m) return { iso: '', numara: s };
    const rakam = (m[1] + m[2]).replace(/\D/g, '');
    for (const uz of [3, 2, 1]) {
      const kod = rakam.slice(0, uz);
      const adaylar = liste.filter((u) => u.tel === kod);
      if (!adaylar.length) continue;
      const u = adaylar.find((x) => x === tercih) || adaylar.find((x) => x.iso === TEL_TERCIH[kod]) || adaylar[0];
      // Numara kısmını kullanıcının yazdığı biçimde koru (yalnızca baştaki kodu at).
      const kalan = s.replace(/^(\+|00)\s*/, '').replace(new RegExp('^' + kod.split('').join('\\s*')), '').trim();
      return { iso: u.iso, numara: kalan };
    }
    return { iso: '', numara: s };
  }
  const telefonBirlestir = (iso, numara) => {
    const n = String(numara || '').trim();
    return !n ? '' : iso && ULKE_TEL[iso] ? `+${ULKE_TEL[iso]} ${n}` : n;
  };
  const ulkeIso = (ad) => ulkeTelefonlari().find((u) => u.ad === ad)?.iso || '';

  /* İngilizce çıktılar için: kayıtlı Türkçe ülke adı → İngilizce ad (bulunamazsa olduğu gibi). */
  let ulkeEn;
  function ulkeIngilizce(ad) {
    if (!ad) return '';
    if (!ulkeEn) {
      ulkeEn = new Map();
      try {
        const tr = new Intl.DisplayNames(['tr'], { type: 'region' }), en = new Intl.DisplayNames(['en'], { type: 'region' });
        for (const k of ULKE_KODLARI) ulkeEn.set(k === 'XK' ? 'Kosova' : tr.of(k), k === 'XK' ? 'Kosovo' : en.of(k));
      } catch { /* eski tarayıcı */ }
    }
    return ulkeEn.get(ad) || ad;
  }
  /* Açılır liste: önce Türkiye, sonra daha önce gönderilen ülkeler (en çok kullanılan önce), sonra hepsi. */
  function ulkeler(depo) {
    const say = new Map();
    for (const s of depo.kayitlar('sevk')) if (s.ulke) say.set(s.ulke, (say.get(s.ulke) || 0) + 1);
    const sik = [...say.keys()].filter((u) => u !== 'Türkiye').sort((a, b) => say.get(b) - say.get(a) || trSirala(a, b));
    return { sik: ['Türkiye', ...sik], hepsi: tumUlkeler().filter((u) => u !== 'Türkiye' && !sik.includes(u)) };
  }
  const ONEK = { alim: 'SA', dolum: 'NH', sevk: 'GN', sayim: 'SY', acik: 'AK', isemri: 'İE' };

  function kisaAd(ad) {
    return String(ad).toLocaleLowerCase('tr-TR')
      .replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h])
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'urun';
  }
  const anahtar = (urun, parti, ambalaj) => `${urun}|${parti || ''}|${ambalaj}`;

  /* hepsi: pasifler ve büyük kaplar dahil (ad ve litre aramak için). buyuk: seçim listesine IBC ve varil de girsin. */
  function ambalajlar(depo, { hepsi = false, buyuk = false } = {}) {
    const kayitli = new Map(depo.kayitlar('ambalaj').map((r) => [r.id, r]));
    const liste = AMBALAJLAR.map((a) => ({ kritik: 5, aktif: true, ...a, ...(kayitli.get(a.id) || {}), id: a.id, buyuk: !!a.buyuk, ...(a.buyuk ? { ad: T_(a.ad) } : {}) }));
    for (const r of kayitli.values()) if (!AMBALAJLAR.some((a) => a.id === r.id)) liste.push({ kritik: 5, aktif: true, litre: 0, ad: r.id, ...r });
    liste.sort((a, b) => sayi(a.litre) - sayi(b.litre) || trSirala(a.ad, b.ad));
    return hepsi ? liste : liste.filter((a) => (a.buyuk ? buyuk : a.aktif !== false));
  }
  function ambalajAdi(depo, id) {
    return ambalajlar(depo, { hepsi: true }).find((a) => a.id === id)?.ad || id;
  }

  function urunler(depo, { hepsi = false } = {}) {
    const l = depo.kayitlar('urun').filter((u) => hepsi || u.aktif !== false);
    return l.sort((a, b) => (b.partili === true) - (a.partili === true) || sayi(a.sira) - sayi(b.sira) || trSirala(a.ad, b.ad));
  }
  function urunBul(depo, ad) {
    return depo.kayitlar('urun').find((u) => u.ad === ad) || null;
  }

  async function varsayilanlariYaz(depo) {
    const ops = URUNLER.filter((u) => !urunBul(depo, u.ad)).map((u, i) => ({ c: 'urun', k: kisaAd(u.ad), v: { ...u, sira: i, aktif: true } }));
    if (ops.length) await depo.kaydet(ops);
  }

  function durum(mevcut, kritik, alarmVar = true) {
    if (!alarmVar) return mevcut < 0 ? 'eksi' : 'iyi';
    if (mevcut < 0) return 'eksi';
    if (mevcut === 0) return 'yok';
    if (mevcut < sayi(kritik)) return 'kritik';
    return 'iyi';
  }

  /* ---------------- Açık kap (2026-11-09, sekreter kararları) ----------------
     Büyük bir numune kabından küçük kaplara dolum yapılınca ("Büyük numuneden"), dolum kaydında kaynakKap
     {urun, parti, ambalaj} ve alinanLitre tutulur. Kaynak kap "açık kap" olur: tam kap sayısından 1 düşer, içinde
     kalan litre izlenir. Her ürün × parti × ambalaj için tek açık kap vardır (ambalaja göre ayrılır); bittiğinde
     atıktır ve gerekirse tam kaplardan yenisi açılır. Açık kap gönderilemez: üstü tamamlanır ('acik' kaydı,
     tur 'tamamla' → tam kap +1) ya da atığa ayrılır (tur 'atik'). tur 'not' açıklamayı değiştirir.
     Sayımda tur 'acik' kaydı açık kaptaki litreyi doğrudan ayarlar; tam kap sayısını değiştirmez. */
  const yuvarla = (x) => Math.round(x * 1000) / 1000;
  const litreYazi = (x) => `${yuvarla(x).toLocaleString(NT.dil?.yerel() ?? 'tr-TR')} L`;
  function acikKaplariIsle(depo, amb, doluAl) {
    const kapLitre = new Map(amb.map((a) => [a.id, sayi(a.litre)]));
    const ambAd = (id) => amb.find((a) => a.id === id)?.ad || id;
    const olaylar = [];
    for (const r of depo.kayitlar('dolum')) {
      if (r.gecmis || !r.kaynakKap?.ambalaj) continue;
      olaylar.push({ tarih: r.tarih, t: r._olusturma, tur: 'al', r, kap: r.kaynakKap, litre: sayi(r.alinanLitre) || sayi(r.adet) * (kapLitre.get(r.ambalaj) || 0) });
    }
    for (const r of depo.kayitlar('acik')) olaylar.push({ tarih: r.tarih, t: r._olusturma, tur: r.tur, r, kap: r });
    for (const r of depo.kayitlar('sayim')) if (r.tur === 'acik') olaylar.push({ tarih: r.tarih, t: r._olusturma, tur: 'sayim', r, kap: r });
    for (const r of depo.kayitlar('sayim')) if (disNumuneMi(r) && !sayi(r.fark)) olaylar.push({ tarih: r.tarih, t: r._olusturma, tur: 'dis', r, kap: r });
    olaylar.sort((a, x) => (a.tarih < x.tarih ? -1 : a.tarih > x.tarih ? 1 : a.t - x.t));
    for (const o of olaylar) {
      const d = doluAl(o.kap.urun, o.kap.parti, o.kap.ambalaj);
      const kap = kapLitre.get(o.kap.ambalaj) || 0;
      const log = { tarih: o.tarih, t: o.t, r: o.r, c: o.tur === 'al' ? 'dolum' : ['sayim', 'dis'].includes(o.tur) ? 'sayim' : 'acik', adet: 0 };
      if (o.tur === 'al') {
        let kalan = o.litre, acilan = 0, biten = 0;
        while (kalan > 1e-9 && kap > 0) {
          if (d.acikL <= 1e-9) { acilan += 1; d.acilan += 1; d.acikL = kap; d.acikAciklama = ''; d.acikTarih = o.tarih; }
          const al = Math.min(kalan, d.acikL);
          d.acikL = yuvarla(d.acikL - al);
          kalan = yuvarla(kalan - al);
          if (d.acikL <= 1e-9) { d.acikL = 0; d.atik += 1; biten += 1; }
        }
        if (o.r.acikAciklama && d.acikL > 0) d.acikAciklama = o.r.acikAciklama;
        log.adet = acilan ? -acilan : 0;
        log.aciklama = [M_('{0} alındı → {1} ({2} × {3})', litreYazi(o.litre), o.r.no || T_('dolum'), sayi(o.r.adet), ambAd(o.r.ambalaj)),
          acilan ? M_('{0} kap açıldı', acilan) : '', biten ? M_('{0} kap bitti (atık)', biten) : '', M_('açık kapta {0} kaldı', litreYazi(d.acikL))].filter(Boolean).join(' · ');
      } else if (o.tur === 'tamamla') {
        if (d.acikL <= 1e-9) continue;
        log.adet = 1;
        log.aciklama = M_('Açık kabın üstü tamamlandı ({0} → {1})', litreYazi(d.acikL), litreYazi(kap)) + (o.r.kaynakTur ? ' · ' + dolumKaynagi(o.r) : '');
        d.tamamlanan += 1; d.acikL = 0; d.acikAciklama = '';
      } else if (o.tur === 'atik') {
        if (d.acikL <= 1e-9) continue;
        log.aciklama = M_('Açık kap atığa ayrıldı ({0})', litreYazi(d.acikL)) + (o.r.aciklama ? ' · ' + o.r.aciklama : '');
        d.atik += 1; d.atikLitre = yuvarla(d.atikLitre + d.acikL); d.acikL = 0; d.acikAciklama = '';
      } else if (o.tur === 'not') {
        d.acikAciklama = o.r.aciklama || '';
        continue;
      } else if (o.tur === 'sayim') {
        const once = d.acikL;
        d.acikL = Math.max(0, yuvarla(sayi(o.r.litre)));
        if (d.acikL > 0 && once <= 1e-9) d.acikTarih = o.tarih;
        if (d.acikL <= 1e-9) d.acikAciklama = '';
        if (o.r.aciklama) d.acikAciklama = o.r.aciklama;
        log.aciklama = M_('Sayım: açık kap {0} → {1}', litreYazi(once), litreYazi(d.acikL));
      } else if (o.tur === 'dis') {
        if (d.acikL <= 1e-9) d.acikTarih = o.tarih;
        d.acikL = yuvarla(d.acikL + sayi(o.r.litre));
        log.aciklama = disNumuneYazi(o.r);
      } else continue;
      log.acikSonra = d.acikL;
      d.acikLog.push(log);
    }
  }
  const disNumuneYazi = (r) => [T_('Dışarıdan gelen numune'), r.firma, litreYazi(sayi(r.litre))].filter(Boolean).join(' · ');
  /* Bir kaptan geriye kalan toplam litre: tam kaplar + açık kap. */
  function kalanLitre(depo, x) {
    return yuvarla(Math.max(0, x?.mevcut || 0) * sayi(ambalajlar(depo, { hepsi: true }).find((a) => a.id === x?.ambalaj)?.litre) + (x?.acikL || 0));
  }
  /* Bir kaynaktan litre alınırsa ne olur? (sihirbaz önizlemesi) */
  function acikOnizleme(depo, kap, litre) {
    const d = stok(depo).dolu.get(anahtar(kap.urun, kap.parti, kap.ambalaj));
    const kapL = sayi(ambalajlar(depo, { hepsi: true }).find((a) => a.id === kap.ambalaj)?.litre);
    let acik = d?.acikL || 0, kalan = sayi(litre), acilan = 0, biten = 0;
    while (kalan > 1e-9 && kapL > 0) {
      if (acik <= 1e-9) { acilan += 1; acik = kapL; }
      const al = Math.min(kalan, acik);
      acik = yuvarla(acik - al); kalan = yuvarla(kalan - al);
      if (acik <= 1e-9) { acik = 0; biten += 1; }
    }
    return { oncekiAcik: d?.acikL || 0, sonrakiAcik: acik, acilan, biten, tam: d?.mevcut ?? 0,
      tamSonra: (d?.mevcut ?? 0) - acilan, ayrilabilir: Math.max(0, d?.kullanilabilir || 0) };
  }
  /* Dolum kaynağı olabilecek kaplar: aynı ürün (ve partili üründe aynı parti), hedef ambalajdan büyük, tam ya da açık kabı olan. */
  function kaynakKaplar(depo, { urun, parti, ambalaj }) {
    const amb = ambalajlar(depo, { hepsi: true });
    const lt = (id) => sayi(amb.find((a) => a.id === id)?.litre);
    const hedef = lt(ambalaj);
    return [...stok(depo).dolu.values()]
      .filter((x) => x.urun === urun && (x.parti || '') === (parti || '') && lt(x.ambalaj) > hedef && (x.mevcut > 0 || x.acikL > 0))
      .sort((a, x) => lt(x.ambalaj) - lt(a.ambalaj));
  }

  /* Tüm stok durumunu hareketlerden hesaplar. Stok hiçbir yerde "saklanmaz"; her zaman türetilir. */
  function stok(depo) {
    const onbellek = depo._stokOnbellek;
    if (onbellek && onbellek.surum === depo.surum) return onbellek.deger;

    const amb = ambalajlar(depo, { hepsi: true });
    const bos = new Map(amb.filter((a) => !a.buyuk).map((a) => [a.id, { ambalaj: a.id, alinan: 0, kullanilan: 0, duzeltme: 0, mevcut: 0, kritik: a.kritik }]));
    const bosAl = (id) => {
      if (!bos.has(id)) bos.set(id, { ambalaj: id, alinan: 0, kullanilan: 0, duzeltme: 0, mevcut: 0, kritik: 5 });
      return bos.get(id);
    };
    const dolu = new Map();
    const doluAl = (urun, parti, ambalaj) => {
      const k = anahtar(urun, parti, ambalaj);
      if (!dolu.has(k)) dolu.set(k, { anahtar: k, urun, parti: parti || '', ambalaj, doldurulan: 0, gonderilen: 0, duzeltme: 0, rezerve: 0, sonDolum: null,
        acilan: 0, tamamlanan: 0, atik: 0, atikLitre: 0, acikL: 0, acikAciklama: '', acikTarih: null, acikLog: [] });
      return dolu.get(k);
    };

    // Açılış sayımından (12.10.2026) önceki kayıtlar (gecmis: true) stoku etkilemez: o şişeler sayımda zaten raftaydı ya da çıkmıştı.
    for (const r of depo.kayitlar('alim')) if (!r.gecmis) bosAl(r.ambalaj).alinan += sayi(r.adet);
    for (const r of depo.kayitlar('dolum')) {
      if (r.gecmis) continue;
      bosAl(r.ambalaj).kullanilan += sayi(r.adet);
      const d = doluAl(r.urun, r.parti, r.ambalaj);
      d.doldurulan += sayi(r.adet);
      if (!d.sonDolum || r.tarih > d.sonDolum) d.sonDolum = r.tarih;
    }
    for (const s of depo.kayitlar('sevk')) {
      if (!sevkEtkili(s)) continue;
      for (const k of s.kalemler || []) {
        const d = doluAl(k.urun, k.parti, k.ambalaj);
        if (s.durum === 'Gönderildi') d.gonderilen += sayi(k.adet);
        else d.rezerve += sayi(k.adet);
      }
    }
    for (const e of depo.kayitlar('isemri')) {
      if (emirRezerve(e)) doluAl(e.urun, e.parti, e.ambalaj).rezerve += sayi(e.adet);
    }
    for (const r of depo.kayitlar('sayim')) {
      if (r.tur === 'bos') bosAl(r.ambalaj).duzeltme += sayi(r.fark);
      else if (r.tur !== 'acik') doluAl(r.urun, r.parti, r.ambalaj).duzeltme += sayi(r.fark);
    }
    acikKaplariIsle(depo, amb, doluAl);

    for (const b of bos.values()) {
      b.mevcut = b.alinan - b.kullanilan + b.duzeltme;
      b.durum = durum(b.mevcut, b.kritik);
    }
    /* Alarm ürün × ambalaj TOPLAMINA göre verilir (tüm partiler birlikte). Parti başına alarm,
       her 1-2 şişelik partiyi "kritik" gösterip uyarıyı anlamsızlaştırıyordu.
       Tek bir hücre yine de eksiye düşerse (sayım hatası) o hücre ayrıca işaretlenir. */
    const urunMap = new Map(depo.kayitlar('urun').map((u) => [u.ad, u]));
    const urunAmbalaj = new Map();
    for (const d of dolu.values()) {
      d.mevcut = d.doldurulan - d.gonderilen + d.duzeltme - d.acilan + d.tamamlanan; // mevcut = TAM kap; açık kap ayrı (acikL)
      d.kullanilabilir = d.mevcut - d.rezerve;
      d.durum = d.mevcut < 0 ? 'eksi' : 'iyi';
      const k = `${d.urun}|${d.ambalaj}`;
      if (!urunAmbalaj.has(k)) urunAmbalaj.set(k, { urun: d.urun, ambalaj: d.ambalaj, mevcut: 0, rezerve: 0, sonDolum: null });
      const t = urunAmbalaj.get(k);
      t.mevcut += d.mevcut;
      t.rezerve += d.rezerve;
      if (d.sonDolum && (!t.sonDolum || d.sonDolum > t.sonDolum)) t.sonDolum = d.sonDolum;
    }
    for (const t of urunAmbalaj.values()) {
      const u = urunMap.get(t.urun);
      t.alarm = !!u?.alarm && !buyukKap(t.ambalaj);
      t.kritik = u?.kritik ?? 5;
      t.durum = durum(t.mevcut, t.kritik, t.alarm);
    }
    const deger = { bos, dolu, urunAmbalaj };
    depo._stokOnbellek = { surum: depo.surum, deger };
    return deger;
  }

  function bosMevcut(depo, ambalaj) {
    return stok(depo).bos.get(ambalaj)?.mevcut ?? 0;
  }
  function doluMevcut(depo, urun, parti, ambalaj) {
    return stok(depo).dolu.get(anahtar(urun, parti, ambalaj))?.mevcut ?? 0;
  }

  function emirAcabilir(ad) {
    const h = NT.c.hesap?.();
    if (h) return !!(h.mimar || h.onay || (h.rol === 'yonetici' && h.yetki?.numune === 'tam'));
    return ['kamil', 'kamil gülhan', 'farukcan', 'farukcan bey', 'farukcan biçer']
      .includes(NT.c.kucuk(String(ad || '').normalize('NFC').trim().replace(/\s+/g, ' ')));
  }
  const kalemAnahtari = (k) => anahtar(k.urun, k.parti, k.ambalaj);
  const emirAcik = (e) => e.durum === 'bekliyor' || e.durum === 'ustlenildi';
  const emirRezerve = (e) => !e.sevkId && !e.ayirmaKaldirildi && !e.dolumSilindi && e.durum !== 'iptal' &&
    (e.tur === 'hazirla' || (e.durum === 'tamamlandi' && (!!e.firma || e.firmayaAyrildi === true)));
  const emirSevkeHazir = (e) => e && !e._silindi && e.durum === 'tamamlandi' && emirRezerve(e);
  const sevkEmirleri = (depo, id) => depo.kayitlar('isemri').filter((e) => e.sevkId === id && e.durum !== 'iptal');
  const kalemAdedi = (kalemler, a) => (kalemler || []).filter((k) => kalemAnahtari(k) === a).reduce((n, k) => n + sayi(k.adet), 0);
  function emirStokKontrol(depo, k, sevk) {
    const a = kalemAnahtari(k);
    const x = stok(depo).dolu.get(a);
    const kullanilabilir = (x?.kullanilabilir || 0) + (sevk ? kalemAdedi(sevk.kalemler, a) : 0);
    return kullanilabilir >= k.adet;
  }

  /* İş emri (2026-11-16): bir emir birden çok satırdan oluşabilir; her satır ayrı bir 'isemri' kaydıdır
     (ürün × parti × ambalaj × adet, tür: dolum ya da hazırla). Satırlar `grup` (ilk satırın kimliği) ve aynı `no` ile bağlıdır.
     Eski tek satırlı emirlerde `grup` yoktur; kendi kimlikleri grup sayılır. Stok, gönderi ve dolum bağları satır düzeyinde kalır. */
  const emirGrubu = (e) => e.grup || e.id;
  const grupSatirlari = (depo, grup) => depo.kayitlar('isemri').filter((x) => emirGrubu(x) === grup)
    .sort((a, x) => (a.sira || 1) - (x.sira || 1));
  /* İş emirlerini gruplar: [{ grup, no, satirlar, bas }] (bas = ilk satır; ortak alanlar onda). */
  function emirGruplari(depo, satirlar = depo.kayitlar('isemri')) {
    const m = new Map();
    for (const e of satirlar) {
      const g = emirGrubu(e);
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(e);
    }
    return [...m.entries()].map(([grup, l]) => {
      l.sort((a, x) => (a.sira || 1) - (x.sira || 1));
      return { grup, no: l[0].no, bas: l[0], satirlar: l, gorseller: l.flatMap((x) => x.gorseller || []) };
    });
  }
  const grupGorselleri = (depo, grup) => grupSatirlari(depo, grup).flatMap((x) => x.gorseller || []);

  /* Emrin dolum kaynağı (2.12, Kamil isteği): emri veren seçer, dolumu yapan görür.
     dolumTuru: 'acik' (açık kaptan) | 'tam' (büyük kaptan küçük kaba) | 'uretim' (IBC, varil, isotank…). Eski emirlerde yoktur. */
  const emirKaynakAlanlari = (x) => x.tur === 'dolum' && ['acik', 'tam', 'uretim'].includes(x.dolumTuru) ? {
    dolumTuru: x.dolumTuru,
    ...(x.kaynakKap ? { kaynakTur: 'Numune', kaynakKap: { urun: x.kaynakKap.urun, parti: x.kaynakKap.parti || '', ambalaj: x.kaynakKap.ambalaj } }
      : x.kaynakTur ? { kaynakTur: x.kaynakTur, kaynakNo: String(x.kaynakNo || '').trim() } : {}),
  } : {};
  function emirKaynagi(depo, e) {
    if (!e?.dolumTuru) return '';
    if (e.kaynakKap) return [e.kaynakKap.parti, ambalajAdi(depo, e.kaynakKap.ambalaj), e.dolumTuru === 'acik' ? T_('açık kap') : ''].filter(Boolean).join(' · ');
    const k = DOLUM_KAYNAKLARI.find((x) => x.id === e.kaynakTur);
    return k ? [T_(k.ad), e.kaynakNo].filter(Boolean).join(' · ') : T_('Üretimden');
  }
  /* Seçilen kaynak kaplar emirdeki miktara yeter mi? Yetmiyorsa nedeni ve ne yapılacağını döndürür. */
  function emirKaynakHatasi(depo, satirlar) {
    const litre = (id) => sayi(ambalajlar(depo, { hepsi: true }).find((a) => a.id === id)?.litre);
    const gruplar = new Map();
    for (const x of satirlar) {
      if (x.tur !== 'dolum' || !x.kaynakKap || !x.ambalaj) continue;
      if (x.kaynakKap.urun !== x.urun || (x.kaynakKap.parti || '') !== (x.parti || '')) return T_('Kaynak kabın ürünü veya partisi kalemle aynı değil. Kaynak kabı yeniden seçin.');
      if (litre(x.kaynakKap.ambalaj) <= litre(x.ambalaj)) return T_('Doldurulacak ambalaj kaynak kaptan küçük olmalı. Daha küçük bir ambalaj ya da daha büyük bir kaynak seçin.');
      const a = kalemAnahtari(x.kaynakKap);
      const g = gruplar.get(a) || { kap: x.kaynakKap, litre: 0, tam: false };
      g.litre = yuvarla(g.litre + sayi(x.adet) * litre(x.ambalaj));
      g.tam = g.tam || x.dolumTuru === 'tam';
      gruplar.set(a, g);
    }
    for (const g of gruplar.values()) {
      const ad = [g.kap.urun, g.kap.parti, ambalajAdi(depo, g.kap.ambalaj)].filter(Boolean).join(' · ');
      const o = acikOnizleme(depo, g.kap, g.litre);
      if (!g.tam && g.litre > o.oncekiAcik + 1e-9) {
        return M_('{0}: açık kapta {1} var, emirde {2} isteniyor. Adedi azaltın ya da “Büyük kaptan küçük kaba” ile dolu kap seçin.', ad, litreYazi(o.oncekiAcik), litreYazi(g.litre));
      }
      if (g.tam && o.acilan > o.ayrilabilir) {
        return M_('{0}: raftan en fazla {1} alınabilir, emirde {2} isteniyor. Adedi azaltın ya da başka bir kap seçin.', ad,
          litreYazi(o.oncekiAcik + o.ayrilabilir * litre(g.kap.ambalaj)), litreYazi(g.litre));
      }
    }
    return '';
  }
  const BUYUK_GONDERILMEZ = ['IBC ve varil müşteriye numune olarak gönderilemez. Önce içinden küçük kaba dolum yapın, o kabı gönderin.',
    'An IBC or drum cannot be shipped to a customer as a sample. Fill a small container from it first, then ship that container.'];

  function emirYaz(depo, id, islem, veri = {}) {
    const hazirla = (d) => {
      const e = d.kayit('isemri', id);
      const hata = (tr, en) => { throw new Error(NT.dil.t(tr, en)); };
      const yaz = (v) => [{ c: 'isemri', k: id, v }];
      if (islem === 'ac') {
        if (!emirAcabilir(d.kullanici)) hata('İş emri açma yetkiniz yok.', 'You do not have permission to create work orders.');
        if (e) return [];
        const satirlar = (veri.kalemler?.length ? veri.kalemler : [veri])
          .map((x) => ({ tur: x.tur || veri.tur, urun: x.urun, parti: String(x.parti || '').trim(), ambalaj: x.ambalaj, adet: x.adet,
            ...emirKaynakAlanlari({ ...x, tur: x.tur || veri.tur }), ...(String(x.kalemNot || '').trim() ? { kalemNot: String(x.kalemNot).trim() } : {}) }));
        for (const k of satirlar) {
          if (buyukKap(k.ambalaj)) {
            if (k.tur === 'hazirla') hata(...BUYUK_GONDERILMEZ);
            hata('IBC ve varil yalnız dolum kaynağıdır, içine numune doldurulmaz. Daha küçük bir ambalaj seçin.', 'An IBC or drum is only a filling source; samples are not filled into it. Choose a smaller container.');
          }
          if (!urunBul(d, k.urun) || !ambalajlar(d, { hepsi: true }).some((a) => a.id === k.ambalaj) ||
              (urunBul(d, k.urun).partili && !k.parti) || !Number.isSafeInteger(k.adet) || k.adet <= 0 ||
              !['dolum', 'hazirla'].includes(k.tur)) {
            hata('Ürün, parti, ambalaj ve adedi kontrol edin.', 'Check the product, batch, packaging and quantity.');
          }
        }
        const anahtarlar = satirlar.map((k) => [k.tur, kalemAnahtari(k), k.kaynakKap ? kalemAnahtari(k.kaynakKap) : k.kaynakTur || '', k.kaynakNo || ''].join('|'));
        if (new Set(anahtarlar).size !== anahtarlar.length) {
          hata('Aynı ürün, parti ve ambalaj aynı iş için iki kez yazılmış.', 'The same product, batch and packaging is listed twice for the same task.');
        }
        const kaynakHatasi = emirKaynakHatasi(d, satirlar);
        if (kaynakHatasi) throw new Error(kaynakHatasi);
        const sevk = veri.sevkId ? d.kayit('sevk', veri.sevkId) : null;
        if (veri.sevkId) {
          const onceki = sevkEmirleri(d, veri.sevkId);
          const toplam = (a) => satirlar.filter((k) => kalemAnahtari(k) === a).reduce((n, k) => n + k.adet, 0);
          if (!sevk || sevk._silindi || !sevkEtkili(sevk) || sevk.durum === 'Gönderildi' ||
              satirlar.some((k) => kalemAdedi(sevk.kalemler, kalemAnahtari(k)) < toplam(kalemAnahtari(k)) ||
                onceki.some((x) => kalemAnahtari(x) === kalemAnahtari(k)))) {
            hata('Gönderi değişmiş veya bu kalem için zaten bir iş emri var.', 'The shipment changed or a work order already exists for this item.');
          }
        }
        for (const a of new Set(satirlar.filter((k) => k.tur === 'hazirla').map(kalemAnahtari))) {
          const adet = satirlar.filter((k) => k.tur === 'hazirla' && kalemAnahtari(k) === a).reduce((n, k) => n + k.adet, 0);
          const [urun, parti, ambalaj] = a.split('|');
          if (!emirStokKontrol(d, { urun, parti, ambalaj, adet }, sevk)) {
            hata('Ayırmaya uygun dolu numune yetersiz.', 'There are not enough filled samples available to reserve.');
          }
        }
        const no = yeniNo(d, 'isemri');
        const ortak = { no, tarih: bugun(), durum: 'bekliyor', grup: id, firma: sevk?.firma || String(veri.firma || '').trim(),
          sevkId: sevk?.id || '', notlar: String(veri.notlar || '').trim() };
        // Kayıt numaraları depoda tekildir (aynı numara çakışma sayılır); ek satırlar "İE-2026-0005/2" biçiminde numaralanır.
        return satirlar.map((k, i) => ({ c: 'isemri', k: i ? `${id}-${i + 1}` : id, v: { ...k, ...ortak, no: i ? `${no}/${i + 1}` : no, sira: i + 1 } }));
      }
      if (!e || e._silindi) hata('İş emri bulunamadı.', 'Work order not found.');
      if (['ustlen', 'tamamla'].includes(islem) && NT.c.personelAraciAcik?.('dolum') === false) {
        hata('İş emrini üstlenme ve tamamlama yetkiniz yok.', 'You do not have permission to claim or complete work orders.');
      }
      if (islem === 'ayirmayiKaldir' && e.durum === 'tamamlandi' && emirRezerve(e)) return yaz({ ayirmaKaldirildi: true });
      const grup = grupSatirlari(d, emirGrubu(e));
      const acikSatirlar = grup.filter(emirAcik);
      // Üstlenme ve iptal bütün emir içindir (açık satırların hepsi).
      if (islem === 'iptal') {
        if (!acikSatirlar.length) hata('Bu iş emri daha önce kapatıldı.', 'This work order is already closed.');
        return acikSatirlar.map((x) => ({ c: 'isemri', k: x.id, v: { durum: 'iptal' } }));
      }
      if (islem === 'ustlen') {
        const bekleyen = acikSatirlar.filter((x) => x.durum === 'bekliyor');
        if (!bekleyen.length) hata('İş emrinin durumu değişti. Kartı kontrol edin.', 'The work order status changed. Check the card.');
        return bekleyen.map((x) => ({ c: 'isemri', k: x.id, v: { durum: 'ustlenildi', ustlenen: d.kullanici } }));
      }
      if (!emirAcik(e)) hata('Bu iş emri daha önce kapatıldı.', 'This work order is already closed.');
      if (islem !== 'tamamla' || e.durum !== 'ustlenildi') {
        hata('İş emrinin durumu değişti. Kartı kontrol edin.', 'The work order status changed. Check the card.');
      }
      // Emri üstlenen kişi her zaman ilk sıradadır (sorumlu, İş 077); diğerleri yardımcıdır.
      const yapanlar = [...new Set([e.ustlenen, ...(veri.yapanlar || [])].map((a) => String(a ?? '').trim()).filter(Boolean))];
      if (!yapanlar.length) hata('İşi yapan en az bir kişiyi seçin.', 'Select at least one person who did the work.');
      const sevk = e.sevkId ? d.kayit('sevk', e.sevkId) : null;
      if (e.sevkId && (!sevk || sevk._silindi || !sevkEtkili(sevk) || sevk.durum === 'Gönderildi')) {
        hata('Bağlı gönderi artık hazırlanmaya açık değil.', 'The linked shipment can no longer be prepared.');
      }
      // Hazırlama satırları birlikte tamamlanabilir (veri.ids); dolum satırı tek tek (dolum sihirbazı).
      const bitenler = e.tur === 'hazirla'
        ? [...new Set([id, ...(veri.ids || [])])].map((x) => grup.find((g) => g.id === x))
        : [e];
      if (bitenler.some((x) => !x || x.tur !== e.tur || x.durum !== 'ustlenildi')) {
        hata('İş emrinin durumu değişti. Kartı kontrol edin.', 'The work order status changed. Check the card.');
      }
      // Fotoğraf kuralı (sekreter kararı 2026-11-16): her iş (satır) tamamlanırken yapılan işin fotoğrafı istenir.
      // Satıra daha önce fotoğraf eklenmişse yeniden istenmez. Birlikte tamamlanan hazırlama satırları aynı fotoğrafı paylaşır.
      const gorseller = (veri.gorseller || []).filter((x) => x && x.dosya);
      if (!gorseller.length && bitenler.some((x) => !(x.gorseller || []).length)) {
        hata('İşi tamamlamak için yaptığınız işin fotoğrafını yükleyin.', 'Upload a photo of the work to complete it.');
      }
      const gorselEkle = (x) => (gorseller.length ? { gorseller: [...(x.gorseller || []), ...gorseller] } : {});
      const gorselYaz = gorselEkle(e);
      const k = { urun: e.urun, parti: e.parti, ambalaj: e.ambalaj, adet: e.adet };
      if (e.tur === 'hazirla') {
        for (const a of new Set(bitenler.map(kalemAnahtari))) {
          const adet = bitenler.filter((x) => kalemAnahtari(x) === a).reduce((n, x) => n + sayi(x.adet), 0);
          const [urun, parti, ambalaj] = a.split('|');
          const kalem = { urun, parti, ambalaj, adet };
          if (!emirStokKontrol(d, kalem, sevk || { kalemler: [kalem] })) {
            hata('Ayırmaya uygun dolu numune yetersiz.', 'There are not enough filled samples available to reserve.');
          }
        }
        return bitenler.map((x) => ({ c: 'isemri', k: x.id, v: { durum: 'tamamlandi', yapanlar, bitis: bugun(), ...gorselEkle(x) } }));
      }
      const dolum = veri.dolum;
      if (!dolum?.tarih || !DOLUM_KAYNAKLARI.some((x) => x.id === dolum.kaynakTur)) {
        hata('Dolum tarihini ve kaynağını kontrol edin.', 'Check the fill date and source.');
      }
      // Doldurulan adet istenenden farklı olabilir (ör. 5 istendi, 7 ya da 4 dolduruldu); fark açıklamayla kabul edilir.
      const adet = dolum.adet ?? e.adet;
      const adetAciklama = String(dolum.adetAciklama || '').trim();
      if (!Number.isSafeInteger(adet) || adet <= 0) hata('Doldurulan adedi kontrol edin.', 'Check the filled quantity.');
      if (adet !== e.adet && !adetAciklama) {
        hata('İstenenden farklı adet için açıklama yazın.', 'Explain why the filled quantity differs from the requested one.');
      }
      k.adet = adet;
      if (bosMevcut(d, e.ambalaj) < adet && !veri.bosStokOnayi) {
        hata('Boş şişe stoku değişti. Dolumu yeniden kontrol edin.', 'Empty bottle stock changed. Check the fill again.');
      }
      if (dolum.kaynakKap) {
        const gelis = kapGelisTarihi(d, dolum.kaynakKap);
        if (gelis && dolum.tarih < gelis) {
          throw new Error(M_('Bu kap {0} tarihinde geldi; dolum tarihi ondan önce olamaz. Dolum tarihini düzeltin.', NT.c.tarihYaz(gelis)));
        }
        const kaynak = acikOnizleme(d, dolum.kaynakKap, dolum.alinanLitre);
        if (kaynak.acilan > kaynak.ayrilabilir) {
          hata('Kaynakta kullanılabilir kap yetersiz. Ayrılmış kaplar kullanılamaz.', 'There are not enough available source containers. Reserved bottles cannot be used.');
        }
      }
      const no = yeniNo(d, 'dolum', dolum.tarih);
      const fark = adet !== e.adet ? { istenenAdet: e.adet, adet, adetAciklama } : {};
      return [...yaz({ durum: 'tamamlandi', yapanlar, bitis: dolum.tarih, dolumId: id, ...gorselYaz, ...fark }),
        { c: 'dolum', k: id, v: { ...dolum, ...k, no, dolduranlar: yapanlar, isEmriId: id, ...(adet !== e.adet ? { istenenAdet: e.adet, adetAciklama } : {}) } }];
    };
    return islem === 'tamamla' && veri.dolum?.kaynakTur === 'AcikIBC'
      ? NT.stokAkisi.numuneYaz(depo, hazirla)
      : depo.numuneIslem(hazirla);
  }

  // Gönderi kendi ayırdığı şişeleri kullanabilir. Diğer emirlerin ve gönderilerin ayırdığı miktar korunur.
  function sevkStokEksikleri(depo, kalemler, { eski, emirler = [], eskiEksigeIzin = false } = {}) {
    const st = stok(depo);
    return [...new Set(kalemler.map(kalemAnahtari))].filter((a) => {
      const x = st.dolu.get(a);
      const onceki = eski && sevkEtkili(eski) ? kalemAdedi(eski.kalemler, a) : 0;
      const emirAdedi = kalemAdedi(emirler, a);
      const mevcut = (x?.kullanilabilir || 0) + onceki + emirAdedi;
      const digerAyirmalar = (x?.rezerve || 0) - (eski?.durum === 'Gönderildi' ? 0 : onceki) - emirAdedi;
      return kalemAdedi(kalemler, a) > mevcut && !(eskiEksigeIzin && digerAyirmalar <= 0);
    });
  }

  function sevkYaz(depo, id, v, { emirIds = [], mevcut = false, op = 'put', eskiEksigeIzin = false, beklenenDurum } = {}) {
    return depo.numuneIslem((d) => {
      const eski = d.kayit('sevk', id);
      const hata = (tr, en) => { throw new Error(NT.dil.t(tr, en)); };
      if (mevcut && (!eski || (eski._silindi && op !== 'undel'))) hata('Gönderi artık açık değil.', 'The shipment is no longer open.');
      if (beklenenDurum && (eski?.durum !== beklenenDurum || eski.iptal)) {
        hata('Gönderinin durumu değişti.', 'The shipment status changed.');
      }
      if (!mevcut && eski) return [];
      const yeni = { ...eski, ...v };
      if (op !== 'del' && sevkEtkili(yeni) && (yeni.kalemler || []).some((k) => buyukKap(k.ambalaj))) hata(...BUYUK_GONDERILMEZ);
      const emirler = sevkEmirleri(d, id);
      const baglanacak = [...new Set(emirIds)].map((id) => d.kayit('isemri', id));
      // 2026-11-16: raftaki numune iş emri olmadan da gönderilir. Seçilen hazır iş emirleri gönderiye bağlanır;
      // aynı kalemden raftan ek adet de eklenebilir (gönderi adedi ≥ bağlanan emirlerin adedi).
      if (!mevcut && (!(yeni.kalemler || []).length || baglanacak.some((e) => !emirSevkeHazir(e) ||
          (e.firma && NT.c.kucuk(e.firma) !== NT.c.kucuk(yeni.firma))) ||
          [...new Set(baglanacak.map(kalemAnahtari))]
            .some((a) => kalemAdedi(yeni.kalemler, a) < kalemAdedi(baglanacak, a)))) {
        hata('Seçilen iş emirleri gönderiye bağlanamadı. İş emirlerini kontrol edin.', 'The selected work orders could not be linked. Check the work orders.');
      }
      const acikEmir = emirler.some(emirAcik);
      if (acikEmir && (op === 'del' || yeni.iptal || (v.durum && v.durum !== eski.durum && ['Etiket Bekliyor', 'Gönderildi'].includes(v.durum)))) {
        hata('Önce gönderiye bağlı iş emirlerini kapatın.', 'Close the work orders linked to this shipment first.');
      }
      if (op !== 'del' && sevkEtkili(yeni) && emirler.some((e) => e.dolumSilindi)) {
        hata('Gönderiye bağlı dolum kaydı silinmiş.', 'A fill record linked to this shipment has been deleted.');
      }
      if (v.kalemler && emirler.some((e) => kalemAdedi(v.kalemler, kalemAnahtari(e)) !== kalemAdedi(eski.kalemler, kalemAnahtari(e)))) {
        hata('İş emrine bağlı gönderi kaleminin miktarı değiştirilemez.', 'The quantity on a shipment item linked to a work order cannot be changed.');
      }
      const stokDegisti = !eski || op === 'undel' ||
        (v.durum && eski.durum !== v.durum && [eski.durum, v.durum].includes('Gönderildi')) ||
        (v.iptal === false && eski.iptal) || (v.kalemler && [...new Set([...v.kalemler, ...(eski.kalemler || [])].map(kalemAnahtari))]
          .some((a) => kalemAdedi(v.kalemler, a) !== kalemAdedi(eski.kalemler, a)));
      const stokEski = eski?._silindi ? null : eski;
      if (op !== 'del' && sevkEtkili(yeni) && stokDegisti && sevkStokEksikleri(d, yeni.kalemler || [],
        { eski: stokEski, emirler: baglanacak, eskiEksigeIzin: eskiEksigeIzin && !emirler.length && !baglanacak.length }).length) {
        hata('Gönderi için ayrılabilir stok yetersiz. Ayrılmış şişeleri diğer iş emirleri veya gönderiler kullanıyor olabilir.',
          'There is not enough stock available for this shipment. Bottles may already be reserved for other work orders or shipments.');
      }
      const guncel = eski ? v : { ...v, no: yeniNo(d, 'sevk', v.tarih) };
      return [{ c: 'sevk', k: id, op, v: guncel },
        ...baglanacak.map((e) => ({ c: 'isemri', k: e.id, v: { sevkId: id } }))];
    });
  }

  function labSevkYaz(depo, id, tarih, sise, { mevcut = false } = {}) {
    if (!fiiliTarihGecerli(tarih)) {
      throw new Error(NT.dil.t('Gönderim tarihini kontrol edin.', 'Check the shipment date.'));
    }
    const { urun, parti, ambalaj } = sise;
    return sevkYaz(depo, id, {
      firma: 'ORÜSAN', gonderimAmaci: 'lab', durum: 'Gönderildi', tarih,
      kalemler: [{ urun, parti, ambalaj, adet: 1 }],
    }, { mevcut });
  }

  function bosCikisYaz(depo, id, veri, { mevcut = false, op = 'put' } = {}) {
    return depo.numuneIslem((d) => {
      const eski = d.kayit('sayim', id);
      if (!mevcut && eski) return [];
      if (mevcut && (!bosCikisMi(eski) || !!eski._silindi !== (op === 'undel'))) {
        throw new Error(NT.dil.t('Boş kap çıkışı artık düzenlenemiyor.', 'This empty container withdrawal can no longer be edited.'));
      }
      if (op === 'del') return [{ c: 'sayim', k: id, op }];

      const { ambalaj, tarih } = veri || eski;
      const adet = veri ? Number(veri.adet) : -eski.fark;
      const kisi = String((veri || eski).kisi || '').trim();
      if (!ambalajlar(d, { hepsi: true }).some((a) => a.id === ambalaj) ||
          !Number.isSafeInteger(adet) || adet < 1 || !kisi || !fiiliTarihGecerli(tarih)) {
        throw new Error(NT.dil.t('Ambalajı, adedi, alan kişiyi ve tarihi kontrol edin.', 'Check the packaging, quantity, recipient and date.'));
      }
      const oncekiCikis = eski && !eski._silindi && eski.ambalaj === ambalaj ? -eski.fark : 0;
      const onceki = bosMevcut(d, ambalaj) + oncekiCikis;
      if (adet > onceki && adet !== oncekiCikis) {
        throw new Error(NT.dil.t('Rafta bu çıkış için yeterli boş kap yok.', 'There are not enough empty containers for this withdrawal.'));
      }
      if (op === 'undel') return [{ c: 'sayim', k: id, op }];
      const v = { tur: 'bos', islem: 'bos-cikis', tarih, ambalaj, kisi, neden: String(veri.neden || '').trim(), fark: -adet };
      // Çıkış, eski istemcilerde de aynı stok farkını oluşturur.
      if (!eski || eski.ambalaj !== ambalaj || eski.fark !== v.fark) Object.assign(v, { onceki, sayilan: onceki - adet });
      if (!eski) v.no = yeniNo(d, 'sayim', tarih);
      return [{ c: 'sayim', k: id, op, v }];
    });
  }

  const disNumuneKayitlari = (depo, kap) => depo.kayitlar('sayim').filter((r) => disNumuneMi(r) && kalemAnahtari(r) === kalemAnahtari(kap));
  /* Kabın rafa ilk giriş tarihi: yalnız dışarıdan gelen kapta bilinir; aynı kalem başka yoldan da girdiyse '' döner. */
  function kapGelisTarihi(depo, kap) {
    const a = kalemAnahtari(kap);
    if (depo.kayitlar('dolum').some((r) => kalemAnahtari(r) === a) || depo.kayitlar('sayim').some((r) => !['bos', 'dis'].includes(r.tur) && kalemAnahtari(r) === a)) return '';
    return disNumuneKayitlari(depo, kap).map((r) => r.tarih).sort()[0] || '';
  }
  /* Dışarıdan gelen kap kullanıldı mı? İlk kullanan kaydın numarası döner. */
  function kapKullanimi(depo, kap) {
    const a = kalemAnahtari(kap);
    return depo.kayitlar('dolum').find((r) => !r.gecmis && r.kaynakKap && kalemAnahtari(r.kaynakKap) === a)?.no
      || depo.kayitlar('sevk').find((s) => sevkEtkili(s) && kalemAdedi(s.kalemler, a) > 0)?.no
      || depo.kayitlar('isemri').find((e) => e.durum !== 'iptal' && (kalemAnahtari(e) === a || (e.kaynakKap && kalemAnahtari(e.kaynakKap) === a)))?.no
      || depo.kayitlar('acik').find((r) => kalemAnahtari(r) === a)?.no
      || depo.kayitlar('sayim').find((r) => !['bos', 'dis'].includes(r.tur) && kalemAnahtari(r) === a)?.no || '';
  }
  function disNumuneYaz(depo, id, veri, { mevcut = false, op = 'put' } = {}) {
    return depo.numuneIslem((d) => {
      const hata = (tr, en) => { throw new Error(NT.dil.t(tr, en)); };
      const eski = d.kayit('sayim', id);
      if (!mevcut && eski) return [];
      if (mevcut && (!disNumuneMi(eski) || !!eski._silindi !== (op === 'undel'))) {
        hata('Bu numune girişi artık düzenlenemiyor. Sayfayı yenileyip yeniden deneyin.', 'This sample entry can no longer be edited. Refresh the page and try again.');
      }
      const kullanan = mevcut ? kapKullanimi(d, eski) : '';
      const kullanimHatasi = () => {
        throw new Error(M_('Bu kap {0} kaydında kullanılmış; miktarı değiştirilemez ve silinemez. Kalan litreyi düzeltmek için Raf sayımını kullanın.', kullanan));
      };
      if (op === 'del') {
        if (kullanan) kullanimHatasi();
        return [{ c: 'sayim', k: id, op }];
      }
      const acikVar = (k) => (stok(d).dolu.get(kalemAnahtari(k))?.acikL || 0) > 1e-9;
      const cakisma = () => hata('Bu adla açık bir kap zaten rafta. İki kabın karışmaması için parti adını ayırın (örn. OYKA 2).', 'An open container with this name is already on the shelf. Use a different batch name so the two do not mix (e.g. OYKA 2).');
      if (op === 'undel') {
        if (!sayi(eski.fark) && acikVar(eski)) cakisma();
        return [{ c: 'sayim', k: id, op }];
      }
      const metin = (k) => String(veri[k] ?? '').trim();
      const kap = ambalajlar(d, { hepsi: true }).find((a) => a.id === veri.ambalaj);
      const adet = Number(veri.adet), litre = yuvarla(sayi(veri.litre)), hacim = sayi(kap?.litre);
      if (!urunBul(d, veri.urun)) hata('Gelen numunenin ürününü seçin.', 'Choose the product of the received sample.');
      if (!metin('parti')) hata('Bu kabı kendi malımızdan ayırmak için parti adı yazın (örn. OYKA).', 'Enter a batch name to keep this container separate from our own stock (e.g. OYKA).');
      if (metin('parti').includes('|')) hata('Parti adında | işareti kullanmayın.', 'Do not use the | character in the batch name.');
      if (!(hacim > 0)) hata('Numunenin geldiği kabı seçin.', 'Choose the container the sample came in.');
      if (!Number.isSafeInteger(adet) || adet < 1) hata('Kap adedini 1 veya daha büyük bir tam sayı yazın.', 'Enter the number of containers as a whole number of 1 or more.');
      if (!(litre > 0) || litre > hacim * adet + 1e-9) {
        throw new Error(M_('İçindeki miktar 0’dan büyük, en fazla {0} olmalı. Litreyi düzeltin ya da daha büyük bir kap seçin.', litreYazi(hacim * adet)));
      }
      const dolu = litre >= hacim * adet - 1e-9;
      if (!dolu && adet > 1) hata('Kısmen dolu kapları tek tek girin: adedi 1 yapıp içindeki litreyi yazın.', 'Enter partly filled containers one by one: set the quantity to 1 and enter the litres inside.');
      if (!metin('kisi')) hata('Numuneyi teslim alan kişiyi seçin.', 'Choose who received the sample.');
      if (!fiiliTarihGecerli(veri.tarih)) hata('Geliş tarihini kontrol edin; ileri bir tarih olamaz.', 'Check the arrival date; it cannot be in the future.');
      const v = { tur: 'dis', islem: 'dis-numune', tarih: veri.tarih, urun: veri.urun, parti: metin('parti'), ambalaj: veri.ambalaj,
        fark: dolu ? adet : 0, litre, kisi: metin('kisi'), neden: 'Dışarıdan gelen numune', firma: metin('firma'), notlar: metin('notlar') };
      if (!mevcut && !v.firma) hata('Numuneyi gönderen firmayı yazın.', 'Enter the company that sent the sample.');
      if (kullanan && (['tarih', 'fark', 'litre'].some((k) => eski[k] !== v[k]) || kalemAnahtari(eski) !== kalemAnahtari(v))) kullanimHatasi();
      if (!dolu && !(eski && !sayi(eski.fark) && kalemAnahtari(eski) === kalemAnahtari(v)) && acikVar(v)) cakisma();
      // Personel görünümünde firma ve not gelmez; düzenlerken boş değerle silinmesinler.
      if (mevcut && veri.gizliAlanlar) { delete v.firma; delete v.notlar; }
      if (!eski) v.no = yeniNo(d, 'sayim', veri.tarih);
      return [{ c: 'sayim', k: id, op, v }];
    });
  }

  function dolumYaz(depo, kayit, op, v = {}) {
    if (kayit.kaynakTur === 'AcikIBC' && (op !== 'put' || ['stokIbc','kaynakTur','kaynakNo','tarih','urun','parti','ambalaj','adet'].some((alan) => Object.hasOwn(v,alan)))) {
      throw new Error(T_('Stok bağlantılı numune dolumunda yalnızca stok dışı bilgiler düzenlenebilir.'));
    }
    if (!kayit.isEmriId) return depo.kaydet([{ c: 'dolum', k: kayit.id, op, v }]);
    return depo.numuneIslem((d) => {
      const dolum = d.kayit('dolum', kayit.id);
      const e = d.kayit('isemri', kayit.isEmriId);
      const s = e?.sevkId && d.kayit('sevk', e.sevkId);
      if (op === 'del' && s && !s._silindi && sevkEtkili(s)) {
        throw new Error(NT.dil.t('Önce doluma bağlı gönderiyi iptal edin.', 'Cancel the shipment linked to this fill first.'));
      }
      const yeni = { ...dolum, ...v };
      if (op === 'put' && (kalemAnahtari(dolum) !== kalemAnahtari(yeni) || dolum.adet !== yeni.adet)) {
        throw new Error(NT.dil.t('İş emrine bağlı dolumun ürün, parti, ambalaj ve adedi değiştirilemez.',
          'The product, batch, packaging and quantity of a fill linked to a work order cannot be changed.'));
      }
      const emir = op === 'put' ? { yapanlar: yeni.dolduranlar, bitis: yeni.tarih } : { dolumSilindi: op === 'del' };
      return [{ c: 'dolum', k: kayit.id, op, v }, ...(e ? [{ c: 'isemri', k: e.id, v: emir }] : [])];
    });
  }

  /* Bir sevkiyat "Gönderildi" olursa stok yeterli mi? haricId: düzenlenen sevkiyatın kendi etkisini yok say. */
  function sevkKontrol(depo, kalemler, haricId) {
    const eski = haricId ? depo.kayit('sevk', haricId) : null;
    const geriEkle = new Map();
    if (eski && !eski._silindi && sevkEtkili(eski) && eski.durum === 'Gönderildi') {
      for (const k of eski.kalemler || []) {
        const a = anahtar(k.urun, k.parti, k.ambalaj);
        geriEkle.set(a, (geriEkle.get(a) || 0) + sayi(k.adet));
      }
    }
    const istenen = new Map();
    for (const k of kalemler) {
      const a = anahtar(k.urun, k.parti, k.ambalaj);
      istenen.set(a, (istenen.get(a) || 0) + sayi(k.adet));
    }
    const eksikler = [];
    for (const [a, adet] of istenen) {
      const mevcut = (stok(depo).dolu.get(a)?.mevcut ?? 0) + (geriEkle.get(a) || 0);
      if (mevcut < adet) {
        const [urun, parti, ambalaj] = a.split('|');
        eksikler.push({ urun, parti, ambalaj, mevcut, istenen: adet });
      }
    }
    return eksikler;
  }

  function yeniNo(depo, c, tarih = bugun()) {
    const yil = tarih.slice(0, 4);
    const re = new RegExp(`^${ONEK[c]}-${yil}-(\\d+)`);
    let en = 0;
    for (const r of depo.kayitlar(c, { silinenler: true })) {
      const m = re.exec(r._asilNo || r.no || '');
      if (m) en = Math.max(en, +m[1]);
    }
    return `${ONEK[c]}-${yil}-${String(en + 1).padStart(4, '0')}`;
  }

  function partiNo(p) {
    const m = /(\d+)\s*$/.exec(p || '');
    return m ? +m[1] : -1;
  }
  function partiler(depo, urun) {
    const s = new Set();
    for (const r of depo.kayitlar('dolum')) if (r.urun === urun && r.parti) s.add(r.parti);
    for (const r of depo.kayitlar('sevk')) for (const k of r.kalemler || []) if (k.urun === urun && k.parti) s.add(k.parti);
    // Açılış sayımıyla girilen partiler de listede görünsün ve sonraki parti no'su onlara göre önerilsin.
    for (const r of depo.kayitlar('sayim')) if (r.tur !== 'bos' && r.urun === urun && r.parti) s.add(r.parti);
    return [...s].sort((a, b) => partiNo(b) - partiNo(a) || trSirala(b, a));
  }
  function sonrakiParti(depo, urun) {
    const l = partiler(depo, urun);
    const en = Math.max(0, ...l.map(partiNo));
    return `Batch #${en + 1}`;
  }

  /* Bir stok kalemi (ürün|parti|ambalaj) veya boş ambalaj için hareket defteri, yürüyen bakiye ile. */
  function defter(depo, { urun, parti, ambalaj, bos: bosMu }) {
    const h = [];
    const kayit = (c) => depo.kayitlar(c).filter((r) => !r.gecmis && !r.iptal); // açılış öncesi ve iptal edilenler bakiyeye girmez
    const ayni = (r) => r.urun === urun && (r.parti || '') === (parti || '') && r.ambalaj === ambalaj;
    if (bosMu) {
      for (const r of kayit('alim')) if (r.ambalaj === ambalaj) h.push({ tarih: r.tarih, t: r._olusturma, c: 'alim', r, adet: sayi(r.adet), aciklama: r.tedarikci || 'Satın alma' });
      for (const r of kayit('dolum')) if (r.ambalaj === ambalaj) h.push({ tarih: r.tarih, t: r._olusturma, c: 'dolum', r, adet: -sayi(r.adet), aciklama: `${r.urun}${r.parti ? ' · ' + r.parti : ''} dolumu` });
      for (const r of kayit('sayim')) {
        if (r.tur !== 'bos' || r.ambalaj !== ambalaj) continue;
        const aciklama = bosCikisMi(r) ? [r.kisi, r.neden].filter(Boolean).join(' · ') : r.neden || 'Sayım düzeltmesi';
        h.push({ tarih: r.tarih, t: r._olusturma, c: 'sayim', r, adet: sayi(r.fark), aciklama });
      }
    } else {
      for (const r of kayit('dolum')) if (ayni(r)) h.push({ tarih: r.tarih, t: r._olusturma, c: 'dolum', r, adet: sayi(r.adet), aciklama: ['Dolum', dolumKaynagi(r), r.dolduranlar?.length ? 'Dolduran: ' + dolduranYaz(r) : r.hazirlayan].filter(Boolean).join(' · ') });
      for (const s of kayit('sevk')) {
        const adet = (s.kalemler || []).filter(ayni).reduce((t, k) => t + sayi(k.adet), 0);
        if (adet) h.push({ tarih: s.tarih, t: s._olusturma, c: 'sevk', r: s, adet: s.durum === 'Gönderildi' ? -adet : 0, rezerve: s.durum !== 'Gönderildi' ? adet : 0, aciklama: `${s.firma} · ${s.durum}` });
      }
      for (const r of kayit('isemri')) if (ayni(r) && emirRezerve(r)) {
        h.push({ tarih: r.tarih, t: r._olusturma, c: 'isemri', r, adet: 0, rezerve: r.adet, aciklama: r.firma || NT.dil.t('Gönderime hazırlama', 'Shipment preparation') });
      }
      for (const r of kayit('sayim')) {
        if (['bos', 'acik'].includes(r.tur) || !ayni(r) || (disNumuneMi(r) && !sayi(r.fark))) continue; // kısmen dolu gelen kap acikLog'dadır
        h.push({ tarih: r.tarih, t: r._olusturma, c: 'sayim', r, adet: sayi(r.fark), aciklama: disNumuneMi(r) ? disNumuneYazi(r) : r.neden || 'Sayım düzeltmesi' });
      }
      // Açık kap hareketleri (bu kaptan alınanlar, tamamlama, atık, açık kap sayımı)
      for (const x of stok(depo).dolu.get(anahtar(urun, parti, ambalaj))?.acikLog || []) h.push({ ...x });
    }
    h.sort((a, b) => (a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : a.t - b.t));
    let bakiye = 0;
    for (const x of h) { bakiye += x.adet; x.bakiye = bakiye; }
    return h.reverse();
  }

  /* Eski uygulamadaki WhatsApp sayım biçimi korunarak. */
  function whatsappMetni(depo) {
    const st = stok(depo);
    const amb = ambalajlar(depo);
    const ad = (id) => ambalajAdi(depo, id);
    const sira = new Map(amb.map((a, i) => [a.id, i]));
    let t = `📋 *GÜNCEL NUMUNE SAYIM LİSTESİ*\n_${NT.c.tarihYaz(bugun())}_\n\n*BOŞ NUMUNE KAPLARI:*\n`;
    for (const a of amb) {
      const b = st.bos.get(a.id);
      t += `• ${ad(a.id)}: ${b ? b.mevcut : 0} adet${b && b.durum === 'kritik' ? ' ⚠️' : b && b.durum !== 'iyi' ? ' ⛔' : ''}\n`;
    }
    const doluListe = [...st.dolu.values()].filter((d) => d.mevcut > 0 || d.acikL > 0);
    const urunSira = urunler(depo, { hepsi: true });
    const bolum = (baslik, liste, grupla) => {
      if (!liste.length) return '';
      let s = `\n---\n\n*${baslik}*\n`;
      const gruplar = new Map();
      for (const d of liste) {
        const g = grupla(d);
        if (!gruplar.has(g)) gruplar.set(g, []);
        gruplar.get(g).push(d);
      }
      for (const [g, l] of gruplar) {
        s += `• *${g}:*\n`;
        l.sort((a, b) => (sira.get(a.ambalaj) ?? 99) - (sira.get(b.ambalaj) ?? 99));
        for (const d of l) s += buyukKap(d.ambalaj) ? `   ${ad(d.ambalaj)} ➔ ${litreYazi(kalanLitre(depo, d))} kaldı\n` : `   ${ad(d.ambalaj)} ➔ ${d.mevcut} adet${d.acikL > 0 ? ` + açık kap ${litreYazi(d.acikL)}` : ''}\n`;
      }
      return s;
    };
    const partililer = urunSira.filter((u) => u.partili);
    for (const u of partililer) {
      const l = doluListe.filter((d) => d.urun === u.ad).sort((a, b) => partiNo(b.parti) - partiNo(a.parti));
      t += bolum(`${u.ad.toLocaleUpperCase('tr-TR')} (Parti Bazlı):`, l, (d) => d.parti || 'Partisiz');
    }
    const partiliAdlar = new Set(partililer.map((u) => u.ad));
    const digerleri = doluListe.filter((d) => !partiliAdlar.has(d.urun)).sort((a, b) => trSirala(a.urun, b.urun));
    t += bolum('AR-GE / DİĞER ÜRÜNLER:', digerleri, (d) => d.urun + (d.parti ? ` (${d.parti})` : ''));
    return t.trim();
  }

  /* Eski AI Studio uygulamasının numune_data.json yedeğini olaylara çevirir. Tekrar aktarılırsa kopya oluşmaz.
     gecmis: true → kayıtlar yalnızca geçmiş olarak durur, stoku değiştirmez (stok açılış sayımıyla başladığı için
     eski hareketler stoğu ikinci kez saydırırdı). */
  async function eskiVeriyiAktar(depo, veri, { gecmis = false } = {}) {
    if (!veri || !Array.isArray(veri.purchases) || !Array.isArray(veri.fillings) || !Array.isArray(veri.shipments)) {
      throw new Error('Bu dosya eski sistemin yedeği gibi görünmüyor (purchases / fillings / shipments bulunamadı).');
    }
    const isaret = gecmis ? { gecmis: true } : {};
    const parti = (p) => (!p || /^ar-?ge$/i.test(String(p).trim()) ? '' : String(p).trim());
    const ekCevir = async (dataUrl) => {
      if (!dataUrl || !String(dataUrl).startsWith('data:')) return [];
      const blob = await (await fetch(dataUrl)).blob();
      const uzanti = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
      return [await depo.ekYaz(new File([blob], `etiket.${uzanti}`, { type: blob.type }))];
    };
    const ops = [];
    const urunAdlari = new Set([...(veri.knownProducts || [])]);
    const partiliAdlar = new Set();
    for (const f of veri.fillings) { urunAdlari.add(f.urunAdi); if (parti(f.batchNo)) partiliAdlar.add(f.urunAdi); }
    for (const s of veri.shipments) { urunAdlari.add(s.urunAdi); if (parti(s.batchNo)) partiliAdlar.add(s.urunAdi); }
    for (const ad of urunAdlari) {
      if (!ad || urunBul(depo, ad)) continue;
      ops.push({ c: 'urun', k: kisaAd(ad), v: { ad, partili: partiliAdlar.has(ad), alarm: ad === 'Ecosky 3103', kritik: 5, aktif: true } });
    }
    for (const p of veri.purchases) {
      ops.push({ c: 'alim', k: `eski-${p.id}`, v: { no: p.id, tarih: p.tarih, ambalaj: p.ambalajTipi, adet: sayi(p.adet), tedarikci: p.tedarikci || '', faturaNo: p.faturaNo || '', birimFiyat: p.fiyatBirim ?? '', notlar: p.notlar || '', ...isaret } });
    }
    for (const f of veri.fillings) {
      ops.push({ c: 'dolum', k: `eski-${f.id}`, v: { no: f.id, tarih: f.tarih, urun: f.urunAdi, parti: parti(f.batchNo), ambalaj: f.siseHacmi, adet: sayi(f.adet), hazirlayan: f.hazirlayan || '', notlar: f.notlar || '', ekler: await ekCevir(f.etiketGorseli), ...isaret } });
    }
    for (const s of veri.shipments) {
      ops.push({
        c: 'sevk', k: `eski-${s.id}`,
        v: {
          no: s.id, tarih: s.gonderiTarihi, firma: s.firmaAdi || '', yetkili: s.irtibatYetkilisi || '', sekil: s.gonderiSekli || 'Kargo',
          sebep: s.talepSebebi || '', durum: SEVK_DURUMLARI.includes(s.sevkiyatDurumu) ? s.sevkiyatDurumu : 'Beklemede',
          kargoFirma: s.kargoFirmasi || '', takipNo: s.takipNo || '', adres: s.teslimAdresi || '', notlar: s.notlar || '',
          kalemler: [{ urun: s.urunAdi, parti: parti(s.batchNo), ambalaj: s.ambalajTipi, adet: sayi(s.gonderilenAdet) }],
          ekler: await ekCevir(s.etiketGorseli), ...isaret,
        },
      });
    }
    if (ops.length) await depo.kaydet(ops);
    return { alim: veri.purchases.length, dolum: veri.fillings.length, sevk: veri.shipments.length };
  }

  /* Tam yedek: tüm olaylar. Geri yükleme = olayları kendi dosyana yazmak (kimlik korunur, kopya oluşmaz). */
  function yedek(depo) {
    return JSON.stringify({ uygulama: 'SKYHEM Numune Takip', format: 1, tarih: new Date().toISOString(), olaylar: depo.sirali }, null, 0);
  }
  async function yedektenYukle(depo, veri) {
    if (!veri || !Array.isArray(veri.olaylar)) throw new Error('Geçerli bir Numune Takip yedeği değil.');
    const yeni = veri.olaylar.filter((e) => !depo.olaylar.has(e.id));
    for (const e of yeni) depo.ekle(e);
    depo.bekleyen.push(...yeni);
    depo.bekleyenKaydet(depo.bekleyen);
    depo.yenidenHesapla();
    depo.bildir({});
    await depo.gonder();
    return yeni.length;
  }


  /* ---------------- Şişe (numune kabı) numaraları ve etiketleri ----------------
     Gönderi kaydında siseler: [{ no:'PR300226/3', urun, parti, ambalaj, ek:{dosya,ad,tur,boyut}|null }] (01.10.2026'da eklendi;
     eski kayıtlarda yok). Kalemler (stok) değişmez; her kalemin adet kadar "yuvası" vardır, şişeler sırayla eşlenir.
     Numara (sample no, örn. 0608261/1) serbest metindir ve kullanıcı belirler; sistem öneri üretmez (2026-10-12). */
  function siseSlotlari(kalemler, siseler = []) {
    const grup = new Map();
    for (const x of siseler || []) {
      const k = anahtar(x.urun, x.parti, x.ambalaj);
      if (!grup.has(k)) grup.set(k, []);
      grup.get(k).push(x);
    }
    return (kalemler || []).map((k) => {
      const g = grup.get(anahtar(k.urun, k.parti, k.ambalaj)) || [];
      return Array.from({ length: Math.max(0, Math.floor(sayi(k.adet))) }, () => {
        const x = g.shift();
        return { urun: k.urun, parti: k.parti || '', ambalaj: k.ambalaj, no: x?.no || '', ek: x?.ek || null };
      });
    });
  }
  /* Kaydedilecek liste: kalemlere uyan, numarası ya da etiketi olan şişeler. */
  const siseTemizle = (kalemler, siseler) => siseSlotlari(kalemler, siseler).flat()
    .map((x) => ({ ...x, no: String(x.no || '').trim() })).filter((x) => x.no || x.ek);
  function siseBul(depo, no) {
    const q = String(no || '').trim().toLocaleUpperCase('tr');
    if (!q) return null;
    for (const r of depo.kayitlar('sevk')) for (const x of r.siseler || []) if (String(x.no).trim().toLocaleUpperCase('tr') === q) return { sevk: r, sise: x };
    return null;
  }

  NT.hesap = {
    AMBALAJLAR, URUNLER, SEVK_DURUMLARI, GONDERI_SEKILLERI, DOLUM_KAYNAKLARI, dolumKaynagi, DOLUM_KISILERI, dolumKisileri, dolduranYaz, ONEK,
    kisaAd, anahtar, ambalajlar, ambalajAdi, urunler, urunBul, varsayilanlariYaz, stok, bosMevcut, doluMevcut,
    sevkKontrol, yeniNo, partiler, sonrakiParti, partiNo, defter, whatsappMetni, eskiVeriyiAktar, yedek, yedektenYukle,
    acikOnizleme, kaynakKaplar, litreYazi, bosCikisMi, bosCikisYaz, fiiliTarihGecerli,
    buyukKap, kalanLitre, disNumuneMi, disNumuneYaz, disNumuneYazi, kapKullanimi, emirKaynagi, emirKaynakHatasi,
    emirAcabilir, emirAcik, emirRezerve, emirSevkeHazir, emirYaz, emirGrubu, emirGruplari, grupSatirlari, grupGorselleri, sevkEmirleri, sevkYaz, dolumYaz, kalemAnahtari, kalemAdedi,
    siseSlotlari, siseTemizle, siseBul, sevkEtkili, labSevkMi, labSevkYaz, musteriSevkleri, sevkLitre, firmaBilgisi, ulkeler, ulkeIngilizce, ulkeTelefonlari, telefonCoz, telefonBirlestir, ulkeIso,
  };
})(typeof window !== 'undefined' ? window : globalThis);
