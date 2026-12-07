/* Enerji — arayüz: genel bakış, kayıtlar, rapor (yıl × ay), ayarlar. Sistemi yalnız Kamil, Farukcan Bey ve Baturhan Bey görür ve kullanır. */
(function () {
  'use strict';
  const NT = window.NT;
  const cevir = NT.dil.t;
  const { html, useState } = window.htmPreact;
  const { Ikon, Modal, Alan, BosDurum, BelgeKutusu, GecmisBolumu, bildir } = NT.ui;
  const K = NT.kabuk;
  const E = NT.enerji;
  const { bugun, uid, sayi, tarihYaz, ara } = NT.c;
  const b = NT.baglanti;
  const depo = () => b.depo;
  K.yazmaKisitla({ gizli: true });
  const yaz = K.yazabilir;

  const usd = (n, basamak = 0) => E.dolar(n, basamak);
  const kw = (n) => `${K.sayiYaz(n)} kWh`;
  /* Faturadan okunan değer: yuvarlanmaz, faturadaki hane sayısıyla yazılır (sondaki sıfırlar hariç; para en az 2 hane). */
  const tam = (n, enAz = 0) => (Number(n) || 0).toLocaleString(NT.dil.yerel(), { minimumFractionDigits: enAz, maximumFractionDigits: 10 });
  const fiyatYaz = (n, birim = '$/kWh') => (n == null ? '—' : `${K.sayiYaz(n, 3)} ${birim}`);
  const kesirli = (n) => K.sayiYaz(n, Math.abs(n - Math.round(n)) > 0.004 ? 2 : 0);
  const miktarYaz = (k) => `${kesirli(sayi(k.miktar))} ${E.BIRIM_YAZ[E.birimi(k)]}`;
  const girdiYaz = (v) => (v === '' || v == null ? '' : String(v).replace('.', ','));
  const yuzde = (o) => `${o >= 0 ? '+' : '−'}%${K.sayiYaz(Math.abs(o) * 100)}`;
  const cizgi = html`<span class="soluk">—</span>`;

  Object.assign(NT.ui.ALAN_ADLARI, { tip: 'Enerji tipi', miktar: 'Tüketim', birim: 'Birim', tutar: 'Tutar (USD)', belge: 'Belge', katsayi: 'Çevrim katsayısı (kWh/m³)', tedarikci: 'Tedarikçi' });
  NT.ui.DEGER_YAZ.tip = (v) => E.tipBul(v).ad;
  NT.ui.DEGER_YAZ.birim = (v) => E.BIRIM_YAZ[v] || v;

  const TipRozeti = ({ tip }) => { const t = E.tipBul(tip); return html`<span class=${'en-tip ' + t.id}><${Ikon} ad=${t.ikon} boyut=${14} />${cevir(t.ad)}</span>`; };

  /* İki serili sütun grafik (elektrik + doğalgaz): yan yana ya da üst üste (yigin). veri: [{ anahtar, ad, a, b, ipucu }] */
  function IkiSeri({ veri, yigin, olcekYaz = (n) => n, yukseklik = 210 }) {
    const en = Math.max(1e-9, ...veri.map((x) => (yigin ? x.a + x.b : Math.max(x.a, x.b))));
    const bos = veri.every((x) => !(x.a > 0) && !(x.b > 0));
    const h = (n) => (n > 0 ? Math.max(2, (n / en) * (yukseklik - 46)) : 0);
    return html`<div class="en-grafik">
      <div class="gr-lejant">${E.TIPLER.map((t) => html`<span><i class="gr-kare" style=${{ background: t.renk }} />${cevir(t.ad)}</span>`)}</div>
      <div class=${'en-sutunlar' + (yigin ? ' yigin' : '')} style=${{ height: yukseklik + 'px' }}>
        <div class="en-izgara">${[1, 0.5, 0].map((o) => html`<div style=${{ bottom: `calc(${o} * (100% - 46px) + 22px)` }}><span>${bos ? '' : olcekYaz(en * o)}</span></div>`)}</div>
        ${bos && html`<div class="gr-bos">${cevir("Henüz veri yok")}</div>`}
        ${veri.map((x) => html`<div class="en-sutun" key=${x.anahtar} title=${x.ipucu}>
          <span class="en-cubuklar"><i class="a" style=${{ height: h(x.a) + 'px' }} /><i class="b" style=${{ height: h(x.b) + 'px' }} /></span>
          <span class="gr-ad">${x.ad}</span>
        </div>`)}
      </div>
    </div>`;
  }

  /* ---------------- Kayıt penceresi ---------------- */
  /* ilk: yeni kayıtta önceden doldurulacak alanlar (eksik ay kartı: tür ve tarih; okunamayan fatura: belge). */
  function KayitFormu({ kayit, ilk, kapat }) {
    const d = depo();
    const a = E.ayar(d);
    const [f, setF] = useState(() => (kayit
      ? { tarih: kayit.tarih || '', tip: kayit.tip || 'elektrik', miktar: girdiYaz(kayit.miktar), birim: E.birimi(kayit), tutar: girdiYaz(kayit.tutar), notlar: kayit.notlar || '', belge: kayit.belge || [] }
      : { tarih: bugun(), tip: 'elektrik', miktar: '', birim: 'kWh', tutar: '', notlar: '', belge: [], ...ilk }));
    const fatura = kayit && kayit.fatura;
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const g = (k) => (e) => s(k)(e.target.value);
    const tipSec = (tip) => setF((p) => ({ ...p, tip, birim: tip === 'dogalgaz' ? (p.tip === 'dogalgaz' ? p.birim : 'm3') : 'kWh' }));
    const gaz = f.tip === 'dogalgaz';
    const miktarVar = String(f.miktar).trim() !== '', tutarVar = String(f.tutar).trim() !== '';
    const taslak = { id: kayit && kayit.id, tarih: f.tarih, tip: f.tip, miktar: sayi(f.miktar), birim: f.birim, tutar: sayi(f.tutar), fatura };
    const kat = sayi(a.katsayi);
    const e = E.kwh(taslak, kat), hacim = E.m3(taslak, kat);
    const uyarilar = miktarVar && tutarVar ? E.uyarilar(d, taslak) : E.uyarilar(d, { ...taslak, tutar: 0 });
    const hata = { tarih: !f.tarih && 'Tarih seçin', miktar: (!miktarVar && 'Tüketimi yazın (yoksa 0)') || (sayi(f.miktar) < 0 && 'Eksi olamaz'), tutar: (!tutarVar && 'Tutarı yazın (yoksa 0)') || (sayi(f.tutar) < 0 && 'Eksi olamaz') };
    async function kaydet() {
      setDenendi(true);
      if (hata.tarih || hata.miktar || hata.tutar) return;
      const no = (kayit && kayit.no) || K.yeniNo(d, 'kayit', 'EN', f.tarih);
      await d.kaydet([{ c: 'kayit', k: kayit ? kayit.id : uid(), v: { no, tarih: f.tarih, tip: f.tip, miktar: sayi(f.miktar), birim: gaz ? f.birim : 'kWh', tutar: sayi(f.tutar), notlar: f.notlar.trim(), belge: f.belge } }]);
      bildir(kayit ? NT.dil.m("{0} güncellendi.", no) : NT.dil.m('{0} kaydedildi: {1} {2}.', no, E.ayAdi(f.tarih.slice(0, 7)), cevir(E.tipBul(f.tip).ad).toLocaleLowerCase(NT.dil.yerel())));
      kapat();
    }
    return html`<${Modal} baslik=${kayit ? `${kayit.no || 'Kayıt'} · ${cevir(E.tipBul(kayit.tip).ad)}` : cevir("Enerji kaydı ekle")} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${kayit} sil=${async () => (await K.sil('kayit', kayit, `${kayit.no || 'Kayıt'}`)) && kapat()} kapat=${kapat} kaydet=${kaydet} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(ev) => { ev.preventDefault(); kaydet(); }}>
        <div class="s12 en-tipler">${E.TIPLER.map((t) => html`<button type="button" class=${'en-tip-sec ' + t.id + (f.tip === t.id ? ' secili' : '')} onClick=${() => tipSec(t.id)}>
          <${Ikon} ad=${t.ikon} boyut=${22} /><span><b>${cevir(t.ad)}</b><small>${t.id === 'dogalgaz' ? cevir("Nm³ ya da kWh ile girilir") : cevir("kWh ile girilir")}</small></span></button>`)}</div>
        <${Alan} etiket=${cevir("Fatura / sayaç okuma tarihi")} sinif="s4" ipucu=${cevir("Ayı dönem sayılır")} hata=${denendi && hata.tarih}><input class="girdi" type="date" value=${f.tarih} onInput=${g('tarih')} /><//>
        <${Alan} etiket=${cevir("Tüketim")} sinif="s4" hata=${denendi && hata.miktar}>
          <div class="en-miktar"><input class="girdi sayi" inputmode="decimal" value=${f.miktar} onInput=${g('miktar')} autofocus=${!kayit} placeholder="0" />
            ${gaz ? html`<div class="segment">${['m3', 'kWh'].map((x) => html`<button type="button" class=${f.birim === x ? 'secili' : ''} onClick=${() => s('birim')(x)}>${E.BIRIM_YAZ[x]}</button>`)}</div>` : html`<span class="en-birim">kWh</span>`}</div><//>
        <${Alan} etiket=${cevir("Tutar (USD)")} sinif="s4" hata=${denendi && hata.tutar}><input class="girdi sayi" inputmode="decimal" value=${f.tutar} onInput=${g('tutar')} placeholder="0,00" /><//>
        <div class="s12 en-serit">
          ${gaz && html`<div><small>${f.birim === 'm3' ? cevir("kWh eşdeğeri") : cevir("m³ karşılığı")}</small><b>${miktarVar ? (f.birim === 'm3' ? kw(e) : `${kesirli(hacim)} m³`) : '—'}</b><span>1 Nm³ = ${K.sayiYaz(kat, 2)} kWh</span></div>`}
          <div><small>${cevir("Birim fiyat")}</small><b>${miktarVar && tutarVar && e > 0 ? fiyatYaz(sayi(f.tutar) / e) : '—'}</b><span>${gaz && miktarVar && tutarVar && hacim > 0 ? fiyatYaz(sayi(f.tutar) / hacim, '$/m³') : cevir("tutar ÷ tüketim")}</span></div>
          <div><small>${cevir("Dönem")}</small><b>${f.tarih ? E.ayAdi(f.tarih.slice(0, 7)) : '—'}</b><span>${a.tedarikci || ''}</span></div>
        </div>
        ${fatura && html`<div class="s12 en-fatura-bilgi"><${Ikon} ad="belge" boyut=${15} /><span><b>${cevir('Faturadan okundu')}</b> · ${[fatura.nm3 != null && `${kesirli(sayi(fatura.nm3))} Nm³`, fatura.sm3 != null && `${kesirli(sayi(fatura.sm3))} Sm³`, `${tam(fatura.kwh)} kWh`, sayi(fatura.tl) > 0 && `₺${tam(fatura.tl, 2)}`, fatura.birimUsd && `${tam(fatura.birimUsd)} $/kWh`, fatura.tlSm3 && `₺${tam(fatura.tlSm3)} / Sm³`, sayi(fatura.kur) > 0 && `${cevir('kur')} ${tam(fatura.kur)}`, fatura.sonOdeme && `${cevir('Son ödeme')} ${tarihYaz(fatura.sonOdeme)}`].filter(Boolean).join(' · ')}</span></div>`}
        ${uyarilar.map((u) => html`<div class="s12 uyari-kutu kritik"><${Ikon} ad="uyari" /><span>${u}</span></div>`)}
        <div class="s12"><${BelgeKutusu} baslik=${cevir("Sayaç okuma belgesi / fatura")} ekler=${f.belge} degis=${s('belge')} ipucu=${cevir("PDF veya fotoğraf; rakamın kaynağı kaydın yanında dursun")} /></div>
        <${Alan} etiket=${cevir("Not")}><input class="girdi" value=${f.notlar} onInput=${g('notlar')} placeholder=${cevir("Örn: Yüksek tüketim, sayaç değişti")} /><//>
        ${kayit && html`<${GecmisBolumu} kayit=${kayit} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const kayitAc = (kayit) => K.ac(KayitFormu, { kayit });
  const yeniKayit = () => K.ac(KayitFormu, {});
  const EkleDugmesi = () => yaz() && html`<button class="d ana-d tz-buyuk" onClick=${yeniKayit}><${Ikon} ad="arti" />${cevir("Kayıt ekle")}</button>`;

  /* ---------------- Genel bakış ---------------- */
  function GenelBakis() {
    const d = depo();
    const s = E.son12(d);
    const saat = new Date().getHours();
    const adK = (b.kullanici || '').split(' ')[0];
    const selam = `${cevir(saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar')}${adK ? ', ' + adK : ''}.`;
    if (!s) return html`<${K.Selam} bant baslik=${selam} sag=${html`<${EkleDugmesi} />`}>${cevir("Henüz enerji kaydı yok.")}<//>
      <${K.Kart}><${BosDurum} ikon="simsek" baslik=${cevir("Kayıt yok")} aciklama=${cevir("Elektrik ve doğalgaz faturalarını girdikçe tüketim, maliyet ve birim fiyat burada görünür.")} /><//>`;
    const l = E.aylar(d);
    const a = E.ayar(d);
    const eksik = E.eksikAy(d, l);
    const t = s.toplam, o = s.onceki;
    const son24 = E.pencere(l, s.bitis, 24);
    const sonKayitlar = E.satirlar(d, a).slice(-6).reverse();
    const yillar = E.yillar(d);
    return html`
      <${K.Selam} bant baslik=${selam} sag=${html`<${EkleDugmesi} />`}>
        ${E.ayAdi(s.baslangic)} – ${E.ayAdi(s.bitis)} ${cevir("arasında")} <b class="v">${usd(t.usd)}</b> ${cevir("enerji gideri.")}
        ${eksik > 0 ? html` <b>${eksik} ${cevir("ayın")}</b> ${cevir("kaydı girilmedi.")}` : cevir(" Kayıtlar güncel.")}
      <//>
      <div class="kpi-sira">
        <${K.Kpi} vurgu ikon="fatura" ad="Toplam maliyet · son 12 ay" deger=${usd(t.usd)} alt=${s.degisim == null ? cevir("Önceki 12 ayda kayıt yok") : NT.dil.m("Önceki 12 aya göre {0} ({1})", yuzde(s.degisim), usd(o.usd))} />
        <${K.Kpi} ikon="rapor" ad="Toplam enerji" deger=${K.sayiYaz(t.kwh)} birim="kWh" alt=${cevir("Elektrik + doğalgaz eşdeğeri")} />
        <${K.Kpi} ikon="simsek" ad="Elektrik" deger=${s.elFiyat == null ? '—' : K.sayiYaz(s.elFiyat, 3)} birim="$/kWh" alt=${`${kw(t.elektrik.kwh)} · ${usd(t.elektrik.usd)}`} />
        <${K.Kpi} ikon="alev" ad="Doğalgaz" deger=${s.gazFiyat == null ? '—' : K.sayiYaz(s.gazFiyat, 3)} birim="$/kWh" alt=${`${K.sayiYaz(t.dogalgaz.m3)} Nm³${!t.dogalgaz.sm3Eksik && t.dogalgaz.sm3 > 0 ? ` · ${K.sayiYaz(t.dogalgaz.sm3)} Sm³` : ''} · ${fiyatYaz(s.gazFiyatM3, '$/Nm³')}`} />
      </div>
      <div class="tz-izgara">
        <div class="tz-sutun">
          <${K.Kart} baslik=${cevir("Birim fiyat ($/kWh) · son 24 ay")} sag=${html`<a href="#/rapor" style="color:var(--ana)">${cevir("Rapor →")}</a>`}>
            <${IkiSeri} olcekYaz=${(n) => K.sayiYaz(n, 2)} veri=${son24.map((x, i) => { const ef = x.elektrik.kwh > 0 ? x.elektrik.usd / x.elektrik.kwh : 0, gf = x.dogalgaz.kwh > 0 ? x.dogalgaz.usd / x.dogalgaz.kwh : 0;
              return { anahtar: x.ay, ad: i % 3 === 0 ? E.ayKisa(x.ay) : '', a: ef, b: gf, ipucu: `${E.ayAdi(x.ay)}: ${cevir('elektrik', 'electricity')} ${ef ? fiyatYaz(ef) : cevir('yok', 'none')} · ${cevir('doğalgaz', 'natural gas')} ${gf ? fiyatYaz(gf) : cevir('yok', 'none')}` }; })} />
            <p class="soluk kucuk" style="margin:10px 0 0">${cevir("Tüketim olmayan ayda sütun çizilmez. Doğalgazın $/kWh değeri satın alınan yakıt enerjisinin fiyatıdır; kazan verimi dahil değildir.")}</p>
          <//>
          <${K.Kart} baslik=${cevir("Aylık maliyet (USD) · son 12 ay")}>
            <${IkiSeri} yigin olcekYaz=${(n) => K.sayiYaz(n)} veri=${s.aylar.map((x) => ({ anahtar: x.ay, ad: cevir(E.AY_KISA[+x.ay.slice(5, 7) - 1]), a: x.elektrik.usd, b: x.dogalgaz.usd,
              ipucu: `${E.ayAdi(x.ay)}: ${x.n ? `${cevir('elektrik', 'electricity')} ${usd(x.elektrik.usd)} · ${cevir('doğalgaz', 'natural gas')} ${usd(x.dogalgaz.usd)} · ${cevir('toplam', 'total')} ${usd(x.usd)}` : cevir('kayıt yok', 'no record')}` }))} />
          <//>
        </div>
        <div class="tz-sutun">
          <${K.Kart} baslik=${cevir("Durum")}>
            <div class="en-durum">
              <div><span class=${'rozet ' + (eksik ? 'kritik' : 'iyi')}><${Ikon} ad=${eksik ? 'saat' : 'daire_tik'} />${eksik ? NT.dil.m("{0} ay girilmedi", eksik) : cevir("Güncel")}</span><span>${cevir("Son kayıt")} ${E.ayAdi(s.bitis)}</span></div>
              <div><span class="rozet"><${Ikon} ad="liste" />${t.n} ${cevir("kayıt")}</span><span>${cevir("son 12 ayda; önceki 12 ayda")} ${o.n}${o.n < t.n * 0.75 ? cevir(". Eksik dönemde yüzde değişim yanıltıcı olabilir") : ''}</span></div>
              <div><span class="rozet"><${Ikon} ad="ayar" />1 Nm³ = ${K.sayiYaz(sayi(a.katsayi), 2)} kWh</span><a href="#/ayarlar" style="color:var(--ana)">${cevir("Değiştir →")}</a></div>
            </div>
          <//>
          <${K.Kart} baslik=${cevir("Son kayıtlar")} sag=${html`<a href="#/kayitlar" style="color:var(--ana)">${cevir("Tümü →")}</a>`}>
            <ul class="tz-akis">${sonKayitlar.map((x) => html`<li onClick=${() => kayitAc(x.k)}>
              <span class=${'ik en-ik ' + x.k.tip}><${Ikon} ad=${E.tipBul(x.k.tip).ikon} /></span>
              <span class="ne"><b>${E.ayAdi(x.ay)} · ${cevir(E.tipBul(x.k.tip).ad)}</b><small>${miktarYaz(x.k)}${x.fiyat != null ? ' · ' + fiyatYaz(x.fiyat) : ''}</small></span>
              <span class="miktar">${usd(x.usd, 2)}</span></li>`)}</ul>
          <//>
          <${K.Kart} baslik=${cevir("Yıllık karşılaştırma")}>
            <div class="tablo-kap"><table class="tablo"><thead><tr><th>${cevir("Yıl")}</th><th class="sag">${cevir("Elek. $/kWh")}</th><th class="sag">${cevir("Gaz $/m³")}</th><th class="sag">${cevir("Toplam")}</th></tr></thead><tbody>
              ${yillar.map((y) => html`<tr><td><b>${y.yil}</b></td><td class="sag sayi">${y.elFiyat == null ? cizgi : K.sayiYaz(y.elFiyat, 3)}</td>
                <td class="sag sayi">${y.gazFiyatM3 == null ? cizgi : K.sayiYaz(y.gazFiyatM3, 3)}</td><td class="sag sayi"><b>${usd(y.usd)}</b></td></tr>`)}
            </tbody></table></div>
          <//>
        </div>
      </div>`;
  }

  /* ---------------- Fatura bırakma: PDF → okuma → onay ---------------- */
  const ayniAyKaydi = (d, tip, ay) => d.kayitlar('kayit').find((k) => k.tip === tip && (k.tarih || '').slice(0, 7) === ay);
  async function faturaIsle(dosya) {
    const F = NT.enerjiFatura;
    let okunan = null;
    try {
      if (/pdf$/i.test(dosya.type || '') || /\.pdf$/i.test(dosya.name || '')) okunan = F.desbasOku(await F.ogeleriOku(dosya));
    } catch (e) { bildir(`${cevir('PDF açılamadı')}: ${e.message}`, { tur: 'hata' }); }
    if (okunan && okunan.tur === 'su') { bildir(cevir('Bu bir kullanma suyu faturası; Kullanma Suyu sistemine bırakın.', 'This is a utility water bill; drop it into the Utility Water system.', 'Это счёт за техническую воду; загрузите его в систему «Техническая вода».'), { tur: 'hata' }); return; }
    if (okunan) { K.ac(FaturaOnay, { okunan, dosya }); return; }
    let belge;
    try { belge = [await depo().ekYaz(dosya)]; } catch (e) { bildir(`${cevir('Dosya yüklenemedi', 'File upload failed')}: ${e.message}`, { tur: 'hata' }); return; }
    bildir(cevir('Fatura okunamadı; bilgileri elle girin. Belge kayda eklendi.'), { tur: 'hata' });
    K.ac(KayitFormu, { ilk: { belge } });
  }

  function FaturaOnay({ okunan: o, dosya, kapat }) {
    const d = depo();
    const alan = NT.enerjiFatura.kayitAlanlari(o);
    const ay = alan.tarih.slice(0, 7);
    const eski = ayniAyKaydi(d, alan.tip, ay);
    const t = E.tipBul(alan.tip), gaz = alan.tip === 'dogalgaz';
    const [kaydediyor, setKaydediyor] = useState(false);
    async function kaydet() {
      setKaydediyor(true);
      try {
        const belge = [...((eski && eski.belge) || []).filter((b) => b.ad !== dosya.name), await d.ekYaz(dosya)];
        const no = (eski && eski.no) || K.yeniNo(d, 'kayit', 'EN', alan.tarih);
        await d.kaydet([{ c: 'kayit', k: eski ? eski.id : uid(), v: { ...alan, no, notlar: alan.notlar || (eski && eski.notlar) || '', belge } }]);
        bildir(eski ? NT.dil.m('{0} faturayla güncellendi.', no) : NT.dil.m('{0} kaydedildi: {1} {2}.', no, E.ayAdi(ay), cevir(t.ad).toLocaleLowerCase(NT.dil.yerel())));
        kapat();
      } catch (e) {
        bildir(`${cevir('Kaydedilemedi')}: ${e.message}`, { tur: 'hata' });
        setKaydediyor(false);
      }
    }
    const kutu = (ad, deger, alt) => html`<div><small>${ad}</small><b>${deger}</b><span>${alt}</span></div>`;
    return html`<${Modal} baslik=${`${E.ayAdi(ay)} · ${cevir(t.ad)}`} kapat=${kapat}
      alt=${html`<button class="d" onClick=${kapat}>${cevir('Vazgeç')}</button><button class="d ana-d" disabled=${kaydediyor} onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${cevir('Faturayı kaydet')}</button>`}>
      <div class="modal-ic en-onay">
        <div class="en-onay-bas"><span class=${'ik en-ik ' + t.id}><${Ikon} ad=${t.ikon} boyut=${22} /></span>
          <span><b>${gaz ? cevir('DESBAŞ doğalgaz faturası okundu') : cevir('DESBAŞ elektrik faturası okundu')}</b><small>${dosya.name} · ${cevir('Tesisat')} ${o.tesisat || '—'}</small></span></div>
        ${eski && html`<div class="uyari-kutu"><${Ikon} ad="bilgi" /><span>${NT.dil.m('{0} için {1} kaydı var; bu faturayla güncellenecek.', E.ayAdi(ay), eski.no || cevir('numarasız'))}</span></div>`}
        <div class="en-serit">
          ${kutu(cevir('Ödenecek'), `$${tam(o.usd, 2)}`, gaz ? `₺${tam(o.tl, 2)}` : `≈ ₺${K.sayiYaz(o.usd * o.kur, 2)}`)}
          ${kutu(cevir('Dolar kuru'), tam(o.kur), cevir('faturadaki kur'))}
          ${gaz ? html`${kutu(cevir('Sayaç (Nm³)'), `${kesirli(o.nm3)} Nm³`, cevir('ham sayaç farkı'))}${kutu(cevir('Faturalanan (Sm³)'), `${kesirli(o.sm3)} Sm³`, cevir('düzeltilmiş tüketim'))}` : kutu(cevir('Reaktif'), `${tam(o.reaktifKvarh)} kVARh`, `$${tam(o.reaktifUsd, 2)}`)}
          ${kutu(cevir('Enerji'), `${tam(o.kwh)} kWh`, gaz ? (o.tlSm3 ? `₺${tam(o.tlSm3)} / Sm³` : '') : `${tam(o.birimUsd)} $/kWh`)}
          ${kutu(cevir('Okuma'), `${tarihYaz(o.ilkOkuma)} – ${tarihYaz(o.sonOkuma)}`, `${cevir('Son ödeme')} ${tarihYaz(o.sonOdeme)}`)}
        </div>
        ${gaz && !o.nm3 && html`<p class="soluk kucuk">${cevir('Bu ay doğalgaz tüketimi yok; kayıt 0 olarak girilir.')}</p>`}
        ${!gaz && o.yekdem ? html`<p class="soluk kucuk">${NT.dil.m('YEKDEM fiyat farkı {0} toplama dahildir.', usd(o.yekdem, 2))}</p>` : ''}
        ${alan.notlar && html`<p class="soluk kucuk">${alan.notlar}</p>`}
        <p class="soluk kucuk">${cevir('PDF kayda belge olarak eklenir. Rakamlar faturadan okunur; kaydettikten sonra kayda tıklayıp düzeltebilirsiniz.')}</p>
      </div>
    <//>`;
  }

  /* PDF bırakma alanı. buyuk: sayfa başındaki geniş alan; değilse eksik ay kartının içindeki küçük alan. */
  function FaturaBirak({ buyuk, ipucu }) {
    const [surukle, setSurukle] = useState(false);
    const [mesgul, setMesgul] = useState(false);
    if (!yaz()) return null;
    const al = async (dosyalar) => {
      if (!dosyalar[0] || mesgul) return;
      setMesgul(true);
      try { await faturaIsle(dosyalar[0]); } finally { setMesgul(false); }
    };
    return html`<label class=${'en-birak' + (buyuk ? ' buyuk' : '') + (surukle ? ' surukle' : '') + (mesgul ? ' mesgul' : '')}
      onDragOver=${(e) => { e.preventDefault(); setSurukle(true); }} onDragLeave=${() => setSurukle(false)}
      onDrop=${(e) => { e.preventDefault(); setSurukle(false); al([...e.dataTransfer.files]); }}>
      <input type="file" accept="application/pdf,.pdf" class="gizli" onChange=${(e) => { const f = [...e.currentTarget.files]; e.currentTarget.value = ''; al(f); }} />
      <${Ikon} ad="yukle" boyut=${buyuk ? 26 : 15} />
      ${buyuk
        ? html`<span class="ne"><b>${mesgul ? cevir('Fatura okunuyor…') : cevir('DESBAŞ faturasını buraya bırakın')}</b><small>${cevir('PDF okunur, kayıt kendiliğinden dolar; siz yalnız onaylarsınız.')}</small></span><span class="d ana-d">${cevir('Dosya seç')}</span>`
        : html`<span>${mesgul ? cevir('Okunuyor…') : ipucu || cevir('PDF bırakın')}</span>`}
    </label>`;
  }

  /* ---------------- Kayıtlar: aylık fatura akışı ---------------- */
  function FisKarti({ x, enBuyuk, ortalama }) {
    const t = E.tipBul(x.k.tip);
    const f = x.k.fatura;
    const tuketimVar = sayi(x.k.miktar) > 0 || x.kwh > 0;
    /* Kartın sağındaki ölçüler: [ad, değer, tüketimsiz ayda da gösterilsin mi] */
    const metrikler = [
      ...(x.k.tip === 'dogalgaz' ? [[cevir('Sayaç'), miktarYaz(x.k)], ...(x.sm3 != null ? [[cevir('Faturalanan'), `${kesirli(x.sm3)} Sm³`]] : []), [cevir('Enerji'), f && f.kwh != null ? `${tam(f.kwh)} kWh` : kw(x.kwh)]] : [[cevir('Tüketim'), miktarYaz(x.k)]]),
      ...(f && f.birimUsd ? [[cevir('Birim fiyat'), `${tam(f.birimUsd)} $/kWh`]] : f && f.tlSm3 ? [['₺/Sm³', tam(f.tlSm3), true]] : x.fiyat != null ? [[cevir('Birim fiyat'), fiyatYaz(x.fiyat)]] : []),
      ...(f && f.tl > 0 ? [['TL', `₺${tam(f.tl, 2)}`, true]] : []),
      ...(f && f.kur > 0 ? [[cevir('Kur'), tam(f.kur), true]] : []),
    ];
    return html`<button type="button" class=${'en-fis dolu ' + t.id} onClick=${() => kayitAc(x.k)} title=${ortalama ? NT.dil.m('Bu yılın {0} ortalaması {1}', cevir(t.ad).toLocaleLowerCase(NT.dil.yerel()), usd(ortalama, 2)) : ''}>
      <span class="en-fis-ust"><span class=${'en-tip ' + t.id}><${Ikon} ad=${t.ikon} boyut=${14} />${cevir(t.ad)}</span>
        ${(x.k.belge || []).length > 0 && html`<span class="en-pdf"><${Ikon} ad="belge" boyut=${13} />${f ? cevir('Faturadan') : cevir('Belge')}</span>`}</span>
      <span class="en-fis-govde"><b class="en-fis-tutar">${usd(x.usd, 2)}</b>
        <span class="en-metrikler">${(tuketimVar ? metrikler : [[cevir('Tüketim'), cevir('Tüketim yok')], ...metrikler.filter((x) => x[2])]).map(([ad, deger]) => html`<span class="en-metrik"><small>${ad}</small><b>${deger}</b></span>`)}</span></span>
      ${x.k.notlar && html`<span class="en-fis-not">${x.k.notlar}</span>`}
      <span class="en-cubuk"><i style=${{ width: `${enBuyuk > 0 && x.usd > 0 ? Math.max(3, (x.usd / enBuyuk) * 100) : 0}%` }} /></span>
    </button>`;
  }
  const ayinSonu = (ay) => `${ay}-${String(new Date(+ay.slice(0, 4), +ay.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
  function BekleyenFis({ tip, ay }) {
    const t = E.tipBul(tip);
    return html`<div class=${'en-fis bekliyor ' + t.id}>
      <span class=${'en-tip ' + t.id}><${Ikon} ad=${t.ikon} boyut=${14} />${cevir(t.ad)}</span>
      <span class="en-fis-alt">${cevir('Fatura bekleniyor')}</span>
      <span class="en-fis-eylem"><${FaturaBirak} ipucu=${cevir('PDF bırakın')} />
        ${yaz() && html`<button type="button" class="en-elle" onClick=${() => K.ac(KayitFormu, { ilk: { tip, birim: tip === 'dogalgaz' ? 'm3' : 'kWh', tarih: ayinSonu(ay) } })}>${cevir('Elle gir')}</button>`}</span>
    </div>`;
  }

  function Kayitlar() {
    const d = depo();
    const [tip, setTip] = useState('hepsi');
    const [yil, setYil] = useState('hepsi');
    const [q, setQ] = useState('');
    const tum = E.satirlar(d);
    const yillar = [...new Set(tum.map((x) => x.ay.slice(0, 4)))].sort().reverse();
    const suz = tum.filter((x) => (yil === 'hepsi' || x.ay.startsWith(yil)) && ara(`${x.k.no || ''} ${E.ayAdi(x.ay)} ${tarihYaz(x.k.tarih)} ${E.tipBul(x.k.tip).ad} ${x.k.notlar || ''}`, q));
    const liste = suz.filter((x) => tip === 'hepsi' || x.k.tip === tip);
    const tipler = tip === 'hepsi' ? E.TIPLER : E.TIPLER.filter((t) => t.id === tip);
    /* Bir türün ilk kaydından sonra o türün kaydı olmayan aylar ve son kayıttan bu yana bitmiş aylar "fatura bekleniyor" kartıdır. */
    const ilkAy = Object.fromEntries(E.TIPLER.map((t) => [t.id, (tum.find((x) => x.k.tip === t.id) || {}).ay || '9999']));
    const son = E.sonAy(d);
    const aylik = new Map();
    for (const x of liste) { if (!aylik.has(x.ay)) aylik.set(x.ay, { elektrik: [], dogalgaz: [] }); aylik.get(x.ay)[x.k.tip].push(x); }
    if (son && !q) {
      for (let i = 1; i <= E.eksikAy(d); i++) { const ay = E.ayKaydir(son, i); if ((yil === 'hepsi' || ay.startsWith(yil)) && !aylik.has(ay)) aylik.set(ay, { elektrik: [], dogalgaz: [] }); }
    }
    const aylar = [...aylik.keys()].sort().reverse();
    const gruplar = [...new Set(aylar.map((ay) => ay.slice(0, 4)))].map((y) => ({ yil: y, aylar: aylar.filter((ay) => ay.startsWith(y)) }));
    return html`<${K.Selam} baslik=${cevir("Kayıtlar")} sag=${html`${liste.length > 0 && html`<button class="d" onClick=${() => excelKayitlar(d, [...liste].reverse())}><${Ikon} ad="indir" boyut=${15} />Excel</button>`}<${EkleDugmesi} />`}>
        ${cevir("Her ay bir satır; elektrik ve doğalgaz faturası yan yana. Karta tıklayıp düzeltin, eksik ayın kartına faturayı bırakın.")}<//>
      <${FaturaBirak} buyuk />
      <${K.Cipler} secenekler=${[['hepsi', 'Tümü', suz.length], ...E.TIPLER.map((t) => [t.id, t.ad, suz.filter((x) => x.k.tip === t.id).length])]} deger=${tip} degis=${setTip}>
        <select class="girdi kisa" style="margin-left:8px;min-width:110px" value=${yil} onChange=${(e) => setYil(e.target.value)}><option value="hepsi">${cevir("Bütün yıllar")}</option>${yillar.map((y) => html`<option value=${y}>${y}</option>`)}</select>
        <input class="girdi" style="max-width:260px;margin-left:8px;border-radius:99px" placeholder=${cevir("No, dönem, not…")} value=${q} onInput=${(e) => setQ(e.target.value)} />
      <//>
      ${gruplar.length ? gruplar.map((g) => {
        const satir = liste.filter((x) => x.ay.startsWith(g.yil));
        const top = E.topla(E.aylar(d, satir));
        const olcu = Object.fromEntries(E.TIPLER.map((t) => { const s = satir.filter((x) => x.k.tip === t.id && x.usd > 0); return [t.id, { enBuyuk: Math.max(0, ...s.map((x) => x.usd)), ortalama: s.length ? s.reduce((a, x) => a + x.usd, 0) / s.length : 0 }]; }));
        return html`<section class="en-yil" key=${g.yil}>
          <header class="en-yil-bas"><h2>${g.yil}</h2><span>${usd(top.usd)} · ${kw(top.kwh)} · ${NT.dil.m('{0} fatura', satir.length)}</span></header>
          ${g.aylar.map((ay) => {
            const a = aylik.get(ay);
            const ayTop = [...a.elektrik, ...a.dogalgaz].reduce((t, x) => t + x.usd, 0);
            const kayitsiz = !a.elektrik.length && !a.dogalgaz.length;
            return html`<div class="en-ay" key=${ay}>
              <div class="en-ay-ad"><b>${cevir(E.AY_ADLARI[+ay.slice(5, 7) - 1])}</b><small>${kayitsiz ? cevir('eksik') : usd(ayTop)}</small></div>
              <div class="en-fisler">${tipler.map((t) => (a[t.id].length
                ? a[t.id].map((x) => html`<${FisKarti} key=${x.k.id} x=${x} enBuyuk=${olcu[t.id].enBuyuk} ortalama=${olcu[t.id].ortalama} />`)
                : ay >= ilkAy[t.id] ? html`<${BekleyenFis} key=${t.id} tip=${t.id} ay=${ay} />` : html`<div class="en-fis bos" key=${t.id} />`))}</div>
            </div>`;
          })}
        </section>`;
      }) : html`<${K.Kart}><${BosDurum} ikon="simsek" baslik=${cevir("Bu süzgeçte kayıt yok")} /><//>`}`;
  }

  /* ---------------- Rapor: yılın hikâyesi ---------------- */
  const ayHarfi = (i) => cevir(E.AY_KISA[i]).charAt(0);
  /* Ay ay maliyet: her ay bir sütun (alt elektrik, üst doğalgaz), üstünde tutar; arkadaki soluk çerçeve geçen yılın aynı ayı. */
  const kisaDolar = (n) => (n >= 10000 ? `$${K.sayiYaz(n / 1000)}k` : usd(n));
  function AylikMaliyet({ o, gecen }) {
    const en = Math.max(1e-9, ...o.aylar.map((x) => x.usd), ...(gecen ? gecen.aylar.map((x) => x.usd) : []));
    const SOL = 6, GEN = 344, ALT = 176, YUK = 140;
    const adim = (GEN - SOL) / 12, w = adim * 0.56;
    const h = (v) => (v > 0 ? Math.max(1.5, (v / en) * YUK) : 0);
    return html`<svg class="en-aylik" viewBox="0 0 350 206" role="img" aria-label=${cevir('Ay ay enerji maliyeti')}>
      <line class="en-aylik-taban" x1=${SOL} x2=${GEN} y1=${ALT} y2=${ALT} />
      ${o.aylar.map((x, i) => {
        const cx = SOL + adim * i + adim / 2, el = h(x.elektrik.usd), gz = h(x.usd) - el, g = gecen ? gecen.aylar[i].usd : 0;
        const ipucu = `${E.ayAdi(x.ay)}: ${x.n ? `${cevir('elektrik', 'electricity')} ${usd(x.elektrik.usd)} · ${cevir('doğalgaz', 'natural gas')} ${usd(x.dogalgaz.usd)} · ${cevir('toplam', 'total')} ${usd(x.usd)}` : cevir('kayıt yok', 'no record')}${g ? ` · ${cevir('geçen yıl')} ${usd(g)}` : ''}`;
        return html`<g class=${'en-aylik-sutun' + (x === o.enPahali && x.usd > 0 ? ' tepe' : '')}><title>${ipucu}</title>
          <rect class="alan" x=${cx - adim / 2} y="0" width=${adim} height=${ALT + 26} />
          ${g > 0 && html`<rect class="gecen" x=${(cx - w / 2 - 3).toFixed(1)} y=${(ALT - h(g)).toFixed(1)} width=${(w + 6).toFixed(1)} height=${h(g).toFixed(1)} rx="3" />`}
          ${el > 0 && html`<rect class="el" x=${(cx - w / 2).toFixed(1)} y=${(ALT - el).toFixed(1)} width=${w.toFixed(1)} height=${el.toFixed(1)} rx=${gz > 0 ? 0 : 3} />`}
          ${gz > 0 && html`<rect class="gz" x=${(cx - w / 2).toFixed(1)} y=${(ALT - el - gz).toFixed(1)} width=${w.toFixed(1)} height=${gz.toFixed(1)} rx="3" />`}
          ${x.n ? html`<text class="en-aylik-deger" x=${cx} y=${(ALT - Math.max(el + gz, g > 0 ? h(g) : 0) - 5).toFixed(1)}>${kisaDolar(x.usd)}</text>` : html`<text class="en-aylik-deger bos" x=${cx} y=${(ALT - (g > 0 ? h(g) : 0) - 5).toFixed(1)}>–</text>`}
          <text class="en-aylik-ay" x=${cx} y=${ALT + 16}>${cevir(E.AY_KISA[i])}</text>
        </g>`;
      })}
    </svg>`;
  }
  /* Yıl yarışı: her yılın Ocak'tan itibaren birikmiş harcaması; seçili yıl kalın. */
  function YilYarisi({ d, secili }) {
    const seriler = E.yaris(d);
    const en = Math.max(1e-9, ...seriler.flatMap((s) => s.noktalar));
    const X = (i) => 44 + i * (262 / 11), Y = (v) => 168 - (v / en) * 148;
    return html`<svg class="en-yaris" viewBox="0 0 330 196" role="img" aria-label=${cevir('Yıllara göre birikmiş harcama')}>
      ${[0, 0.5, 1].map((k) => html`<g><line class="en-yaris-izgara" x1="44" x2="310" y1=${Y(en * k)} y2=${Y(en * k)} /><text class="en-yaris-olcek" x="40" y=${Y(en * k) + 3}>${k ? usd(en * k) : '0'}</text></g>`)}
      ${E.AY_KISA.map((_, i) => html`<text class="en-yaris-ay" x=${X(i)} y="186">${ayHarfi(i)}</text>`)}
      ${seriler.map((s) => {
        const son = s.noktalar.length - 1, sec = s.yil === secili;
        return html`<g class=${sec ? 'secili' : ''} key=${s.yil}><title>${s.yil}: ${usd(s.noktalar[son])}</title>
          <polyline points=${s.noktalar.map((v, i) => `${X(i)},${Y(v).toFixed(1)}`).join(' ')} />
          <circle cx=${X(son)} cy=${Y(s.noktalar[son]).toFixed(1)} r=${sec ? 4 : 2.5} />
          <text class="en-yaris-ad" x=${Math.min(X(son) + 6, 272)} y=${(Y(s.noktalar[son]) - 7).toFixed(1)}>${sec ? `${s.yil} · ${usd(s.noktalar[son])}` : s.yil}</text>
        </g>`;
      })}
    </svg>`;
  }

  function Rapor() {
    const d = depo();
    const yillar = E.yillar(d);
    const [secili, setSecili] = useState('');
    if (!yillar.length) return html`<${K.Selam} baslik=${cevir("Rapor")}>${cevir("Kayıt girildikçe yılın özeti burada oluşur.")}<//><${K.Kart}><${BosDurum} ikon="rapor" baslik=${cevir("Kayıt yok")} /><//>`;
    const yil = yillar.some((y) => y.yil === secili) ? secili : yillar[yillar.length - 1].yil;
    const o = E.yilOzeti(d, yil);
    const gecen = E.yilOzeti(d, String(+yil - 1));
    const donem = o.sonAy === 11 ? cevir('bütün yıl') : `${cevir(E.AY_ADLARI[0])}–${cevir(E.AY_ADLARI[o.sonAy])}`;
    const t = o.toplam;
    const fark = o.degisim == null ? '' : Math.abs(o.degisim) < 0.005 ? cevir('; geçen yılın aynı dönemiyle aynı')
      : NT.dil.m(o.degisim < 0 ? '; geçen yılın aynı dönemine göre %{0} daha az' : '; geçen yılın aynı dönemine göre %{0} daha fazla', K.sayiYaz(Math.abs(o.degisim) * 100));
    const elPay = t.usd > 0 ? t.elektrik.usd / t.usd : 0;
    const p = o.enPahali;
    const gazPay = p.usd > 0 ? p.dogalgaz.usd / p.usd : 0;
    const elDegisim = o.elFiyat != null && o.elFiyatOnceki ? o.elFiyat / o.elFiyatOnceki - 1 : null;
    return html`<${K.Selam} baslik=${cevir("Rapor")} sag=${html`<button class="d" onClick=${() => excelAylik(d)}><${Ikon} ad="indir" boyut=${15} />Excel</button>`}>
        ${cevir("Yılın hikâyesi: ne kadar harcandı, hangi aylar ağır bastı, fiyatlar nasıl değişti. Ay ay döküm Excel çıktısındadır.")}<//>
      <div class="en-yil-cipler" role="group" aria-label=${cevir('Yıl')}>${[...yillar].reverse().map((y) => html`<button type="button" class=${'en-yil-cip' + (y.yil === yil ? ' secili' : '')} aria-pressed=${y.yil === yil} onClick=${() => setSecili(y.yil)}>${y.yil}</button>`)}</div>
      <div class="en-hikaye"><small>${yil} · ${donem}</small>
        <b>${NT.dil.m('Enerjiye {0} harcandı', usd(t.usd))}${fark}.</b>
        <span>${NT.dil.m('Elektriğin payı %{0}', K.sayiYaz(elPay * 100))} · ${kw(t.kwh)} · ${NT.dil.m('{0} fatura', t.n)}</span></div>
      <div class="en-rapor-izgara">
        <${K.Kart} baslik=${cevir("Ay ay maliyet")} sag=${html`<span class="gr-lejant">${E.TIPLER.map((x) => html`<span><i class="gr-kare" style=${{ background: x.renk }} />${cevir(x.ad)}</span>`)}${gecen && html`<span><i class="en-gecen-kare" />${cevir('geçen yıl')}</span>`}</span>`}>
          <${AylikMaliyet} o=${o} gecen=${gecen} />
          <p class="soluk kucuk en-not">${cevir("Sütunun altı elektrik, üstü doğalgaz; üstündeki rakam o ayın toplamı. Arkadaki soluk sütun geçen yılın aynı ayı.")}</p>
        <//>
        <${K.Kart} baslik=${cevir("Yıl yarışı")}>
          <${YilYarisi} d=${d} secili=${yil} />
          <p class="soluk kucuk en-not">${cevir("Yıl başından birikmiş harcama. Çizgi ne kadar alçaksa yıl o kadar tasarruflu gidiyor.")}</p>
        <//>
      </div>
      <div class="en-one-cikan">
        <div><small>${cevir('En pahalı ay')}</small><b>${E.ayAdi(p.ay)} · ${usd(p.usd)}</b><span>${p.usd > 0 ? NT.dil.m(gazPay >= 0.5 ? 'Faturanın %{0} kadarı doğalgaz' : 'Faturanın %{0} kadarı elektrik', K.sayiYaz((gazPay >= 0.5 ? gazPay : 1 - gazPay) * 100)) : ''}</span></div>
        <div><small>${cevir('Elektrik birim fiyatı')}</small><b>${fiyatYaz(o.elFiyat)}</b><span class=${elDegisim == null ? '' : elDegisim <= 0 ? 'iyi' : 'kritik'}>${elDegisim == null ? cevir('Geçen yıl aynı dönemde kayıt yok') : NT.dil.m(elDegisim <= 0 ? 'Geçen yıla göre %{0} ucuz' : 'Geçen yıla göre %{0} pahalı', K.sayiYaz(Math.abs(elDegisim) * 100))}</span></div>
        ${o.gazTl
          ? html`<div><small>${cevir('Doğalgaz fiyatı (faturadan)')}</small><b>₺${K.sayiYaz(o.gazTl.ilk, 2)} → ₺${K.sayiYaz(o.gazTl.son, 2)}</b><span>TL/Sm³ · ${E.ayKisa(o.gazTl.ilkAy)} → ${E.ayKisa(o.gazTl.sonAy)}</span></div>`
          : html`<div><small>${cevir('Doğalgaz')}</small><b>${K.sayiYaz(t.dogalgaz.m3)} Nm³ · ${usd(t.dogalgaz.usd)}</b><span>${t.dogalgaz.m3 > 0 ? `${!t.dogalgaz.sm3Eksik && t.dogalgaz.sm3 > 0 ? `${K.sayiYaz(t.dogalgaz.sm3)} Sm³ · ` : ''}${fiyatYaz(t.dogalgaz.usd / t.dogalgaz.m3, '$/Nm³')}` : cevir('Bu dönemde doğalgaz tüketimi yok')}</span></div>`}
      </div>`;
  }

  /* ---------------- Ayarlar ---------------- */
  function EnerjiAyarlari() {
    const d = depo();
    const [f, setF] = useState(() => { const a = E.ayar(d); return { tedarikci: a.tedarikci, katsayi: girdiYaz(a.katsayi) }; });
    const s = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
    const gecerli = sayi(f.katsayi) > 0;
    async function kaydet() {
      if (!gecerli) { bildir(cevir("Katsayı sıfırdan büyük olmalı."), { tur: 'hata' }); return; }
      await d.kaydet([{ c: 'ayar', k: 'genel', v: { tedarikci: f.tedarikci.trim(), katsayi: sayi(f.katsayi) } }]);
      bildir(cevir("Enerji ayarları kaydedildi."));
    }
    return html`<${K.AyarKarti} baslik=${cevir("Tedarikçi ve çevrim")} aciklama=${cevir("Bu sistemi kullanan herkes için ortaktır.")} sag=${yaz() && html`<button class="d ana-d kucuk-d" onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${cevir("Kaydet")}</button>`}>
      <div class="form-izgara">
        <${Alan} etiket=${cevir("Tedarikçi")} sinif="s6"><input class="girdi" value=${f.tedarikci} onInput=${s('tedarikci')} placeholder=${cevir("Elektrik ve doğalgazı faturalayan kurum")} /><//>
        <${Alan} etiket=${cevir("Çevrim katsayısı (kWh / m³)")} sinif="s6" ipucu=${cevir("Sayaçtaki 1 m³ (Nm³) doğalgaz kaç kWh eder. DESBAŞ sayacı basınçlı ölçtüğü için 2026 faturalarına göre değer 14,41'dir. Faturadan okunan kayıtlar kWh'yi faturadan alır; katsayı yalnız elle girilen kayıtlara uygulanır.")}
          hata=${!gecerli && 'Sıfırdan büyük bir sayı yazın'}><input class="girdi sayi" inputmode="decimal" value=${f.katsayi} onInput=${s('katsayi')} /><//>
      </div>
    <//>`;
  }
  function Ayarlar() {
    return html`<${K.AyarlarSayfasi} cop=${{ kayit: { ad: 'Enerji kaydı', ozet: (r) => `${r.tarih ? E.ayAdi(r.tarih.slice(0, 7)) : ''} · ${cevir(E.tipBul(r.tip).ad)} · ${usd(sayi(r.tutar), 2)}` } }}><${EnerjiAyarlari} /><//>`;
  }

  /* ---------------- Excel ---------------- */
  const metin = (v, hiza) => ({ v: v ?? '', tur: 'metin', hiza });
  const tarihH = (v) => (v ? { v, tur: 'tarih' } : metin(''));
  const sayiH = (v) => (v === '' || v == null ? metin('') : { v: Number(v) || 0, tur: 'sayi' });
  const yuvarla = (n, b = 4) => (n == null ? null : Math.round(n * 10 ** b) / 10 ** b);
  function excelKayitlar(d, liste) {
    K.excel(`enerji-kayitlari-${bugun()}.xlsx`, {
      sayfa: 'Enerji kayıtları',
      sutunlar: [14, 12, 14, 11, 11, 8, 11, 10, 10, 12, 11, 11, 8, 34, 18].map((genislik) => ({ genislik })),
      baslik: ['No', 'Tarih', 'Dönem', 'Enerji tipi', 'Tüketim', 'Birim', 'kWh', 'Nm³', 'Sm³ (fatura)', 'Tutar USD', '$/kWh', '$/Nm³', 'Belge', 'Not', 'Giren'],
      satirlar: [...liste].reverse().map((x) => ({ hucreler: [metin(x.k.no || ''), tarihH(x.k.tarih), metin(E.ayAdi(x.ay)), metin(E.tipBul(x.k.tip).ad), sayiH(sayi(x.k.miktar)), metin(E.BIRIM_YAZ[E.birimi(x.k)]),
        sayiH(yuvarla(x.kwh, 2)), sayiH(yuvarla(x.m3, 2)), sayiH(x.sm3 == null ? null : yuvarla(x.sm3, 2)), sayiH(x.usd), sayiH(yuvarla(x.fiyat)), sayiH(x.m3 > 0 ? yuvarla(x.usd / x.m3) : null), metin((x.k.belge || []).length ? 'Var' : 'Yok'), metin(x.k.notlar || '', 'sol'), metin(x.k._olusturan || x.k._degistiren || '')] })),
    });
  }
  function excelAylik(d) {
    const bolum = (a, c) => (c > 0 ? yuvarla(a / c) : null);
    K.excel(`enerji-aylik-${bugun()}.xlsx`, {
      sayfa: 'Enerji aylık',
      sutunlar: [14, 12, 12, 10, 12, 12, 12, 12, 10, 10, 12, 12].map((genislik) => ({ genislik })),
      baslik: ['Dönem', 'Elektrik kWh', 'Elektrik USD', 'Elektrik $/kWh', 'Doğalgaz Nm³', 'Doğalgaz Sm³ (fatura)', 'Doğalgaz kWh', 'Doğalgaz USD', 'Doğalgaz $/Nm³', 'Doğalgaz $/kWh', 'Toplam kWh', 'Toplam USD'],
      satirlar: E.aylar(d).map((x) => ({ hucreler: [metin(E.ayAdi(x.ay)), x.elektrik.n ? sayiH(yuvarla(x.elektrik.kwh, 2)) : metin(''), x.elektrik.n ? sayiH(x.elektrik.usd) : metin(''), sayiH(bolum(x.elektrik.usd, x.elektrik.kwh)),
        x.dogalgaz.n ? sayiH(yuvarla(x.dogalgaz.m3, 2)) : metin(''), x.dogalgaz.n && !x.dogalgaz.sm3Eksik ? sayiH(yuvarla(x.dogalgaz.sm3, 2)) : metin(''), x.dogalgaz.n ? sayiH(yuvarla(x.dogalgaz.kwh, 2)) : metin(''), x.dogalgaz.n ? sayiH(x.dogalgaz.usd) : metin(''), sayiH(bolum(x.dogalgaz.usd, x.dogalgaz.m3)), sayiH(bolum(x.dogalgaz.usd, x.dogalgaz.kwh)),
        sayiH(yuvarla(x.kwh, 2)), sayiH(yuvarla(x.usd, 2))] })),
    });
  }

  /* ---------------- Arama ---------------- */
  function arama(d, q) {
    return E.satirlar(d).filter((x) => ara(`${x.k.no || ''} ${E.ayAdi(x.ay)} ${E.tipBul(x.k.tip).ad} ${x.k.notlar || ''}`, q)).reverse()
      .map((x) => ({ tur: E.tipBul(x.k.tip).ad, ad: `${x.k.no || ''} · ${E.ayAdi(x.ay)}`, ek: `${miktarYaz(x.k)} · ${usd(x.usd, 2)}`, fn: () => kayitAc(x.k) }));
  }

  NT.enerjiUI = { KayitFormu, IkiSeri };
  K.calistir({
    sekmeler: [
      { id: 'genel', ad: 'Genel Bakış', ikon: 'ozet' },
      { id: 'kayitlar', ad: 'Kayıtlar', ikon: 'simsek', sayac: (d) => E.eksikAy(d) },
      { id: 'rapor', ad: 'Rapor', ikon: 'rapor' },
      { id: 'ayarlar', ad: 'Ayarlar', ikon: 'ayar' },
    ],
    sayfalar: { genel: GenelBakis, kayitlar: Kayitlar, rapor: Rapor, ayarlar: Ayarlar },
    eylemler: [{ ad: 'Kayıt ekle', alt: 'Elektrik veya doğalgaz faturası', ikon: 'arti', tus: 'K', fn: yeniKayit }],
    arama,
    uzakKoleksiyonlar: ['kayit'],
  });
})();
