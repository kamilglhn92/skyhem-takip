/* Satış kaydı, hazırlama emri ve fiziksel ambalajlar aynı sipariş anahtarıyla izlenir. */
(function () {
  'use strict';
  const NT = window.NT, S = NT.uretimStoku;
  const kod = S.kod;
  const bag = (id) => 'EMIR/' + id;
  const gruplar = (k) => (k.karisim?.length ? k.karisim.map((p) => p.parti) : k.parti ? [k.parti] : []).map(kod).sort();
  const eslesir = (k, urun, partiler) => kod(k.urun) === kod(urun) && (!gruplar(k).length ||
    JSON.stringify(gruplar(k)) === JSON.stringify([...partiler].map(kod).sort()));
  /* Aynı ürün stokta var ama batch yazısı siparişle aynı değilse, stoktaki batch yazıları (kullanıcıya neden eşleşmediğini göstermek için). */
  const farkliBatchler = (stok, k) => {
    const ayni = (urun) => kod(urun) === kod(k.urun);
    const yazi = (p) => [...p].map(S.batchGoster).join(' + ');
    return [...new Set([
      ...[...stok.ibcler.values()].filter((i) => i.durum === 'serbest' && i.ambalaj === k.ambalaj && ayni(i.urun) && !eslesir(k, i.urun, i.partiler)).map((i) => yazi(i.partiler)),
      ...[...stok.kaynaklar.values()].filter((x) => x.tur === 'isotank' && x.cins === 'urun' && x.gram > 0 && ayni(x.urun) && !eslesir(k, x.urun, x.partiler.keys())).map((x) => yazi(x.partiler.keys())),
    ].filter(Boolean))];
  };
  const destekler = (s) => s.kalemler?.length === 1 && ['IBC','Varil'].includes(s.kalemler[0].ambalaj) &&
    Number.isInteger(+s.kalemler[0].adet) && +s.kalemler[0].adet >= 1 && +s.kalemler[0].adet <= 100;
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
    return kayitlar.filter((e) => e.tip === 'emir' && !kayitlar.some((x) => x.tip === 'emirIptal' && x.emir === e.id) && !stok.some((x) => x.elleEmir === e.id))
      .map((e) => ({ ...e, elle: true, eksik: e.adet }));
  };
  const emirler = (d) => [...satisEmirleri(d), ...elleEmirler(d)];
  /* Elle emir iki türdür: ambalaj dolumu ve açık IBC tamamlama (islem: 'tamamla', İş 076). Tamamlama emri yalnız
     aynı hedef IBC'ye aynı kaynaktan yapılan tamamlama hareketiyle kapanır; ambalaj dolumu onu kapatamaz. */
  function elleKontrol(d, h) {
    const e = elleEmirler(d).find((x) => x.id === h.elleEmir);
    const kaynak = h.tip === 'ibc_dolum' || (h.tip === 'ibc_tamamla' && h.kaynakIbc) ? 'IBC:' + kod(h.kaynakIbc) : h.kaynak;
    if (h.tip === 'ibc_tamamla' || e?.islem === 'tamamla') {
      if (!e || e.islem !== 'tamamla' || h.tip !== 'ibc_tamamla' || kod(h.hedefIbc) !== e.hedef || kaynak !== e.kaynak) throw Error('Tamamlama emrindeki hedef IBC’yi ve kaynağı kontrol edin.');
      return;
    }
    if (!e || e.kaynak !== kaynak || (h.ambalaj || 'IBC') !== e.ambalaj || h.ibcler.length !== e.adet || h.siparis) throw Error('Dolum emrindeki kaynak, ambalaj ve adedi kontrol edin.');
  }
  function planla(d,s,p) {
    if (!destekler(s) || s.iptal || !['Sipariş','Hazırlanıyor'].includes(s.durum)) throw Error('Sipariş hazırlamaya uygun değil.');
    const k = s.kalemler[0], stok = S.hesapla(d);
    const eksik = +k.adet - p.hazir.length, tank = stok.kaynaklar.get(p.kaynak);
    if (eksik < 0 || new Set(p.hazir).size !== p.hazir.length || p.hazir.some((no) => {
      const i = stok.ibcler.get(no);
      return !i || i.durum !== 'serbest' || i.ambalaj !== k.ambalaj || !eslesir(k,i.urun,i.partiler);
    })) throw Error('Seçilen ambalajlar siparişle uyuşmuyor.');
    if (eksik && (!tank?.gram || tank.tur !== 'isotank' || !eslesir(k,tank.urun,tank.partiler.keys()))) throw Error('Siparişe uygun dolu isotank seçin.');
    return {tip:'plan', satis:s.id, no:s.no, kaynak:p.kaynak, urun:k.urun, ambalaj:k.ambalaj, adet:+k.adet, eksik, hazir:p.hazir, partiler:gruplar(k)};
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
        if (kod(v.urun) !== kod(kaynak.urun) || !S.ayniListe(secim.partiler, kaynak.partiler)) {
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
  function sunumHareketleri(d,s,v) {
    const h = (tip,alanlar,c='stok') => ({c,k:NT.c.uid(16),v:{tip,tarih:NT.c.bugun(),...alanlar}});
    if (v.stokPlan && !s.stokPlan) {
      const e = planla(d,s,v.stokPlan);
      return [h('plan',e,'dolumEmri'), ...(e.hazir.length ? [h('ayir',{siparis:bag(s.id),numaralar:e.hazir})] : [])];
    }
    if (!s.stokPlan) {
      if (v.stokPlanKaldir) throw Error('Bu stok işlemi geri alınamaz.');
      return [];
    }
    const sonraki = {...s,...v}, k = s.kalemler[0], yeni = sonraki.kalemler[0];
    if (!destekler(sonraki) || kod(yeni.urun)!==kod(k.urun) || yeni.ambalaj!==k.ambalaj || yeni.adet!==k.adet || JSON.stringify(gruplar(yeni))!==JSON.stringify(gruplar(k))) throw Error('Bağlı siparişin ürün ve ambalaj bilgileri değiştirilemez.');
    const gitti = ['Yolda','Teslim edildi'].includes(s.durum), cikis = ['Yolda','Teslim edildi'].includes(sonraki.durum);
    if (gitti && NT.satis.kalemNet(k)!==NT.satis.kalemNet(yeni)) throw Error('Sevk net kg ile seçilen ambalajların toplamı uyuşmuyor.');
    if ((gitti && (!cikis || sonraki.iptal)) || (s.iptal && !sonraki.iptal)) throw Error('Bu stok işlemi geri alınamaz.');
    const stok = S.hesapla(d);
    const secim = [...stok.ibcler.values()].filter((i) => i.durum === 'ayrildi' && i.siparis === bag(s.id));
    const numaralar = secim.map((i) => i.no);
    if (v.stokPlanKaldir) {
      if (gitti || s.iptal) throw Error('Bu stok işlemi geri alınamaz.');
      delete v.stokPlanKaldir;
      Object.assign(v, { stokPlan: null, stokTakip: true, durum: 'Sipariş' });
      return [h('iptal',{satis:s.id},'dolumEmri'), ...(numaralar.length ? [h('birak',{numaralar})] : [])];
    }
    if (sonraki.iptal && !s.iptal) return [h('iptal',{satis:s.id},'dolumEmri'), ...(numaralar.length ? [h('birak',{numaralar})] : [])];
    if (cikis && !gitti) {
      if (sonraki.iptal || numaralar.length !== +k.adet) throw Error('Dolum emri henüz tamamlanmadı.');
      if (!v.kalemler && secim.some((i) => S.acikIbc({ ...i, durum: 'serbest' }))) v.kalemler = guncelNet(yeni, secim);
      if (S.toplam(secim) !== Math.round(NT.satis.kalemNet(v.kalemler?.[0] || yeni)*1000)) throw Error('Sevk net kg ile seçilen ambalajların toplamı uyuşmuyor.');
      v.sevkAmbalajlari = secim.map(({ no, gram, ambalaj, partiler }) => ({ no, gram, ambalaj, partiler }));
      return [h('sevk',{siparis:s.no,numaralar,gram:S.toplam(secim),tarih:sonraki.sevkTarihi || NT.c.bugun()})];
    }
    return [];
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
        const he = stok.olayOlustur(sunumHareketleri(stok,s,v));
        const se = d.olayOlustur(ops.map((o) => o === op ? { ...op, v } : o));
        await NT.idb.birlikteYaz([[d.anahtar,[...d.olaylar.values(),...se]],[stok.anahtar,[...stok.olaylar.values(),...he]]]);
        d.uygula(se); stok.uygula(he);
        d.kanal.postMessage('guncellendi'); stok.kanal.postMessage('guncellendi');
      }));
    } finally { stok.kapat(); }
  }
  NT.stokAkisi = { bag, destekler, eslesir, farkliBatchler, emirler, elleEmirler, elleKontrol, planla, dolumKontrol, depoAc, satisYaz, numuneYaz };
})();
