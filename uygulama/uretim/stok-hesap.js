/* Üretim stoku. Kaynaklar ve numaralı IBC'ler ortak hareket defterinden hesaplanır. */
(function (root) {
  'use strict';
  const NT = (root.NT = root.NT || {});
  const konumlar = ['Üretim sahası', 'Depo-1', 'Depo-2', 'Kor Kimya']; // Kor Kimya: Kor Kimya sahasında bekleyen CTO isotankları (sekreter, 2026-11-24)
  const limit = 8000000;
  const cinsler = { cto: 'CTO', gliserin: 'Gliserin', urun: 'Son ürün' };
  const urunler = ['Ecosky 3103', 'Ecosky 2108', 'Ecophalt', 'Ecotall'];
  const kod = (v) => String(v ?? '').trim().toUpperCase().replace(/İ/g, 'I');
  const tankId = (v) => 'ISO:' + kod(v).replace(/\s+/g, '');
  const uretimId = (urun, parti) => 'URETIM:' + kod(urun) + '|' + kod(parti);
  /* Son ürün batch yazımı (sekreter kararı, 2026-11-30): batch numaraları tek tek ve başında "Batch #" ile yazılır.
     Rakamla başlayan girişin başına eklenir: "17-18-19-20" → "BATCH #17-18-19-20". Kayıt büyük harfle tutulur, ekranda "Batch #" görünür. */
  function batchKod(v) {
    const t = String(v ?? '').trim();
    const govde = t.replace(/^batch\s*#?\s*/i, '');
    return /^\d/.test(govde) ? kod('Batch #' + govde.replace(/\s*-\s*/g, '-')) : kod(t);
  }
  const batchGoster = (p) => String(p ?? '').replace(/^BATCH #/, 'Batch #');
  const ayniListe = (a, b) => JSON.stringify([...a].map(kod).sort()) === JSON.stringify([...b].map(kod).sort());
  const toplam = (liste) => liste.reduce((t, x) => t + x.gram, 0);
  /* Açık ambalaj sınırları (sekreter kararı, 2026-12-03): IBC 960 kg, varil 200 kg altı açıktır. Üstüne doldurmak serbesttir. */
  const acikSinirlar = { IBC: 960000, Varil: 200000 };
  const acikIbcSiniri = acikSinirlar.IBC;
  const acikSinir = (ambalaj) => acikSinirlar[ambalaj || 'IBC'] || 0;
  const acikAmbalaj = (i) => !!i && i.durum === 'serbest' && i.gram > 0 && i.gram < acikSinir(i.ambalaj);
  const acikIbc = (i) => i?.ambalaj === 'IBC' && acikAmbalaj(i);
  /* Ürün adı eşleşmesi boşluğa duyarsızdır: "Ecosky3103" ile "Ecosky 3103" aynı üründür (İş 077). */
  const urunKod = (v) => kod(v).replace(/\s+/g, '');
  // 2.10: bilinen ürün boşluk/harf farkıyla yazılsa da kayıtlı adıyla saklanır ("Ecosky3103" → "Ecosky 3103").
  const urunAdi = (v) => urunler.find((u) => urunKod(u) === urunKod(v)) || String(v ?? '').trim();
  /* Geri al (İş 077): kayıt silinmez, "geri_al" hareketi hedef hareketi hesaptan çıkarır. Sunucu aynı kuralları uygular. */
  const geriAlinabilirTurler = ['giris', 'dolum', 'acilis_ibc', 'ibc_tamamla', 'ibc_dolum', 'sayim'];
  function olayAnahtarlari(h) {
    const l = [];
    if (h.kaynak) l.push('K:' + h.kaynak);
    if (h.tip === 'aktar' && h.hedef) l.push('K:' + h.hedef);
    for (const no of [h.kaynakIbc, h.hedefIbc, ...(h.ibcler || []).map((i) => i.no), ...(h.numaralar || [])]) if (no) l.push('IBC:' + kod(no));
    return l;
  }
  const pozitif = (v) => Number.isSafeInteger(v) && v > 0 && v <= 1000000000;
  function gram(v) {
    const s = String(v ?? '').trim().replace(',', '.');
    return /^\d+(?:\.\d{1,3})?$/.test(s) ? Math.round(Number(s) * 1000) : 0;
  }
  function seri(ilkNo, adet, ortakGram) {
    const m = /^(.*?)(\d+)$/.exec(kod(ilkNo));
    if (!m || !Number.isSafeInteger(adet) || adet < 1 || adet > 100) return [];
    const [, onek, rakam] = m;
    const bas = BigInt(rakam);
    return Array.from({ length: adet }, (_, i) => ({
      no: onek + String(bas + BigInt(i)).padStart(rakam.length, '0'), kg: pozitif(ortakGram) ? String(ortakGram / 1000) : '',
    }));
  }

  const bosId = (tur, no) => tur === 'İsotank' ? tankId(no) : tur + ':' + kod(no);

  function hesapla(depo) {
    const kaynaklar = new Map();
    const ibcler = new Map();
    const bos = new Map();
    const eskiNumaralar = new Map();
    function bosAdetEkle(ambalaj, konum, fark) {
      const id = ambalaj + ":" + konum;
      const adet = (bos.get(id)?.adet || 0) + fark;
      if (adet === 0) bos.delete(id);
      else bos.set(id, {ambalaj, konum, adet});
    }
    /* Kirli boş ambalaj (İş 067): IBC/varil konum başına adetle, isotank numarasıyla tutulur. Her kirli grubun nedeni notlarda
       saklanır; yıkanınca en eski notlardan düşülür. Temiz boş ambalaj eskisi gibi bos haritasındadır ve dolum yalnız oradan yapılır. */
    const kirli = new Map();
    const kirliTank = new Map();
    const not = (h, neden) => ({ neden: neden ?? String(h.neden ?? '').trim(), tarih: h.tarih, kim: h._olusturan || h._degistiren || '' });
    function kirliEkle(ambalaj, konum, adet, n) {
      const id = ambalaj + ':' + konum;
      const x = kirli.get(id) || { id, ambalaj, konum, adet: 0, notlar: [] };
      x.adet += adet;
      x.notlar.push({ ...n, adet });
      kirli.set(id, x);
    }
    /* grup verilirse (kirli nedeni metni) önce o nedenli notlardan, kalan varsa en eski notlardan düşülür.
       Böylece aynı konumdaki kirli ambalajın bir kısmı yıkanıp bir kısmı atığa ayrılabilir. */
    function kirliDus(ambalaj, konum, adet, grup) {
      const x = kirli.get(ambalaj + ':' + konum);
      if (!x) return [];
      x.adet -= adet;
      const giden = [];
      let kalan = adet;
      const sirayla = grup == null ? x.notlar : [...x.notlar.filter((n) => n.neden === grup), ...x.notlar.filter((n) => n.neden !== grup)];
      for (const n of sirayla) {
        if (kalan <= 0) break;
        const d = Math.min(n.adet, kalan);
        n.adet -= d;
        kalan -= d;
        giden.push({ ...n, adet: d });
      }
      x.notlar = x.notlar.filter((n) => n.adet > 0);
      if (x.adet <= 0) kirli.delete(x.id);
      return giden;
    }
    /* Konum değiştir (2.8, Kamil 09.12): numaralı kaplarda (isotank, dolu IBC/varil) yalnız konum değişir; boş/kirli IBC ve varil
       adetleri eski konumdan düşüp yenisine eklenir, kirli notları da birlikte taşınır. Miktar ve batch değişmez. */
    function tasi(h) {
      if (h.numaralar) {
        for (const no of h.numaralar) {
          if (h.ambalaj === 'İsotank') {
            const id = tankId(no);
            const k = kaynaklar.get(id);
            if (k) k.konum = h.konum;
            const t = bos.get(id);
            if (t) t.konum = h.konum;
          } else {
            const i = ibcler.get(kod(no));
            if (i) i.konum = h.konum;
          }
        }
      } else if (h.durum === 'kirli') {
        for (const n of kirliDus(h.ambalaj, h.nereden, h.adet)) kirliEkle(h.ambalaj, h.konum, n.adet, n);
      } else {
        bosAdetEkle(h.ambalaj, h.nereden, -h.adet);
        bosAdetEkle(h.ambalaj, h.konum, h.adet);
      }
    }
    const tumHareketler = [...depo.kayitlar('stok'), ...depo.kayitlar('bosAmbalaj'), ...depo.kayitlar('bosTemizlik')].sort((a, b) => a._olusturma - b._olusturma);
    const geriAlinan = new Map();
    for (const h of tumHareketler) if (h.tip === 'geri_al' && h.olay) geriAlinan.set(h.olay, h);
    const hareketler = tumHareketler.filter((h) => h.tip !== 'geri_al' && !geriAlinan.has(h.id));
    function giris(h, id, yer, tur) {
      let k = kaynaklar.get(id);
      if (!k?.gram) {
        k = { id, yer, tur, cins: h.cins, urun: h.urun, gram: 0, partiler: new Map() };
        kaynaklar.set(id, k);
      }
      k.konum = h.konum || k.konum || '';
      k.gram += h.gram;
      const partiler = h.partiler?.length ? h.partiler : [h.parti];
      for (const parti of partiler) {
        const onceki = k.partiler.get(parti);
        k.partiler.set(parti, onceki === null || partiler.length > 1 ? null : (onceki || 0) + h.gram);
      }
    }
    for (const h of hareketler) {
      if (h.tip === 'kirli_giris') { kirliEkle(h.ambalaj, h.konum, h.adet, not(h)); continue; }
      // Atığa ayrılan kirli IBC/varil stoktan tamamen çıkar; temize dönmez.
      if (h.tip === 'atik') { kirliDus(h.ambalaj, h.konum, h.adet, h.grup); continue; }
      if (h.tip === 'kirlendi' || h.tip === 'yikandi') {
        if (h.ambalaj === 'İsotank') {
          for (const no of h.numaralar) h.tip === 'kirlendi' ? kirliTank.set(tankId(no), [not(h)]) : kirliTank.delete(tankId(no));
        } else if (h.tip === 'kirlendi') {
          bosAdetEkle(h.ambalaj, h.konum, -h.adet);
          kirliEkle(h.ambalaj, h.konum, h.adet, not(h));
        } else {
          kirliDus(h.ambalaj, h.konum, h.adet, h.grup);
          bosAdetEkle(h.ambalaj, h.konum, h.adet);
        }
        continue;
      }
      if (h.tip === 'tasi') { tasi(h); continue; }
      if (h.tip === 'bos_giris') {
        if (h.ambalaj === 'İsotank') {
          for (const no of h.numaralar) bos.set(tankId(no), { no, ambalaj: h.ambalaj, konum: h.konum || '', adet: 1 });
        } else if (h.adet != null) bosAdetEkle(h.ambalaj, h.konum, h.adet);
        else for (const no of h.numaralar) eskiNumaralar.set(bosId(h.ambalaj,no), {ambalaj:h.ambalaj, konum:h.konum || ''});
        continue;
      }
      // Sunucu, isotankı 0 kg'a indiren harekete tankKirli yazar (İş 077): boşalan tank yıkanana kadar kirli boştadır.
      if (h.tankKirli && h.kaynak) kirliTank.set(h.kaynak, [not(h, 'Boşaldı, yıkanmadı')]);
      if ((h.tip === 'giris' && h.tur === 'isotank') || h.tip === 'aktar') { bos.delete(bosId('İsotank', h.yer)); kirliTank.delete(bosId('İsotank', h.yer)); }
      if (h.tip === 'giris') { giris(h, h.kaynak, h.yer, h.tur); continue; }
      const k = kaynaklar.get(h.kaynak);
      if (h.tip === 'aktar') {
        // Kaynağı bulunamayan (silinmiş ya da sırası bozuk) hareket bütün stok ekranını düşürmesin.
        if (!k) continue;
        k.gram -= h.gram;
        giris({ ...h, cins: k.cins, urun: k.urun, parti: k.partiler.keys().next().value }, h.hedef, h.yer, 'isotank');
      } else if (h.tip === 'tuketim' || h.tip === 'dolum' || h.tip === 'acilis_ibc') {
        if (k) k.gram -= h.gram;
        if (h.tip === 'dolum' && h.bosKonum != null) bosAdetEkle(h.ambalaj || 'IBC', h.bosKonum, -h.ibcler.length);
        if (h.tip !== 'tuketim') for (const i of h.ibcler) {
          const eskiId = bosId(h.ambalaj || 'IBC', i.no);
          const oncekiKonum = eskiNumaralar.get(eskiId)?.konum;
          if (h.bosKonum == null && h.bosStoktanDus !== false) eskiNumaralar.delete(eskiId);
          ibcler.set(i.no, { ...i, konum: h.konum || oncekiKonum || '', ambalaj: h.ambalaj || 'IBC', urun: k?.urun || h.urun, kaynak: k?.yer || '', kaynakId: k?.id || '', kaynakTur: k?.tur || 'acilis',
            partiler: k ? [...k.partiler.keys()] : h.partiler,
            tarih: h.tarih, durum: h.siparis ? 'ayrildi' : 'serbest', siparis: h.siparis || '',
            girisler: [{ kaynak: k?.yer || '', kaynakId: k?.id || '', gram: i.gram, partiler: k ? [...k.partiler.keys()] : h.partiler, tarih: h.tarih }] });
        }
      } else if (h.tip === 'sayim') {
        // Sayım düzeltmesi: kaynağın bakiyesi sayılan net kg'a eşitlenir. Batch de düzeltildiyse,
        // bu kaynaktan doldurulmuş ve hâlâ serbest olan ambalajların aynı batch yazısı da yenisiyle değişir.
        if (k) {
          if (h.partiler) {
            const eski = [...k.partiler.keys()];
            for (const i of ibcler.values()) {
              if (i.durum !== 'serbest' || !i.girisler) continue;
              const gruplar = i.girisler.filter((g) => g.kaynakId === k.id && ayniListe(g.partiler, eski));
              if (!gruplar.length) continue;
              for (const g of gruplar) g.partiler = [...h.partiler];
              i.partiler = [...new Set(i.girisler.flatMap((g) => g.partiler).map(kod))];
            }
          }
          if (h.partiler || h.gram !== k.gram) {
            const sayilanPartiler = h.partiler || [...k.partiler.keys()];
            k.partiler = new Map(sayilanPartiler.map((p) => [p, sayilanPartiler.length === 1 ? h.gram : null]));
          }
          k.gram = h.gram;
        }
      } else if (h.tip === 'ibc_tamamla' || h.tip === 'ibc_numune') {
        const kaynakIbc = ibcler.get(kod(h.kaynakIbc));
        const kaynak = kaynakIbc || k;
        /* IBC'ye aktar (2.9, Kamil 18.12): hedef yeni bir IBC olabilir. Boş temiz IBC stoğundan bir adet düşer,
           numara dolu stoğa kaynağın ürünüyle girer; miktar ve batch aşağıdaki ortak tamamlama adımıyla eklenir. */
        if (h.tip === 'ibc_tamamla' && h.hedefYeni && kaynak) {
          if (h.bosKonum != null) bosAdetEkle('IBC', h.bosKonum, -1);
          ibcler.set(kod(h.hedefIbc), { no: kod(h.hedefIbc), gram: 0, konum: h.konum || '', ambalaj: 'IBC', urun: kaynak.urun, kaynak: kaynakIbc?.no || k?.yer || '',
            kaynakId: kaynakIbc ? '' : k?.id || '', kaynakTur: kaynakIbc ? 'ibc' : k?.tur || '', partiler: [], tarih: h.tarih, durum: 'serbest', siparis: '', girisler: [] });
        }
        const hedef = h.tip === 'ibc_tamamla' ? ibcler.get(kod(h.hedefIbc)) : null;
        if (kaynak && (h.tip === 'ibc_numune' || hedef)) {
          const partiler = h.stokPartileri || (kaynakIbc ? kaynakIbc.partiler : [...k.partiler.keys()]);
          kaynak.gram -= h.gram;
          if (hedef) {
            hedef.gram += h.gram;
            hedef.partiler = [...new Set([...(hedef.partiler || []), ...partiler].map(kod))];
            /* Karışım ayrıntısı: IBC'den gelen payda kaynak IBC'nin kendi kökeni (dolduğu isotank/üretim) de saklanır. */
            const koken = kaynakIbc ? [...new Set((kaynakIbc.girisler?.length ? kaynakIbc.girisler.map((x) => x.kaynak) : [kaynakIbc.kaynak]).filter(Boolean))] : [];
            hedef.girisler.push({ kaynak: h.kaynakAdi || kaynakIbc?.no || k?.yer, kaynakId: kaynakIbc ? '' : k.id, kaynakIbc: kaynakIbc ? kaynakIbc.no : '', koken,
              gram: h.gram, partiler, tarih: h.tarih });
          }
          if (kaynakIbc?.gram === 0) {
            ibcler.delete(kaynakIbc.no);
            if (h.bosIbcKonum) kirliEkle('IBC', h.bosIbcKonum, 1, not(h, h.tip === 'ibc_numune' ? 'Numune alındı, yıkanmadı' : 'IBC’ye aktarıldı, yıkanmadı'));
          }
        }
      } else if (h.tip === 'ibc_dolum') {
        // IBC'den varile: varillerin toplamı kaynak IBC'den düşer; IBC tamamen boşalırsa dolu stoktan çıkar, boş IBC seçilen konuma döner.
        const kb = ibcler.get(kod(h.kaynakIbc));
        if (kb) {
          kb.gram -= h.gram;
          // Varile aktarılıp boşalan IBC yıkanmadan kirli rafa düşer (İş 067 öncesi kayıtlarda temiz sayılırdı).
          if (kb.gram <= 0) {
            ibcler.delete(kb.no);
            if (h.bosIbcKonum) h.bosIbcKirli ? kirliEkle('IBC', h.bosIbcKonum, 1, not(h, 'Varile aktarıldı, yıkanmadı')) : bosAdetEkle('IBC', h.bosIbcKonum, 1);
          }
        }
        if (h.bosKonum != null) bosAdetEkle('Varil', h.bosKonum, -h.ibcler.length);
        for (const i of h.ibcler) {
          ibcler.set(i.no, { ...i, konum: h.konum || '', ambalaj: 'Varil', urun: kb?.urun || h.urun || '', kaynak: kb?.no || kod(h.kaynakIbc), kaynakTur: 'ibc',
            partiler: kb ? [...kb.partiler] : (h.stokPartileri || []), tarih: h.tarih, durum: 'serbest', siparis: '' });
        }
      } else if (h.tip === 'tank_sevk') {
        // 2.9 Satış'tan isotank/dökme sevki: isotank kaleminde tank malla gider (depoda boş tank kalmaz), dökmede kantar kadar düşer.
        if (!k) continue;
        k.gram -= h.gram;
        if (h.tankGitti) kaynaklar.delete(h.kaynak);
      } else for (const no of h.numaralar || []) {
        const i = ibcler.get(no);
        if (!i) continue;
        i.durum = h.tip === 'sevk' ? 'sevk' : h.tip === 'ayir' ? 'ayrildi' : 'serbest';
        if (h.tip === 'ayir') i.siparis = h.siparis;
        if (h.tip === 'birak') i.siparis = '';
        if (h.tip === 'sevk') i.sevk = h.siparis;
      }
    }
    for (const x of eskiNumaralar.values()) bosAdetEkle(x.ambalaj, x.konum, 1);
    for (const k of kaynaklar.values()) {
      if (k.tur === 'isotank' && k.gram === 0) bos.set(bosId('İsotank', k.yer), { no: k.yer, ambalaj: 'İsotank', adet: 1, konum: k.konum });
    }
    for (const [id, notlar] of kirliTank) {
      const t = bos.get(id);
      if (!t) continue;
      bos.delete(id);
      kirli.set(id, { id, no: t.no, ambalaj: 'İsotank', konum: t.konum, adet: 1, notlar });
    }
    return { kaynaklar, ibcler, hareketler, tumHareketler, geriAlinan, bos, kirli };
  }

  /* Geri alınamıyorsa nedeni, alınabiliyorsa boş metin. Yetki (kendi kaydı, 7 gün; yetkili hepsi) ekranda ve sunucuda denetlenir. */
  function geriAlSorunu(s, olayId) {
    const tum = s.tumHareketler || [];
    const i = tum.findIndex((h) => h.id === olayId);
    const o = tum[i];
    if (!o || o.tip === 'geri_al') return 'Geri alınacak işlem bulunamadı.';
    if (s.geriAlinan?.has(o.id)) return 'Bu işlem zaten geri alındı.';
    if (!geriAlinabilirTurler.includes(o.tip)) return 'Bu işlem türü geri alınamaz.';
    if (o.emir || o.siparis) return 'Siparişe bağlı dolum geri alınamaz; Satış Takip’ten düzeltin.';
    const anahtarlar = new Set(olayAnahtarlari(o));
    const sonraki = tum.slice(i + 1).find((h) => h.tip !== 'geri_al' && !s.geriAlinan?.has(h.id) && olayAnahtarlari(h).some((a) => anahtarlar.has(a)));
    if (sonraki) return 'Bu işlemden sonra aynı kaynak veya ambalajla başka işlem yapılmış. Önce sonraki işlemi geri alın.';
    return '';
  }

  function tasimaSorunu(s, h) {
    if (!['İsotank', 'IBC', 'Varil'].includes(h.ambalaj)) return 'Ambalaj türünü seçin.';
    if (!konumlar.includes(h.konum)) return 'Yeni konumu seçin.';
    if (String(h.not ?? '').length > 200) return 'Açıklama en fazla 200 karakter olabilir.';
    if (h.numaralar != null) {
      if (!Array.isArray(h.numaralar) || !h.numaralar.length || h.numaralar.length > 100 || h.numaralar.some((no) => !kod(no) || kod(no).length > 40)) {
        return 'Taşınacak kapları seçin.';
      }
      if (h.ambalaj === 'İsotank') {
        if (h.numaralar.map(tankId).some((id) => !s.kaynaklar.has(id) && !s.bos.has(id) && !s.kirli.has(id))) return 'Bu isotank stokta yok.';
      } else if (h.numaralar.some((no) => { const i = s.ibcler.get(kod(no)); return !i || i.durum === 'sevk' || (i.ambalaj || 'IBC') !== h.ambalaj; })) {
        return 'Bu ambalaj dolu stokta yok.';
      }
      return '';
    }
    if (h.ambalaj === 'İsotank' || !['temiz', 'kirli'].includes(h.durum) || !konumlar.includes(h.nereden) || h.nereden === h.konum
      || !Number.isSafeInteger(h.adet) || h.adet <= 0 || h.adet > 999999) return 'Adet, mevcut ve yeni konumu kontrol edin.';
    if (((h.durum === 'kirli' ? s.kirli : s.bos).get(h.ambalaj + ':' + h.nereden)?.adet || 0) < h.adet) {
      return h.durum === 'kirli' ? 'Bu konumda o kadar kirli ambalaj yok.' : 'Bu konumda o kadar temiz boş ambalaj yok.';
    }
    return '';
  }
  function dogrula(s, h) {
    if (h.tip === 'geri_al') return geriAlSorunu(s, h.olay);
    const k = s.kaynaklar.get(h.kaynak);
    if (!/^\d{4}-\d\d-\d\d$/.test(h.tarih)) return 'Fiili tarihi girin.';
    if (h.tip === 'tasi') return tasimaSorunu(s, h);
    if (h.tip === 'bos_giris') {
      if (['Varil', 'IBC'].includes(h.ambalaj)) {
        return konumlar.includes(h.konum) && Number.isSafeInteger(h.adet) && h.adet > 0 && h.adet <= 2147483647 && !h.numaralar
          ? '' : 'Boş ambalaj adedini ve konumunu kontrol edin.';
      }
      if (h.ambalaj !== 'İsotank' || !h.numaralar?.length || h.numaralar.length > 100 ||
        h.numaralar.some((no) => !no || no.length > 40)) return 'Ambalaj numaralarını kontrol edin.';
      const kimlikler = h.numaralar.map(tankId);
      if (new Set(kimlikler).size !== kimlikler.length || kimlikler.some((id) => s.bos.has(id))) return 'Bu ambalaj zaten boş stokta.';
      if (kimlikler.some((id) => s.kaynaklar.get(id)?.gram > 0)) return 'Bu numara dolu stokta.';
    }
    if (h.tip === 'giris') {
      if (!h.yer || !h.parti || !h.urun || !pozitif(h.gram)) return 'Kaynağı, partiyi ve net kg değerini girin.';
      if (h.partiler?.length > 1 && (!h.acilis || h.tur !== 'isotank' || h.cins !== 'urun')) return 'Birden fazla batch yalnız son ürün isotankı açılışında girilebilir.';
      if (k?.gram && (k.cins !== h.cins || kod(k.urun) !== kod(h.urun))) return 'Bu isotankta başka bir malzeme veya ürünün bakiyesi var.';
      if (h.cins === 'urun') {
        const onceki = s.hareketler.filter((x) => x.tip === 'giris' && x.cins === 'urun' && !x.acilis && kod(x.urun) === kod(h.urun) && kod(x.parti) === kod(h.parti));
        if (!h.acilis && toplam(onceki) + h.gram > limit) return 'Bir üretim batch’i için toplam giriş 8.000 kg’ı aşamaz.';
      }
    }
    if (['kirli_giris', 'kirlendi', 'yikandi', 'atik'].includes(h.tip)) {
      const tank = h.ambalaj === 'İsotank';
      if (!['Varil', 'IBC', 'İsotank'].includes(h.ambalaj) || (tank && ['kirli_giris', 'atik'].includes(h.tip))) return 'Ambalaj türünü seçin.';
      const neden = String(h.neden ?? '').trim();
      const cikis = h.tip === 'yikandi' || h.tip === 'atik';
      if (!cikis && (!neden || neden.length > 200)) return 'Neden kirli olduğunu yazın.';
      if (cikis && neden.length > 200) return 'Açıklama en fazla 200 karakter olabilir.';
      if (h.grup != null && (typeof h.grup !== 'string' || h.grup.length > 200)) return 'Kirli grubunu seçin.';
      if (tank) {
        if (!Array.isArray(h.numaralar) || h.numaralar.length !== 1 || !h.numaralar[0]) return 'İsotank numarasını seçin.';
        const id = tankId(h.numaralar[0]);
        if (h.tip === 'kirlendi' && !s.bos.has(id)) return 'Yalnız boştaki temiz isotank kirli olarak ayrılır.';
        if (h.tip === 'yikandi' && !s.kirli.has(id)) return 'Bu isotank kirli listesinde yok.';
      } else {
        if (!konumlar.includes(h.konum) || !Number.isSafeInteger(h.adet) || h.adet <= 0 || h.adet > 999999) return 'Adet ve konumu kontrol edin.';
        const id = h.ambalaj + ':' + h.konum;
        if (h.tip === 'kirlendi' && (s.bos.get(id)?.adet || 0) < h.adet) return 'Bu konumda o kadar temiz boş ambalaj yok.';
        if (cikis && (s.kirli.get(id)?.adet || 0) < h.adet) return 'Bu konumda o kadar kirli ambalaj yok.';
        if (cikis && h.grup != null && (s.kirli.get(id)?.notlar || []).filter((n) => n.neden === h.grup).reduce((t, n) => t + n.adet, 0) < h.adet) {
          return 'Bu grupta o kadar kirli ambalaj yok.';
        }
      }
    }
    if (((h.tip === 'giris' && h.tur === 'isotank') || h.tip === 'aktar') && s.kirli.has(h.tip === 'aktar' ? h.hedef : h.kaynak)) {
      return 'Bu isotank kirli. Önce yıkandı olarak işaretleyin.';
    }
    if (h.tip === 'sayim') {
      if (!k || !Number.isSafeInteger(h.gram) || h.gram < 0 || h.gram > 1000000000) return 'Sayılan net kg değerini kontrol edin.';
      if (h.onceki !== k.gram) return 'Bakiye bu arada değişti. Sayfayı yenileyip tekrar girin.';
      if (h.partiler != null && (!Array.isArray(h.partiler) || !h.partiler.length || h.partiler.length > 25
        || h.partiler.some((p) => !p || p.length > 80 || p !== kod(p)))) return 'Batch listesini kontrol edin.';
      if (h.gram === k.gram && (!h.partiler || ayniListe(h.partiler, k.partiler.keys()))) return 'Miktar ve batch mevcut kayıtla aynı.';
      const gerekce = String(h.aciklama ?? '').trim();
      if (!gerekce || gerekce.length > 200) return 'Düzeltmenin gerekçesini yazın.';
    }
    if (h.tip === 'ibc_tamamla' || h.tip === 'ibc_numune') {
      const ibc = s.ibcler.get(kod(h.kaynakIbc));
      const yeni = h.tip === 'ibc_tamamla' && h.hedefYeni === true;
      const hedef = yeni ? null : s.ibcler.get(kod(h.hedefIbc));
      const kaynak = ibc || k;
      /* 2.9: IBC'den IBC'ye aktarımda kaynak dolu IBC de olabilir; numune yalnız açık IBC'den çıkar. */
      const kaynakIbcUygun = !!ibc && ibc.ambalaj === 'IBC' && ibc.durum === 'serbest' && (h.tip === 'ibc_tamamla' || acikIbc(ibc));
      if (!kaynak || !pozitif(h.gram) || h.gram > kaynak.gram ||
          (h.kaynakIbc ? !kaynakIbcUygun || h.kaynak : k.tur !== 'isotank' || k.cins !== 'urun')) {
        return 'Açık IBC’yi veya kaynak bakiyesini kontrol edin.';
      }
      if (yeni) {
        const no = kod(h.hedefIbc);
        if (!ibc || (h.elleEmir && !Number.isInteger(h.adim))) return 'Yeni IBC’ye yalnız bir IBC’den aktarılır.';
        if (!no || no.length > 40 || no === ibc.no || kullanimda(s, [no]).length) return 'Yeni IBC numarası dolu stokta zaten var.';
        if (!konumlar.includes(h.konum)) return 'Yeni IBC’nin konumunu seçin.';
        if ((s.bos.get('IBC:' + h.bosKonum)?.adet || 0) < 1) return 'Seçilen konumda boş IBC yok.';
      } else if (h.tip === 'ibc_tamamla' && (!acikAmbalaj(hedef) || hedef === kaynak || urunKod(hedef.urun) !== urunKod(kaynak.urun)
          || !pozitif(hedef.gram + h.gram))) return 'Aynı üründeki açık ambalajı ve aktarılan net kg değerini kontrol edin.';
      if (h.tip === 'ibc_numune' && !ibc) return 'Numune için açık bir IBC seçin.';
      if (ibc && h.gram === ibc.gram && !konumlar.includes(h.bosIbcKonum)) return 'Boşalan IBC’nin konumunu seçin.';
    }
    if (['aktar', 'tuketim', 'dolum'].includes(h.tip)) {
      if (!k || !pozitif(h.gram) || h.gram > k.gram) return 'Net kg değerini ve kaynak bakiyesini kontrol edin.';
      if (h.tip === 'tuketim' && (k.cins === 'urun' || !h.parti)) return 'Tüketim için hammadde ve üretim batch’i seçin.';
      if (h.tip === 'aktar') {
        const hedef = s.kaynaklar.get(h.hedef);
        if (k.tur !== 'uretim' || !h.yer || h.kaynak === h.hedef) return 'Üretim batch’ini ve hedef isotank numarasını girin.';
        if (hedef?.gram && (hedef.cins !== k.cins || kod(hedef.urun) !== kod(k.urun))) return 'Bu isotankta başka bir malzeme veya ürünün bakiyesi var.';
      }
    }
    if (h.tip === 'dolum' && (s.bos.get((h.ambalaj || 'IBC') + ':' + h.bosKonum)?.adet || 0) < h.ibcler.length) {
      return 'Seçilen konumda yeterli boş ambalaj yok.';
    }
    if (h.tip === 'acilis_ibc' && (!h.urun || !h.partiler.length || h.partiler.length > 25)) return 'Ürün ve batch listesini girin.';
    if (h.tip === 'ibc_dolum') {
      const kb = s.ibcler.get(kod(h.kaynakIbc));
      if (!kb || kb.durum !== 'serbest' || kb.ambalaj !== 'IBC' || !pozitif(h.gram) || h.gram > kb.gram) return 'Kaynak IBC’yi ve net kg değerini kontrol edin.';
      if (h.ambalaj !== 'Varil' || h.siparis) return 'IBC’den yalnız varile dolum yapılır.';
      if (h.gram === kb.gram && !konumlar.includes(h.bosIbcKonum)) return 'Boşalan IBC’nin konumunu seçin.';
      if ((s.bos.get('Varil:' + h.bosKonum)?.adet || 0) < h.ibcler.length) return 'Seçilen konumda yeterli boş ambalaj yok.';
    }
    if (h.tip === 'dolum' || h.tip === 'acilis_ibc' || h.tip === 'ibc_dolum') {
      if (h.ambalaj && !['IBC', 'Varil'].includes(h.ambalaj)) return 'Ambalaj türünü seçin.';
      if ((h.tip === 'dolum' && k.cins !== 'urun') || !pozitif(h.gram) || toplam(h.ibcler) !== h.gram
        || !h.ibcler.length || h.ibcler.length > 100 || h.ibcler.some((i) => !i.no || i.no.length > 40 || !pozitif(i.gram))) {
        return 'Her ambalaj için numara ve sıfırdan büyük net kg girin.';
      }
      if (new Set(h.ibcler.map((i) => i.no)).size !== h.ibcler.length || h.ibcler.some((i) => {
        const onceki = s.ibcler.get(i.no);
        return onceki && onceki.durum !== 'sevk';
      })) return 'Bir ambalaj numarası tekrarlanıyor veya dolu stokta zaten var.';
    }
    if (['ayir', 'birak', 'sevk'].includes(h.tip)) {
      const beklenen = h.tip === 'ayir' ? 'serbest' : 'ayrildi';
      if (!h.numaralar.length || h.numaralar.some((no) => s.ibcler.get(no)?.durum !== beklenen)) return 'Ambalaj seçimini güncel stoktan kontrol edin.';
      if (h.tip !== 'birak' && !h.siparis) return 'Sipariş veya sevkiyat numarasını girin.';
      if (h.tip === 'sevk' && new Set(h.numaralar.map((no) => s.ibcler.get(no).siparis)).size > 1) {
        return 'Sevkiyat için aynı siparişe ayrılan ambalajları seçin.';
      }
    }
    return '';
  }
  /* Sıradaki ambalaj numarası önerisi: en son girilen o türden ambalajın öneki, o önekteki en büyük numara + 1 (hane sayısı korunur). */
  function sonrakiNo(s, ambalaj) {
    const nolar = [...s.ibcler.values()].filter((i) => (i.ambalaj || 'IBC') === ambalaj).map((i) => /^(.*?)(\d+)$/.exec(kod(i.no))).filter(Boolean);
    if (!nolar.length) return '';
    const onek = nolar[nolar.length - 1][1];
    const ayni = nolar.filter((m) => m[1] === onek);
    const en = ayni.reduce((m, x) => (BigInt(x[2]) > BigInt(m[2]) ? x : m));
    return onek + String(BigInt(en[2]) + 1n).padStart(en[2].length, '0');
  }
  /* Dolu stokta (sevk edilmemiş) olan numaralar; aynı numarayla yeniden dolum yapılamaz. */
  const kullanimda = (s, nolar) => nolar.filter((no) => { const i = s.ibcler.get(kod(no)); return i && i.durum !== 'sevk'; });
  NT.uretimStoku = { konumlar, cinsler, urunler, kod, batchKod, batchGoster, ayniListe, urunAdi, tankId, uretimId, gram, seri, toplam, hesapla, dogrula, sonrakiNo, kullanimda, acikIbcSiniri, acikIbc, acikSinirlar, acikSinir, acikAmbalaj, urunKod, geriAlSorunu, geriAlinabilirTurler };
})(typeof window !== 'undefined' ? window : globalThis);
