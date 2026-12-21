/* Satış kaydı, hazırlama emri ve fiziksel ambalajlar aynı sipariş anahtarıyla izlenir. */
(function () {
  'use strict';
  const NT = window.NT, S = NT.uretimStoku;
  const kod = S.kod;
  const bag = (id) => 'EMIR/' + id;
  const gruplar = (k) => (k.karisim?.length ? k.karisim.map((p) => p.parti) : k.parti ? [k.parti] : []).map(kod).sort();
  const eslesir = (k, urun, partiler) => S.urunKod(k.urun) === S.urunKod(urun) && (!gruplar(k).length ||
    JSON.stringify(gruplar(k)) === JSON.stringify([...partiler].map(kod).sort()));
  /* Aynı ürün stokta var ama batch yazısı siparişle aynı değilse, stoktaki batch yazıları (kullanıcıya neden eşleşmediğini göstermek için). */
  const farkliBatchler = (stok, k) => {
    const ayni = (urun) => S.urunKod(urun) === S.urunKod(k.urun);
    const yazi = (p) => [...p].map(S.batchGoster).join(' + ');
    return [...new Set([
      ...[...stok.ibcler.values()].filter((i) => i.durum === 'serbest' && i.ambalaj === k.ambalaj && ayni(i.urun) && !eslesir(k, i.urun, i.partiler)).map((i) => yazi(i.partiler)),
      ...[...stok.kaynaklar.values()].filter((x) => x.tur === 'isotank' && x.cins === 'urun' && x.gram > 0 && ayni(x.urun) && !eslesir(k, x.urun, x.partiler.keys())).map((x) => yazi(x.partiler.keys())),
    ].filter(Boolean))];
  };
  /* 2.9 (Kamil 18.12): her sipariş stoktan karşılanır. 1–10 kalem; IBC/varil en fazla 100, isotank ve dökme en fazla 10 adet.
     IBC/varil kalemi hazır ambalajlardan (eksik için dolum emri), isotank kalemi dolu son ürün isotanklarından, dökme kalemi
     bir son ürün isotankından çekilir. Kalem i'nin plan anahtarı id#i (ilk kalem id), ayrılan ambalajlar EMIR/id#i. */
  const SINIR = { IBC: 100, Varil: 100, 'İsotank': 10, 'Dökme': 10 };
  const tankKalemi = (k) => k?.ambalaj === 'İsotank' || k?.ambalaj === 'Dökme';
  const tankSayisi = (k) => k.ambalaj === 'İsotank' ? +k.adet : 1;
  const destekler = (s) => s.kalemler?.length >= 1 && s.kalemler.length <= 10 && s.kalemler.every((k) => SINIR[k.ambalaj] &&
    Number.isInteger(+k.adet) && +k.adet >= 1 && +k.adet <= SINIR[k.ambalaj]);
  const anahtar = (id, i) => i ? id + '#' + i : id;
  const planKalemleri = (sp) => !sp ? [] : Array.isArray(sp.kalemler) ? sp.kalemler : [{ hazir: sp.hazir || [], kaynak: sp.kaynak || '' }];
  const gitmis = (x) => ['Yolda', 'Teslim edildi'].includes(x.durum);
  /* Başka bir siparişe ayrılmış (yola çıkmamış, iptal edilmemiş) isotanklar: id → sipariş no. */
  const ayrilmisTanklar = (satisDepo, haric) => new Map(satisDepo.kayitlar('sevk').filter((x) => x.id !== haric && x.stokPlan && !x.iptal && !gitmis(x))
    .flatMap((x) => planKalemleri(x.stokPlan).flatMap((p) => (p.tanklar || []).map((t) => [t, x.no]))));
  const satisEmirleri = (d) => {
    const son = new Map();
    const dolumlar = d.kayitlar('stok').filter((h) => h.tip === 'dolum' && h.emir);
    for (const e of d.kayitlar('dolumEmri')) {
      if (e.tip === 'plan' || e.tip === 'iptal') son.set(e.satis, e);
    }
    return [...son.values()].filter((e) => e.tip === 'plan' && e.eksik > 0 &&
      !dolumlar.some((x) => x.emir === e.satis && x._olusturma >= e._olusturma));
  };
  /* Üretim Stoku'ndan elle verilen emirler (satıştan bağımsız): iptal edilmemiş ve dolumu yapılmamış olanlar. */
  const elleEmirler = (d) => {
    // Geri alınan dolum/tamamlama emri kapatmaz; emir yeniden bekleyen olur (İş 077).
    const tumStok = d.kayitlar('stok');
    const geriAlinan = new Set(tumStok.filter((x) => x.tip === 'geri_al').map((x) => x.olay));
    const kayitlar = d.kayitlar('dolumEmri'), stok = tumStok.filter((x) => !geriAlinan.has(x.id));
    return kayitlar.filter((e) => e.tip === 'emir' && !kayitlar.some((x) => x.tip === 'emirIptal' && x.emir === e.id)
        && (e.islem === 'karisim' || !stok.some((x) => x.elleEmir === e.id)))
      .map((e) => e.islem === 'karisim' ? karisimDurumu(e, stok) : { ...e, elle: true, eksik: e.adet })
      .filter((e) => e.eksik > 0);
  };
  /* 2.9 Karışım emri (Kamil 18.12): birden çok kaynaktan (son ürün isotankı, dolu veya açık IBC) yeni IBC/varil doldurulur.
     Kaynaklar yazıldığı sırayla dökülür: her ambalaj hedefGram'a kadar dolar; bir kaynak biterken ambalaj açık sınırın altında
     kalırsa sıradaki kaynak onu tamamlar (karışım). Sunucu (uretim-karisim-emri.sql) aynı adımları kendisi hesaplar. */
  function karisimAdimlari(kaynaklar, ambalaj, hedefGram) {
    const sinir = S.acikSinir(ambalaj), adimlar = [];
    let hedef = 0, icerik = 0;
    for (const { kaynak, gram } of kaynaklar) {
      let kalan = gram;
      while (kalan > 0) {
        if (!hedef || icerik >= hedefGram || icerik >= sinir) {
          hedef++; icerik = 0;
          if (hedef > 100) return null;
        }
        const dok = Math.min(kalan, hedefGram - icerik);
        adimlar.push({ kaynak, hedef, gram: dok, yeni: icerik === 0 });
        icerik += dok; kalan -= dok;
      }
    }
    return adimlar;
  }
  /* Hata, [şablon, ...değerler] olarak döner; sayı değerleri gramdır (ekran kg yazar). */
  function karisimPlani(s, { ambalaj, hedefGram, kaynaklar }) {
    const hata = (...a) => ({ hata: a });
    if (!['IBC', 'Varil'].includes(ambalaj)) return hata('Hedef ambalajı IBC ya da Varil seçin.');
    if (!(hedefGram >= 1000 && hedefGram <= 1500000)) return hata('Ambalaj başı net kg 1 ile 1.500 arasında olmalı (IBC için genelde 1000, varil için 200).');
    if (!kaynaklar.length) return hata('En az bir isotank veya IBC kaynağı ekleyin.');
    const liste = [];
    for (const x of kaynaklar) {
      const ibc = x.kaynak.startsWith('IBC:') ? s.ibcler.get(kod(x.kaynak.slice(4))) : null;
      const tank = ibc ? null : s.kaynaklar.get(x.kaynak);
      const ad = ibc ? 'IBC ' + ibc.no : tank?.yer || x.kaynak;
      const bakiye = ibc ? (ibc.ambalaj === 'IBC' && ibc.durum === 'serbest' ? ibc.gram : 0) : tank?.tur === 'isotank' && tank.cins === 'urun' ? tank.gram : 0;
      if (!(bakiye > 0)) return hata('{0} stokta dolu ve serbest değil; listeden başka bir kaynak seçin.', ad);
      if (liste.some((y) => y.kaynak === x.kaynak)) return hata('{0} iki kez seçilmiş; alınacak miktarı tek satırda toplayın.', ad);
      if (x.gram < 0) return hata('{0} için geçerli bir net kg girin (ör. 500).', ad);
      const gram = x.gram || bakiye;
      if (gram > bakiye) return hata('{0} kaynağında {1} var; daha fazlası alınamaz. Alınacak net kg’ı indirin.', ad, bakiye);
      const urun = (ibc || tank).urun;
      if (liste.length && S.urunKod(urun) !== S.urunKod(liste[0].urun)) {
        return hata('Kaynaklar aynı ürün olmalı: {0} ile {1} karıştırılamaz. Diğer ürün için ayrı emir verin.', liste[0].urun, urun);
      }
      liste.push({ kaynak: x.kaynak, gram, yer: ibc ? ibc.no : tank.yer, urun, partiler: ibc ? [...ibc.partiler] : [...tank.partiler.keys()] });
    }
    const adimlar = karisimAdimlari(liste, ambalaj, hedefGram);
    if (!adimlar) return hata('Bu miktar 100’den fazla ambalaj ediyor; kaynak miktarlarını azaltın ya da emri ikiye bölün.');
    return { kaynaklar: liste, adimlar, adet: adimlar[adimlar.length - 1].hedef, urun: liste[0].urun, partiler: [...new Set(liste.flatMap((x) => x.partiler))] };
  }
  /* Kaydedilen adımlar (geri alınanlar hariç): yapılan adım sayısı, yeni ambalajlara verilen numaralar, kalan ambalaj sayısı. */
  function karisimDurumu(e, stok) {
    const hedefNo = {};
    let yapilan = 0;
    for (const h of stok) {
      if (h.elleEmir !== e.id || !Number.isInteger(h.adim)) continue;
      const yeniler = ['dolum', 'ibc_dolum'].includes(h.tip) ? (h.ibcler || []).map((i) => kod(i.no)) : h.hedefYeni ? [kod(h.hedefIbc)] : [];
      yeniler.forEach((no, j) => { const a = e.adimlar[h.adim + j]; if (a) hedefNo[a.hedef] = no; });
      yapilan = Math.max(yapilan, h.adim + (yeniler.length || 1));
    }
    const kalanHedef = new Set(e.adimlar.slice(yapilan).map((a) => a.hedef));
    return { ...e, elle: true, yapilan, hedefNo, eksik: kalanHedef.size };
  }
  /* Sunumda sunucunun karışım adımı denetimi (uretim-karisim-emri.sql karisim_adimi). */
  function karisimKontrol(d, h) {
    const e = elleEmirler(d).find((x) => x.id === h.elleEmir);
    if (!e || e.islem !== 'karisim') throw Error('Karışım emri bulunamadı veya kapanmış. Dolum iş emirleri sayfasını yenileyin.');
    if (h.adim !== e.yapilan) throw Error('Karışım emrinin adımları sırayla kaydedilir. Formu kapatıp emrin kartından yeniden açın.');
    const kaynak = h.kaynakIbc ? 'IBC:' + kod(h.kaynakIbc) : h.kaynak;
    const yeniler = ['dolum', 'ibc_dolum'].includes(h.tip) ? h.ibcler.map((i) => kod(i.no)) : h.hedefYeni ? [kod(h.hedefIbc)] : null;
    for (let j = 0; j < (yeniler ? yeniler.length : 1); j++) {
      const a = e.adimlar[h.adim + j];
      if (!a || a.kaynak !== kaynak || a.yeni !== !!yeniler || (!yeniler && kod(h.hedefIbc) !== e.hedefNo[a.hedef])
        || (yeniler && h.tip !== 'ibc_tamamla' && (h.ambalaj || 'IBC') !== e.ambalaj)) {
        throw Error('Kayıt karışım emrinin planıyla uyuşmuyor. Kaynak sırası ve hedefler emirde sabittir; formu emirden yeniden açın.');
      }
    }
  }
  const emirler = (d) => [...satisEmirleri(d), ...elleEmirler(d)];
  /* Elle emir iki türdür: ambalaj dolumu ve açık IBC tamamlama (islem: 'tamamla', İş 076). Tamamlama emri yalnız
     aynı hedef IBC'ye aynı kaynaktan yapılan tamamlama hareketiyle kapanır; ambalaj dolumu onu kapatamaz. */
  function elleKontrol(d, h) {
    if (Number.isInteger(h.adim)) return karisimKontrol(d, h);
    const e = elleEmirler(d).find((x) => x.id === h.elleEmir);
    const kaynak = h.tip === 'ibc_dolum' || (h.tip === 'ibc_tamamla' && h.kaynakIbc) ? 'IBC:' + kod(h.kaynakIbc) : h.kaynak;
    if (h.tip === 'ibc_tamamla' || e?.islem === 'tamamla') {
      if (!e || e.islem !== 'tamamla' || h.tip !== 'ibc_tamamla' || kod(h.hedefIbc) !== e.hedef || kaynak !== e.kaynak) throw Error('Tamamlama emrindeki hedef IBC’yi ve kaynağı kontrol edin.');
      return;
    }
    if (!e || e.kaynak !== kaynak || (h.ambalaj || 'IBC') !== e.ambalaj || h.ibcler.length !== e.adet || h.siparis) throw Error(e && h.ibcler.length !== e.adet
      ? NT.dil.m('Dolum emri {0}, {1} {2} için verildi; kayıtta {3} ambalaj var. Emir kısmen kapatılamaz.', e.no, e.adet, e.ambalaj, h.ibcler.length)
      : 'Dolum emrindeki kaynak, ambalaj ve adedi kontrol edin.');
  }
  /* Sunucunun (uretim-satis-cok-kalem.sql satis_esitle) ilk hazırlama denetimi; kalem başına plan döner. */
  function planla(d, s, sp, ayrilmis = new Map()) {
    if (!destekler(s) || s.iptal || !['Sipariş','Hazırlanıyor'].includes(s.durum)) throw Error('Sipariş hazırlamaya uygun değil.');
    const planlar = planKalemleri(sp), stok = S.hesapla(d);
    const nolar = planlar.flatMap((p) => p.hazir || []), tlar = planlar.flatMap((p) => p.tanklar || []);
    if (planlar.length !== s.kalemler.length || new Set(nolar.map(kod)).size !== nolar.length || new Set(tlar).size !== tlar.length) {
      throw Error('Seçilen ambalajlar siparişle uyuşmuyor.');
    }
    const uygunTank = (k, x) => !!x && x.tur === 'isotank' && x.cins === 'urun' && x.gram > 0 && eslesir(k, x.urun, x.partiler.keys());
    return s.kalemler.map((k, i) => {
      const p = planlar[i], satis = anahtar(s.id, i);
      if (!tankKalemi(k)) {
        const hazir = p.hazir || [], eksik = +k.adet - hazir.length;
        if (eksik < 0 || hazir.some((no) => {
          const x = stok.ibcler.get(no);
          return !x || x.durum !== 'serbest' || x.ambalaj !== k.ambalaj || !eslesir(k, x.urun, x.partiler);
        })) throw Error('Seçilen ambalajlar siparişle uyuşmuyor.');
        if (eksik && !uygunTank(k, stok.kaynaklar.get(p.kaynak))) throw Error('Siparişe uygun dolu isotank seçin.');
        return { tip: 'plan', satis, no: s.no, kalem: i, kaynak: eksik ? p.kaynak : '', urun: k.urun, ambalaj: k.ambalaj, adet: +k.adet, eksik, hazir, partiler: gruplar(k) };
      }
      const tanklar = p.tanklar || [];
      if (tanklar.length !== tankSayisi(k) || tanklar.some((id) => !uygunTank(k, stok.kaynaklar.get(id)))) throw Error('Siparişe uygun dolu isotank seçin.');
      const ayrik = tanklar.find((id) => ayrilmis.has(id));
      if (ayrik) throw Error(NT.dil.m('Bu isotank başka bir siparişe ayrılmış: {0}.', stok.kaynaklar.get(ayrik).yer));
      return { tip: 'tank', satis, kalem: i, ambalaj: k.ambalaj, tanklar };
    });
  }
  function dolumKontrol(d,h) {
    const e = emirler(d).find((x) => x.satis === h.emir);
    const tank = S.hesapla(d).kaynaklar.get(h.kaynak);
    if (!e || e.kaynak !== h.kaynak || h.ambalaj !== e.ambalaj || h.ibcler.length !== e.eksik || h.siparis !== bag(e.satis) ||
      !tank || !eslesir({urun:e.urun,karisim:e.partiler.map((parti) => ({parti}))},tank.urun,tank.partiler.keys())) throw Error('Dolum emrindeki kaynak, ürün ve ambalaj adedini kontrol edin.');
  }
  async function depoAc() {
    const b = NT.baglanti;
    if (b.mod !== 'demo') {
      const d = b.depoOlustur('uretimstok',b.kod,b.kullanici);
      await d.tara();
      if (!d.cevrimici) throw Error('İşlem için sunucu bağlantısı gerekir.');
      return d;
    }
    const isim = new URLSearchParams(location.search).get('ornek') === 'yogun' ? 'uretimstok-yogun' : 'uretimstok';
    const d = new NT.SunumDepo(isim,b.kullanici);
    await d.tara();
    return d;
  }
  async function numuneYaz(d, hazirla) {
    if (NT.baglanti.mod !== 'demo') return d.numuneIslem(hazirla);
    const stok = await depoAc();
    try {
      return await navigator.locks.request(d.anahtar, () => navigator.locks.request(stok.anahtar, async () => {
        await Promise.all([d.tara(), stok.tara()]);
        const ops = hazirla(d);
        if (!ops.length) return;
        const v = ops.find((o) => o.c === 'dolum' && o.v?.stokIbc).v, secim = v.stokIbc;
        const s = S.hesapla(stok), kaynak = s.ibcler.get(secim.no);
        const h = { tip: 'ibc_numune', kaynakIbc: secim.no, gram: secim.gram, tarih: v.tarih,
          bosIbcKonum: secim.bosKonum, numuneNo: v.no };
        const sorun = S.dogrula(s, h);
        if (sorun) throw Error(sorun);
        if (S.urunKod(v.urun) !== S.urunKod(kaynak.urun) || !S.ayniListe(secim.partiler, kaynak.partiler)) {
          throw Error('Kaynak IBC’nin ürünü veya batch bilgisi değişti. Dolumu tekrar kontrol edin.');
        }
        const ne = d.olayOlustur(ops), se = stok.olayOlustur([{ c: 'stok', k: NT.c.uid(16), v: h }]);
        await NT.idb.birlikteYaz([[d.anahtar, [...d.olaylar.values(), ...ne]], [stok.anahtar, [...stok.olaylar.values(), ...se]]]);
        d.uygula(ne); stok.uygula(se);
        d.kanal.postMessage('guncellendi'); stok.kanal.postMessage('guncellendi');
      }));
    } finally { stok.kapat(); }
  }
  function guncelNet(k, secim) {
    const gram = S.toplam(secim);
    return [{ ...k, net: gram / 1000, brut: (Math.round(NT.c.sayi(k.dara) * 1000) + gram) / 1000 }];
  }
  function sunumHareketleri(d, s, v, ayrilmis) {
    const h = (tip,alanlar,c='stok') => ({c,k:NT.c.uid(16),v:{tip,tarih:NT.c.bugun(),...alanlar}});
    if (v.stokPlan && !s.stokPlan) {
      return planla(d, s, v.stokPlan, ayrilmis).flatMap((e) => e.tip !== 'plan' ? []
        : [h('plan', e, 'dolumEmri'), ...(e.hazir.length ? [h('ayir', { siparis: bag(e.satis), numaralar: e.hazir })] : [])]);
    }
    if (!s.stokPlan) {
      if (v.stokPlanKaldir) throw Error('Bu stok işlemi geri alınamaz.');
      return [];
    }
    const sonraki = {...s,...v}, net = NT.satis.kalemNet;
    if (!destekler(sonraki) || sonraki.kalemler.length !== s.kalemler.length || sonraki.kalemler.some((yeni, i) => {
      const k = s.kalemler[i];
      return S.urunKod(yeni.urun) !== S.urunKod(k.urun) || yeni.ambalaj !== k.ambalaj || +yeni.adet !== +k.adet || JSON.stringify(gruplar(yeni)) !== JSON.stringify(gruplar(k));
    })) throw Error('Bağlı siparişin ürün ve ambalaj bilgileri değiştirilemez.');
    const gitti = gitmis(s), cikis = gitmis(sonraki);
    if (gitti && s.kalemler.some((k, i) => net(k) !== net(sonraki.kalemler[i]))) throw Error('Sevk net kg ile seçilen ambalajların toplamı uyuşmuyor.');
    if ((gitti && (!cikis || sonraki.iptal)) || (s.iptal && !sonraki.iptal)) throw Error('Bu stok işlemi geri alınamaz.');
    const stok = S.hesapla(d), planlar = planKalemleri(s.stokPlan);
    const ayrilan = (i) => [...stok.ibcler.values()].filter((x) => x.durum === 'ayrildi' && x.siparis === bag(anahtar(s.id, i)));
    const birak = () => s.kalemler.flatMap((k, i) => {
      if (tankKalemi(k)) return [];
      const numaralar = ayrilan(i).map((x) => x.no);
      return [h('iptal', { satis: anahtar(s.id, i) }, 'dolumEmri'), ...(numaralar.length ? [h('birak', { numaralar })] : [])];
    });
    if (v.stokPlanKaldir) {
      if (gitti || s.iptal) throw Error('Bu stok işlemi geri alınamaz.');
      delete v.stokPlanKaldir;
      Object.assign(v, { stokPlan: null, stokTakip: true, durum: 'Sipariş' });
      return birak();
    }
    if (sonraki.iptal && !s.iptal) return birak();
    if (!cikis || gitti) return [];
    if (sonraki.iptal) throw Error('Dolum emri henüz tamamlanmadı.');
    const tarih = sonraki.sevkTarihi || NT.c.bugun(), out = [], ambalajlar = [];
    let yeniler = null;
    const yaz = (i, k) => { yeniler = yeniler || [...sonraki.kalemler]; yeniler[i] = k; return k; };
    s.kalemler.forEach((k, i) => {
      const yeni = (yeniler || sonraki.kalemler)[i];
      if (!tankKalemi(k)) {
        const secim = ayrilan(i), numaralar = secim.map((x) => x.no);
        if (numaralar.length !== +k.adet) throw Error('Dolum emri henüz tamamlanmadı.');
        const kk = !v.kalemler && secim.some((x) => S.acikIbc({ ...x, durum: 'serbest' })) ? yaz(i, guncelNet(yeni, secim)[0]) : yeni;
        if (S.toplam(secim) !== Math.round(net(kk) * 1000)) throw Error('Sevk net kg ile seçilen ambalajların toplamı uyuşmuyor.');
        ambalajlar.push(...secim.map(({ no, gram, ambalaj, partiler }) => ({ no, gram, ambalaj, partiler })));
        out.push(h('sevk', { siparis: s.no, numaralar, gram: S.toplam(secim), tarih }));
        return;
      }
      const tl = (planlar[i]?.tanklar || []).map((id) => stok.kaynaklar.get(id));
      const parti = (x) => [...x.partiler.keys()];
      if (k.ambalaj === 'İsotank') {
        if (tl.some((x) => !(x?.gram > 0))) throw Error('Siparişe ayrılan isotanklardan biri boşalmış.');
        const gram = S.toplam(tl);
        const kk = !v.kalemler ? yaz(i, guncelNet(yeni, tl)[0]) : yeni;
        if (gram !== Math.round(net(kk) * 1000)) throw Error('Sevk net kg ile seçilen ambalajların toplamı uyuşmuyor.');
        for (const x of tl) {
          ambalajlar.push({ no: x.yer, gram: x.gram, ambalaj: 'İsotank', partiler: parti(x) });
          out.push(h('tank_sevk', { kaynak: x.id, gram: x.gram, siparis: s.no, tankGitti: true, urun: x.urun, yer: x.yer, partiler: parti(x), tarih }));
        }
        return;
      }
      const x = tl[0], g = Math.round(net(yeni) * 1000);
      if (!(g > 0)) throw Error('Dökme kalemde net kg girilmedi.');
      if (!x || g > x.gram) throw Error('Dökme net kg, kaynak isotanktaki miktarı aşıyor.');
      ambalajlar.push({ no: x.yer, gram: g, ambalaj: 'Dökme', partiler: parti(x) });
      out.push(h('tank_sevk', { kaynak: x.id, gram: g, siparis: s.no, urun: x.urun, yer: x.yer, partiler: parti(x), tarih }));
    });
    if (yeniler) v.kalemler = yeniler;
    v.sevkAmbalajlari = ambalajlar;
    return out;
  }
  async function satisYaz(d,ops) {
    const op = ops.find((o) => o.c === 'sevk');
    if (!op) return d.kaydet(ops);
    const onceki = d.kayit('sevk',op.k);
    if (onceki?.stokTakip && !onceki.stokPlan && !op.v.stokPlan && ['Yolda','Teslim edildi'].includes(op.v.durum)) throw Error("Stok çıkışı için siparişi kaydedip Stoktan hazırla adımını tamamlayın.");
    if (!op.v.stokPlan && !onceki?.stokPlan && !op.v.stokPlanKaldir) return d.kaydet(ops);
    if (NT.baglanti.mod !== 'demo') {
      await d.tara();
      if (!d.cevrimici || d.bekleyen.length) throw Error('İşlem için sunucu bağlantısı gerekir.');
      await d.rpc('satis_stok_kaydet',{hareketler:d.olayOlustur(ops)});
      await d.tara();
      return;
    }
    const stok = await depoAc();
    try {
      await navigator.locks.request(d.anahtar, () => navigator.locks.request(stok.anahtar, async () => {
        await Promise.all([d.tara(),stok.tara()]);
        const s = d.kayit('sevk',op.k);
        if (!s || (op.v.stokPlan && s.stokPlan)) throw Error('Sipariş zaten bağlı veya bulunamadı.');
        const v = { ...op.v };
        const he = stok.olayOlustur(sunumHareketleri(stok,s,v,ayrilmisTanklar(d,s.id)));
        const se = d.olayOlustur(ops.map((o) => o === op ? { ...op, v } : o));
        await NT.idb.birlikteYaz([[d.anahtar,[...d.olaylar.values(),...se]],[stok.anahtar,[...stok.olaylar.values(),...he]]]);
        d.uygula(se); stok.uygula(he);
        d.kanal.postMessage('guncellendi'); stok.kanal.postMessage('guncellendi');
      }));
    } finally { stok.kapat(); }
  }
  NT.stokAkisi = { bag, anahtar, planKalemleri, tankKalemi, tankSayisi, ayrilmisTanklar, destekler, eslesir, farkliBatchler, emirler, elleEmirler, elleKontrol, planla, dolumKontrol, depoAc, satisYaz, numuneYaz, karisimPlani, karisimAdimlari };
})();
