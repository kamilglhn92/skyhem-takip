/*
 * Klips Takip — kayıt pencereleri. İki modül aynı dosyayı kullanır:
 *   Klips Takip: kendi deposuyla çalışır, Satış'ı yalnızca okur.
 *   Satış Takip: sevkiyat kartından klips girer; kayıt doğrudan Klips Takip'in tablosuna (olaylar_klips) yazılır,
 *                bu yüzden tek liste ve tek stok vardır. Satış'ın kendi kayıtlarına klips yazılmaz.
 */
(function () {
  'use strict';
  const NT = window.NT;
  const cevir = NT.dil.t;
  const { html, useState, useEffect } = window.htmPreact;
  const { Ikon, Modal, Alan, Oneri, Ekler, GecmisBolumu, bildir, onayla } = NT.ui;
  const K = NT.kabuk;
  const S = NT.klips;
  const { bugun, uid, tarihYaz, ara } = NT.c;
  const b = NT.baglanti;
  /* cfg.depo: klipslerin yazıldığı depo; cfg.useSevkler: sevkiyat listesi (Satış içinde kendi deposu). */
  const cfg = { depo: () => b.depo, useSevkler: null };
  const depo = () => cfg.depo();
  const tarihVeya = (t) => (t ? tarihYaz(t) : 'Tarih yok');
  /* Klipsi herkes girer (2026-11-05 kararı): pencere alt düğmeleri Satış'ın yazma kısıtına takılmaz. */
  const FormAlt = (p) => K.FormAlt({ ...p, serbest: true });
  /* Çöp kutusuna gönderir; K.sil modülün kendi deposunda çalıştığı için burada ayrıca yazılıdır. */
  async function sil(c, r, ad) {
    if (!(await onayla(NT.dil.m("{0} silinsin mi? Numara yeniden boşa düşer; Satış › Klipsler › Ayarlar bölümündeki çöp kutusundan geri alınabilir.", ad), { baslik: cevir("Sil"), evet: cevir("Sil"), tehlike: true }))) return false;
    const d = depo();
    await d.kaydet([{ op: 'del', c, k: r.id }]);
    bildir(NT.dil.m("{0} silindi.", ad), { eylem: { yazi: 'Geri al', fn: () => d.kaydet([{ op: 'undel', c, k: r.id }]) } });
    return true;
  }

  Object.assign(NT.ui.ALAN_ADLARI, {
    tur: 'Ambalaj türü', numara: 'Numara', urun: 'Ürün', parti: 'Parti', sevk: 'Sevkiyat kaydı', sevkNo: 'Sevkiyat no', sevkKodu: 'Sevkiyat numarası', firma: 'Müşteri', takan: 'Takan', ambalaj: 'Ambalaj',
    durum: 'Durum', neden: 'Neden', yerine: 'Yerine takılan', eskisi: 'Yerine takıldığı', cikisTarihi: 'Çıkış tarihi', bas: 'Başlangıç', bit: 'Bitiş', uyariSiniri: 'Stok uyarı sınırı',
  });

  /* ---------------- Satış'tan sevkiyat listesi (yalnızca okunur; Satış'a hiçbir şey yazılmaz) ---------------- */
  const satis = { liste: [], durum: 'bos', son: 0, dinle: new Set() };
  const satisYaz = (l, durum) => { satis.liste = l; satis.durum = durum; satis.dinle.forEach((f) => f()); };
  async function satisYukle() {
    if (satis.durum === 'yukleniyor' || Date.now() - satis.son < 30000) return;
    satis.son = Date.now();
    if (b.mod === 'demo') { satisYaz(NT.klipsDemoSevk ? NT.klipsDemoSevk() : [], 'hazir'); return; }
    satis.durum = 'yukleniyor';
    try {
      const sd = b.depoOlustur('satis', b.kod, b.kullanici);
      const kayitli = await sd.onbellek.al().catch(() => null);
      if (kayitli && kayitli.olaylar) {
        for (const e of kayitli.olaylar) sd.ekle(e);
        sd.sonSira = kayitli.sonSira || 0;
        sd.yenidenHesapla();
        satisYaz(sd.kayitlar('sevk'), 'yukleniyor');
      }
      sd.cevrimici = true;
      await sd.tara();
      satisYaz(sd.kayitlar('sevk'), sd.hata && !sd.olaylar.size ? 'hata' : 'hazir');
    } catch (e) {
      console.warn('Satış okunamadı', e);
      satisYaz(satis.liste, 'hata');
    }
  }
  function useSatisSevkleri() {
    const [, y] = useState(0);
    useEffect(() => { const f = () => y((x) => x + 1); satis.dinle.add(f); satisYukle(); return () => satis.dinle.delete(f); }, []);
    return satis.liste.filter((s) => !s.iptal);
  }
  const useSevkler = () => (cfg.useSevkler ? cfg.useSevkler() : useSatisSevkleri());
  const sevkKalemleri = (s) => (s.kalemler || []).map((k) => `${k.adet || ''} ${k.ambalaj || ''} ${k.urun || ''}`.trim()).join(', ');
  /* Satış'ta adı "Dökme" olan ambalaj burada Tanker'dir. */
  const turCevir = (t) => (t === 'Dökme' ? 'Tanker' : S.TURLER.includes(t) ? t : '');

  /* ---------------- Stoğa bağlı sipariş (2.10, Kamil 21.12) ----------------
     Stoktan hazırlanan siparişin ambalajları Üretim Stoku'ndan gelir: klips takarken ambalaj kartla seçilir; numara, ürün ve
     batch elle yazılmaz (hata olmasın). Klips ambalaj kaydı stokNo ile stoktaki IBC/varil/isotanka bağlanır.
     Paket: { stokNo, numara, tur (klips türü), ambalaj (Satış türü), urun, parti, kalem } */
  const stokKod = (v) => String(v ?? '').trim().toUpperCase().replace(/İ/g, 'I');
  const batchYazi = (l) => [...(l || [])].map((p) => {
    const t = String(p ?? '').trim();
    return /^\d/.test(t) ? 'Batch #' + t : NT.uretimStoku ? NT.uretimStoku.batchGoster(t) : t;
  }).filter(Boolean).join(' + ');
  const stokBagli = (s) => !!s && !s.iptal && (!!s.stokPlan || (s.sevkAmbalajlari || []).length > 0);
  const AMB_TUR = { IBC: 'IBC', Varil: 'Varil', 'İsotank': 'İsotank', 'Dökme': 'Tanker' };
  const paketAdi = (p) => (p.ambalaj === 'Dökme' ? NT.dil.m('Tanker ({0} isotankından)', p.numara) : p.numara);
  async function sevkPaketleri(s) {
    const kalemUrun = (amb) => ((s.kalemler || []).find((k) => k.ambalaj === amb) || (s.kalemler || [])[0] || {}).urun || '';
    const paket = (no, ambalaj, urun, partiler, kalem) => ({ stokNo: stokKod(no), numara: String(no), tur: AMB_TUR[ambalaj] || 'Diğer', ambalaj,
      urun: urun || kalemUrun(ambalaj), parti: batchYazi(partiler), kalem });
    // Yola çıkmış siparişte sevk edilen ambalajlar kayıtlıdır.
    if ((s.sevkAmbalajlari || []).length) return { paketler: s.sevkAmbalajlari.map((a) => paket(a.no, a.ambalaj, '', a.partiler)), bekleyen: 0 };
    const A = NT.stokAkisi, U = NT.uretimStoku;
    if (!A || !U) return { paketler: [], bekleyen: 0 };
    const sd = await A.depoAc();
    try {
      const stok = U.hesapla(sd), planlar = A.planKalemleri(s.stokPlan), paketler = [];
      let bekleyen = 0;
      (s.kalemler || []).forEach((k, i) => {
        if (!A.tankKalemi(k)) {
          const l = [...stok.ibcler.values()].filter((x) => x.durum === 'ayrildi' && x.siparis === A.bag(A.anahtar(s.id, i)))
            .sort((a, c) => NT.c.trSirala(a.no, c.no));
          paketler.push(...l.map((x) => paket(x.no, x.ambalaj || k.ambalaj, x.urun, x.partiler, i)));
          bekleyen += Math.max(0, (Number(k.adet) || 0) - l.length);
          return;
        }
        for (const id of planlar[i]?.tanklar || []) {
          const t = stok.kaynaklar.get(id);
          if (t) paketler.push(paket(t.yer, k.ambalaj, t.urun, [...t.partiler.keys()], i));
        }
      });
      return { paketler, bekleyen };
    } finally { sd.kapat?.(); }
  }
  /* Bu siparişte pakete takılmış klips ambalaj kaydı (stokNo ya da aynı yazılmış ambalaj no). */
  /* 2.10 (Kamil 21.12): ambalajın stok numarası kalıcı kimliktir; sevkiyatta ayrıca sistemin verdiği rastgele,
     tekrar etmeyen 5 karakterli sevkiyat numarası (sevkKodu) olur. Karışmasın diye 0/O, 1/I gibi benzer karakterler yok. */
  const KOD_HARF = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const kodNorm = (v) => String(v ?? '').trim().toUpperCase();
  function sevkKoduUret(d, adet) {
    const kullanilan = new Set(d.kayitlar('ambalaj').map((a) => kodNorm(a.sevkKodu)).filter(Boolean));
    const sonuc = [];
    while (sonuc.length < adet) {
      const r = new Uint32Array(5);
      crypto.getRandomValues(r);
      const k = [...r].map((x) => KOD_HARF[x % KOD_HARF.length]).join('');
      if (!kullanilan.has(k)) { kullanilan.add(k); sonuc.push(k); }
    }
    return sonuc;
  }
  const sevkinKayitlari = (d, s) => d.kayitlar('ambalaj').filter((a) => (a.sevk ? a.sevk === s.id : !!s.no && a.sevkNo === s.no));
  const paketKaydi = (d, s, p) => sevkinKayitlari(d, s).find((a) => stokKod(a.stokNo || a.numara) === p.stokNo);
  const takiliKlips = (d, a) => (a ? S.ambalajKlipsleri(d, a.id).filter((k) => k.durum === 'takili') : []);

  /* ---------------- Numara denetimi ---------------- */
  /* Kullanılmış veya aralık dışı numarada sorar; true dönerse kaydedilir. */
  async function numaraDenetle(d, liste) {
    const s = S.stok(d);
    const kullanilan = liste.filter((n) => s.harita.has(n));
    const disi = s.toplam > 0 ? liste.filter((n) => !s.aralikNo.has(+n) && !s.harita.has(n)) : [];
    if (!kullanilan.length && !disi.length) return true;
    const p = [];
    if (kullanilan.length) p.push(NT.dil.m('{0} daha önce girilmiş; aynı numara iki kez görünecek.', kullanilan.join(', ')));
    if (disi.length) p.push(NT.dil.m('{0} tanımlı klips numaraları arasında değil.', disi.join(', ')));
    return onayla(NT.dil.m("{0} Yine de kaydedilsin mi?", p.join(' ')), { baslik: cevir("Numarayı kontrol edin"), evet: cevir("Yine de kaydet") });
  }
  /* Tek numaranın formda gösterilecek uyarısı. */
  function numaraNotu(d, no) {
    const n = S.klipsNo(no);
    if (!String(no || '').trim()) return '';
    if (!n) return cevir('Geçersiz numara', 'Invalid number');
    const s = S.stok(d);
    if (s.harita.has(n)) return NT.dil.m('{0} daha önce girilmiş', n);
    if (s.toplam > 0 && !s.aralikNo.has(+n)) return NT.dil.m('{0} tanımlı aralıkta değil', n);
    return '';
  }

  /* ---------------- Ortak parçalar ---------------- */
  function KlipsCip({ k, cakisan }) {
    return html`<span class=${`km-cip km-${k.durum}${cakisan ? ' km-cakisan' : ''}`} title=${`${cevir(S.DURUMLAR[k.durum] || '')}${k.yerine ? ` ${cevir('· yerine', '· replaced by')} ${k.yerine}` : ''}${cakisan ? ' · ' + cevir('iki kez girilmiş', 'entered twice') : ''}`}>${k.numara}</span>`;
  }
  function AmbalajKart({ a }) {
    const d = depo();
    const klipsler = S.ambalajKlipsleri(d, a.id);
    const eksik = S.eksikler(a);
    const c = new Set(S.stok(d).cakisan);
    return html`<button type="button" class="km-kart" onClick=${() => ambalajAc(a)}>
      <div class="km-kart-bas"><span class="km-tur">${a.tur || cevir("Ambalaj")}</span><b>${a.numara || cevir("Numarasız")}</b>
        ${a.sevkKodu && html`<span class="km-sevk-kodu" title=${cevir("Sevkiyat numarası")}>${a.sevkKodu}</span>`}
        ${eksik.length > 0 && html`<span class="km-eksik" title=${eksik.map((x) => cevir(x)).join(', ')}>${eksik.length} ${cevir("eksik")}</span>`}</div>
      <div class="km-cipler">${klipsler.map((k) => html`<${KlipsCip} key=${k.id} k=${k} cakisan=${c.has(k.numara)} />`)}${!klipsler.length && html`<span class="soluk kucuk">${cevir("Klips yok")}</span>`}</div>
      <div class="km-meta"><span>${[a.urun, a.parti].filter(Boolean).join(' · ') || cevir("Ürün ve parti yok")}</span>
        <span>${[a.firma, a.sevkNo].filter(Boolean).join(' · ') || cevir("Sevkiyat yok")}</span><span>${tarihVeya(a.tarih)}</span></div>
    </button>`;
  }
  const KartIzgara = ({ liste }) => html`<div class="km-izgara">${liste.map((a) => html`<${AmbalajKart} key=${a.id} a=${a} />`)}</div>`;
  const urunOnerileri = (d, sevkler = []) => [...new Set(['Ecosky 3103', 'Ecosky 2108', 'Ecophalt', 'Ecotall', ...d.kayitlar('ambalaj').map((a) => a.urun), ...sevkler.flatMap((s) => (s.kalemler || []).map((k) => k.urun))].filter(Boolean))];
  const partiOnerileri = (d, sevkler = []) => [...new Set([...d.kayitlar('ambalaj').map((a) => a.parti), ...sevkler.flatMap((s) => (s.kalemler || []).map((k) => k.parti))].filter(Boolean))];
  /* Takan listesi: yalnız Yoklama personeli + "Başka kişi" ile yazılmış adlar; programa girenler ve beyaz yakalılar alınmaz. */
  const takanListesi = (d) => NT.ui.kisiListesi([...d.kayitlar('ambalaj').map((a) => a.takan), ...d.kayitlar('klips').map((k) => k.takan), ...d.kayitlar('aralik').map((a) => a.kisi)], { kullanici: false });
  const TakanSec = ({ d, deger, degis, etiket = 'Takan' }) => html`<${NT.ui.KisiSec} etiket=${etiket} deger=${deger} degis=${degis} liste=${takanListesi(d)} />`;

  /* Yeni kayıt ve düzenleme penceresinin üst alanları: sevkiyat, müşteri, ürün, parti, tarih, takan. */
  function OrtakAlanlar({ f, setF, sevkler, sevkSecildi, stoktan, kilitli }) {
    const d = depo();
    const s = (k) => (e) => { const v = e.target.value; setF((p) => ({ ...p, [k]: v })); };
    const oneriler = sevkler.filter((x) => ara(`${x.no} ${x.firma}`, f.sevkNo || ''))
      .sort((x, y) => String(y.no).localeCompare(String(x.no))).map((x) => ({ ad: x.no, alt: `${x.firma || ''}${sevkKalemleri(x) ? ' · ' + sevkKalemleri(x) : ''}`, x }));
    const sec = ({ x }) => {
      const urunler = [...new Set((x.kalemler || []).map((k) => k.urun).filter(Boolean))];
      const partiler = [...new Set((x.kalemler || []).map((k) => k.parti).filter(Boolean))];
      setF((p) => ({ ...p, sevk: x.id, sevkNo: x.no || '', firma: x.firma || '', urun: urunler.length === 1 ? urunler[0] : p.urun, parti: partiler.length === 1 ? partiler[0] : p.parti }));
      if (sevkSecildi) sevkSecildi(x);
    };
    return html`
      <${Oneri} id="km-urunler" liste=${urunOnerileri(d, sevkler)} /><${Oneri} id="km-partiler" liste=${partiOnerileri(d, sevkler)} />
      <${Alan} etiket=${cevir("Sevkiyat")} sinif="s6" ipucu=${!cfg.useSevkler && satis.durum === 'hata' ? cevir("Satış’taki sevkiyatlar okunamadı; elle yazabilirsiniz") : cevir("Satış’tan seçin ya da elle yazın; sonra da girilebilir")}>
        <${K.OneriGirdi} deger=${f.sevkNo} oneriler=${oneriler} sec=${sec} placeholder="SV-2026-0014" degis=${(v) => setF((p) => ({ ...p, sevkNo: v, sevk: '' }))} /><//>
      <${Alan} etiket=${cevir("Müşteri")} sinif="s6"><input class="girdi" value=${f.firma} onInput=${s('firma')} placeholder=${cevir("Sevkiyat seçilince dolar")} /><//>
      ${!stoktan && html`
      <${Alan} etiket=${cevir("Ürün")} sinif="s6" ipucu=${kilitli ? cevir("Üretim Stoku’ndan gelir") : ''}><input class="girdi" list="km-urunler" value=${f.urun} onInput=${s('urun')} readOnly=${kilitli} /><//>
      <${Alan} etiket=${cevir("Parti")} sinif="s6" ipucu=${kilitli ? cevir("Üretim Stoku’ndan gelir") : ''}><input class="girdi" list="km-partiler" value=${f.parti} onInput=${s('parti')} placeholder="SKY.PR.0071" readOnly=${kilitli} /><//>`}
      <${Alan} etiket=${cevir("Takıldığı tarih")} sinif="s6" ipucu=${cevir("Zorunlu")}><input class="girdi" type="date" value=${f.tarih} onInput=${s('tarih')} /><//>
      <${Alan} etiket=${cevir("Takan")} sinif="s6"><${TakanSec} d=${d} deger=${f.takan} degis=${(v) => setF((p) => ({ ...p, takan: v }))} /><//>`;
  }

  /* ---------------- Klips takma penceresi: bir sevkiyatın ambalajları ve klipsleri tek seferde ---------------- */
  const yeniSatir = (on = {}) => ({ id: uid(), tur: on.tur || 'IBC', no: on.no || '', klipsler: on.klipsler || [''], paket: on.paket || null });
  /* Kapak sayısına göre önerilen klips: IBC iki kapak (sahadaki uygulama), diğerleri bir; "+ Klips" ile artar. */
  const onerilenKlips = (tur) => (tur === 'IBC' ? 2 : 1);

  function KlipsSatiri({ r, i, degis, sil, d, tekrar }) {
    const klipsDegis = (j, v) => degis({ ...r, klipsler: r.klipsler.map((x, n) => (n === j ? v : x)) });
    const notlar = [...new Set(r.klipsler.map((x) => (tekrar.has(S.klipsNo(x)) ? NT.dil.m('{0} bu pencerede iki kez yazılmış', S.klipsNo(x)) : numaraNotu(d, x))).filter(Boolean))];
    const p = r.paket;
    return html`<div class="km-satir">
      <div class="km-satir-sira">${i + 1}</div>
      <div class="km-satir-ic">
        <div class="km-satir-ust">
          ${p ? html`<span class="km-paket-ad"><span class="km-tur">${cevir(p.tur)}</span><b>${paketAdi(p)}</b>
              <small>${[p.urun, p.parti].filter(Boolean).join(' · ')}</small></span>`
            : html`<select class="girdi km-tur-sec" aria-label=${cevir("Ambalaj türü")} value=${r.tur} onChange=${(e) => degis({ ...r, tur: e.target.value })}>${S.TURLER.map((t) => html`<option value=${t}>${cevir(t)}</option>`)}</select>
          <input class="girdi km-ambalaj-no" aria-label=${cevir("Ambalaj numarası")} value=${r.no} placeholder=${cevir("Ambalaj no")} onInput=${(e) => degis({ ...r, no: e.target.value })} onBlur=${(e) => degis({ ...r, no: S.ambalajNo(e.target.value, r.tur) })} />`}
        </div>
        <div class="km-klips-girdiler">
          ${r.klipsler.map((x, j) => html`<span class="km-klips-girdi" key=${j}>
            <input class="girdi mono" inputmode="numeric" aria-label=${p ? NT.dil.m("{0} klips {1}", p.numara, j + 1) : NT.dil.m("Klips numarası {0}", j + 1)} value=${x} placeholder=${cevir("Klips no")} onInput=${(e) => klipsDegis(j, e.target.value)} onBlur=${(e) => { const n = S.klipsNo(e.target.value); if (n) klipsDegis(j, n); }} />
            ${r.klipsler.length > 1 && html`<button type="button" class="km-x" title=${cevir("Bu klipsi çıkar")} onClick=${() => degis({ ...r, klipsler: r.klipsler.filter((_, n) => n !== j) })}><${Ikon} ad="kapat" boyut=${13} /></button>`}
          </span>`)}
          <button type="button" class="d kucuk-d" onClick=${() => degis({ ...r, klipsler: [...r.klipsler, ''] })}><${Ikon} ad="arti" boyut=${14} />${cevir("Klips")}</button>
        </div>
        ${notlar.map((n) => html`<div class="km-not">${n}</div>`)}
      </div>
      ${sil && html`<button type="button" class="d hayalet ikon-d" title=${cevir("Bu ambalajı çıkar")} onClick=${sil}><${Ikon} ad="kapat" boyut=${16} /></button>`}
    </div>`;
  }

  /* Stoğa bağlı siparişte ambalaj kartları: klipssiz olan seçilir, klips takılmış olan kapalıdır. */
  function PaketSecimi({ d, s, durum, satirlar, sec, hepsi }) {
    const AmbalajCizimi = NT.ui.AmbalajCizimi;
    if (durum.durum === 'yukleniyor' || durum.durum === 'bos') return html`<p class="soluk" style="margin:0">${cevir("Siparişin ambalajları Üretim Stoku’ndan yükleniyor…")}</p>`;
    if (durum.durum === 'hata') return html`<div class="uyari-kutu yok"><${Ikon} ad="uyari" /><span>${durum.hata}</span></div>`;
    const secili = new Set(satirlar.map((r) => r.paket?.stokNo));
    const klipssiz = durum.liste.filter((p) => !takiliKlips(d, paketKaydi(d, s, p)).length);
    return html`<div>
      ${durum.liste.length ? html`<div class="st-secim-izgara km-paket-izgara">${durum.liste.map((p) => {
        const takili = takiliKlips(d, paketKaydi(d, s, p));
        const sec_ = secili.has(p.stokNo);
        return html`<button key=${p.stokNo} type="button" class=${'st-secim-kart' + (sec_ ? ' secili' : '')} aria-pressed=${sec_}
          aria-label=${paketAdi(p)} disabled=${takili.length > 0} onClick=${() => sec(p)}>
          <span class="st-secim-tik" aria-hidden="true">${sec_ && html`<${Ikon} ad="tik" boyut=${13} />`}</span>
          <span class="st-secim-bas">${AmbalajCizimi && html`<${AmbalajCizimi} tur=${p.ambalaj} boyut=${0.9} />`}<span><strong>${paketAdi(p)}</strong><small>${p.urun}</small></span></span>
          ${p.parti && html`<span class="st-secim-batch">${p.parti.split(' + ').map((x) => html`<span class="rozet bilgi" key=${x}>${x}</span>`)}</span>`}
          ${takili.length > 0 && html`<span class="st-secim-kg"><span class="rozet iyi"><${Ikon} ad="etiket" boyut=${12} />${takili.map((k) => k.numara).join(', ')}</span>
            ${paketKaydi(d, s, p)?.sevkKodu && html`<span class="rozet bilgi" title=${cevir("Sevkiyat numarası")}>${paketKaydi(d, s, p).sevkKodu}</span>`}</span>`}
        </button>`;
      })}</div>` : html`<p class="soluk" style="margin:0">${cevir("Bu siparişe henüz ambalaj ayrılmamış.")}</p>`}
      <div class="km-satir-alt" style="margin-top:8px">
        <button type="button" class="d kucuk-d" disabled=${!klipssiz.some((p) => !secili.has(p.stokNo))} onClick=${() => hepsi(klipssiz)}><${Ikon} ad="tik" boyut=${14} />${cevir("Klipssizlerin hepsini seç")}</button>
        <span class="soluk kucuk">${NT.dil.m("{0} ambalaj · {1} klipssiz", durum.liste.length, klipssiz.length)}</span>
      </div>
      ${durum.bekleyen > 0 && html`<div class="uyari-kutu bilgi" style="margin-top:8px"><${Ikon} ad="bilgi" /><span>${NT.dil.m("{0} ambalaj henüz dolmadı (dolum emri bekliyor). Dolum kaydedilince burada görünür.", durum.bekleyen)}</span></div>`}
    </div>`;
  }

  function KlipsTakFormu({ kapat, on = {} }) {
    const d = depo();
    const sevkler = useSevkler();
    const [f, setF] = useState({ sevk: on.sevk || '', sevkNo: on.sevkNo || '', firma: on.firma || '', urun: on.urun || '', parti: on.parti || '', tarih: bugun(), takan: '', notlar: '', ekler: [] });
    const sevkKaydi = f.sevk ? sevkler.find((x) => x.id === f.sevk) : null;
    const stoktan = stokBagli(sevkKaydi);
    const [satirlar, setSatirlar] = useState(() => (stoktan ? [] : [yeniSatir({ tur: on.tur })]));
    const [paketler, setPaketler] = useState({ durum: 'bos', liste: [], bekleyen: 0, hata: '' });
    const [hata, setHata] = useState('');
    const [mesgul, setMesgul] = useState(false);
    const secimAnahtari = stoktan ? sevkKaydi.id : '';
    useEffect(() => {
      // Sevkiyat değişince satırlar o siparişe göre yeniden kurulur.
      setSatirlar((l) => (secimAnahtari ? l.filter((r) => r.paket && r.sevk === secimAnahtari) : l.some((r) => !r.paket) ? l : [yeniSatir({ tur: on.tur })]));
      if (!secimAnahtari) return undefined;
      let bitti = false;
      setPaketler((p) => ({ ...p, durum: 'yukleniyor' }));
      sevkPaketleri(sevkKaydi)
        .then((r) => { if (!bitti) setPaketler({ durum: 'hazir', liste: r.paketler, bekleyen: r.bekleyen, hata: '' }); })
        .catch((e) => { if (!bitti) setPaketler({ durum: 'hata', liste: [], bekleyen: 0, hata: NT.dil.m("Siparişin ambalajları Üretim Stoku’ndan okunamadı ({0}). Bağlantıyı kontrol edip pencereyi yeniden açın.", cevir(e.message || '')) }); });
      return () => { bitti = true; };
    }, [secimAnahtari]);
    const paketSatiri = (p) => yeniSatir({ tur: p.tur, no: p.numara, paket: p, klipsler: Array(onerilenKlips(p.tur)).fill('') });
    const paketSec = (p) => setSatirlar((l) => (l.some((r) => r.paket?.stokNo === p.stokNo) ? l.filter((r) => r.paket?.stokNo !== p.stokNo)
      : [...l, { ...paketSatiri(p), sevk: secimAnahtari }]));
    const hepsiniSec = (liste) => setSatirlar((l) => [...l, ...liste.filter((p) => !l.some((r) => r.paket?.stokNo === p.stokNo)).map((p) => ({ ...paketSatiri(p), sevk: secimAnahtari }))]);
    const tum = satirlar.flatMap((r) => r.klipsler.map(S.klipsNo)).filter(Boolean);
    const tekrar = new Set(tum.filter((n, i) => tum.indexOf(n) !== i));
    const dolu = satirlar.reduce((t, r) => t + r.klipsler.filter((x) => String(x).trim()).length, 0);
    const bos = satirlar.reduce((t, r) => t + r.klipsler.filter((x) => !String(x).trim()).length, 0);

    function ambalajEkle() {
      setSatirlar((l) => {
        const son = l[l.length - 1];
        return [...l, yeniSatir({ tur: son.tur, no: S.sonrakiAmbalajNo(S.ambalajNo(son.no, son.tur)), klipsler: son.klipsler.map(() => '') })];
      });
    }
    function siradanDoldur() {
      setSatirlar((l) => {
        const yazili = new Set(l.flatMap((r) => r.klipsler.map(S.klipsNo)).filter(Boolean));
        const adet = l.reduce((t, r) => t + r.klipsler.filter((x) => !String(x).trim()).length, 0);
        const bosNo = S.siradakiler(d, adet, yazili);
        let i = 0;
        return l.map((r) => ({ ...r, klipsler: r.klipsler.map((x) => (String(x).trim() ? x : bosNo[i++] || '')) }));
      });
    }
    async function kaydet() {
      setHata('');
      const dolular = satirlar.filter((r) => r.paket || String(r.no).trim() || r.klipsler.some((x) => String(x).trim()));
      if (!f.tarih) return setHata(cevir("Takıldığı tarihi seçin."));
      if (!f.takan.trim()) return setHata(cevir("Takan kişiyi seçin."));
      if (!dolular.length) return setHata(stoktan ? cevir("Klips takılacak ambalajı yukarıdaki kartlardan seçin.") : cevir("En az bir ambalaj ve klips girin."));
      for (const [i, r] of dolular.entries()) {
        const yazili = r.klipsler.filter((x) => String(x).trim());
        if (!yazili.length) return setHata(r.paket ? NT.dil.m("{0} için klips numarası yazın ya da “Boşları sıradan doldur”a basın.", paketAdi(r.paket)) : NT.dil.m("{0}. ambalajda klips numarası yok.", i + 1));
        const gecersiz = yazili.find((x) => !S.klipsNo(x));
        if (gecersiz) return setHata(NT.dil.m("“{0}” geçerli bir klips numarası değil.", gecersiz));
      }
      if (tekrar.size) return setHata(NT.dil.m("{0} bu pencerede iki kez yazılmış.", [...tekrar].join(', ')));
      if (!(await numaraDenetle(d, tum))) return undefined;
      setMesgul(true);
      try {
        const ortak = { sevk: f.sevk, sevkNo: f.sevkNo.trim(), firma: f.firma.trim(), urun: f.urun.trim(), parti: f.parti.trim(), tarih: f.tarih, takan: f.takan.trim(), notlar: f.notlar.trim(), ekler: f.ekler };
        const ops = [];
        let klipsSay = 0;
        const kodlar = sevkKoduUret(d, dolular.length);
        for (const [n, r] of dolular.entries()) {
          const id = uid();
          const p = r.paket;
          ops.push({ c: 'ambalaj', k: id, v: { ...(p ? { ...ortak, tur: p.tur, numara: p.numara, stokNo: p.stokNo, urun: p.urun, parti: p.parti }
            : { ...ortak, tur: r.tur, numara: S.ambalajNo(r.no, r.tur) }), sevkKodu: kodlar[n] } });
          for (const x of r.klipsler.filter((y) => String(y).trim())) {
            ops.push({ c: 'klips', k: uid(), v: { numara: S.klipsNo(x), ambalaj: id, durum: 'takili', tarih: f.tarih, takan: ortak.takan } });
            klipsSay++;
          }
        }
        await d.kaydet(ops);
        bildir(NT.dil.m('{0} ambalaj, {1} klips kaydedildi. Sevkiyat numaraları: {2}', dolular.length, klipsSay,
          dolular.map((r, n) => (r.paket ? paketAdi(r.paket) : S.ambalajNo(r.no, r.tur)) + ' → ' + kodlar[n]).join(', ')));
        kapat();
      } finally { setMesgul(false); }
      return undefined;
    }
    const sevkSecildi = (x) => {
      if (stokBagli(x)) return;
      const k = (x.kalemler || [])[0];
      const tur = k && turCevir(k.ambalaj);
      if (tur) setSatirlar((l) => (l.length === 1 && !String(l[0].no).trim() ? [{ ...l[0], tur }] : l));
    };
    return html`<${Modal} genis baslik=${cevir("Klips tak")} kapat=${kapat}
      alt=${html`<${FormAlt} kapat=${kapat} kaydet=${kaydet} mesgul=${mesgul} kaydetYazi=${NT.dil.m("Kaydet{0}", dolu ? ` · ${dolu} klips` : '')} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <${OrtakAlanlar} f=${f} setF=${setF} sevkler=${sevkler} sevkSecildi=${sevkSecildi} stoktan=${stoktan} />
        ${stoktan && html`<div class="s12 form-bolum">${cevir("Ambalajı seçin")}</div>
          <div class="s12"><${PaketSecimi} d=${d} s=${sevkKaydi} durum=${paketler} satirlar=${satirlar} sec=${paketSec} hepsi=${hepsiniSec} /></div>`}
        ${(!stoktan || satirlar.length > 0) && html`<div class="s12 form-bolum">${stoktan ? cevir("Seçilen ambalajlar ve klipsler") : cevir("Ambalajlar ve klipsler")}</div>
        <div class="s12 km-satirlar">
          ${satirlar.map((r, i) => html`<${KlipsSatiri} key=${r.id} r=${r} i=${i} d=${d} tekrar=${tekrar} degis=${(y) => setSatirlar((l) => l.map((z) => (z.id === r.id ? y : z)))} sil=${stoktan || satirlar.length > 1 ? () => setSatirlar((l) => l.filter((z) => z.id !== r.id)) : null} />`)}
        </div>
        <div class="s12 km-satir-alt">
          ${!stoktan && html`<button type="button" class="d" onClick=${ambalajEkle}><${Ikon} ad="arti" boyut=${15} />${cevir("Ambalaj ekle")}</button>`}
          <button type="button" class="d" disabled=${!bos} onClick=${siradanDoldur}><${Ikon} ad="sayim" boyut=${15} />${cevir("Boşları sıradan doldur")}</button>
          <span class="soluk kucuk">${S.stok(d).sirada ? NT.dil.m("Sıradaki boş klips: {0}", S.stok(d).sirada) : cevir("Boşta klips görünmüyor")}</span>
        </div>`}
        <${Alan} etiket=${cevir("Not")}><input class="girdi" value=${f.notlar} onInput=${(e) => { const v = e.target.value; setF((p) => ({ ...p, notlar: v })); }} /><//>
        <${Alan} etiket=${cevir("Fotoğraf veya belge")} ipucu=${cevir("İsteğe bağlı; bütün ambalajlara eklenir (en fazla 8 MB)")}><${Ekler} ekler=${f.ekler} degis=${(v) => setF((p) => ({ ...p, ekler: v }))} /><//>
        ${hata && html`<div class="s12 hata-yazi">${hata}</div>`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const klipsTak = (on) => K.ac(KlipsTakFormu, { on });

  /* ---------------- Ambalaj kaydı: düzenleme, klips ekleme/değiştirme ---------------- */
  function KlipsEklePenceresi({ a, kapat }) {
    const d = depo();
    const [metin, setMetin] = useState(S.stok(d).sirada);
    const [tarih, setTarih] = useState(a.tarih || bugun());
    const [takan, setTakan] = useState(a.takan || '');
    const [hata, setHata] = useState('');
    async function kaydet() {
      const { liste, hata: h } = S.numaraListesi(metin);
      if (h || !liste.length) return setHata(h || cevir("Numara yazın."));
      if (!tarih) return setHata(cevir("Tarih seçin."));
      if (!takan.trim()) return setHata(cevir("Takan kişiyi seçin."));
      if (!(await numaraDenetle(d, liste))) return undefined;
      await d.kaydet(liste.map((no) => ({ c: 'klips', k: uid(), v: { numara: no, ambalaj: a.id, durum: 'takili', tarih, takan: takan.trim() } })));
      bildir(NT.dil.m("{0} klips eklendi.", liste.length));
      kapat();
      return undefined;
    }
    return html`<${Modal} dar baslik=${NT.dil.m("{0} · klips ekle", a.numara || 'Ambalaj')} kapat=${kapat} alt=${html`<${FormAlt} kapat=${kapat} kaydet=${kaydet} kaydetYazi=${cevir("Ekle")} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <${Alan} etiket=${cevir("Klips numaraları")} ipucu=${cevir("Birden fazlaysa virgülle: 23, 24 veya 23-24")} hata=${hata}><input class="girdi mono" value=${metin} onInput=${(e) => setMetin(e.target.value)} autofocus /><//>
        <${Alan} etiket=${cevir("Takan")} sinif="s6"><${TakanSec} d=${d} deger=${takan} degis=${setTakan} /><//>
        <${Alan} etiket=${cevir("Tarih")} sinif="s6"><input class="girdi" type="date" value=${tarih} onInput=${(e) => setTarih(e.target.value)} /><//>
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  /* Gümrükte kesilen klips: eski kayıt “Değiştirildi”, yenisi aynı ambalaja takılır; ikisi birbirini gösterir. */
  function DegistirPenceresi({ k, kapat }) {
    const d = depo();
    const [f, setF] = useState({ yeni: S.stok(d).sirada, neden: '', tarih: bugun(), takan: '' });
    const [hata, setHata] = useState('');
    const s = (a) => (e) => { const v = e.target.value; setF((p) => ({ ...p, [a]: v })); };
    async function kaydet() {
      const no = S.klipsNo(f.yeni);
      if (!no) return setHata(cevir("Yeni klips numarasını yazın."));
      if (!f.tarih) return setHata(cevir("Tarih seçin."));
      if (!f.takan.trim()) return setHata(cevir("Takan kişiyi seçin."));
      if (!(await numaraDenetle(d, [no]))) return undefined;
      await d.kaydet([{ c: 'klips', k: k.id, v: { durum: 'degisti', yerine: no, neden: f.neden.trim(), cikisTarihi: f.tarih } },
        { c: 'klips', k: uid(), v: { numara: no, ambalaj: k.ambalaj, durum: 'takili', tarih: f.tarih, takan: f.takan.trim(), eskisi: k.numara } }]);
      bildir(NT.dil.m("{0} yerine {1} takıldı.", k.numara, no));
      kapat();
      return undefined;
    }
    return html`<${Modal} dar baslik=${NT.dil.m("{0} klipsini değiştir", k.numara)} kapat=${kapat} alt=${html`<${FormAlt} kapat=${kapat} kaydet=${kaydet} kaydetYazi=${cevir("Değiştir")} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <${Alan} etiket=${cevir("Yeni klips no")} sinif="s6" hata=${hata}><input class="girdi mono" inputmode="numeric" value=${f.yeni} onInput=${s('yeni')} autofocus /><//>
        <${Alan} etiket=${cevir("Tarih")} sinif="s6"><input class="girdi" type="date" value=${f.tarih} onInput=${s('tarih')} /><//>
        <${Alan} etiket=${cevir("Takan")}><${TakanSec} d=${d} deger=${f.takan} degis=${(v) => setF((p) => ({ ...p, takan: v }))} /><//>
        <${Alan} etiket=${cevir("Neden")}><input class="girdi" value=${f.neden} onInput=${s('neden')} placeholder=${cevir("Örn: Gümrük kontrolünde kesildi")} /><//>
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  function AmbalajPenceresi({ a, kapat }) {
    const d = depo();
    const sevkler = useSevkler();
    const [f, setF] = useState({ tur: a.tur || "IBC", numara: a.numara || '', sevk: a.sevk || '', sevkNo: a.sevkNo || '', firma: a.firma || '', urun: a.urun || '', parti: a.parti || '', tarih: a.tarih || '', takan: a.takan || '', notlar: a.notlar || '', ekler: a.ekler || [] });
    const [mesgul, setMesgul] = useState(false);
    const [hata, setHata] = useState('');
    const guncel = d.kayit('ambalaj', a.id) || a;
    const klipsler = S.ambalajKlipsleri(d, a.id);
    const eksik = S.eksikler(f);
    const c = new Set(S.stok(d).cakisan);
    async function kaydet() {
      /* Aktarılan eski kayıtlarda boş olabilir; girilmiş tarih ve kişi silinemez. */
      if (a.tarih && !f.tarih) return setHata(cevir("Tarih boş bırakılamaz."));
      if (a.takan && !f.takan.trim()) return setHata(cevir("Takan kişi boş bırakılamaz."));
      setHata('');
      setMesgul(true);
      try {
        await d.kaydet([{ c: 'ambalaj', k: a.id, v: { tur: a.stokNo ? a.tur : f.tur, numara: a.stokNo ? a.numara : S.ambalajNo(f.numara, f.tur), sevk: f.sevk, sevkNo: f.sevkNo.trim(), firma: f.firma.trim(), urun: f.urun.trim(), parti: f.parti.trim(), tarih: f.tarih, takan: f.takan.trim(), notlar: f.notlar.trim(), ekler: f.ekler } }]);
        bildir(cevir("Kayıt güncellendi."));
        kapat();
      } finally { setMesgul(false); }
    }
    async function silFn() {
      const ad = guncel.numara || cevir('Bu ambalaj', 'This container');
      if (!(await onayla(NT.dil.m('{0} ve {1} klipsi silinsin mi? Numaralar yeniden boşa düşer; Ayarlar › Çöp kutusu’ndan geri alınabilir.', ad, klipsler.length), { baslik: cevir("Sil"), evet: cevir("Sil"), tehlike: true }))) return;
      const ops = [{ op: 'del', c: 'ambalaj', k: a.id }, ...klipsler.map((k) => ({ op: 'del', c: 'klips', k: k.id }))];
      await d.kaydet(ops);
      bildir(NT.dil.m("{0} silindi.", ad), { eylem: { yazi: 'Geri al', fn: () => d.kaydet(ops.map((o) => ({ ...o, op: 'undel' }))) } });
      kapat();
    }
    return html`<${Modal} genis baslik=${guncel.numara || cevir("Ambalaj kaydı")} kapat=${kapat}
      sag=${eksik.length > 0 && html`<span class="km-eksik">${cevir("Eksik:")} ${eksik.join(', ')}</span>`}
      alt=${html`<${FormAlt} kayit=${a} sil=${silFn} kapat=${kapat} kaydet=${kaydet} mesgul=${mesgul} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <${Alan} etiket=${cevir("Ambalaj türü")} sinif="s6"><select class="girdi" disabled=${!!a.stokNo} value=${f.tur} onChange=${(e) => { const v = e.target.value; setF((p) => ({ ...p, tur: v })); }}>${S.TURLER.map((t) => html`<option value=${t}>${cevir(t)}</option>`)}</select><//>
        <${Alan} etiket=${cevir("Ambalaj no")} sinif="s6" ipucu=${a.stokNo ? cevir("Üretim Stoku’ndan gelir") : ''}><input class="girdi" readOnly=${!!a.stokNo} value=${f.numara} placeholder="IBC 00186" onInput=${(e) => { const v = e.target.value; setF((p) => ({ ...p, numara: v })); }} onBlur=${(e) => { const v = S.ambalajNo(e.target.value, f.tur); setF((p) => ({ ...p, numara: v })); }} /><//>
        ${a.sevkKodu && html`<${Alan} etiket=${cevir("Sevkiyat numarası")} sinif="s6" ipucu=${cevir("Sistem verir; değiştirilemez")}><input class="girdi mono" readOnly value=${a.sevkKodu} /><//>`}
        <${OrtakAlanlar} f=${f} setF=${setF} sevkler=${sevkler} kilitli=${!!a.stokNo} />
        <div class="s12 form-bolum">${cevir("Klipsler")}</div>
        <div class="s12">
          ${klipsler.length ? html`<div class="km-klips-liste">${klipsler.map((k) => html`<div key=${k.id} class="km-klips-satir">
            <${KlipsCip} k=${k} cakisan=${c.has(k.numara)} />
            <span class="km-klips-bilgi"><b>${cevir(S.DURUMLAR[k.durum] || k.durum)}</b>
              ${k.yerine && html` ${cevir("· yerine")} ${k.yerine}`}${k.eskisi && html` · ${k.eskisi} ${cevir("yerine takıldı")}`}${k.neden && html` · ${k.neden}`}${c.has(k.numara) && html` · <span class="hata-yazi">${cevir("Bu numara iki kez girilmiş")}</span>`}
              <small>${tarihVeya(k.cikisTarihi || k.tarih)}${k.takan ? ' · ' + k.takan : ''}</small></span>
            ${k.durum === 'takili' && html`<button type="button" class="d kucuk-d" onClick=${() => K.ac(DegistirPenceresi, { k })}><${Ikon} ad="senkron" boyut=${14} />${cevir("Değiştir")}</button>`}
            <button type="button" class="d hayalet ikon-d" title=${cevir("Yanlış girildiyse çıkar; numara boşa düşer")} onClick=${() => sil('klips', k, `${k.numara} klipsi`)}><${Ikon} ad="cop" boyut=${15} /></button>
          </div>`)}</div>` : html`<p class="soluk" style="margin:0 0 8px">${cevir("Bu ambalajda klips yok.")}</p>`}
          <button type="button" class="d kucuk-d" style="margin-top:8px" onClick=${() => K.ac(KlipsEklePenceresi, { a: guncel })}><${Ikon} ad="arti" boyut=${14} />${cevir("Klips ekle")}</button>
        </div>
        <${Alan} etiket=${cevir("Not")}><input class="girdi" value=${f.notlar} onInput=${(e) => { const v = e.target.value; setF((p) => ({ ...p, notlar: v })); }} /><//>
        <${Alan} etiket=${cevir("Fotoğraf veya belge")} ipucu=${cevir("İsteğe bağlı (en fazla 8 MB)")}><${Ekler} ekler=${f.ekler} degis=${(v) => setF((p) => ({ ...p, ekler: v }))} /><//>
        ${hata && html`<div class="s12 hata-yazi">${hata}</div>`}
        <${GecmisBolumu} kayit=${guncel} />
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const ambalajAc = (a) => K.ac(AmbalajPenceresi, { a });

  function klipsTakSevk(x) {
    const k = x.kalemler || [];
    const urunler = [...new Set(k.map((y) => y.urun).filter(Boolean))];
    const partiler = [...new Set(k.map((y) => y.parti).filter(Boolean))];
    klipsTak({ sevk: x.id, sevkNo: x.no, firma: x.firma, urun: urunler.length === 1 ? urunler[0] : '', parti: partiler.length === 1 ? partiler[0] : '', tur: k[0] ? turCevir(k[0].ambalaj) : '' });
  }

  /* ---------------- Satış Takip içinden kullanım ---------------- */
  const bag = { d: null, durum: 'bos', hata: '' };
  /* Bekleyen yükleme bir sözle döner: Yolda denetimi klips kayıtları gelmeden karar vermesin. */
  let bagSozu = null;
  function bagBaslat() {
    if (!bagSozu) bagSozu = bagYukle();
    return bagSozu;
  }
  async function bagYukle() {
    if (bag.durum !== 'bos') return;
    bag.durum = 'yukleniyor';
    try {
      let d;
      if (b.mod === 'demo') {
        d = new NT.Depo({ dizin: null, cihaz: b.cihaz, kullanici: b.kullanici });
        await d.kaydet([{ c: 'aralik', k: uid(), v: { bas: '00001', bit: '01000', tarih: '', notlar: 'Örnek' } }]);
      } else {
        d = b.depoOlustur('klips', b.kod, b.kullanici);
        await d.hazirla();
        await d.tara();
        const tara = () => { if (!document.hidden) d.tara(); };
        setInterval(tara, 15000);
        window.addEventListener('focus', tara);
        window.addEventListener('online', tara);
      }
      d.abone(() => b.bildir());
      bag.d = d;
      bag.durum = 'hazir';
    } catch (e) {
      console.warn('Klips kayıtları açılamadı', e);
      bag.durum = 'hata';
      bag.hata = e.message || cevir('Klips kayıtları açılamadı.', 'Seal records could not be loaded.');
    }
    b.bildir();
  }
  /* Satış modülü bir kez çağırır: bundan sonra pencereler klips deposuna yazar, sevkiyatları Satış deposundan alır. */
  function satisIcinKur() {
    cfg.depo = () => { if (bag.d) bag.d.kullanici = b.kullanici; return bag.d; };
    cfg.useSevkler = () => b.depo.kayitlar('sevk').filter((s) => !s.iptal);
  }
  const sevkinAmbalajlari = (s) => (bag.d ? S.ambalajlar(bag.d).filter((a) => a.sevk === s.id || (s.no && a.sevkNo === s.no)) : []);
  function sevkAmbalajDetaylari(s) {
    if (!bag.d) return [];
    return S.ambalajlar(bag.d)
      .filter((a) => a.sevk ? a.sevk === s.id : s.no && a.sevkNo === s.no)
      .map((a) => ({ ...a, klipsler: S.ambalajKlipsleri(bag.d, a.id) }));
  }
  const takiliSayisi = (l) => l.reduce((t, a) => t + S.ambalajKlipsleri(bag.d, a.id).filter((k) => k.durum === 'takili').length, 0);
  /* Sevkiyatın klips listesi: Satış'ta sevkiyat penceresinin ve kısayol penceresinin içeriği. */
  function SevkKlipsListesi({ s }) {
    useEffect(() => { bagBaslat(); }, []);
    if (bag.durum === 'hata') return html`<div class="uyari-kutu yok"><${Ikon} ad="uyari" /><span>${bag.hata}</span></div>`;
    if (!bag.d) return html`<p class="soluk" style="margin:0">${cevir("Klips kayıtları yükleniyor…")}</p>`;
    const l = sevkinAmbalajlari(s);
    const c = new Set(S.stok(bag.d).cakisan);
    return html`<div class="km-sevk-klips">
      ${l.length ? html`<div class="km-klips-liste">${l.map((a) => html`<button type="button" key=${a.id} class="km-sevk-satir" onClick=${() => ambalajAc(a)}>
          <span class="km-sevk-ambalaj"><span class="km-tur">${a.tur || cevir("Ambalaj")}</span><b>${a.numara || cevir("Numarasız")}</b>${a.sevkKodu && html`<span class="km-sevk-kodu" title=${cevir("Sevkiyat numarası")}>${a.sevkKodu}</span>`}</span>
          <span class="km-cipler">${S.ambalajKlipsleri(bag.d, a.id).map((k) => html`<${KlipsCip} key=${k.id} k=${k} cakisan=${c.has(k.numara)} />`)}</span>
        </button>`)}</div>` : html`<p class="soluk" style="margin:0">${cevir("Bu sevkiyata henüz klips girilmedi.")}</p>`}
      <div class="km-satir-alt" style="margin-top:10px">
        <button type="button" class="d kucuk-d" onClick=${() => klipsTakSevk(s)}><${Ikon} ad="etiket" boyut=${15} />${cevir("Klips ekle")}</button>
        <span class="soluk kucuk">${l.length ? `${l.length} ambalaj · ${takiliSayisi(l)} klips · ` : ''}${S.stok(bag.d).sirada ? NT.dil.m("sıradaki {0}", S.stok(bag.d).sirada) : cevir("boşta klips görünmüyor")}</span>
        <a class="kucuk" style="color:var(--ana);margin-left:auto" href="#/klipsler">${cevir("Klipsler sayfası →")}</a>
      </div>
    </div>`;
  }
  function SevkKlipsPenceresi({ s, kapat }) {
    return html`<${Modal} baslik=${NT.dil.m("Klipsler · {0}", s.no)} kapat=${kapat} alt=${html`<button class="d hayalet" onClick=${kapat}>${cevir("Kapat")}</button>`}>
      <div class="modal-ic"><p class="soluk" style="margin:0 0 10px">${[s.firma, sevkKalemleri(s)].filter(Boolean).join(' · ')}</p><${SevkKlipsListesi} s=${s} /></div>
    <//>`;
  }
  /* Sevkiyat kartındaki düğme: kaç klips girildiğini gösterir. */
  function KlipsDugmesi({ s }) {
    useEffect(() => { bagBaslat(); }, []);
    const n = bag.d ? takiliSayisi(sevkinAmbalajlari(s)) : 0;
    return html`<button type="button" class="d hayalet kucuk-d" title=${cevir("Gümrük klipsleri")} onClick=${() => K.ac(SevkKlipsPenceresi, { s })}><${Ikon} ad="etiket" boyut=${15} />${n ? NT.dil.m("{0} klips", n) : cevir("Klips")}</button>`;
  }
  /* Satış'ın üst aramasında klips numarasıyla sevkiyat bulmak için. */
  function klipsAra(q) {
    if (!bag.d) return [];
    const klipsler = bag.d.kayitlar('klips').filter((k) => k.ambalaj && ara(k.numara, q)).map((k) => {
      const a = bag.d.kayit('ambalaj', k.ambalaj);
      return a && { tur: 'Klips', ad: k.numara, ek: [a.numara, a.sevkKodu, a.sevkNo, a.firma].filter(Boolean).join(' · '), fn: () => ambalajAc(a) };
    }).filter(Boolean);
    // Müşteri sevkiyat numarasını söylerse ambalajın stok numarası ve geçmişi bulunur.
    const kodlar = bag.d.kayitlar('ambalaj').filter((a) => a.sevkKodu && ara(a.sevkKodu, q))
      .map((a) => ({ tur: 'Sevkiyat numarası', ad: a.sevkKodu, ek: [a.numara, a.sevkNo, a.firma].filter(Boolean).join(' · '), fn: () => ambalajAc(a) }));
    return [...kodlar, ...klipsler];
  }

  /* Kamil 21.12: klipssiz ürün fabrikadan çıkmaz. Yola çıkarken Satış çağırır. ambalajlar: yola çıkan ambalajlar
     ({ no, ambalaj }, stoğa bağlı siparişte Üretim Stoku'ndan); yoksa (stoğa bağlı olmayan eski sipariş) kalem adedi kadar
     klipsli ambalaj aranır. Klips takılmamış ambalajların adlarını döner; boşsa yola çıkabilir. */
  async function klipsEksikleri(s, ambalajlar) {
    await bagBaslat();
    if (!bag.d) throw Error(cevir('Klips kayıtları okunamadı; klipsler doğrulanmadan sevkiyat yola çıkamaz. Bağlantıyı kontrol edip sayfayı yenileyin, sonra yeniden deneyin.'));
    const l = sevkinKayitlari(bag.d, s);
    const takili = (a) => takiliKlips(bag.d, a).length > 0;
    let eksik;
    if ((ambalajlar || []).length) {
      eksik = ambalajlar.filter((p) => !l.some((a) => stokKod(a.stokNo || a.numara) === stokKod(p.no) && takili(a)))
        .map((p) => paketAdi({ numara: p.no, ambalaj: p.ambalaj }));
    } else {
      const gerek = (s.kalemler || []).reduce((t, k) => t + (k.ambalaj === 'Dökme' ? 1 : Math.max(0, Math.floor(Number(k.adet) || 0))), 0);
      const olan = l.filter(takili).length;
      eksik = olan >= gerek ? [] : [NT.dil.m('{0} ambalajdan {1} tanesi', gerek, gerek - olan)];
    }
    // 2.10'dan önce klips takılmış ambalajın sevkiyat numarası yoksa yola çıkmadan sistem verir.
    const kodsuz = eksik.length ? [] : l.filter((a) => takili(a) && !a.sevkKodu);
    if (kodsuz.length) {
      const kodlar = sevkKoduUret(bag.d, kodsuz.length);
      await bag.d.kaydet(kodsuz.map((a, i) => ({ c: 'ambalaj', k: a.id, v: { sevkKodu: kodlar[i] } })));
    }
    return eksik;
  }
  function klipsEngeli(eksik) {
    const ilk = eksik.slice(0, 8).join(', ') + (eksik.length > 8 ? ' ' + NT.dil.m('ve {0} ambalaj daha', eksik.length - 8) : '');
    return NT.dil.m('Klipssiz ürün fabrikadan çıkamaz. Klips takılmamış: {0}. Karttaki “Klips” düğmesinden bu ambalajları seçip klips takın, sonra yeniden Yolda’ya geçin.', ilk);
  }

  NT.klipsUI = { stokKod, stokBagli, sevkKoduUret, sevkPaketleri, klipsEksikleri, klipsEngeli, depo, sil, bag, bagBaslat, FormAlt, TakanSec, useSevkler, KlipsCip, KartIzgara, sevkKalemleri, klipsTak, klipsTakSevk, ambalajAc, satisIcinKur, SevkKlipsListesi, SevkKlipsPenceresi, KlipsDugmesi, klipsAra, sevkAmbalajDetaylari, turCevir };
})();
