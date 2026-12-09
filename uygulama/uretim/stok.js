/* Üretim Stoku paneli. Açılışta tüm bakiyeler boş gelir. */
(function () {
  'use strict';
  const NT = window.NT;
  const S = NT.uretimStoku;
  const K = NT.kabuk;
  const b = NT.baglanti;
  const { html, useState, useRef, useEffect } = window.htmPreact;
  const { Ikon, Modal, BosDurum, bildir } = NT.ui;
  const { t: c, m } = NT.dil;
  const { uid, bugun, tarihYaz, ara } = NT.c;
  const turlar = { giris: 'Stok girişi', aktar: 'İsotanka aktarım', tuketim: 'Hammadde tüketimi', dolum: 'Ambalaj dolumu', ibc_dolum: 'Ambalaj dolumu',
    bos_giris: 'Boş ambalaj girişi', acilis_ibc: 'Dolu ambalaj açılışı', ayir: 'Siparişe ayırma', birak: 'Ayırmayı kaldırma', sevk: 'Sevk çıkışı', sayim: 'Sayım düzeltmesi',
    kirli_giris: 'Kirli boş ambalaj girişi', kirlendi: 'Kirli olarak ayrıldı', yikandi: 'Yıkandı', atik: 'Atığa ayrıldı',
    ibc_tamamla: 'Açık ambalaj tamamlama', ibc_numune: 'IBC’den numune çıkışı', geri_al: 'Geri alma', tasi: 'Konum değişikliği' };
  const durumlar = { serbest: 'Serbest', ayrildi: 'Siparişe ayrıldı', sevk: 'Sevk edildi' };
  const kgDegeri = (g) => (g / 1000).toLocaleString(NT.dil.yerel(), { maximumFractionDigits: 3 });
  const kg = (g) => kgDegeri(g) + ' kg';
  const aktif = (s) => [...s.kaynaklar.values()].filter((k) => k.gram > 0);
  const veri = () => S.hesapla(b.depo);
  function formAc(Pencere, props) {
    if (b.mod !== 'demo' && !b.depo.cevrimici) {
      bildir(c(b.depo.tabloEksik ? 'Üretim Stoku’nun bulut kurulumu bekleniyor.' : 'İşlem için sunucu bağlantısı gerekir.'), { tur: 'hata' });
      return;
    }
    K.ac(Pencere, props);
  }
  const dugme = (etiket, ikon, eylem, ana = false) => html`<button type="button" class=${'d ' + (ana ? 'ana-d' : '')} onClick=${eylem}><${Ikon} ad=${ikon} />${c(etiket)}</button>`;
  const girisAc = (p = {}) => formAc(Giris, p);
  const dolumAc = (k) => formAc(Dolum, { kaynak: k?.id });
  const acilisIbcAc = () => formAc(Dolum, { acilis: true });
  const aktarmaAc = (k) => formAc(KaynakCikisi, { kaynak: k?.id, aktar: true });
  const tuketimAc = (k) => formAc(KaynakCikisi, { kaynak: k?.id });
  const partiAcAc = () => formAc(PartiAc, {});
  const sayimAc = (k) => formAc(SayimDuzeltmesi, { kaynak: k.id });
  const konumAc = (p = {}) => formAc(KonumDegistir, p);
  const ibcAc = (tip) => formAc(IbcIslemi, { tip });
  const kaynakAdi = (k) => k.tur === 'uretim' ? c('Üretim çıkışı') + ' · ' + S.batchGoster(k.yer) : k.yer;
  const batchlar = (liste) => [...liste].map(S.batchGoster).join(' + ');
  const turAdi = (h) => h.acilis ? 'Açılış stoku' : h.partiAc ? 'Parti açıldı' : turlar[h.tip];
  /* Parti aç ile açılmış, üretim çıkışı ya da isotank girişi henüz yazılmamış batch'ler (Stok girişinde öneri olur). */
  function acikPartiler(s) {
    const acik = new Map();
    for (const h of s.hareketler) if (h.tip === 'tuketim' && h.partiAc && h.parti) acik.set(h.parti, h);
    for (const h of s.hareketler) if (h.tip === 'giris' && h.cins === 'urun') for (const p of (h.partiler?.length ? h.partiler : [h.parti])) acik.delete(p);
    return acik;
  }
  /* Bilinen en büyük batch numarasının bir fazlası (geçmiş tablo Batch #21'e kadar). */
  function sonrakiBatch(s) {
    let en = 21;
    for (const h of s.hareketler) for (const y of [h.parti, ...(h.partiler || [])]) for (const m of String(y || '').matchAll(/#\s*([\d-]+)/g)) for (const n of m[1].split('-')) en = Math.max(en, Number(n) || 0);
    return String(en + 1);
  }

  const emirNo = (id) => b.depo.kayitlar('dolumEmri').find((e) => e.id === id)?.no || '';
  const bekleyenTamamlama = (no) => NT.stokAkisi.elleEmirler(b.depo).find((e) => e.islem === 'tamamla' && e.hedef === no);
  const siparisAdi = (no) => no?.startsWith('EMIR/') ? b.depo.kayitlar('dolumEmri').find((e) => e.tip==='plan' && e.satis===no.slice(5))?.no || no : no;
  function KayitFormu({ baslik, onay, kapat, children, bos = false, temizlik = false }) {
    const [bekle, setBekle] = useState(false);
    const [hata, setHata] = useState('');
    const anahtar = useRef(uid(16));
    const aktif = useRef(false);
    async function kaydet() {
      if (aktif.current) return;
      const d = b.depo;
      aktif.current = true;
      setBekle(true);
      setHata('');
      try {
        if (b.mod !== 'demo') {
          await d.tara();
          if (!d.cevrimici) throw new Error('İşlem için sunucu bağlantısı gerekir.');
        }
        const koleksiyon = temizlik ? 'bosTemizlik' : bos ? 'bosAmbalaj' : 'stok';
        /* onay bir hareket ya da hareket listesi döner (açık ambalaj tamamlama, İş 077). Her hareketin anahtarı sabittir;
           yarıda kesilen kayıt tekrar denenince yazılmış olanlar atlanır. */
        const ilk = d.kayit(koleksiyon, anahtar.current) ? null : onay();
        const liste = ilk == null ? [] : [].concat(ilk);
        for (let j = 0; j < liste.length; j++) {
          const kayitAnahtari = j ? anahtar.current + '-' + j : anahtar.current;
          if (d.kayit(koleksiyon, kayitAnahtari)) continue;
          const hareket = liste[j];
          const sorun = S.dogrula(veri(), hareket);
          if (sorun) throw new Error(sorun);
          if (b.mod === 'demo') {
            await d.numuneIslem(() => {
              if (hareket.emir) NT.stokAkisi.dolumKontrol(d,hareket);
              if (hareket.elleEmir) NT.stokAkisi.elleKontrol(d,hareket);
              const hata = S.dogrula(veri(), hareket);
              if (hata) throw new Error(hata);
              return [{ c: koleksiyon, k: kayitAnahtari, v: hareket }];
            });
          } else {
            const adetIslemi = (bos && hareket.ambalaj !== 'İsotank') || ['dolum','acilis_ibc','ibc_dolum'].includes(hareket.tip);
            const rpc = temizlik ? 'uretim_temizlik_kaydet' : adetIslemi ? 'uretim_ambalaj_adet_kaydet' : bos ? 'uretim_bos_ambalaj_kaydet' : 'uretim_stok_kaydet';
            await d.rpc(rpc, { anahtar: kayitAnahtari, cihaz: b.cihaz, kaydeden: b.kullanici, hareket });
            await d.tara();
          }
        }
        kapat();
        bildir(c('Stok hareketi kaydedildi.'));
      } catch (e) {
        let mesaj = e.message;
        try { mesaj = JSON.parse(e.detay || 'null')?.message || mesaj; } catch { /* Kesilen hata gövdesi. */ }
        if (/PGRST202|Could not find the function/.test(e.detay || mesaj)) mesaj = 'Boş ambalaj kaydı için bulut kurulumu bekleniyor.';
        setHata(c(mesaj));
      } finally {
        aktif.current = false;
        setBekle(false);
      }
    }
    return html`<${Modal} baslik=${c(baslik)} kapat=${() => { if (!aktif.current) kapat(); }} sinif="us-form" odagiKoru
      alt=${html`${hata && html`<div class="uyari-kutu kritik us-hata" role="alert">${hata}</div>`}
        <button class="d" disabled=${bekle} onClick=${kapat}>${c('Vazgeç')}</button>
        <button class="d ana-d" disabled=${bekle} onClick=${kaydet}>${c(bekle ? 'Kaydediliyor…' : 'Kaydet')}</button>`}>
      <div class="modal-ic us-form-ic">${children}</div><//>`;
  }
  const Metin = ({ ad, deger, degis, tur = 'text', placeholder, inputmode, liste }) => html`<label class="us-alan">${c(ad)}
    <input class="girdi" type=${tur} list=${liste} inputmode=${inputmode} value=${deger} placeholder=${placeholder && c(placeholder)} onInput=${(e) => degis(e.currentTarget.value)} /></label>`;
  const Sec = ({ ad, liste, deger, degis }) => html`<label class="us-alan">${c(ad)}
    <select class="girdi" value=${deger} onChange=${(e) => degis(e.currentTarget.value)}>${liste.map(([id, etiket, sabit]) => html`<option value=${id}>${sabit ? etiket : c(etiket)}</option>`)}</select></label>`;
  const Tarih = ({ tarih, degis }) => html`<${Metin} ad="Fiili tarih" tur="date" deger=${tarih} degis=${degis} />`;

  const Konum = ({ ad = 'Stok konumu', deger, degis, tumu, yerSec }) => html`<${Sec} ad=${ad} liste=${[...(tumu ? [['','Tümü'],['?','Konum belirtilmedi']] : yerSec ? [['','Seçin']] : []), ...S.konumlar.map((v) => [v,v])]} deger=${deger} degis=${degis} />`;
  function Giris({ kapat, kaynak }) {
    const [f, set] = useState({ cins: kaynak?.cins || 'cto', urun: kaynak?.urun || '', tur: kaynak?.tur || 'isotank', yer: kaynak?.yer || '',
      konum: kaynak?.konum || S.konumlar[0], parti: '', kg: '', tarih: bugun(), acilis: !kaynak, not: '' });
    const s = (ad) => (v) => set((p) => ({ ...p, [ad]: v }));
    const coklu = f.acilis && f.cins === 'urun' && f.tur === 'isotank';
    const son = f.cins === 'urun';
    const uretim = son && f.tur === 'uretim';
    function hareket() {
      const partiler = [...new Set((coklu ? f.parti.split(/[,\n]/) : [f.parti]).map(son ? S.batchKod : S.kod).filter(Boolean))];
      const urun = son ? f.urun.trim() : S.cinsler[f.cins];
      const yer = uretim ? partiler[0] : S.kod(f.yer);
      return { tip: 'giris', konum: f.konum, cins: f.cins, urun, tur: uretim ? 'uretim' : 'isotank', yer, parti: partiler[0] || '',
        partiler, kaynak: uretim ? S.uretimId(urun, yer) : S.tankId(yer), gram: S.gram(f.kg), tarih: f.tarih, acilis: f.acilis, not: f.not.trim() };
    }
    return html`<${KayitFormu} baslik="Stok girişi" onay=${hareket} kapat=${kapat}>
      <div class="us-iki"><${Sec} ad="Stok grubu" liste=${Object.entries(S.cinsler)} deger=${f.cins} degis=${s('cins')} />
        <${Sec} ad="Giriş türü" liste=${[['acilis', 'Açılış stoku'], ['normal', 'Yeni giriş']]} deger=${f.acilis ? 'acilis' : 'normal'} degis=${(v) => s('acilis')(v === 'acilis')} /></div>
      ${son && html`<div class="us-iki"><${Metin} ad="Ürün" deger=${f.urun} degis=${s('urun')} liste="us-urunler" />
        <datalist id="us-urunler">${S.urunler.map((u) => html`<option value=${u} />`)}</datalist>
        <${Sec} ad="Stok nerede?" liste=${[['isotank', 'İsotank'], ['uretim', 'Üretim çıkışı']]} deger=${f.tur} degis=${s('tur')} /></div>`}
      ${son && f.acilis && html`<div class="us-bilgi us-kisayol" data-kisayol="dolu-acilis"><span>${c('Dolu IBC ve variller buradan değil, “Dolu ambalaj açılışı” ile girilir.')}</span>
        ${dugme('Dolu ambalaj açılışı', 'arti', () => { kapat(); acilisIbcAc(); })}</div>`}
      <div class="us-iki">${!uretim && html`<${Metin} ad="İsotank numarası" deger=${f.yer} degis=${s('yer')} />`}
        <${Metin} ad=${coklu ? 'Tanktaki batch’ler' : (son ? 'Batch' : 'Lot numarası')} deger=${f.parti} degis=${s('parti')} liste=${son ? 'us-acik-partiler' : undefined} />
      </div>
      ${son && html`<datalist id="us-acik-partiler">${[...acikPartiler(veri()).keys()].map((p) => html`<option value=${S.batchGoster(p)} />`)}</datalist>`}
      ${son && !f.acilis && f.parti.trim() && !coklu && !acikPartiler(veri()).has(S.batchKod(f.parti)) && html`<p class="soluk kucuk">${c('Bu batch “Parti aç” ile açılmamış. Parti izinde CTO tankına bağlanmaz.')}</p>`}
      <${Konum} deger=${f.konum} degis=${s('konum')} />
      ${coklu && html`<p class="soluk kucuk">${c('Batch’leri virgülle ayırın. Net kg, tankın toplam bakiyesidir.')}</p>`}
      <div class="us-iki"><${Metin} ad="Net kg" inputmode="decimal" deger=${f.kg} degis=${s('kg')} /><${Tarih} tarih=${f.tarih} degis=${s('tarih')} /></div>
      <${Metin} ad="Açıklama (isteğe bağlı)" deger=${f.not} degis=${s('not')} />
    <//>`;
  }

  function KaynakCikisi({ kapat, kaynak, aktar }) {
    const liste = aktif(veri()).filter((k) => aktar ? k.tur === 'uretim' : k.cins !== 'urun');
    const [id, setId] = useState(kaynak || liste[0]?.id || '');
    const [net, setNet] = useState('');
    const [konum, setKonum] = useState(S.konumlar[0]);
    const [yer, setYer] = useState('');
    const [tarih, setTarih] = useState(bugun());
    const k = veri().kaynaklar.get(id);
    return html`<${KayitFormu} baslik=${aktar ? 'İsotanka aktarım' : 'Hammadde tüketimi'} kapat=${kapat}
      onay=${() => ({ tip: aktar ? 'aktar' : 'tuketim', kaynak: id, gram: S.gram(net), yer: aktar ? S.kod(yer) : '',
        konum: aktar ? konum : undefined, hedef: aktar ? S.tankId(yer) : '', parti: aktar ? '' : S.kod(yer), tarih })}>
      <${Sec} ad="Kaynak" liste=${[['', 'Seçin'], ...liste.map((x) => [x.id, kaynakAdi(x) + ' · ' + x.urun + ' · ' + kg(x.gram), true])]} deger=${id} degis=${setId} />
      ${k && html`<div class="us-bilgi">${kg(k.gram)} · ${batchlar(k.partiler.keys())}</div>`}
       ${aktar && html`<${Konum} deger=${konum} degis=${setKonum} />`}
      <${Metin} ad=${aktar ? 'Hedef isotank numarası' : 'Kullanıldığı üretim batch’i'} deger=${yer} degis=${setYer} />
      <div class="us-iki"><${Metin} ad="Net kg" inputmode="decimal" deger=${net} degis=${setNet} /><${Tarih} tarih=${tarih} degis=${setTarih} /></div>
    <//>`;
  }

  /* Parti aç (Parti izi 2. aşama): yeni üretim batch'i CTO isotankından açılır. Kayıt, ek alanlı bir hammadde tüketimidir
     (sunucu bilinmeyen hareket tipini reddettiği için yeni tip yok): CTO kg stoktan düşer; reaktör, ürün, hedef ve gliserin bilgisi Parti izinde görünür.
     Gliserin kaynağı seçilirse gliserin de aynı batch'e ikinci bir tüketim olarak düşer. */
  function PartiAc({ kapat }) {
    const s = veri();
    const ctolar = aktif(s).filter((k) => k.cins === 'cto');
    const gliserinler = aktif(s).filter((k) => k.cins === 'gliserin');
    const [f, set] = useState({ no: sonrakiBatch(s), reaktor: 'P1', cto: ctolar[0]?.id || '', ctoKg: '', gliserin: '', gliserinKg: '', urun: S.urunler[0] || '', hedef: 'isotank', tarih: bugun(), not: '' });
    const d = (ad) => (v) => set((p) => ({ ...p, [ad]: v }));
    const parti = S.batchKod(f.no);
    const acik = s.hareketler.some((h) => h.tip === 'tuketim' && h.partiAc && h.parti === parti);
    const k = s.kaynaklar.get(f.cto);
    function hareketler() {
      if (!/^\d+$/.test(f.no.trim())) throw new Error('Batch numarasını yalnız sayı olarak yazın, örneğin 23.');
      if (!f.urun.trim()) throw new Error('Üretilecek ürünü yazın.');
      const ortak = { tip: 'tuketim', parti, partiAc: true, reaktor: f.reaktor, urun: f.urun.trim(), hedef: f.hedef, tarih: f.tarih, not: f.not.trim() || undefined };
      const gKg = S.gram(f.gliserinKg);
      const liste = [{ ...ortak, kaynak: f.cto, gram: S.gram(f.ctoKg), gliserinKg: gKg > 0 ? gKg / 1000 : undefined }];
      if (f.gliserin && gKg > 0) liste.push({ ...ortak, kaynak: f.gliserin, gram: gKg, gliserinKg: gKg / 1000 });
      return liste;
    }
    return html`<${KayitFormu} baslik="Parti aç" onay=${hareketler} kapat=${kapat}>
      <div class="us-iki"><${Metin} ad="Batch no" inputmode="numeric" deger=${f.no} degis=${d('no')} />
        <${Sec} ad="Reaktör" liste=${[['P1', 'P1', true], ['P2', 'P2', true]]} deger=${f.reaktor} degis=${d('reaktor')} /></div>
      ${acik && html`<div class="us-bilgi">${c('Bu batch zaten açık. Kayıt aynı batch’e ikinci CTO kaynağı olarak eklenir.')}</div>`}
      <${Sec} ad="CTO isotankı" liste=${[['', 'Seçin'], ...ctolar.map((x) => [x.id, x.yer + ' · ' + kg(x.gram), true])]} deger=${f.cto} degis=${d('cto')} />
      ${!ctolar.length && html`<div class="uyari-kutu">${c('Stokta dolu CTO isotankı yok. Önce “Stok girişi” ile CTO tankını girin.')}</div>`}
      ${k && html`<div class="us-bilgi">${kg(k.gram)} · ${batchlar(k.partiler.keys())}</div>`}
      <div class="us-iki"><${Metin} ad="Kullanılan CTO (net kg)" inputmode="decimal" deger=${f.ctoKg} degis=${d('ctoKg')} /><${Tarih} tarih=${f.tarih} degis=${d('tarih')} /></div>
      <div class="us-iki"><${Sec} ad="Gliserin kaynağı" liste=${[['', 'Stoktan düşme'], ...gliserinler.map((x) => [x.id, x.yer + ' · ' + kg(x.gram), true])]} deger=${f.gliserin} degis=${d('gliserin')} />
        <${Metin} ad="Gliserin (kg)" inputmode="decimal" deger=${f.gliserinKg} degis=${d('gliserinKg')} /></div>
      <div class="us-iki"><${Metin} ad="Ürün" deger=${f.urun} degis=${d('urun')} liste="us-parti-urunler" />
        <datalist id="us-parti-urunler">${S.urunler.map((u) => html`<option value=${u} />`)}</datalist>
        <${Sec} ad="Ürün nereye alınacak?" liste=${[['isotank', 'İsotanka'], ['IBC', 'Doğrudan IBC’ye']]} deger=${f.hedef} degis=${d('hedef')} /></div>
      <${Metin} ad="Açıklama (isteğe bağlı)" deger=${f.not} degis=${d('not')} />
      <p class="soluk kucuk">${c('Ürün çıkınca “Stok girişi” (Üretim çıkışı) ya da “Ambalaj dolumu” ile aynı batch seçilir. FR-011 bu kayıtla karşılaştırılır.')}</p>
    <//>`;
  }

  /* Sayım düzeltmesi: yanlış girilen veya sayımla uyuşmayan bakiye ve batch yazısı düzeltilir. Eski kayıtlar silinmez; düzeltme ayrı hareket olarak kalır.
     Batch değişirse bu kaynaktan doldurulmuş serbest ambalajların batch'i de yenisiyle değişir. */
  function SayimDuzeltmesi({ kapat, kaynak }) {
    const k = veri().kaynaklar.get(kaynak);
    const onceki = useRef(k?.gram ?? 0);
    const eskiBatch = useRef([...(k?.partiler.keys() || [])]);
    const urun = k?.cins === 'urun';
    const [net, setNet] = useState(String((k?.gram ?? 0) / 1000));
    const [batch, setBatch] = useState(eskiBatch.current.map(S.batchGoster).join(', '));
    const [aciklama, setAciklama] = useState('');
    const [tarih, setTarih] = useState(bugun());
    const deger = /^\d+(?:[.,]\d{1,3})?$/.test(net.trim()) ? S.gram(net) : NaN;
    const fark = Number.isNaN(deger) ? null : deger - onceki.current;
    const yeniBatch = [...new Set(batch.split(/[,\n]/).map(urun ? S.batchKod : S.kod).filter(Boolean))];
    const batchDegisti = !S.ayniListe(yeniBatch, eskiBatch.current);
    return html`<${KayitFormu} baslik="Sayım düzeltmesi" kapat=${kapat}
      onay=${() => ({ tip: 'sayim', kaynak, gram: deger, onceki: onceki.current, ...(batchDegisti ? { partiler: yeniBatch, oncekiPartiler: eskiBatch.current } : {}),
        aciklama: aciklama.trim(), tarih })}>
      ${k && html`<div class="us-bilgi"><b>${kaynakAdi(k)}</b> · ${c(k.urun)} · ${batchlar(k.partiler.keys())}</div>`}
      <div class="us-bilgi">${c('Programdaki bakiye')}: <b>${kg(onceki.current)}</b></div>
      <div class="us-iki"><${Metin} ad="Sayılan net kg" inputmode="decimal" deger=${net} degis=${setNet} /><${Tarih} tarih=${tarih} degis=${setTarih} /></div>
      ${fark ? html`<div class="us-bilgi">${c('Fark')}: <b>${(fark > 0 ? '+' : '−') + kg(Math.abs(fark))}</b></div>` : null}
      <${Metin} ad=${urun ? 'Batch' : 'Lot numarası'} deger=${batch} degis=${setBatch} />
      ${urun && html`<p class="soluk kucuk">${c('Batch numaralarını tek tek yazın, örneğin 17-18-19-20; başına “Batch #” kendiliğinden eklenir. Ayrı batch’leri virgülle ayırın.')}</p>`}
      ${batchDegisti && yeniBatch.length > 0 && html`<div class="us-bilgi">${c('Yeni batch')}: <b>${batchlar(yeniBatch)}</b> · ${c('Bu kaynaktan doldurulmuş serbest ambalajlar da düzelir.')}</div>`}
      <${Metin} ad="Gerekçe" deger=${aciklama} degis=${setAciklama} placeholder="Örn: Açılışta 15.000 yerine 14.000 kg olmalıydı" />
      <p class="soluk kucuk">${c('Eski kayıtlar silinmez; düzeltme hareket geçmişinde ayrı satır olarak görünür.')}</p>
    <//>`;
  }

  function Dolum({ kaynak, acilis, kapat, emir }) {
    const s = veri();
    const liste = aktif(s).filter((k) => k.cins === 'urun');
    const ibcKaynaklari = [...s.ibcler.values()].filter((i) => i.ambalaj === 'IBC' && i.durum === 'serbest' && i.gram > 0);
    const [id, setId] = useState(acilis ? '' : (kaynak || liste[0]?.id || ''));
    const ibcKaynak = id.startsWith('IBC:') ? s.ibcler.get(id.slice(4)) : null;
    const [bosIbcKonum, setBosIbcKonum] = useState(S.konumlar[0]);
    const [ilk, setIlk] = useState(() => S.sonrakiNo(s, (kaynak || '').startsWith('IBC:') ? 'Varil' : emir?.ambalaj || 'IBC'));
    const [adet, setAdet] = useState(emir ? String(emir.eksik) : '');
    const [ortak, setOrtak] = useState('');
    const [secilenAmbalaj, setAmbalaj] = useState(emir?.ambalaj || 'IBC');
    /* İş 077: isotanktan dolumda "Açık IBC tamamla" / "Açık varil tamamla". Aynı üründeki açık ambalajlar kart olarak çıkar;
       aktarılan kg girilen her kart için ayrı bir açık ambalaj tamamlama hareketi yazılır. */
    const tamamlaTur = { AcikIBC: 'IBC', AcikVaril: 'Varil' }[secilenAmbalaj] || '';
    const ambalaj = id.startsWith('IBC:') ? 'Varil' : tamamlaTur || secilenAmbalaj;
    const [tMiktar, setTMiktar] = useState({});
    const [konum, setKonum] = useState(S.konumlar[0]);
    const varilSerisi = useRef('VAR-' + S.kod(uid(7)) + '-001');
    const [elleSatirlar, setElleSatirlar] = useState(null);
    const [seriHata, setSeriHata] = useState(false);
    const [siparis, setSiparis] = useState('');
    const [urun, setUrun] = useState('');
    const [partiler, setPartiler] = useState('');
    const [tarih, setTarih] = useState(bugun());
    const k = s.kaynaklar.get(id);
    const tamamlanabilir = !acilis && !emir && k?.tur === 'isotank';
    const tamamla = tamamlanabilir && !!tamamlaTur;
    const tamamlanacaklar = tamamla ? [...s.ibcler.values()].filter((i) => i.ambalaj === tamamlaTur && S.acikAmbalaj(i) && S.urunKod(i.urun) === S.urunKod(k.urun)) : [];
    const tGram = (no) => S.gram(tMiktar[no]);
    const tToplam = tamamlanacaklar.reduce((t, i) => t + tGram(i.no), 0);
    const [seciliBosKonum, setBosKonum] = useState(null);
    const boslar = [...s.bos.values()].filter((x) => x.ambalaj === ambalaj && x.adet > 0);
    const bosKonum = seciliBosKonum ?? boslar[0]?.konum ?? konum;
    const ilkNo = ilk || (ambalaj === 'Varil' ? varilSerisi.current : '');
    const seri = S.seri(ilkNo, Number(adet), S.gram(ortak));
    const satirlar = elleSatirlar ?? seri;
    const ibcler = () => satirlar.map((i) => ({ no: S.kod(i.no), gram: S.gram(i.kg) }));
    const g = S.toplam(ibcler());
    const kullanilan = S.kullanimda(s, satirlar.map((i) => i.no).filter(Boolean));
    function seriYaz() {
      setSeriHata(!seri.length);
      if (seri.length) setElleSatirlar(null);
    }
    const elleDegis = (fn) => setElleSatirlar((onceki) => fn(onceki ?? seri));
    const degis = (i, alan) => (v) => elleDegis((l) => l.map((x, j) => j === i ? { ...x, [alan]: v } : x));
    function tamamlamaHareketleri() {
      const secilen = tamamlanacaklar.filter((i) => tGram(i.no) > 0);
      if (!secilen.length) throw new Error('Tamamlanacak en az bir açık ambalaja aktarılan net kg girin.');
      if (tToplam > k.gram) throw new Error('Toplam aktarılan miktar isotank bakiyesini aşıyor.');
      return secilen.map((i) => ({ tip: 'ibc_tamamla', hedefIbc: i.no, kaynak: k.id, gram: tGram(i.no), tarih }));
    }
    return html`<${KayitFormu} baslik=${acilis ? 'Dolu ambalaj açılışı' : 'Ambalaj dolumu'} kapat=${kapat}
      onay=${() => tamamla ? tamamlamaHareketleri() : ({ ...(emir?.elle ? {elleEmir:emir.id} : emir ? {emir:emir.satis} : {}), ...(acilis ? {bosStoktanDus:false} : {bosKonum}),
        ...(ibcKaynak ? { tip: 'ibc_dolum', kaynakIbc: ibcKaynak.no, ...(g >= ibcKaynak.gram ? { bosIbcKonum, bosIbcKirli: true } : {}) } : { tip: acilis ? 'acilis_ibc' : 'dolum', kaynak: id }),
        konum, ambalaj, tarih, siparis: emir && !emir.elle ? NT.stokAkisi.bag(emir.satis) : emir ? '' : S.kod(siparis), gram: g, ibcler: ibcler(),
        ...(acilis ? { urun: urun.trim(), partiler: [...new Set(partiler.split(',').map(S.batchKod).filter(Boolean))] } : {}) })}>
      <div class="us-iki">${acilis ? html`<${Metin} ad="Ürün" deger=${urun} degis=${setUrun} />`
        : emir ? html`<b>${emir.no} · ${emir.yer || k?.yer} · ${emir.eksik} × ${c(emir.ambalaj)}</b>` : html`<${Sec} ad="Dolum kaynağı" liste=${[['', 'Seçin'], ...liste.map((x) => [x.id, kaynakAdi(x) + ' · ' + x.urun, true]),
          ...ibcKaynaklari.map((i) => ['IBC:' + i.no, `IBC ${i.no} · ${i.urun} · ${kg(i.gram)} → ${c('varil')}`, true])]} deger=${id} degis=${(v) => { setId(v); if (v.startsWith('IBC:')) { setIlk(S.sonrakiNo(s, 'Varil')); setElleSatirlar(null); } }} />`}
        <${Tarih} tarih=${tarih} degis=${setTarih} /></div>
      ${acilis && html`<${Metin} ad="Batch listesi" deger=${partiler} degis=${setPartiler} />`}
      ${k && html`<div class="us-bilgi"><b>${kg(k.gram)}</b> · ${batchlar(k.partiler.keys())}</div>`}
      ${k && !acilis && !tamamla && ambalaj === 'IBC' && html`<${AcikIbcHatirlatma} aciklar=${urunAciklari(s, k.urun)} kaynak=${k.tur === 'isotank' ? k.id : ''} kapat=${kapat} />`}
      ${ibcKaynak && html`<div class="us-bilgi"><b>${kg(ibcKaynak.gram)}</b> · ${ibcKaynak.urun} · ${batchlar(ibcKaynak.partiler)} · ${c('IBC’den yalnız varile dolum yapılır.')}</div>`}
      ${!ibcKaynak && html`<${Sec} ad="Ambalaj" liste=${[['IBC', 'IBC'], ['Varil', 'Varil'], ...(tamamlanabilir ? [['AcikIBC', 'Açık IBC tamamla'], ['AcikVaril', 'Açık varil tamamla']] : [])]}
        deger=${tamamlanabilir ? secilenAmbalaj : ambalaj}
        degis=${(v) => { setAmbalaj(v); setBosKonum(null); setTMiktar({}); if (!v.startsWith('Acik')) setIlk(S.sonrakiNo(s, v)); setElleSatirlar(null); }} />`}
      ${tamamla ? html`<${AcikTamamlamaKartlari} liste=${tamamlanacaklar} tur=${tamamlaTur} miktar=${tMiktar} degis=${(no, v) => setTMiktar((m) => ({ ...m, [no]: v }))} />
        <b aria-live="polite">${tamamlanacaklar.filter((i) => tGram(i.no) > 0).length} ${c(tamamlaTur)} · ${kg(tToplam)} · ${c('Kaynakta kalacak')} ${kg(k.gram - tToplam)}</b>
        ${tToplam > k.gram && html`<div class="uyari-kutu kritik" role="alert">${c('Toplam aktarılan miktar isotank bakiyesini aşıyor.')}</div>`}`
      : html`<${Konum} deger=${konum} degis=${setKonum} />
      ${!acilis && html`<label class="us-alan">${c('Boş ambalajın alındığı konum')}
        <select class="girdi" value=${bosKonum} onChange=${(e) => setBosKonum(e.currentTarget.value)}>
          ${boslar.length ? boslar.map((x) => html`<option value=${x.konum}>${c(x.konum || 'Konum belirtilmedi')} · ${m(x.ambalaj === 'Varil' ? '{0} boş varil' : '{0} boş IBC', x.adet)}</option>`)
            : html`<option value=${bosKonum}>${c(ambalaj === 'Varil' ? 'Boş varil yok' : 'Boş IBC yok')}</option>`}
        </select></label>`}
      <div class="us-seri">
        <${Metin} ad=${ambalaj === 'IBC' ? 'İlk IBC numarası' : 'İlk varil numarası (isteğe bağlı)'} deger=${ilk} degis=${setIlk} />
        <${Metin} ad=${ambalaj === 'IBC' ? 'IBC adedi' : 'Varil adedi'} inputmode="numeric" deger=${adet} degis=${setAdet} />
        <${Metin} ad="Ortak net kg" inputmode="decimal" deger=${ortak} degis=${setOrtak} />
        ${dugme(elleSatirlar !== null ? 'Listeyi yeniden oluştur' : 'Listeyi oluştur', 'liste', seriYaz)}
      </div>
      ${seriHata && !seri.length && html`<div class="uyari-kutu kritik" role="alert">${c('Sonu rakamla biten bir numara ve 1–100 arası adet girin.')}</div>`}
      ${kullanilan.length > 0 && html`<div class="uyari-kutu kritik" role="alert">${m('{0} dolu stokta; başka numara girin.', kullanilan.join(', '))}</div>`}
      ${satirlar.map((i, j) => html`<div class="us-ibc-satir" key=${j}>
        <${Metin} ad=${ambalaj === 'IBC' ? 'IBC numarası' : 'Varil numarası'} deger=${i.no} degis=${degis(j, 'no')} />
        <${Metin} ad="Net kg" inputmode="decimal" deger=${i.kg} degis=${degis(j, 'kg')} />
        <button type="button" class="d ikon-d" aria-label=${c('Kaldır')} onClick=${() => elleDegis((l) => l.filter((_, a) => a !== j))}><${Ikon} ad="kapat" /></button>
      </div>`)}
      <div class="us-islemler">${dugme('Tek ambalaj ekle', 'arti', () => elleDegis((l) => [...l, { no: ambalaj === 'Varil' ? 'VAR-' + S.kod(uid(10)) : '', kg: ortak }]))}
        <b aria-live="polite">${satirlar.length} ${c(ambalaj)} · ${kg(g)} ${k && '· ' + c('Kaynakta kalacak') + ' ' + kg(k.gram - g)}${ibcKaynak && ' · ' + c('IBC’de kalacak') + ' ' + kg(Math.max(0, ibcKaynak.gram - g))}</b></div>
      ${ibcKaynak && g > 0 && g >= ibcKaynak.gram && html`<${Sec} ad="Boşalan IBC’nin konumu" liste=${S.konumlar.map((v) => [v, v])} deger=${bosIbcKonum} degis=${setBosIbcKonum} />
        <p class="soluk kucuk">${c('Boşalan IBC kirli boş ambalaj rafına düşer; yıkanınca “Yıkandı” ile temize alın.')}</p>`}
      ${!emir && html`<${Metin} ad="Sipariş no (isteğe bağlı)" deger=${siparis} degis=${setSiparis} />`}`}
    <//>`;
  }
  /* Açık ambalaj kartları (İş 077, Numune'deki açık kaplar gibi): çizim, doluluk çubuğu, numara, kg, batch, konum ve aktarılacak kg.
     "Sınıra tamamla" IBC'yi 960, varili 200 kg'a getiren miktarı yazar; üstüne doldurmak serbesttir. */
  function AcikTamamlamaKartlari({ liste, tur, miktar, degis }) {
    if (!liste.length) return html`<${BosDurum} ikon="kutu" baslik=${c(tur === 'Varil' ? 'Bu üründe açık varil yok' : 'Bu üründe açık IBC yok')} />`;
    const sinir = S.acikSinir(tur);
    return html`<div class="us-kaplar us-tamamla-kartlar">${liste.map((i) => {
      const eklenen = S.gram(miktar[i.no]);
      const yuzde = (g) => Math.min(100, Math.round(g / sinir * 100));
      return html`<article key=${i.no} class=${'us-kap us-acik-ibc' + (eklenen > 0 ? ' us-secili' : '')}>
        <div class="us-kap-bas"><${AmbalajCizimi} tur=${i.ambalaj} /><div><strong>${i.no}</strong><small>${i.urun} · ${c(i.konum || 'Konum belirtilmedi')}</small></div></div>
        <div class="us-doluluk" role="img" aria-label=${m('{0} / {1}', kg(i.gram), kg(sinir))}><span style=${{ width: yuzde(i.gram) + '%' }}></span><i style=${{ width: Math.max(0, yuzde(i.gram + eklenen) - yuzde(i.gram)) + '%' }}></i></div>
        <div><b>${kg(i.gram)}</b> <small>${batchlar(i.partiler || [])}</small></div>
        <div class="us-iki"><${Metin} ad="Aktarılacak net kg" inputmode="decimal" deger=${miktar[i.no] || ''} degis=${(v) => degis(i.no, v)} />
          <button type="button" class="d kucuk-d" onClick=${() => degis(i.no, String(Math.max(0, sinir - i.gram) / 1000))}>${c('Sınıra tamamla')}</button></div>
        ${eklenen > 0 && html`<small>${c('Tamamlama sonrası')} · <b>${kg(i.gram + eklenen)}</b></small>`}
      </article>`; })}</div>`;
  }

  function IbcIslemi({ tip, kapat }) {
    const liste = [...veri().ibcler.values()].filter((i) => !i.siparis?.startsWith('EMIR/') && i.durum === (tip === 'ayir' ? 'serbest' : 'ayrildi'));
    const secimSirasi = [...liste.filter(S.acikIbc), ...liste.filter((i) => !S.acikIbc(i))];
    const [secili, setSecili] = useState([]);
    const [siparis, setSiparis] = useState('');
    const [tarih, setTarih] = useState(bugun());
    return html`<${KayitFormu} baslik=${turlar[tip]} kapat=${kapat}
      onay=${() => ({ tip, tarih, siparis: S.kod(siparis), numaralar: secili })}>
      <div class="us-iki">${tip !== 'birak' && html`<${Metin} ad=${tip === 'sevk' ? 'Sevkiyat no' : 'Sipariş no'} deger=${siparis} degis=${setSiparis} />`}
        <${Tarih} tarih=${tarih} degis=${setTarih} /></div>
      ${secimSirasi.length ? secimSirasi.map((i) => html`<label class="us-secim" key=${i.no}><input type="checkbox" checked=${secili.includes(i.no)}
        onChange=${(e) => setSecili(e.currentTarget.checked ? [...secili, i.no] : secili.filter((no) => no !== i.no))} />
        ${S.acikIbc(i) && html`<strong class="rozet kritik">${c('AÇIK IBC')}</strong>`} <b>${i.no}</b> · ${c(i.ambalaj)} · ${i.urun} · ${kg(i.gram)} ${i.siparis && '· ' + i.siparis}</label>`) : html`<${BosDurum} ikon="stok" baslik=${c('Seçilebilecek dolu ambalaj yok')} />`}
    <//>`;
  }

  const kapTurleri = ['Varil', 'IBC', 'İsotank'];
  const { AmbalajCizimi } = NT.ui;
  function BosGiris({ kapat, tur = 'Varil', ilkKonum }) {
    const [ambalaj, setAmbalaj] = useState(tur);
    const [konum, setKonum] = useState(S.konumlar.includes(ilkKonum) ? ilkKonum : S.konumlar[0]);
    const [ilk, setIlk] = useState('');
    const [adet, setAdet] = useState('1');
    const [tarih, setTarih] = useState(bugun());
    const [durum, setDurum] = useState('temiz');
    const [neden, setNeden] = useState('');
    const tank = ambalaj === 'İsotank';
    const kirliGiris = durum === 'kirli' && !tank;
    return html`<${KayitFormu} bos temizlik=${kirliGiris} baslik="Boş ambalaj girişi" kapat=${kapat}
      onay=${() => kirliGiris ? { tip: 'kirli_giris', konum, ambalaj, tarih, adet: Number(adet), neden: neden.trim() }
        : { tip: 'bos_giris', konum, ambalaj, tarih, ...(tank ? {numaralar:[S.kod(ilk)]} : {adet:Number(adet)}) }}>
      <div class="us-iki"><${Sec} ad="Ambalaj" liste=${kapTurleri.map((t) => [t,t])} deger=${ambalaj} degis=${setAmbalaj} />
        ${!tank && html`<${Sec} ad="Durum" liste=${[['temiz', 'Temiz'], ['kirli', 'Kirli']]} deger=${durum} degis=${setDurum} />`}</div>
      ${tank ? html`<${Metin} ad="İsotank numarası" deger=${ilk} degis=${setIlk} />`
        : html`<${Metin} ad="Adet" inputmode="numeric" deger=${adet} degis=${setAdet} />`}
      ${kirliGiris && html`<${Metin} ad="Neden kirli?" deger=${neden} degis=${setNeden} placeholder="Örn: Müşteriden ürün kalıntılı döndü" />`}
      ${tank && html`<p class="soluk kucuk">${c('Kirli isotankı girdikten sonra boş ambalaj rafından “Kirli olarak ayır” ile işaretleyin.')}</p>`}
      <${Konum} deger=${konum} degis=${setKonum} />
      <${Tarih} tarih=${tarih} degis=${setTarih} /><//>`;
  }
  /* Konum değiştir (2.8, Kamil kararı 09.12.2026): isotank (dolu, boş, kirli) ve dolu IBC/varil numarayla seçilip taşınır;
     temiz ya da kirli boş IBC/varil konum ve adetle taşınır. Miktar, batch ve sipariş değişmez. */
  function KonumDegistir({ kapat, tur = 'İsotank', durum: ilkDurum = 'dolu', ilkKonum = '', no }) {
    const s = veri();
    const [ambalaj, setAmbalaj] = useState(tur);
    const [durum, setDurum] = useState(ilkDurum);
    const [nereden, setNereden] = useState(ilkKonum);
    const [secili, setSecili] = useState(no ? [no] : []);
    const [konum, setKonum] = useState('');
    const [adet, setAdet] = useState('1');
    const [tarih, setTarih] = useState(bugun());
    const [not, setNot] = useState('');
    const tank = ambalaj === 'İsotank';
    const numarali = tank || durum === 'dolu';
    const adaylar = tank ? [
      ...aktif(s).filter((k) => k.tur === 'isotank').map((k) => ({ no: k.yer, konum: k.konum, bilgi: k.urun + ' · ' + kg(k.gram) })),
      ...[...s.bos.values()].filter((x) => x.ambalaj === 'İsotank').map((x) => ({ no: x.no, konum: x.konum, bilgi: c('Temiz boş') })),
      ...[...s.kirli.values()].filter((x) => x.ambalaj === 'İsotank').map((x) => ({ no: x.no, konum: x.konum, bilgi: c('Kirli boş') }))]
      : [...s.ibcler.values()].filter((i) => i.ambalaj === ambalaj && i.durum !== 'sevk').map((i) => ({ no: i.no, konum: i.konum, bilgi: i.urun + ' · ' + kg(i.gram) }));
    const gorunen = adaylar.filter((x) => !nereden || (x.konum || '?') === nereden);
    const eldeki = (durum === 'kirli' ? s.kirli : s.bos).get(ambalaj + ':' + nereden)?.adet || 0;
    const turDegis = (f) => (v) => { f(v); setSecili([]); };
    return html`<${KayitFormu} baslik="Konum değiştir" kapat=${kapat}
      onay=${() => ({ tip: 'tasi', ambalaj, konum, tarih, ...(not.trim() ? { not: not.trim() } : {}),
        ...(numarali ? { numaralar: secili } : { durum, nereden, adet: Number(adet) }) })}>
      <div class="us-iki"><${Sec} ad="Ambalaj" liste=${kapTurleri.map((x) => [x, x])} deger=${ambalaj} degis=${turDegis(setAmbalaj)} />
        ${!tank && html`<${Sec} ad="Durum" liste=${[['dolu', 'Dolu'], ['temiz', 'Temiz boş'], ['kirli', 'Kirli boş']]} deger=${durum} degis=${turDegis(setDurum)} />`}</div>
      <div class="us-iki"><${Konum} ad="Şu anki konum" tumu=${numarali} yerSec=${!numarali} deger=${nereden} degis=${turDegis(setNereden)} />
        <${Konum} ad="Yeni konum" yerSec deger=${konum} degis=${setKonum} /></div>
      ${numarali ? (gorunen.length ? html`<div class="us-tasima-liste">${gorunen.map((x) => html`<label class="us-secim" key=${x.no}>
          <input type="checkbox" checked=${secili.includes(x.no)} onChange=${(e) => setSecili(e.currentTarget.checked ? [...secili, x.no] : secili.filter((n) => n !== x.no))} />
          <b>${x.no}</b> · ${x.bilgi} · ${c(x.konum || 'Konum belirtilmedi')}</label>`)}</div>
          <b aria-live="polite">${m('{0} seçili', secili.length)}</b>`
        : html`<${BosDurum} ikon="kutu" baslik=${c('Bu konumda taşınacak kap yok')} />`)
        : html`<div class="us-iki"><${Metin} ad="Adet" inputmode="numeric" deger=${adet} degis=${setAdet} />
          ${nereden && html`<div class="us-bilgi">${c('Bu konumda')}: <b>${eldeki}</b></div>`}</div>`}
      <${Metin} ad="Açıklama (isteğe bağlı)" deger=${not} degis=${setNot} placeholder="Örn: Yarın üretimde kullanılacak" />
      <${Tarih} tarih=${tarih} degis=${setTarih} /><//>`;
  }
  /* Kirli / yıkandı (İş 067): temiz boş ambalajı kirli rafa ayırır ya da yıkanan kirli ambalajı temize döndürür.
     IBC ve varil konum + adetle, isotank numarasıyla işlenir. Kirli ayırmada neden zorunludur; fareyle rafın üzerine gelince görünür. */
  /* tip: kirlendi (temizden kirliye), yikandi (kirliden temize), atik (kirliden stok dışına; yalnız IBC/varil).
     grup verilirse işlem o kirli nedeninin ambalajlarından düşer (aynı konumda bir kısmı yıkanıp bir kısmı atığa ayrılabilir). */
  function TemizlikIslemi({ kapat, tip, tur = 'IBC', ilkKonum, no = '', adet: ilkAdet = '1', grup }) {
    const s = veri();
    const kirliden = tip === 'yikandi' || tip === 'atik';
    const [ambalaj, setAmbalaj] = useState(tur);
    // Konum verilmediyse bu ambalajın gerçekten bulunduğu ilk konum önerilir.
    const [konum, setKonum] = useState(() => S.konumlar.includes(ilkKonum) ? ilkKonum
      : S.konumlar.find((k) => ((kirliden ? s.kirli : s.bos).get(tur + ':' + k)?.adet || 0) > 0) || S.konumlar[0]);
    const [tank, setTank] = useState(no);
    const [adet, setAdet] = useState(String(ilkAdet));
    const [neden, setNeden] = useState('');
    const [tarih, setTarih] = useState(bugun());
    const isotank = ambalaj === 'İsotank';
    const tanklar = [...(kirliden ? s.kirli : s.bos).values()].filter((x) => x.ambalaj === 'İsotank');
    const yer = (kirliden ? s.kirli : s.bos).get(ambalaj + ':' + konum);
    const eldeki = isotank ? null : grup != null ? (yer?.notlar || []).filter((n) => n.neden === grup).reduce((t, n) => t + n.adet, 0) : (yer?.adet || 0);
    const turler = tip === 'atik' ? kapTurleri.filter((t) => t !== 'İsotank') : kapTurleri;
    return html`<${KayitFormu} temizlik baslik=${tip === 'atik' ? 'Atığa ayır' : tip === 'yikandi' ? 'Yıkandı' : 'Kirli olarak ayır'} kapat=${kapat}
      onay=${() => ({ tip, ambalaj, tarih, ...(isotank ? { numaralar: [S.kod(tank)] } : { konum, adet: Number(adet) }), ...(grup != null && !isotank ? { grup } : {}),
        ...(tip === 'kirlendi' || (tip === 'atik' && neden.trim()) ? { neden: neden.trim() } : {}) })}>
      <${Sec} ad="Ambalaj" liste=${turler.map((t) => [t,t])} deger=${ambalaj} degis=${setAmbalaj} />
      ${isotank ? html`<${Sec} ad="İsotank numarası" liste=${[['', 'Seçin'], ...tanklar.map((x) => [x.no, x.no + ' · ' + c(x.konum || 'Konum belirtilmedi'), true])]} deger=${tank} degis=${setTank} />`
        : html`<div class="us-iki"><${Konum} deger=${konum} degis=${setKonum} /><${Metin} ad="Adet" inputmode="numeric" deger=${adet} degis=${setAdet} /></div>
          <div class="us-bilgi">${grup != null ? html`${c('Kirli grubu')}: <b>${c(grup)}</b> · ` : null}${c(grup != null ? 'Bu gruptaki kirli' : kirliden ? 'Bu konumdaki kirli' : 'Bu konumdaki temiz')}: <b>${eldeki} × ${c(ambalaj)}</b></div>`}
      ${tip === 'kirlendi' && html`<${Metin} ad="Neden kirli?" deger=${neden} degis=${setNeden} placeholder="Örn: İçinde ürün kalıntısı var" />`}
      ${tip === 'atik' && html`<p class="soluk kucuk">${c('Atığa ayrılan ambalaj stoktan tamamen çıkar, temize dönmez.')}</p>
        <${Metin} ad="Açıklama (isteğe bağlı)" deger=${neden} degis=${setNeden} placeholder="Örn: Hurdaya verildi" />`}
      <${Tarih} tarih=${tarih} degis=${setTarih} /><//>`;
  }
  const temizlikAc = (p) => formAc(TemizlikIslemi, p);
  /* Kirli rafın notları: fareyle üzerine gelince görünür (telefonda rafa dokununca açılan pencerede de yazar). */
  /* Aynı konumdaki kirli notlar nedene göre gruplanır; her grup ayrı yıkanır ya da atığa ayrılır. */
  function kirliGruplari(x) {
    const m = new Map();
    for (const n of x.notlar) {
      const g = m.get(n.neden) || { neden: n.neden, adet: 0, satirlar: [] };
      g.adet += n.adet;
      g.satirlar.push(n);
      m.set(n.neden, g);
    }
    return [...m.values()];
  }
  const kirliNotu = (x) => x.notlar.map((n) => `${x.ambalaj === 'İsotank' ? x.no : n.adet + ' × ' + c(x.ambalaj)} · ${c(x.konum || 'Konum belirtilmedi')} · ${c(n.neden)}${n.tarih ? ' · ' + tarihYaz(n.tarih) : ''}${n.kim ? ' · ' + n.kim : ''}`);
  function KaynakKartlari({ kaynaklar }) {
    return kaynaklar.length ? html`<div class="us-kaplar">${kaynaklar.map((k) => html`<article class="us-kap" key=${k.id}>
      <div class="us-kap-bas">${k.tur === 'isotank' ? html`<${AmbalajCizimi} tur="İsotank" />` : html`<${Ikon} ad="dolum" />`}
        <div><strong>${kaynakAdi(k)}</strong><small>${c(k.urun)} · ${c(k.konum || 'Konum belirtilmedi')}</small></div></div>
      <b>${kg(k.gram)}</b><div class="us-batch">${[...k.partiler].map(([p,g]) => {
        const bakiye = k.partiler.size === 1 ? k.gram : g;
        return html`<span class="rozet bilgi">${S.batchGoster(p)}${bakiye != null ? ' · ' + kg(bakiye) : ''}</span>`;
      })}</div>
      <div class="us-islemler">${k.cins === 'urun' ? html`${dugme('Ambalaj doldur', 'dolum', () => dolumAc(k))}
            ${k.tur === 'uretim' ? dugme('İsotanka aktar', 'sevk', () => aktarmaAc(k)) : dugme('Batch ekle', 'arti', () => girisAc({ kaynak: k }))}`
            : dugme('Tüketim gir', 'eksi', () => tuketimAc(k))}
          ${dugme('Sayım düzeltmesi', 'sayim', () => sayimAc(k))}</div>
    </article>`)}</div>` : html`<${BosDurum} ikon="stok" baslik=${c('Stok kaydı yok')} />`;
  }
  /* Açık IBC tamamlama. emir verilirse (İş 076) hedef ve kaynak emirden gelir ve değiştirilemez; fiili net kg girilir.
     kaynak verilirse (ambalaj dolumundan "Önce tamamla") o isotank önceden seçilir. */
  function IbcTamamla({ no, kapat, emir, kaynak: ilkKaynak = '' }) {
    const s = veri();
    const hedefNo = emir?.hedef || no;
    const hedef = s.ibcler.get(hedefNo);
    const [secim, setSecim] = useState(emir?.kaynak || ilkKaynak);
    const [miktar, setMiktar] = useState(() => emir ? String(emir.gram / 1000) : hedef ? String(Math.max(0, S.acikIbcSiniri - hedef.gram) / 1000) : '');
    const [konum, setKonum] = useState('');
    const [tarih, setTarih] = useState(bugun);
    const ayniUrun = (x) => S.urunKod(x.urun) === S.urunKod(hedef?.urun);
    const tanklar = aktif(s).filter((k) => k.tur === 'isotank' && k.cins === 'urun' && ayniUrun(k));
    const aciklar = [...s.ibcler.values()].filter((i) => i.no !== hedefNo && S.acikIbc(i) && ayniUrun(i));
    const ibcNo = secim.startsWith('IBC:') ? secim.slice(4) : '';
    const k = ibcNo ? s.ibcler.get(ibcNo) : s.kaynaklar.get(secim);
    const g = S.gram(miktar);
    function onay() {
      if (emir && !hedef) throw new Error('Emirdeki açık IBC artık stokta açık değil. Emri iptal ettirin.');
      return { tip: 'ibc_tamamla', hedefIbc: hedefNo, ...(ibcNo ? { kaynakIbc: ibcNo, bosIbcKonum: konum } : { kaynak: secim }), gram: g, tarih,
        ...(emir ? { elleEmir: emir.id } : {}) };
    }
    return html`<${KayitFormu} baslik="Açık IBC tamamlama" onay=${onay} kapat=${kapat}>
      ${emir && html`<div class="us-bilgi us-emir-bilgi"><${Ikon} ad="liste" /><span>${m('{0} dolum emri. Hedef IBC ve kaynak emirde sabittir; yalnız fiilen aktarılan net kg’ı girin.', emir.no)}</span></div>`}
      <div class="us-tamamla-ozet">
        <div><small>${c('Aktarım kaynağı')}</small><b>${k ? (k.no || k.yer) : '—'}</b><span>${k ? kg(k.gram) + ' · ' + batchlar(k.no ? k.partiler : k.partiler.keys()) : c(emir ? 'Stokta yok' : 'Aşağıdan seçin')}</span></div>
        <${Ikon} ad="ok" boyut=${22} />
        <div><small>${c('Tamamlanacak IBC')}</small><b>${hedefNo}</b><span>${hedef ? hedef.urun + ' · ' + kg(hedef.gram) : c('Stokta açık değil')}</span></div>
      </div>
      ${!emir && html`<${Sec} ad="Aktarım kaynağı" deger=${secim} degis=${setSecim} liste=${[['', 'Seçin'],
        ...tanklar.map((t) => [t.id, t.yer + ' · ' + kg(t.gram) + ' · ' + batchlar(t.partiler.keys()), true]),
        ...aciklar.map((i) => ['IBC:' + i.no, c('Açık IBC') + ' · ' + i.no + ' · ' + kg(i.gram) + ' · ' + batchlar(i.partiler), true])]} />`}
      <div class="us-iki"><${Metin} ad="Aktarılacak net kg" inputmode="decimal" deger=${miktar} degis=${setMiktar} /><${Tarih} tarih=${tarih} degis=${setTarih} /></div>
      ${k && g > 0 && html`<p class="us-bilgi">${c('Aktarım sonrası')} · ${k.no || k.yer}: <b>${g <= k.gram ? kg(k.gram - g) : '—'}</b> · ${hedefNo}: <b>${hedef ? kg(hedef.gram + g) : '—'}</b>
        ${hedef && hedef.gram + g > S.acikIbcSiniri ? html` · <span class="soluk">${c('IBC 960 kg’ı geçer; dolu IBC sayılır.')}</span>` : ''}</p>`}
      ${ibcNo && k?.gram === g && html`<${Konum} ad="Boşalan IBC’nin konumu" yerSec deger=${konum} degis=${setKonum} />`}
      <p class="soluk kucuk">${c('Kaynağın batch’leri IBC’nin batch listesine eklenir; kartta “IBC dolum kaynakları” altında görünür.')}</p>
    <//>`;
  }
  /* Aynı üründe açık IBC'ler: dolum ve emir ekranları yeni IBC doldurmadan önce bunları gösterir (İş 076). */
  const urunAciklari = (s, urun) => [...s.ibcler.values()].filter((i) => S.acikIbc(i) && S.urunKod(i.urun) === S.urunKod(urun));
  function AcikIbcHatirlatma({ aciklar, kaynak, kapat, dugmeli = true }) {
    if (!aciklar.length) return null;
    return html`<div class="uyari-kutu us-acik-hatirlatma" role="note"><${Ikon} ad="uyari" /><div>
      <b>${m('Bu üründe {0} açık IBC var.', aciklar.length)}</b> <span>${c('Yeni IBC doldurmadan önce açık IBC’leri tamamlamanız önerilir.')}</span>
      <div class="us-acik-liste">${aciklar.map((i) => html`<span class="us-acik-satir" key=${i.no}><b>${i.no}</b> · ${kg(i.gram)} · ${c(i.konum || 'Konum belirtilmedi')}
        ${bekleyenTamamlama(i.no) && html`<span class="rozet kritik">${m('{0} bekliyor', bekleyenTamamlama(i.no).no)}</span>`}
        ${dugmeli && html`<button type="button" class="d kucuk-d" onClick=${() => { kapat?.(); const e = bekleyenTamamlama(i.no); formAc(IbcTamamla, e ? { emir: e } : { no: i.no, kaynak }); }}><${Ikon} ad="arti" />${c('Önce tamamla')}</button>`}</span>`)}</div>
    </div></div>`;
  }

  function AmbalajKartlari({ liste, kapat }) {
    return html`<div class="us-kaplar">${liste.map((i) => html`<article key=${i.no} class=${'us-kap' + (S.acikAmbalaj(i) ? ' us-acik-ibc' : '')}>
      <div class="us-kap-bas"><${AmbalajCizimi} tur=${i.ambalaj} /><div><strong>${i.no}</strong><small>${i.urun} · ${c(i.konum || 'Konum belirtilmedi')}</small></div></div>
      <div><b>${kg(i.gram)}</b> <span class=${'rozet ' + (S.acikAmbalaj(i) || i.durum === 'ayrildi' ? 'kritik' : i.durum === 'sevk' ? 'bilgi' : 'iyi')}>${c(S.acikIbc(i) ? 'Açık IBC' : S.acikAmbalaj(i) ? 'Açık varil' : durumlar[i.durum])}</span></div>
      <small>${i.kaynakTur === 'acilis' ? c('Açılış stoku') : kaynakAdi({tur:i.kaynakTur, yer:i.kaynak})}</small>
      <div class="us-batch">${i.partiler.map((p) => html`<span class="rozet bilgi">${S.batchGoster(p)}</span>`)}</div>
      ${i.girisler?.length > 1 && html`<div class="us-ibc-kaynaklar">
        <strong>${c('IBC dolum kaynakları')}</strong>
        ${i.girisler.map((g) => html`<div><b>${kg(g.gram)}</b> · ${g.kaynak || c('Açılış stoku')} · ${batchlar(g.partiler || [])}${g.tarih ? ' · ' + tarihYaz(g.tarih) : ''}</div>`)}
      </div>`}
      ${S.acikIbc(i) && bekleyenTamamlama(i.no) && html`<small class="us-emir-izi"><${Ikon} ad="liste" boyut=${14} />${m('{0} tamamlama emri bekliyor', bekleyenTamamlama(i.no).no)}</small>`}
      ${S.acikIbc(i) && html`<div class="us-islemler">
        ${dugme('Tamamla', 'arti', () => { kapat?.(); const e = bekleyenTamamlama(i.no); formAc(IbcTamamla, e ? { emir: e } : { no: i.no }); })}
        ${dugme('Varile doldur', 'dolum', () => { kapat?.(); formAc(Dolum, { kaynak: 'IBC:' + i.no }); })}
      </div>`}
      ${i.siparis && html`<small>${c('Sipariş / sevkiyat')} · ${[...new Set([siparisAdi(i.siparis),i.sevk].filter(Boolean))].join(' / ')}</small>`}
    </article>`)}</div>`;
  }
  /* Dolu stok iki gruptur: hammadde (CTO, gliserin isotankları) ve son ürün (varil, IBC, son ürün isotankı). cins verilirse yalnız o hammaddenin isotankları. */
  const doluGruplar = [
    { ad: 'Hammadde', yuvalar: [{ id: 'cto', tur: 'İsotank', cins: 'cto', ad: 'CTO' }, { id: 'gliserin', tur: 'İsotank', cins: 'gliserin', ad: 'Gliserin' }] },
    { ad: 'Son ürün', yuvalar: kapTurleri.map((tur) => ({ id: tur, tur, cins: tur === 'İsotank' ? 'urun' : '', ad: tur })) },
  ];
  function raftakiler(s, tur, bos, konum, cins) {
    const uygun = (x) => !konum || (x.konum || '?') === konum;
    if (bos) return [...(bos === 'kirli' ? s.kirli : s.bos).values()].filter((x) => x.ambalaj === tur && uygun(x));
    if (tur === 'İsotank') return aktif(s).filter((x) => x.tur === 'isotank' && (!cins || x.cins === cins) && uygun(x));
    return [...s.ibcler.values()].filter((x) => x.ambalaj === tur && x.durum !== 'sevk' && uygun(x));
  }
  function RafDetayi({ tur, bos, konum, cins, grup, ad, kapat }) {
    const liste = raftakiler(veri(), tur, bos, konum, cins);
    const kirliMi = bos === 'kirli';
    const ac = (p) => { kapat(); temizlikAc({ tur, ilkKonum: konum, ...p }); };
    const tasi = () => { kapat(); konumAc({ tur, ilkKonum: konum || '', durum: kirliMi ? 'kirli' : bos ? 'temiz' : 'dolu' }); };
    return html`<${Modal} genis baslik=${c(kirliMi ? 'Kirli boş ambalaj' : bos ? 'Temiz boş ambalaj' : grup || 'Dolu stok') + ' · ' + c(ad || tur)} kapat=${kapat}>
      <div class="modal-ic">${!bos && liste.length > 0 && html`<div class="us-islemler">${dugme('Konum değiştir', 'sevk', tasi)}</div>`}
      ${bos && html`<div class="us-islemler">${dugme('Boş ambalaj girişi','arti',() => { kapat(); formAc(BosGiris,{tur,ilkKonum:konum}); })}${dugme('Konum değiştir', 'sevk', tasi)}
        ${kirliMi ? html`${dugme('Yıkandı', 'tik', () => ac({ tip: 'yikandi' }))}${tur !== 'İsotank' && dugme('Atığa ayır', 'cop', () => ac({ tip: 'atik' }))}`
          : dugme('Kirli olarak ayır', 'uyari', () => ac({ tip: 'kirlendi' }))}</div>`}
      ${!liste.length ? html`<${BosDurum} ikon="kutu" baslik=${c('Stok kaydı yok')} />`
        : kirliMi ? html`<div class="us-bos-birimler">${liste.map((x) => html`<div class="us-birim us-birim-kirli" key=${x.id}>
            <span><${AmbalajCizimi} tur=${tur} /><b>${tur === 'İsotank' ? x.no : x.adet + ' × ' + c(tur)}</b> · ${c(x.konum || 'Konum belirtilmedi')}
              <span class="rozet kritik">${c('Kirli')}</span></span>
            ${tur === 'İsotank' ? html`<ul class="us-kirli-notlar">${kirliNotu(x).map((n) => html`<li>${n}</li>`)}</ul>
              <button type="button" class="d kucuk-d" onClick=${() => ac({ tip: 'yikandi', no: x.no })}><${Ikon} ad="tik" />${c('Yıkandı')}</button>`
              : html`<div class="us-kirli-gruplar">${kirliGruplari(x).map((g) => html`<div class="us-kirli-grup" key=${g.neden} data-grup=${g.neden}>
                  <div class="us-kirli-grup-yazi"><span><b>${g.adet} × ${c(tur)}</b> · ${c(g.neden || 'Neden yazılmamış')}</span>
                    <small class="soluk">${g.satirlar.map((n) => [g.satirlar.length > 1 && n.adet + ' × ' + c(tur), n.tarih && tarihYaz(n.tarih), n.kim].filter(Boolean).join(' · ')).join(' / ')}</small></div>
                  <div class="us-islemler">
                    <button type="button" class="d kucuk-d" onClick=${() => ac({ tip: 'yikandi', ilkKonum: x.konum, adet: g.adet, grup: g.neden })}><${Ikon} ad="tik" />${c('Yıkandı')}</button>
                    <button type="button" class="d kucuk-d" onClick=${() => ac({ tip: 'atik', ilkKonum: x.konum, adet: g.adet, grup: g.neden })}><${Ikon} ad="cop" />${c('Atığa ayır')}</button></div>
                </div>`)}</div>`}</div>`)}</div>`
        : bos ? html`<div class="us-bos-birimler">${liste.map((x) => html`<span class="us-birim"><${AmbalajCizimi} tur=${tur} /><b>${tur === 'İsotank' ? x.no : x.adet + ' × ' + c(tur)}</b> · ${c(x.konum || 'Konum belirtilmedi')}</span>`)}</div>`
        : tur === 'İsotank' ? html`<${KaynakKartlari} kaynaklar=${liste} />` : html`<${AmbalajKartlari} liste=${liste} kapat=${kapat} />`}
      </div><//>`;
  }
  function Raf({ s, bos = false, konum }) {
    const yuva = (y, grup) => {
      const tip = y.kirli ? 'kirli' : bos;
      const l = raftakiler(s, y.tur, tip, konum, y.cins);
      const adet = bos ? l.reduce((n,x) => n+x.adet,0) : l.length;
      const notlar = y.kirli ? l.flatMap(kirliNotu) : [];
      return html`<button type="button" class=${'tz-yuva us-yuva' + (y.kirli && adet ? ' us-yuva-kirli' : '')} data-yuva=${(y.kirli ? 'kirli-' : bos ? 'bos-' : 'dolu-') + y.id} key=${y.id}
        aria-label=${notlar.length ? c(y.ad) + ' · ' + c('Kirli') + ': ' + notlar.join('; ') : undefined}
        onClick=${() => K.ac(RafDetayi, { tur: y.tur, bos: tip, konum, cins: y.cins, grup, ad: y.ad })}>
        <span class="rozet-n">${adet}</span><${AmbalajCizimi} tur=${y.tur} boyut=${1.5} />
        <strong>${c(y.ad)}</strong>${!bos && html`<small>${kg(S.toplam(l))}</small>`}
        ${notlar.length > 0 && html`<span class="us-ipucu" aria-hidden="true"><b>${c('Neden kirli?')}</b>${notlar.slice(0, 6).map((n) => html`<span>${n}</span>`)}${notlar.length > 6 ? html`<span>${NT.dil.m('+{0} not daha', notlar.length - 6)}</span>` : ''}</span>`}</button>`;
    };
    if (bos) return html`<${K.Kart} baslik=${c('Boş ambalaj')}><div class="us-raf us-raf-gruplu">
      <section class="us-raf-grup"><h3>${c('Temiz')}</h3><div class="us-raf-yuvalar">${kapTurleri.map((tur) => yuva({ id: tur, tur, ad: tur }))}</div></section>
      <section class="us-raf-grup"><h3>${c('Kirli')}</h3><div class="us-raf-yuvalar">${kapTurleri.map((tur) => yuva({ id: tur, tur, ad: tur, kirli: true }))}</div></section></div><//>`;
    return html`<${K.Kart} baslik=${c('Dolu stok')}><div class="us-raf us-raf-gruplu">${doluGruplar.map((g) => html`<section class="us-raf-grup" key=${g.ad}>
      <h3>${c(g.ad)}</h3><div class="us-raf-yuvalar">${g.yuvalar.map((y) => yuva(y, g.ad))}</div></section>`)}</div><//>`;
  }
  function Genel() {
    const [konum, setKonum] = useState('');
    const uygun = (x) => !konum || (x.konum || '?') === konum;
    const s = veri();
    useEffect(() => {
      if (yogunSunum) S.bosSunumuHazirla(b.depo).catch((e) => bildir(e.message));
    }, []);
    const doluSayisi = kapTurleri.reduce((n,tur) => n + raftakiler(s,tur,false,konum).length,0);
    const bosSayisi = [...s.bos.values()].filter(uygun).reduce((n,x) => n+x.adet,0);
    const kirliSayisi = [...s.kirli.values()].filter(uygun).reduce((n,x) => n+x.adet,0);
    const aciklar = [...s.ibcler.values()].filter((i) => uygun(i) && S.acikIbc(i));
    return html`<${K.Selam} bant baslik=${NT.ui.karsilama(b.kullanici)}>
      ${c('Dolu ambalaj')} <b>${doluSayisi}</b> · ${c('Temiz boş ambalaj')} <b>${bosSayisi}</b> · ${c('Kirli')} <b>${kirliSayisi}</b><//>
      <div class="ur-pano-araclar"><${Konum} tumu deger=${konum} degis=${setKonum} /><div class="us-islemler">
      ${yogunSunum && K.yetkili() && html`<a class="d" href=${NT.c.adres('satis',{kullanici:b.kullanici})+'#/sevkiyatlar'}>${c('Satış Takip')}</a>`}
      ${dugme('Konum değiştir','sevk',() => konumAc({ ilkKonum: konum }))}
      ${dugme('Boş ambalaj girişi','kutu',() => formAc(BosGiris,{ilkKonum:konum}))}
      ${dugme('Stok girişi','arti',() => girisAc(),true)}</div></div>
      <div class="us-raf-izgara"><${Raf} s=${s} konum=${konum} bos /><${Raf} s=${s} konum=${konum} /></div>
      ${aciklar.length > 0 && html`<${K.Kart} baslik=${c('Açık IBC’ler')} sag=${html`<a class="d" href="#/emirler">${c('Dolum iş emirleri')}</a>`}>
        <p class="soluk us-kart-not">${c('960 kg altındaki serbest IBC’ler. Tamamla ile aynı üründen isotank veya başka açık IBC’den doldurun, Varile doldur ile boşaltın ya da Satış’ta siparişe olduğu gibi ayırın.')}</p>
        <${AmbalajKartlari} liste=${aciklar} /><//>`}
      <${K.Kart} baslik=${c('Malzeme bakiyeleri')}><div class="us-malzemeler">${Object.entries(S.cinsler).map(([id,ad]) => {
        const g = S.toplam(aktif(s).filter((k) => k.cins === id && uygun(k))) + (id === 'urun' ? S.toplam([...s.ibcler.values()].filter((i) => i.durum !== 'sevk' && uygun(i))) : 0);
        return html`<div><small>${c(ad)}</small><b>${kg(g)}</b></div>`;
      })}</div><//>
      <${K.Kart} baslik=${c('Son hareketler')} sag=${html`<a class="d" href="#/hareketler">${c('Tümü')}</a>`}>
        <${HareketAkisi} hareketler=${s.hareketler.slice(-4)} kaynaklar=${s.kaynaklar} s=${s} /><//>`;
  }
  function Stok() {
    const s = veri();
    const [filtre, setFiltre] = useState('');
    const kaynaklar = aktif(s).filter((k) => !filtre || k.cins === filtre);
    const dolu = [...s.ibcler.values()].filter((i) => i.durum !== 'sevk');
    return html`<${K.Selam} bant baslik=${c('Üretim Stoku')} sag=${html`<div class="us-islemler">
        ${dugme('Stok girişi', 'arti', () => girisAc(), true)}</div>`}>
      ${c('CTO, gliserin ve son ürün bakiyeleri') }<//>
      <div class="kpi-sira">${Object.entries(S.cinsler).map(([id, ad]) => {
        const g = S.toplam(aktif(s).filter((k) => k.cins === id)) + (id === 'urun' ? S.toplam(dolu) : 0);
        return html`<${K.Kpi} ad=${c(ad)} ikon=${id === 'urun' ? 'stok' : 'dolum'} deger=${kgDegeri(g)} birim="kg"
          alt=${id === 'urun' ? m('{0} IBC · {1} varil', dolu.filter((i) => i.ambalaj === 'IBC').length, dolu.filter((i) => i.ambalaj === 'Varil').length) : ''} />`;
      })}</div>
      <${K.Kart} baslik=${c('Kaynak bakiyeleri')} sag=${html`<${Sec} ad="Stok grubu" liste=${[['', 'Tümü'], ...Object.entries(S.cinsler)]} deger=${filtre} degis=${setFiltre} />`}>
        ${kaynaklar.some((k) => k.partiler.size > 1) && html`<div class="us-bilgi">${c('Karışımlı tankta batch satırları yüklemeyi, kalan net kg tankın güncel toplamını gösterir.')}</div>`}
        <${KaynakKartlari} kaynaklar=${kaynaklar} /><//>`;
  }
  function Ibcler() {
    const [q, setQ] = useState('');
    const [durum, setDurum] = useState('dolu');
    const l = [...veri().ibcler.values()].filter((i) => (durum === 'hepsi' || (durum === 'dolu' ? i.durum !== 'sevk' : durum === 'acik' ? S.acikIbc(i) : i.durum === durum))
      && ara([i.no, i.urun, i.kaynak, ...i.partiler, siparisAdi(i.siparis), i.sevk].join(' '), q));
    return html`<${K.Selam} baslik=${c('IBC ve Variller')} sag=${html`<div class="us-islemler">${dugme('Dolu ambalaj açılışı', 'arti', acilisIbcAc)}
      ${dugme('Ambalaj dolumu', 'dolum', () => dolumAc(), true)}</div>`}>
      ${c('Dolum kaynağı, batch listesi, net kg ve sipariş durumu')}<//>
      <div class="us-islemler us-ibc-araclar">
        <${Metin} ad="Ara" deger=${q} degis=${setQ} placeholder="Ambalaj no, batch, sipariş…" />
        <${Sec} ad="Durum" liste=${[['dolu', 'Tesisteki ambalajlar'], ['acik', 'Açık IBC’ler'], ['hepsi', 'Tümü'], ...Object.entries(durumlar)]} deger=${durum} degis=${setDurum} />
        ${dugme('Siparişe ayır', 'kutu', () => ibcAc('ayir'))}
        ${dugme('Ayırmayı kaldır', 'geri', () => ibcAc('birak'))}
        ${dugme('Sevk çıkışı', 'sevk', () => ibcAc('sevk'))}
      </div>
      <${K.Kart}>${l.length ? html`<${AmbalajKartlari} liste=${l} />`
        : html`<${BosDurum} ikon="kutu" baslik=${c('Bu görünümde dolu ambalaj yok')} />`}<//>`;
  }
  /* Geri al (İş 077): kişi son 7 günde kendi girdiği işlemi, yetkili herkesinkini geri alabilir; sonrasında aynı kaynak
     veya ambalajla işlem yapılmışsa önce o geri alınır. Sunucu (uretim-geri-al.sql) aynı kuralları uygular. */
  const geriAlabilir = (s, h) => S.geriAlinabilirTurler.includes(h.tip) && !S.geriAlSorunu(s, h.id)
    && (K.yetkili() || (h._olusturan === b.kullanici && Date.now() - h._olusturma < 7 * 864e5));
  function GeriAl({ h, kapat }) {
    const [neden, setNeden] = useState('');
    return html`<${KayitFormu} baslik="İşlemi geri al" kapat=${kapat}
      onay=${() => ({ tip: 'geri_al', olay: h.id, tarih: bugun(), neden: neden.trim().slice(0, 200), numaralar: [] })}>
      <div class="us-bilgi"><b>${c(turAdi(h))}</b> · ${tarihYaz(h.tarih)} · ${h._olusturan || ''}${h.gram ? ' · ' + kg(h.gram) : ''}</div>
      <p>${c('İşlem silinmez, “geri alındı” diye işaretlenir. Stok bu işlemden önceki haline döner. Doğru girişi sonra yeniden yapın.')}</p>
      <${Metin} ad="Gerekçe (isteğe bağlı)" deger=${neden} degis=${setNeden} placeholder="Örn: Yanlış kaynak seçildi" />
    <//>`;
  }
  function HareketAkisi({ hareketler, kaynaklar, s }) {
    function numaraListesi(numaralar) {
      if (numaralar.length <= 3) return numaralar.join(', ');
      return html`<details><summary>${NT.dil.m('{0} ambalaj', numaralar.length)} · ${numaralar[0]} …</summary>${numaralar.join(', ')}</details>`;
    }
    function ayrinti(h) {
      if (['kirli_giris', 'kirlendi', 'yikandi', 'atik'].includes(h.tip)) return [c(h.ambalaj), h.ambalaj === 'İsotank' ? h.numaralar.join(', ') : h.adet + ' · ' + c(h.konum || 'Konum belirtilmedi'), h.grup && c(h.grup), h.neden].filter(Boolean).join(' · ');
      if (h.tip === 'tasi') return html`<span>${c(h.ambalaj)}</span> ${h.numaralar ? numaraListesi(h.numaralar) : h.adet + ' × ' + c(h.durum === 'kirli' ? 'Kirli boş' : 'Temiz boş')} · ${h.nereden ? c(h.nereden) + ' → ' : '→ '}${c(h.konum)}${h.not ? ' · ' + h.not : ''}`;
      if (h.tip === 'bos_giris') return html`<span>${c(h.ambalaj)}</span> ${h.ambalaj === 'İsotank' ? numaraListesi(h.numaralar) : (h.adet ?? h.numaralar.length) + ' · ' + c(h.konum || 'Konum belirtilmedi')}`;
      if (h.tip === 'giris') return [h.yer, h.urun, ...(h.partiler || [h.parti]), h.not].filter(Boolean).map(S.batchGoster).join(' · ');
      if (h.tip === 'dolum') return html`${[kaynaklar.get(h.kaynak)?.yer,siparisAdi(h.siparis)].filter(Boolean).join(' · ')} ${numaraListesi(h.ibcler.map((i) => i.no))}`;
      // IBC’den varile dolum: kaynak IBC numarası ve dolan variller (önceden burada liste boş geldiği için sayfa çöküyordu).
      if (h.tip === 'ibc_dolum') return html`${'IBC ' + h.kaynakIbc} → ${numaraListesi((h.ibcler || []).map((i) => i.no))}`;
      if (h.tip === 'ibc_tamamla' || h.tip === 'ibc_numune') return [[h.kaynakAdi || h.kaynakIbc || kaynaklar.get(h.kaynak)?.yer, h.hedefIbc || h.numuneNo].filter(Boolean).join(' → '),
        h.stokPartileri?.length && batchlar(h.stokPartileri), h.elleEmir && emirNo(h.elleEmir)].filter(Boolean).join(' · ');
      if (h.tip === 'acilis_ibc') return html`${h.urun} · ${batchlar(h.partiler)} ${numaraListesi(h.ibcler.map((i) => i.no))}`;
      if (h.tip === 'sayim') return [kaynaklar.get(h.kaynak) ? kaynakAdi(kaynaklar.get(h.kaynak)) : '', h.gram !== h.onceki ? kg(h.onceki) + ' → ' + kg(h.gram) : '',
        h.partiler ? batchlar(h.oncekiPartiler || []) + ' → ' + batchlar(h.partiler) : '', h.aciklama].filter(Boolean).join(' · ');
      if (h.tip === 'tuketim' && h.partiAc) return [[kaynaklar.get(h.kaynak)?.yer, S.batchGoster(h.parti)].filter(Boolean).join(' → '), h.reaktor, h.urun, h.hedef === 'IBC' ? c('Doğrudan IBC’ye') : c('İsotanka'), h.not].filter(Boolean).join(' · ');
      if (h.tip === 'tuketim' || h.tip === 'aktar') return [kaynaklar.get(h.kaynak)?.yer, h.parti || h.yer].filter(Boolean).join(' → ');
      return html`${siparisAdi(h.siparis)} ${numaraListesi(h.numaralar || [])}`;
    }
    return hareketler.length ? html`<ol class="us-akis">${[...hareketler].reverse().map((h) => html`<li key=${h.id} class=${s?.geriAlinan?.has(h.id) ? 'us-geri-alindi' : ''}>
      <div><b>${c(turAdi(h))}</b><small>${tarihYaz(h.tarih)} · ${h._olusturan || h._degistiren}</small></div>
      <div class="us-akis-detay">${ayrinti(h)}${s?.geriAlinan?.has(h.id) && html`<small class="us-geri-alindi-not">${c('Geri alındı')} · ${s.geriAlinan.get(h.id)._olusturan || ''} · ${tarihYaz(s.geriAlinan.get(h.id).tarih)}${s.geriAlinan.get(h.id).neden ? ' · ' + s.geriAlinan.get(h.id).neden : ''}</small>`}
        ${s && geriAlabilir(s, h) && html`<button type="button" class="d kucuk-d us-geri-al" onClick=${() => formAc(GeriAl, { h })}><${Ikon} ad="geri" />${c('Geri al')}</button>`}</div>${h.tip === 'sayim' ? (h.gram !== h.onceki ? html`<strong>${(h.gram > h.onceki ? '+' : '−') + kg(Math.abs(h.gram - h.onceki))}</strong>` : null) : h.gram ? html`<strong>${kg(h.gram)}</strong>` : null}</li>`)}</ol>`
      : html`<${BosDurum} ikon="liste" baslik=${c('Stok hareketi yok')} />`;
  }
  /* İş emirleri merkezinden (Personel › Yönetim, İş 076) gelinirse form adresle açılır; adres temizlenir ki yenileyince tekrar açılmasın. */
  function emirIstegi(izinli) {
    const q = new URLSearchParams(location.search);
    const tur = q.get('emirVer');
    if (!tur) return null;
    const donus = q.get('donus') === 'personel';
    q.delete('emirVer'); q.delete('donus');
    history.replaceState(null, '', location.pathname + '?' + q.toString().replace(/=(?=&|$)/g, '') + location.hash);
    return izinli.includes(tur) ? { tur, donus } : null;
  }
  const panelaDon = () => { location.href = NT.c.adres('personel', { kullanici: b.kullanici }) + '&gorunum=yonetim#/emirler'; };
  /* Emir yazma: sunumda yerel, bulutta uretim_dolum_emri_kaydet yetkiyi denetler. */
  async function emirYaz(anahtar, emir) {
    const d = b.depo;
    if (b.mod === 'demo') { await d.kaydet([{ c: 'dolumEmri', k: anahtar, v: emir }]); return; }
    await d.tara();
    if (!d.cevrimici) throw new Error('İşlem için sunucu bağlantısı gerekir.');
    await d.rpc('uretim_dolum_emri_kaydet', { anahtar, cihaz: b.cihaz, kaydeden: b.kullanici, emir });
    await d.tara();
  }
  /* Yeni dolum emri. İki tür (İş 076): ambalaj dolumu (isotanktan IBC/varil, IBC'den varil) ve açık IBC tamamlama
     (960 kg altındaki serbest IBC'yi aynı üründen isotank veya başka açık IBC ile doldurma). */
  function EmirFormu({ kapat, tur: ilkTur = 'dolum', hedef: ilkHedef = '', donus = false }) {
    const s = veri();
    const tanklar = aktif(s).filter((k) => k.cins === 'urun' && k.tur === 'isotank');
    const ibcKaynaklari = [...s.ibcler.values()].filter((i) => i.ambalaj === 'IBC' && i.durum === 'serbest' && i.gram > 0);
    const bekleyenHedefler = new Set(NT.stokAkisi.elleEmirler(b.depo).filter((e) => e.islem === 'tamamla').map((e) => e.hedef));
    const tumAciklar = [...s.ibcler.values()].filter(S.acikIbc);
    const hedefler = tumAciklar.filter((i) => !bekleyenHedefler.has(i.no));
    const [tur, setTur] = useState(ilkTur === 'tamamla' && !tumAciklar.length ? 'dolum' : ilkTur);
    const [kaynak, setKaynak] = useState(tanklar[0]?.id || (ibcKaynaklari[0] ? 'IBC:' + ibcKaynaklari[0].no : ''));
    const [hedefNo, setHedefNo] = useState(ilkHedef || hedefler[0]?.no || '');
    const hedef = s.ibcler.get(hedefNo);
    const ayniUrun = (x) => hedef && S.urunKod(x.urun) === S.urunKod(hedef.urun);
    const tamamlamaKaynaklari = [...tanklar.filter(ayniUrun).map((x) => [x.id, `${x.yer} · ${kg(x.gram)} · ${batchlar(x.partiler.keys())}`, true]),
      ...tumAciklar.filter((i) => i.no !== hedefNo && ayniUrun(i)).map((i) => ['IBC:' + i.no, `${c('Açık IBC')} · ${i.no} · ${kg(i.gram)} · ${batchlar(i.partiler)}`, true])];
    const [tKaynak, setTKaynak] = useState('');
    const tamamlamaKaynagi = tamamlamaKaynaklari.some(([id]) => id === tKaynak) ? tKaynak : (tamamlamaKaynaklari[0]?.[0] || '');
    const [miktar, setMiktar] = useState('');
    const oneri = hedef ? Math.max(0, S.acikIbcSiniri - hedef.gram) : 0;
    const [secilen, setSecilen] = useState('IBC');
    const [adet, setAdet] = useState('');
    const [not, setNot] = useState('');
    const [tarih, setTarih] = useState(bugun());
    const [hata, setHata] = useState('');
    const [bekle, setBekle] = useState(false);
    const anahtar = useRef(uid(16));
    const ibc = kaynak.startsWith('IBC:');
    const ambalaj = ibc ? 'Varil' : secilen;
    const kaynakTank = !ibc ? s.kaynaklar.get(kaynak) : null;
    const tankAciklari = kaynakTank && ambalaj === 'IBC' ? urunAciklari(s, kaynakTank.urun) : [];
    const tamamla = tur === 'tamamla';
    function hedefSec(no) { setHedefNo(no); setTKaynak(''); setMiktar(''); }
    function emirHazirla() {
      const no = K.yeniNo(b.depo, 'dolumEmri', 'DE', tarih);
      if (tamamla) {
        const g = S.gram(miktar.trim() || String(oneri / 1000));
        if (!hedef) throw new Error('Tamamlanacak açık IBC’yi seçin.');
        if (!tamamlamaKaynagi) throw new Error('Aynı üründen dolu bir isotank veya açık IBC seçin.');
        if (!(g > 0)) throw new Error('Aktarılacak net kg değerini girin.');
        const k = tamamlamaKaynagi.startsWith('IBC:') ? s.ibcler.get(tamamlamaKaynagi.slice(4)) : s.kaynaklar.get(tamamlamaKaynagi);
        return { tip: 'emir', islem: 'tamamla', no, kaynak: tamamlamaKaynagi, hedef: hedef.no, hedefGram: hedef.gram, ambalaj: 'IBC', adet: 1, gram: g,
          urun: hedef.urun, partiler: hedef.partiler, yer: k?.yer || k?.no || '', tarih, not: not.trim() };
      }
      const n = Number(adet);
      if (!kaynak) throw new Error('Dolum kaynağını seçin.');
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new Error('Adet 1–100 arası olmalı.');
      const kaynakBilgi = ibc ? s.ibcler.get(kaynak.slice(4)) : s.kaynaklar.get(kaynak);
      return { tip: 'emir', no, kaynak, ambalaj, adet: n, tarih, not: not.trim(),
        urun: kaynakBilgi?.urun || '', partiler: ibc ? kaynakBilgi?.partiler || [] : [...(kaynakBilgi?.partiler?.keys() || [])], yer: kaynakBilgi?.yer || kaynakBilgi?.no || '' };
    }
    async function kaydet() {
      let emir;
      try { emir = emirHazirla(); } catch (e) { return setHata(c(e.message)); }
      setBekle(true); setHata('');
      try { await emirYaz(anahtar.current, emir); kapat(); bildir(m('{0} dolum emri verildi.', emir.no)); if (donus) panelaDon(); }
      catch (e) { let mesaj = e.message; try { mesaj = JSON.parse(e.detay || 'null')?.message || mesaj; } catch { /* kesik gövde */ } setHata(c(mesaj)); }
      finally { setBekle(false); }
    }
    const turDugmesi = (id, etiket, alt, kapali) => html`<button type="button" class=${'us-tur' + (tur === id ? ' secili' : '')} aria-pressed=${tur === id}
      disabled=${kapali} onClick=${() => { setTur(id); setHata(''); }}><b>${c(etiket)}</b><small>${alt}</small></button>`;
    return html`<${Modal} baslik=${c('Yeni dolum emri')} kapat=${kapat} sinif="us-form"
      alt=${html`${hata && html`<div class="uyari-kutu kritik us-hata" role="alert">${hata}</div>`}
        <button class="d" disabled=${bekle} onClick=${kapat}>${c('Vazgeç')}</button>
        <button class="d ana-d" disabled=${bekle} onClick=${kaydet}>${c(bekle ? 'Kaydediliyor…' : 'Kaydet')}</button>`}>
      <div class="modal-ic us-form-ic">
        <div class="us-turler" role="group" aria-label=${c('Emir türü')}>
          ${turDugmesi('dolum', 'Ambalaj dolumu', c('İsotanktan IBC/varil, IBC’den varil'))}
          ${turDugmesi('tamamla', 'Açık IBC tamamlama', tumAciklar.length ? m('{0} açık IBC', tumAciklar.length) : c('Açık IBC yok'), !tumAciklar.length)}
        </div>
        ${tamamla ? html`
          <${Sec} ad="Tamamlanacak IBC" deger=${hedefNo} degis=${hedefSec} liste=${[['', 'Seçin'],
            ...hedefler.map((i) => [i.no, `${i.no} · ${i.urun} · ${kg(i.gram)} · ${c(i.konum || 'Konum belirtilmedi')}`, true])]} />
          ${bekleyenHedefler.size > 0 && html`<p class="soluk kucuk">${m('Bekleyen tamamlama emri olan IBC’ler listede yok: {0}.', [...bekleyenHedefler].join(', '))}</p>`}
          <${Sec} ad="Aktarım kaynağı" deger=${tamamlamaKaynagi} degis=${setTKaynak} liste=${tamamlamaKaynaklari.length ? tamamlamaKaynaklari : [['', 'Aynı üründen kaynak yok']]} />
          <div class="us-iki"><${Metin} ad="Aktarılacak net kg" inputmode="decimal" deger=${miktar} placeholder=${hedef ? String(oneri / 1000) : ''} degis=${setMiktar} />
            <${Tarih} tarih=${tarih} degis=${setTarih} /></div>
          ${hedef && html`<p class="soluk kucuk">${m('Boş bırakılırsa {0} kg yazılır ve IBC 960 kg’a tamamlanır. Personel fiilen aktarılan miktarı girer.', kgDegeri(oneri))}</p>`}
          <${Metin} ad="Açıklama (isteğe bağlı)" deger=${not} degis=${setNot} />`
        : html`
          <${Sec} ad="Dolum kaynağı" liste=${[['', 'Seçin'], ...tanklar.map((x) => [x.id, `${kaynakAdi(x)} · ${x.urun} · ${kg(x.gram)}`, true]),
            ...ibcKaynaklari.map((i) => ['IBC:' + i.no, `IBC ${i.no} · ${i.urun} · ${kg(i.gram)} → ${c('varil')}`, true])]} deger=${kaynak} degis=${setKaynak} />
          <div class="us-iki"><${Sec} ad="Ambalaj" liste=${ibc ? [['Varil', 'Varil']] : [['IBC', 'IBC'], ['Varil', 'Varil']]} deger=${ambalaj} degis=${setSecilen} />
            <${Metin} ad="Adet" inputmode="numeric" deger=${adet} degis=${setAdet} /></div>
          ${ibc && html`<p class="soluk kucuk">${c('IBC’den yalnız varile dolum yapılır.')}</p>`}
          ${tankAciklari.length > 0 && html`<div class="uyari-kutu us-acik-hatirlatma" role="note"><${Ikon} ad="uyari" /><div>
            <b>${m('Bu üründe {0} açık IBC var.', tankAciklari.length)}</b>
            <span>${c('Yeni IBC doldurtmadan önce bunlar için tamamlama emri verebilirsiniz.')}</span>
            <div class="us-acik-liste">${tankAciklari.map((i) => html`<span class="us-acik-satir" key=${i.no}><b>${i.no}</b> · ${kg(i.gram)}
              ${!bekleyenHedefler.has(i.no) ? html`<button type="button" class="d kucuk-d" onClick=${() => { setTur('tamamla'); hedefSec(i.no); setTKaynak(kaynak); }}>${c('Tamamlama emri ver')}</button>`
                : html`<span class="rozet bilgi">${c('Emri bekliyor')}</span>`}</span>`)}</div></div></div>`}
          <div class="us-iki"><${Tarih} tarih=${tarih} degis=${setTarih} /><${Metin} ad="Açıklama (isteğe bağlı)" deger=${not} degis=${setNot} /></div>`}
        ${donus && html`<p class="soluk kucuk">${c('Kaydedince Personel › İş emirleri sayfasına dönülür.')}</p>`}
        <p class="soluk kucuk">${c(tamamla ? 'Emir Dolum iş emirlerinde ve Personel panelinde görünür; personel Tamamlamayı kaydet ile kapatır.'
          : 'Emir Dolum iş emirlerinde ve Personel panelinde görünür; personel Dolumu kaydet ile kapatır.')}</p>
      </div><//>`;
  }
  /* Dolum iş emirleri. Tamamlama emri kartı kaynak → hedef akışıyla gösterilir; ambalaj dolumu emrinde aynı üründe
     açık IBC varsa personel yeni IBC doldurmadan önce görür (İş 076). */
  function DolumEmirleri() {
    const s = veri();
    const liste = NT.stokAkisi.emirler(b.depo);
    const iptalEdebilir = K.yetkili();
    const emirVer = iptalEdebilir || (NT.c.hesap()?.rol === 'yonetici' && NT.c.modulYetki('uretim_dolum_emri') === 'tam');
    const uygulayabilir = NT.c.personelAraciAcik('dolum');
    const bekleyenHedefler = new Set(liste.filter((e) => e.islem === 'tamamla').map((e) => e.hedef));
    const sahipsizAciklar = [...s.ibcler.values()].filter((i) => S.acikIbc(i) && !bekleyenHedefler.has(i.no));
    useEffect(() => {
      const istek = emirIstegi(emirVer ? ['dolum', 'tamamla'] : []);
      if (istek) K.ac(EmirFormu, istek);
    }, []);
    async function iptal(e) {
      if (!(await NT.ui.onayla(m('{0} dolum emri iptal edilsin mi?', e.no)))) return;
      try { await emirYaz(uid(16), { tip: 'emirIptal', emir: e.id, tarih: bugun() }); bildir(m('{0} iptal edildi.', e.no)); }
      catch (err) { bildir(c(err.message), { tur: 'hata' }); }
    }
    const kaynakYazi = (e) => e.kaynak?.startsWith('IBC:') ? e.kaynak.slice(4) : (e.yer || s.kaynaklar.get(e.kaynak)?.yer || e.kaynak);
    function TamamlamaKarti({ e }) {
      const hedef = s.ibcler.get(e.hedef);
      const kaynak = e.kaynak.startsWith('IBC:') ? s.ibcler.get(e.kaynak.slice(4)) : s.kaynaklar.get(e.kaynak);
      const hazir = !!hedef && S.acikIbc(hedef) && !!kaynak?.gram;
      return html`<article class="us-kap us-emir us-emir-tamamla" key=${e.id}>
        <div class="us-emir-bas"><span class="rozet kritik">${c('Açık IBC tamamlama')}</span><strong>${e.no}</strong><small>${tarihYaz(e.tarih)}</small></div>
        <div class="us-emir-akis">
          <div><small>${c('Kaynak')}</small><b>${kaynakYazi(e)}</b><span>${kaynak ? kg(kaynak.gram) : c('Stokta yok')}</span></div>
          <div class="us-emir-ok"><${Ikon} ad="ok" /><b>${kg(e.gram)}</b></div>
          <div><small>${c('Tamamlanacak IBC')}</small><b>${e.hedef}</b><span>${hedef ? kg(hedef.gram) + ' → ' + kg(hedef.gram + e.gram) : c('Stokta yok')}</span></div>
        </div>
        <small>${e.urun}${e.partiler?.length ? ' · ' + batchlar(e.partiler) : ''}</small>
        ${e.not && html`<small>${e.not}</small>`}
        ${!hazir && html`<div class="uyari-kutu kritik">${c('Hedef IBC artık açık değil veya kaynakta ürün kalmadı. Emri iptal ettirin.')}</div>`}
        ${(uygulayabilir || iptalEdebilir) && html`<div class="us-islemler">
          ${uygulayabilir && hazir && dugme('Tamamlamayı kaydet', 'arti', () => formAc(IbcTamamla, { emir: e }), true)}
          ${iptalEdebilir && dugme('İptal et', 'kapat', () => iptal(e))}</div>`}
      </article>`;
    }
    function DolumKarti({ e }) {
      const tank = !e.kaynak?.startsWith('IBC:') ? s.kaynaklar.get(e.kaynak) : null;
      const aciklar = tank && e.ambalaj === 'IBC' ? urunAciklari(s, tank.urun) : [];
      return html`<article class="us-kap us-emir" key=${e.id || e.satis}>
        <div class="us-emir-bas"><span class="rozet bilgi">${c(e.elle ? 'Ambalaj dolumu' : 'Satış siparişi')}</span><strong>${e.no}</strong>${e.tarih && html`<small>${tarihYaz(e.tarih)}</small>`}</div>
        <div class="us-emir-akis">
          <div><small>${c('Dolum kaynağı')}</small><b>${kaynakYazi(e)}</b><span>${tank ? kg(tank.gram) : ''}</span></div>
          <div class="us-emir-ok"><${Ikon} ad="ok" /></div>
          <div><small>${c('Doldurulacak')}</small><b>${e.eksik} × ${c(e.ambalaj)}</b><span>${e.urun}</span></div>
        </div>
        ${e.not && html`<small>${e.not}</small>`}
        ${uygulayabilir && html`<${AcikIbcHatirlatma} aciklar=${aciklar} kaynak=${tank?.id || ''} />`}
        ${!uygulayabilir && aciklar.length > 0 && html`<small class="soluk">${m('Bu üründe {0} açık IBC var.', aciklar.length)}</small>`}
        ${(uygulayabilir || (e.elle && iptalEdebilir)) && html`<div class="us-islemler">
          ${uygulayabilir && dugme('Dolumu kaydet', 'dolum', () => formAc(Dolum, { kaynak: e.kaynak, emir: e }), true)}
          ${e.elle && iptalEdebilir && dugme('İptal et', 'kapat', () => iptal(e))}</div>`}
      </article>`;
    }
    return html`<${K.Selam} bant baslik=${c('Dolum iş emirleri')} sag=${emirVer && dugme('Yeni dolum emri', 'arti', () => K.ac(EmirFormu, {}), true)}>
        ${c('Emri açın, işi yapın, kaydedin. Kaydedilen emir listeden düşer ve stok kendiliğinden güncellenir.')}<//>
      ${emirVer && sahipsizAciklar.length > 0 && html`<div class="uyari-kutu us-acik-hatirlatma" role="note"><${Ikon} ad="bilgi" /><div>
        <b>${m('Emir verilmemiş {0} açık IBC var.', sahipsizAciklar.length)}</b> <span>${c('960 kg altındaki serbest IBC’ler. Tamamlatmak için emir verin ya da siparişe olduğu gibi ayırın.')}</span>
        <div class="us-acik-liste">${sahipsizAciklar.map((i) => html`<span class="us-acik-satir" key=${i.no}><b>${i.no}</b> · ${i.urun} · ${kg(i.gram)}
          <button type="button" class="d kucuk-d" onClick=${() => K.ac(EmirFormu, { tur: 'tamamla', hedef: i.no })}>${c('Tamamlama emri ver')}</button></span>`)}</div></div></div>`}
      <${K.Kart}>
      ${liste.length ? html`<div class="us-kaplar">${liste.map((e) => e.islem === 'tamamla' ? html`<${TamamlamaKarti} e=${e} key=${e.id} />` : html`<${DolumKarti} e=${e} key=${e.id || e.satis} />`)}</div>`
        : html`<${BosDurum} ikon="liste" baslik=${c('Açık dolum emri yok')} />`}<//>`;
  }
  function Hareketler() {
    const s = veri();
    return html`<${K.Selam} baslik=${c('Stok hareketleri')} /><${K.Kart}><${HareketAkisi} hareketler=${s.tumHareketler.filter((h) => h.tip !== 'geri_al')} kaynaklar=${s.kaynaklar} s=${s} /><//>`;
  }

  const bulutlu = (Sayfa) => () => {
    const d = b.depo;
    if (b.mod === 'demo' || (!d.tabloEksik && (d.sonEsitleme || d.cevrimici))) return html`<${Sayfa} />`;
    return html`<${K.Selam} bant baslik=${c('Üretim Stoku')} />
      <${K.Kart}><${BosDurum} ikon="uyari"
        baslik=${c(d.tabloEksik ? 'Bulut kurulumu bekleniyor' : 'Stok bakiyeleri alınamadı')}
        aciklama=${c(d.tabloEksik ? 'Üretim Stoku etkinleştirildikten sonra açılış stokunu girebilirsiniz.' : 'Bağlantınız geldiğinde stok bakiyeleri yeniden alınır.')} /><//>`;
  };

  const sorgu = new URLSearchParams(location.search);
  const yogunSunum = !NT.c.sunumKapali && sorgu.has('demo') && sorgu.get('ornek') === 'yogun';
  K.demoTanimla(yogunSunum ? S.yogunSunum : async () => {}, {
    paylas: true, depoAdi: yogunSunum ? 'uretimstok-yogun' : undefined,
  });
  K.calistir({
    sekmeler: [{ id: 'genel', ad: 'Genel Bakış', ikon: 'ozet' }, { id: 'stok', ad: 'Stok', ikon: 'stok' }, { id: 'ibcler', ad: 'IBC ve Variller', ikon: 'kutu' }, { id: 'emirler', ad: 'Dolum iş emirleri', ikon: 'liste' }, { id: 'hareketler', ad: 'Hareketler', ikon: 'liste' }],
    sayfalar: { emirler: bulutlu(DolumEmirleri), genel: bulutlu(Genel), stok: bulutlu(Stok), ibcler: bulutlu(Ibcler), hareketler: bulutlu(Hareketler) },
    eylemler: [{ ad: 'Stok girişi', alt: 'Açılış stoku veya yeni giriş', ikon: 'arti', fn: () => girisAc() },
      { ad: 'Parti aç', alt: 'CTO isotankından yeni üretim batch’i', ikon: 'arti', fn: () => partiAcAc() },
      { ad: 'Ambalaj dolumu', alt: 'İsotanktan veya üretimden', ikon: 'dolum', fn: () => dolumAc() },
      { ad: 'Konum değiştir', alt: 'İsotank, IBC veya varili başka yere taşı', ikon: 'sevk', fn: () => konumAc() }],
    geri: { yazi: c('Üretim paneli'), adres: NT.c.adres('portal', { panel: 'uretim', kullanici: new URLSearchParams(location.search).get('kullanici') }) },
    uzakKoleksiyonlar: ['stok','bosAmbalaj','dolumEmri'],
  });
})();
