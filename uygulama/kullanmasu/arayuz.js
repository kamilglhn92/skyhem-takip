/* Kullanma Suyu — arayüz: genel bakış, kayıtlar, rapor, ayarlar. Enerji modülünün iskeleti; yalnız Kamil, Farukcan Bey ve Baturhan Bey görür ve kullanır.
   Yeni ekranlarda tablo kullanılmaz (Kamil, 2026-12-02): kayıtlar kart, karşılaştırmalar liste ve grafikle. */
(function () {
  'use strict';
  const NT = window.NT;
  const cevir = NT.dil.t;
  /* Üç dilli metin (sözlükte olmayan yeni metinler yerinde çevrilir). */
  const c3 = (tr, en, ru) => cevir(tr, en, ru);
  const m3 = (tr, en, ru, ...a) => c3(tr, en, ru).replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? ''));
  const { html, useState } = window.htmPreact;
  const { Ikon, Modal, Alan, BosDurum, BelgeKutusu, GecmisBolumu, bildir } = NT.ui;
  const K = NT.kabuk;
  const S = NT.kullanmasu;
  const { bugun, uid, sayi, tarihYaz, ara } = NT.c;
  const b = NT.baglanti;
  const depo = () => b.depo;
  K.yazmaKisitla({ gizli: true });
  const yaz = K.yazabilir;

  const usd = (n, basamak = 0) => S.dolar(n, basamak);
  /* Faturadan okunan değer: yuvarlanmaz, faturadaki hane sayısıyla yazılır (para en az 2 hane). */
  const tam = (n, enAz = 0) => (Number(n) || 0).toLocaleString(NT.dil.yerel(), { minimumFractionDigits: enAz, maximumFractionDigits: 10 });
  const kesirli = (n) => K.sayiYaz(n, Math.abs(n - Math.round(n)) > 0.004 ? 2 : 0);
  const m3Yaz = (n) => `${kesirli(sayi(n))} m³`;
  const fiyatYaz = (n) => (n == null ? '—' : `${K.sayiYaz(n, 2)} $/m³`);
  const girdiYaz = (v) => (v === '' || v == null ? '' : String(v).replace('.', ','));
  const yuzde = (o) => `${o >= 0 ? '+' : '−'}%${K.sayiYaz(Math.abs(o) * 100)}`;
  const SU = c3('Kullanma suyu', 'Utility water', 'Техническая вода');
  const ATIK = c3('Atık su', 'Waste water', 'Сточные воды');
  const RENK = { su: 'var(--gr-1)', atik: 'var(--gr-7)' };

  Object.assign(NT.ui.ALAN_ADLARI, { m3: c3('Tüketim (m³)', 'Consumption (m³)', 'Потребление (м³)'), suUsd: c3('Su tutarı (USD)', 'Water amount (USD)', 'Сумма за воду (USD)'),
    atikUsd: c3('Atık su tutarı (USD)', 'Waste water amount (USD)', 'Сумма за стоки (USD)'), tutar: 'Tutar (USD)', belge: 'Belge', tedarikci: 'Tedarikçi', tesisat: c3('Tesisat no', 'Installation no', '№ установки') });

  /* İki serili sütun grafik (su + atık su ya da tek seri): yan yana ya da üst üste. veri: [{ anahtar, ad, a, b, ipucu }] */
  function Sutunlar({ veri, yigin, olcekYaz = (n) => n, yukseklik = 210, lejant }) {
    const en = Math.max(1e-9, ...veri.map((x) => (yigin ? x.a + (x.b || 0) : Math.max(x.a, x.b || 0))));
    const bos = veri.every((x) => !(x.a > 0) && !(x.b > 0));
    const h = (n) => (n > 0 ? Math.max(2, (n / en) * (yukseklik - 46)) : 0);
    return html`<div class="en-grafik">
      ${lejant && html`<div class="gr-lejant">${lejant.map(([ad, renk]) => html`<span><i class="gr-kare" style=${{ background: renk }} />${ad}</span>`)}</div>`}
      <div class=${'en-sutunlar' + (yigin ? ' yigin' : '')} style=${{ height: yukseklik + 'px' }}>
        <div class="en-izgara">${[1, 0.5, 0].map((o) => html`<div style=${{ bottom: `calc(${o} * (100% - 46px) + 22px)` }}><span>${bos ? '' : olcekYaz(en * o)}</span></div>`)}</div>
        ${bos && html`<div class="gr-bos">${cevir('Henüz veri yok')}</div>`}
        ${veri.map((x) => html`<div class="en-sutun" key=${x.anahtar} title=${x.ipucu}>
          <span class="en-cubuklar"><i class="a" style=${{ height: h(x.a) + 'px' }} />${x.b != null && html`<i class="b" style=${{ height: h(x.b) + 'px' }} />`}</span>
          <span class="gr-ad">${x.ad}</span>
        </div>`)}
      </div>
    </div>`;
  }
  const LEJANT = [[SU, RENK.su], [ATIK, RENK.atik]];

  /* ---------------- Kayıt penceresi ---------------- */
  /* ilk: yeni kayıtta önceden doldurulacak alanlar (eksik ay kartı: tarih; okunamayan fatura: belge). */
  function KayitFormu({ kayit, ilk, kapat }) {
    const d = depo();
    const a = S.ayar(d);
    const [f, setF] = useState(() => (kayit
      ? { tarih: kayit.tarih || '', m3: girdiYaz(kayit.m3), suUsd: girdiYaz(S.paylar(kayit).su), atikUsd: girdiYaz(S.paylar(kayit).atik), notlar: kayit.notlar || '', belge: kayit.belge || [] }
      : { tarih: bugun(), m3: '', suUsd: '', atikUsd: '', notlar: '', belge: [], ...ilk }));
    const fatura = kayit && kayit.fatura;
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const g = (k) => (e) => s(k)(e.target.value);
    const var_ = (k) => String(f[k]).trim() !== '';
    const tutar = Math.round((sayi(f.suUsd) + sayi(f.atikUsd)) * 100) / 100;
    const taslak = { id: kayit && kayit.id, tarih: f.tarih, m3: sayi(f.m3), tutar };
    const uyarilar = S.uyarilar(d, taslak);
    const eksi = (k) => sayi(f[k]) < 0 && 'Eksi olamaz';
    const hata = { tarih: !f.tarih && 'Tarih seçin', m3: (!var_('m3') && c3('Tüketimi yazın (yoksa 0)', 'Enter the consumption (0 if none)', 'Укажите потребление (0, если нет)')) || eksi('m3'),
      suUsd: (!var_('suUsd') && c3('Su tutarını yazın (yoksa 0)', 'Enter the water amount (0 if none)', 'Укажите сумму за воду (0, если нет)')) || eksi('suUsd'), atikUsd: eksi('atikUsd') };
    async function kaydet() {
      setDenendi(true);
      if (Object.values(hata).some(Boolean)) return;
      const no = (kayit && kayit.no) || K.yeniNo(d, 'kayit', 'KS', f.tarih);
      await d.kaydet([{ c: 'kayit', k: kayit ? kayit.id : uid(), v: { no, tarih: f.tarih, m3: sayi(f.m3), suUsd: sayi(f.suUsd), atikUsd: sayi(f.atikUsd), tutar,
        notlar: f.notlar.trim(), belge: f.belge, ...(fatura ? { fatura } : {}) } }]);
      bildir(kayit ? NT.dil.m('{0} güncellendi.', no) : m3('{0} kaydedildi: {1}.', '{0} saved: {1}.', '{0} сохранено: {1}.', no, S.ayAdi(f.tarih.slice(0, 7))));
      kapat();
    }
    return html`<${Modal} baslik=${kayit ? `${kayit.no || 'Kayıt'} · ${S.ayAdi(kayit.tarih.slice(0, 7))}` : c3('Su faturası ekle', 'Add water bill', 'Добавить счёт за воду')} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${kayit} sil=${async () => (await K.sil('kayit', kayit, `${kayit.no || 'Kayıt'}`)) && kapat()} kapat=${kapat} kaydet=${kaydet} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(ev) => { ev.preventDefault(); kaydet(); }}>
        <${Alan} etiket=${c3('Son okuma tarihi', 'Last reading date', 'Дата последнего показания')} sinif="s6" ipucu=${cevir('Ayı dönem sayılır')} hata=${denendi && hata.tarih}><input class="girdi" type="date" value=${f.tarih} onInput=${g('tarih')} /><//>
        <${Alan} etiket=${NT.ui.ALAN_ADLARI.m3} sinif="s6" hata=${denendi && hata.m3}>
          <div class="en-miktar"><input class="girdi sayi" inputmode="decimal" value=${f.m3} onInput=${g('m3')} autofocus=${!kayit} placeholder="0" /><span class="en-birim">m³</span></div><//>
        <${Alan} etiket=${NT.ui.ALAN_ADLARI.suUsd} sinif="s6" hata=${denendi && hata.suUsd}><input class="girdi sayi" inputmode="decimal" value=${f.suUsd} onInput=${g('suUsd')} placeholder="0,00" /><//>
        <${Alan} etiket=${NT.ui.ALAN_ADLARI.atikUsd} sinif="s6" hata=${denendi && hata.atikUsd}><input class="girdi sayi" inputmode="decimal" value=${f.atikUsd} onInput=${g('atikUsd')} placeholder="0,00" /><//>
        <div class="s12 en-serit">
          <div><small>${c3('Toplam', 'Total', 'Итого')}</small><b>${var_('suUsd') || var_('atikUsd') ? usd(tutar, 2) : '—'}</b><span>${c3('su + atık su', 'water + waste water', 'вода + стоки')}</span></div>
          <div><small>${cevir('Birim fiyat')}</small><b>${sayi(f.m3) > 0 && tutar > 0 ? fiyatYaz(tutar / sayi(f.m3)) : '—'}</b><span>${c3('toplam ÷ tüketim', 'total ÷ consumption', 'итого ÷ потребление')}</span></div>
          <div><small>${cevir('Dönem')}</small><b>${f.tarih ? S.ayAdi(f.tarih.slice(0, 7)) : '—'}</b><span>${a.tedarikci || ''}</span></div>
        </div>
        ${fatura && html`<div class="s12 en-fatura-bilgi"><${Ikon} ad="belge" boyut=${15} /><span><b>${cevir('Faturadan okundu')}</b> · ${[
          fatura.suBirim && `${c3('su', 'water', 'вода')} ${usd(fatura.suBirim, 2)}/m³`, fatura.atikBirim && `${c3('atık su', 'waste water', 'стоки')} ${usd(fatura.atikBirim, 2)}/m³`,
          fatura.ilkOkuma && `${tarihYaz(fatura.ilkOkuma)} – ${tarihYaz(fatura.sonOkuma)}`, fatura.sonOdeme && `${cevir('Son ödeme')} ${tarihYaz(fatura.sonOdeme)}`].filter(Boolean).join(' · ')}</span></div>`}
        ${uyarilar.map((u) => html`<div class="s12 uyari-kutu kritik"><${Ikon} ad="uyari" /><span>${u}</span></div>`)}
        <div class="s12"><${BelgeKutusu} baslik=${c3('Fatura', 'Bill', 'Счёт')} ekler=${f.belge} degis=${s('belge')} ipucu=${cevir('PDF veya fotoğraf; rakamın kaynağı kaydın yanında dursun')} /></div>
        <${Alan} etiket=${cevir('Not')}><input class="girdi" value=${f.notlar} onInput=${g('notlar')} placeholder=${c3('Örn: Sayaç değişti, kaçak onarıldı', 'E.g. meter replaced, leak repaired', 'Напр.: заменён счётчик, устранена утечка')} /><//>
        ${kayit && html`<${GecmisBolumu} kayit=${kayit} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const kayitAc = (kayit) => K.ac(KayitFormu, { kayit });
  const yeniKayit = () => K.ac(KayitFormu, {});
  const EkleDugmesi = () => yaz() && html`<button class="d ana-d tz-buyuk" onClick=${yeniKayit}><${Ikon} ad="arti" />${cevir('Kayıt ekle')}</button>`;

  /* ---------------- Genel bakış ---------------- */
  function GenelBakis() {
    const d = depo();
    const s = S.son12(d);
    const saat = new Date().getHours();
    const adK = (b.kullanici || '').split(' ')[0];
    const selam = `${cevir(saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar')}${adK ? ', ' + adK : ''}.`;
    if (!s) return html`<${K.Selam} bant baslik=${selam} sag=${html`<${EkleDugmesi} />`}>${c3('Henüz su faturası yok.', 'No water bills yet.', 'Счетов за воду пока нет.')}<//>
      <${FaturaBirak} buyuk />
      <${K.Kart}><${BosDurum} ikon="dolum" baslik=${cevir('Kayıt yok')} aciklama=${c3('DESBAŞ kullanma suyu faturalarını bıraktıkça tüketim, maliyet ve birim fiyat burada görünür.', 'As you drop the DESBAŞ utility water bills, consumption, cost and unit price appear here.', 'По мере загрузки счетов DESBAŞ здесь появятся потребление, затраты и цена за единицу.')} /><//>`;
    const l = S.aylar(d);
    const eksik = S.eksikAy(d, l);
    const t = s.toplam, o = s.onceki;
    const son24 = S.pencere(l, s.bitis, 24);
    const sonKayitlar = S.satirlar(d).slice(-6).reverse();
    const yillar = S.yillar(d).reverse();
    const enYil = Math.max(1e-9, ...yillar.map((y) => y.usd));
    return html`
      <${K.Selam} bant baslik=${selam} sag=${html`<${EkleDugmesi} />`}>
        ${S.ayAdi(s.baslangic)} – ${S.ayAdi(s.bitis)} ${cevir('arasında')} <b class="v">${m3Yaz(t.m3)}</b> ${c3('su kullanıldı, gideri', 'of water used, costing', 'воды израсходовано, затраты')} <b class="v">${usd(t.usd)}</b>.
        ${eksik > 0 ? html` <b>${eksik} ${cevir('ayın')}</b> ${cevir('kaydı girilmedi.')}` : cevir(' Kayıtlar güncel.')}
      <//>
      <div class="kpi-sira">
        <${K.Kpi} vurgu ikon="fatura" ad=${c3('Toplam maliyet · son 12 ay', 'Total cost · last 12 months', 'Затраты · последние 12 мес.')} deger=${usd(t.usd)}
          alt=${s.degisim == null ? cevir('Önceki 12 ayda kayıt yok') : NT.dil.m('Önceki 12 aya göre {0} ({1})', yuzde(s.degisim), usd(o.usd))} />
        <${K.Kpi} ikon="dolum" ad=${c3('Tüketim · son 12 ay', 'Consumption · last 12 months', 'Потребление · последние 12 мес.')} deger=${K.sayiYaz(t.m3)} birim="m³"
          alt=${m3('Son ay {0}', 'Last month {0}', 'Последний месяц {0}', m3Yaz(s.son.m3))} />
        <${K.Kpi} ikon="etiket" ad=${c3('Ortalama birim fiyat', 'Average unit price', 'Средняя цена')} deger=${s.fiyat == null ? '—' : K.sayiYaz(s.fiyat, 2)} birim="$/m³"
          alt=${m3('Su {0} · atık su {1}', 'Water {0} · waste water {1}', 'Вода {0} · стоки {1}', usd(t.su), usd(t.atik))} />
        <${K.Kpi} ikon="saat" ad=${c3('Günlük ortalama', 'Daily average', 'В среднем за день')} deger=${s.gunluk == null ? '—' : K.sayiYaz(s.gunluk * 1000)} birim=${c3('litre/gün', 'litres/day', 'л/день')}
          alt=${c3('Okuma tarihleri arasındaki günlerle', 'Over the days between readings', 'По дням между показаниями')} />
      </div>
      <div class="tz-izgara">
        <div class="tz-sutun">
          <${K.Kart} baslik=${c3('Aylık tüketim (m³) · son 24 ay', 'Monthly consumption (m³) · last 24 months', 'Потребление по месяцам (м³) · 24 мес.')} sag=${html`<a href="#/rapor" style="color:var(--ana)">${cevir('Rapor →')}</a>`}>
            <${Sutunlar} olcekYaz=${(n) => K.sayiYaz(n)} veri=${son24.map((x, i) => ({ anahtar: x.ay, ad: i % 3 === 0 ? S.ayKisa(x.ay) : '', a: x.m3,
              ipucu: `${S.ayAdi(x.ay)}: ${x.n ? `${m3Yaz(x.m3)} · ${usd(x.usd, 2)}` : cevir('kayıt yok', 'no record')}` }))} />
            <p class="soluk kucuk" style="margin:10px 0 0">${c3('Atık su miktarı faturada temiz suyla aynı sayılır; sütun temiz su m³’üdür.', 'The bill counts waste water equal to clean water; bars show clean water m³.', 'Объём стоков в счёте равен объёму чистой воды; столбцы — м³ чистой воды.')}</p>
          <//>
          <${K.Kart} baslik=${cevir('Aylık maliyet (USD) · son 12 ay')}>
            <${Sutunlar} yigin lejant=${LEJANT} olcekYaz=${(n) => K.sayiYaz(n)} veri=${s.aylar.map((x) => ({ anahtar: x.ay, ad: cevir(S.AY_KISA[+x.ay.slice(5, 7) - 1]), a: x.su, b: x.atik,
              ipucu: `${S.ayAdi(x.ay)}: ${x.n ? `${SU.toLocaleLowerCase(NT.dil.yerel())} ${usd(x.su, 2)} · ${ATIK.toLocaleLowerCase(NT.dil.yerel())} ${usd(x.atik, 2)} · ${cevir('toplam', 'total')} ${usd(x.usd, 2)}` : cevir('kayıt yok', 'no record')}` }))} />
          <//>
        </div>
        <div class="tz-sutun">
          <${K.Kart} baslik=${cevir('Durum')}>
            <div class="en-durum">
              <div><span class=${'rozet ' + (eksik ? 'kritik' : 'iyi')}><${Ikon} ad=${eksik ? 'saat' : 'daire_tik'} />${eksik ? NT.dil.m('{0} ay girilmedi', eksik) : cevir('Güncel')}</span><span>${cevir('Son kayıt')} ${S.ayAdi(s.bitis)}</span></div>
              <div><span class="rozet"><${Ikon} ad="liste" />${t.n} ${cevir('kayıt')}</span><span>${cevir('son 12 ayda; önceki 12 ayda')} ${o.n}${o.n < t.n * 0.75 ? cevir('. Eksik dönemde yüzde değişim yanıltıcı olabilir') : ''}</span></div>
              ${(() => {
                if (!d.kayitlar('okuma').length) return null;
                const l = S.mutabakatlar(d, S.satirlar(d).filter((x) => x.ay >= s.baslangic)).filter((x) => x.m.durum !== 'eksik');
                const f = l.filter((x) => S.itirazEdilir(x.m)), ok = S.eksikOkumalar(d).length;
                return html`<div><a href="#/sayaclar" style="text-decoration:none" class=${'rozet ' + (f.length || ok ? 'kritik' : 'iyi')}><${Ikon} ad=${f.length ? 'uyari' : ok ? 'saat' : 'daire_tik'} />${f.length
                  ? m3('Teras suyu {0} faturada', 'Terrace water on {0} bills', 'Вода террасы в {0} счетах', f.length) : ok ? m3('{0} okuma bekleniyor', '{0} readings due', 'Ожидается показаний: {0}', ok) : c3('Sayaçlar tutuyor', 'Meters match', 'Счётчики сходятся')}</a>
                  <span>${f.length ? m3('fazladan {0}', 'an extra {0}', 'лишние {0}', usd(f.reduce((t, x) => t + x.m.fazlaUsd, 0), 2))
                    : m3('{0} fatura ana − teras ile kontrol edildi', '{0} bills checked against main − terrace', 'Проверено счетов: {0}', l.length)}</span></div>`;
              })()}
              ${s.son.n && S.satirlar(d).at(-1).k.fatura && html`<div><span class="rozet"><${Ikon} ad="etiket" />${c3('Atık su', 'Waste water', 'Стоки')} ${usd(S.satirlar(d).at(-1).k.fatura.atikBirim, 2)}/m³</span><span>${c3('son faturadaki birim fiyat; su', 'unit price on the last bill; water', 'цена в последнем счёте; вода')} ${usd(S.satirlar(d).at(-1).k.fatura.suBirim, 2)}/m³</span></div>`}
            </div>
          <//>
          <${K.Kart} baslik=${cevir('Son kayıtlar')} sag=${html`<a href="#/kayitlar" style="color:var(--ana)">${cevir('Tümü →')}</a>`}>
            <ul class="tz-akis">${sonKayitlar.map((x) => html`<li onClick=${() => kayitAc(x.k)}>
              <span class="ik en-ik su"><${Ikon} ad="dolum" /></span>
              <span class="ne"><b>${S.ayAdi(x.ay)}</b><small>${m3Yaz(x.m3)}${x.fiyat != null ? ' · ' + fiyatYaz(x.fiyat) : ''}</small></span>
              <span class="miktar">${usd(x.usd, 2)}</span></li>`)}</ul>
          <//>
          <${K.Kart} baslik=${cevir('Yıllık karşılaştırma')}>
            <div class="ks-yillar">${yillar.map((y) => html`<div class="ks-yil" key=${y.yil}>
              <b>${y.yil}</b><span class="ks-yil-cubuk"><i style=${{ width: `${Math.max(3, (y.usd / enYil) * 100)}%` }} /></span>
              <span class="ks-yil-deger"><b>${usd(y.usd)}</b><small>${m3Yaz(y.m3)} · ${fiyatYaz(y.fiyat)}</small></span></div>`)}</div>
          <//>
        </div>
      </div>`;
  }

  /* ---------------- Fatura bırakma: PDF → okuma → onay (bir ya da birçok PDF) ---------------- */
  const ayKaydi = (d, ay) => d.kayitlar('kayit').find((k) => (k.tarih || '').slice(0, 7) === ay);
  const pdfMi = (dosya) => /pdf$/i.test(dosya.type || '') || /\.pdf$/i.test(dosya.name || '');
  async function okuDosya(dosya) {
    const F = NT.enerjiFatura;
    if (!pdfMi(dosya)) return null;
    return F.desbasOku(await F.ogeleriOku(dosya));
  }
  const enerjiBelgesi = () => bildir(c3('Bu bir elektrik ya da doğalgaz faturası; Enerji sistemine bırakın.', 'This is an electricity or gas bill; drop it into the Energy system.', 'Это счёт за электричество или газ; загрузите его в систему «Энергия».'), { tur: 'hata' });
  async function faturalariIsle(dosyalar) {
    if (dosyalar.length === 1) {
      const [dosya] = dosyalar;
      let okunan = null;
      try { okunan = await okuDosya(dosya); } catch (e) { bildir(`${cevir('PDF açılamadı')}: ${e.message}`, { tur: 'hata' }); }
      if (okunan && okunan.tur !== 'su') { enerjiBelgesi(); return; }
      if (okunan) { K.ac(FaturaOnay, { okunan, dosya }); return; }
      let belge;
      try { belge = [await depo().ekYaz(dosya)]; } catch (e) { bildir(`${cevir('Dosya yüklenemedi', 'File upload failed')}: ${e.message}`, { tur: 'hata' }); return; }
      bildir(cevir('Fatura okunamadı; bilgileri elle girin. Belge kayda eklendi.'), { tur: 'hata' });
      K.ac(KayitFormu, { ilk: { belge } });
      return;
    }
    const okunanlar = [], okunamayan = [];
    for (const dosya of dosyalar) {
      let o = null;
      try { o = await okuDosya(dosya); } catch { o = null; }
      if (o && o.tur === 'su') okunanlar.push({ okunan: o, dosya }); else okunamayan.push(dosya.name);
    }
    okunanlar.sort((x, y) => (x.okunan.donem < y.okunan.donem ? -1 : 1));
    if (!okunanlar.length) { bildir(c3('Bırakılan dosyaların hiçbiri kullanma suyu faturası olarak okunamadı.', 'None of the dropped files could be read as a utility water bill.', 'Ни один из файлов не распознан как счёт за техническую воду.'), { tur: 'hata' }); return; }
    K.ac(TopluOnay, { okunanlar, okunamayan });
  }

  /* Onay ekranının denetimi: önceki ay ya kayıtlıdır ya da aynı toplu yüklemede bu faturadan öncedir. */
  function denetim(d, o, oncekiler = []) {
    const sahte = oncekiler.map((x, i) => ({ id: 'toplu' + i, ...NT.enerjiFatura.suKayitAlanlari(x) }));
    /* Aynı toplu bırakmadaki önceki ay, kayıtlı eski halinin yerine geçer (o da güncellenecek). */
    const aylar = new Set(sahte.map((x) => (x.tarih || '').slice(0, 7)));
    const kayitli = d.kayitlar('kayit').filter((k) => !aylar.has((k.tarih || '').slice(0, 7)));
    return S.faturaDenetimi({ kayitlar: (c) => (c === 'kayit' ? [...kayitli, ...sahte] : d.kayitlar(c)), kayit: (c, k) => d.kayit(c, k) }, o);
  }
  async function faturaKaydet(d, o, dosya) {
    const alan = NT.enerjiFatura.suKayitAlanlari(o);
    const eski = ayKaydi(d, alan.tarih.slice(0, 7));
    const belge = [...((eski && eski.belge) || []).filter((x) => x.ad !== dosya.name), await d.ekYaz(dosya)];
    const no = (eski && eski.no) || K.yeniNo(d, 'kayit', 'KS', alan.tarih);
    await d.kaydet([{ c: 'kayit', k: eski ? eski.id : uid(), v: { ...alan, suUsd: o.suUsd, atikUsd: o.atikUsd, no, notlar: (eski && eski.notlar) || '', belge } }]);
    return { no, eski };
  }

  function FaturaOnay({ okunan: o, dosya, kapat }) {
    const d = depo();
    const ay = o.donem;
    const eski = ayKaydi(d, ay);
    const uyarilar = denetim(d, o);
    const [kaydediyor, setKaydediyor] = useState(false);
    async function kaydet() {
      setKaydediyor(true);
      try {
        const { no } = await faturaKaydet(d, o, dosya);
        bildir(eski ? NT.dil.m('{0} faturayla güncellendi.', no) : m3('{0} kaydedildi: {1}.', '{0} saved: {1}.', '{0} сохранено: {1}.', no, S.ayAdi(ay)));
        kapat();
      } catch (e) {
        bildir(`${cevir('Kaydedilemedi')}: ${e.message}`, { tur: 'hata' });
        setKaydediyor(false);
      }
    }
    const kutu = (ad, deger, alt) => html`<div><small>${ad}</small><b>${deger}</b><span>${alt}</span></div>`;
    const kullanilan = o.sayaclar.filter((x) => x.suIlk || x.suSon || x.suM3).length;
    return html`<${Modal} baslik=${`${S.ayAdi(ay)} · ${SU}`} kapat=${kapat}
      alt=${html`<button class="d" onClick=${kapat}>${cevir('Vazgeç')}</button><button class="d ana-d" disabled=${kaydediyor} onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${cevir('Faturayı kaydet')}</button>`}>
      <div class="modal-ic en-onay">
        <div class="en-onay-bas"><span class="ik en-ik su"><${Ikon} ad="dolum" boyut=${22} /></span>
          <span><b>${c3('DESBAŞ kullanma suyu faturası okundu', 'DESBAŞ utility water bill read', 'Счёт DESBAŞ за техническую воду распознан')}</b><small>${dosya.name} · ${cevir('Tesisat')} ${o.tesisat || '—'}</small></span></div>
        ${eski && html`<div class="uyari-kutu"><${Ikon} ad="bilgi" /><span>${NT.dil.m('{0} için {1} kaydı var; bu faturayla güncellenecek.', S.ayAdi(ay), eski.no || cevir('numarasız'))}</span></div>`}
        <div class="en-serit">
          ${kutu(cevir('Ödenecek'), `$${tam(o.usd, 2)}`, m3('su ${0} · atık su ${1}', 'water ${0} · waste water ${1}', 'вода ${0} · стоки ${1}', tam(o.suUsd, 2), tam(o.atikUsd, 2)))}
          ${kutu(c3('Tüketim', 'Consumption', 'Потребление'), m3Yaz(o.m3), m3('atık su {0}', 'waste water {0}', 'стоки {0}', m3Yaz(o.atikM3)))}
          ${kutu(cevir('Birim fiyat'), `$${tam(o.suBirim, 2)} · $${tam(o.atikBirim, 2)}`, c3('su · atık su ($/m³)', 'water · waste water ($/m³)', 'вода · стоки ($/м³)'))}
          ${kutu(c3('Sayaç', 'Meter', 'Счётчик'), `${o.sayaclar[0].suIlk} → ${o.sayaclar[0].suSon}`, kullanilan > 1 ? m3('{0} sayaç kullanılıyor', '{0} meters in use', 'Используется счётчиков: {0}', kullanilan) : c3('1. sayaç', 'meter 1', 'счётчик 1'))}
          ${kutu(cevir('Okuma'), `${tarihYaz(o.ilkOkuma)} – ${tarihYaz(o.sonOkuma)}`, `${cevir('Son ödeme')} ${tarihYaz(o.sonOdeme)}`)}
        </div>
        ${uyarilar.map((u) => html`<div class="uyari-kutu kritik"><${Ikon} ad="uyari" /><span>${u}</span></div>`)}
        ${!o.m3 && html`<p class="soluk kucuk">${c3('Bu ay su tüketimi yok; kayıt 0 olarak girilir.', 'No water used this month; the record is entered as 0.', 'В этом месяце воды не израсходовано; запись вносится как 0.')}</p>`}
        <p class="soluk kucuk">${cevir('PDF kayda belge olarak eklenir. Rakamlar faturadan okunur; kaydettikten sonra kayda tıklayıp düzeltebilirsiniz.')}</p>
      </div>
    <//>`;
  }

  /* Birden çok PDF: hepsi okunur, ay ay tek listede onaylanır (ör. yılın faturalarını bir kerede yüklemek). */
  function TopluOnay({ okunanlar, okunamayan, kapat }) {
    const d = depo();
    const [kaydediyor, setKaydediyor] = useState(false);
    const satirlar = okunanlar.map((x, i) => ({ ...x, eski: ayKaydi(d, x.okunan.donem), uyarilar: denetim(d, x.okunan, okunanlar.slice(0, i).map((y) => y.okunan)) }));
    const top = satirlar.reduce((t, x) => ({ m3: t.m3 + x.okunan.m3, usd: t.usd + x.okunan.usd }), { m3: 0, usd: 0 });
    async function kaydet() {
      setKaydediyor(true);
      let n = 0;
      try {
        for (const x of satirlar) { await faturaKaydet(d, x.okunan, x.dosya); n++; }
        bildir(m3('{0} fatura kaydedildi.', '{0} bills saved.', 'Сохранено счетов: {0}.', n));
        kapat();
      } catch (e) {
        bildir(`${cevir('Kaydedilemedi')}: ${e.message} (${m3('{0} fatura kaydedildi', '{0} bills saved', 'сохранено: {0}', n)})`, { tur: 'hata' });
        setKaydediyor(false);
      }
    }
    return html`<${Modal} baslik=${m3('{0} su faturası okundu', '{0} water bills read', 'Распознано счетов за воду: {0}', satirlar.length)} kapat=${kapat}
      alt=${html`<button class="d" onClick=${kapat}>${cevir('Vazgeç')}</button><button class="d ana-d" disabled=${kaydediyor} onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${kaydediyor ? cevir('Kaydediliyor…') : m3('{0} faturayı kaydet', 'Save {0} bills', 'Сохранить счета ({0})', satirlar.length)}</button>`}>
      <div class="modal-ic en-onay">
        <div class="en-onay-bas"><span class="ik en-ik su"><${Ikon} ad="dolum" boyut=${22} /></span>
          <span><b>${S.ayAdi(satirlar[0].okunan.donem)} – ${S.ayAdi(satirlar.at(-1).okunan.donem)}</b><small>${m3Yaz(top.m3)} · $${tam(Math.round(top.usd * 100) / 100, 2)}</small></span></div>
        ${okunamayan.length > 0 && html`<div class="uyari-kutu"><${Ikon} ad="bilgi" /><span>${m3('Okunamayan ya da su faturası olmayan {0} dosya atlandı: {1}', '{0} files could not be read or are not water bills and were skipped: {1}', 'Пропущено файлов: {0} (не распознаны или не счета за воду): {1}', okunamayan.length, okunamayan.join(', '))}</span></div>`}
        <ul class="ks-toplu">${satirlar.map((x) => html`<li key=${x.dosya.name} class=${x.uyarilar.length ? 'uyarili' : ''}>
          <span class="ne"><b>${S.ayAdi(x.okunan.donem)}</b><small>${x.eski ? m3('{0} güncellenecek', '{0} will be updated', '{0} будет обновлено', x.eski.no || cevir('numarasız')) : c3('yeni kayıt', 'new record', 'новая запись')} · ${x.dosya.name}</small>
            ${x.uyarilar.map((u) => html`<small class="kritik"><${Ikon} ad="uyari" boyut=${12} />${u}</small>`)}</span>
          <span class="olcu">${m3Yaz(x.okunan.m3)}</span><span class="miktar">$${tam(x.okunan.usd, 2)}</span></li>`)}</ul>
        <p class="soluk kucuk">${c3('Her PDF kendi kaydına belge olarak eklenir. Aynı ayın kaydı varsa faturayla güncellenir.', 'Each PDF is attached to its own record. An existing record for the same month is updated from the bill.', 'Каждый PDF прикрепляется к своей записи. Существующая запись за тот же месяц обновляется по счёту.')}</p>
      </div>
    <//>`;
  }

  /* PDF bırakma alanı (birden çok dosya kabul eder). buyuk: sayfa başındaki geniş alan; değilse eksik ay kartının içindeki küçük alan. */
  function FaturaBirak({ buyuk, ipucu }) {
    const [surukle, setSurukle] = useState(false);
    const [mesgul, setMesgul] = useState(false);
    if (!yaz()) return null;
    const al = async (dosyalar) => {
      if (!dosyalar[0] || mesgul) return;
      setMesgul(true);
      try { await faturalariIsle(dosyalar); } finally { setMesgul(false); }
    };
    return html`<label class=${'en-birak' + (buyuk ? ' buyuk' : '') + (surukle ? ' surukle' : '') + (mesgul ? ' mesgul' : '')}
      onDragOver=${(e) => { e.preventDefault(); setSurukle(true); }} onDragLeave=${() => setSurukle(false)}
      onDrop=${(e) => { e.preventDefault(); setSurukle(false); al([...e.dataTransfer.files]); }}>
      <input type="file" accept="application/pdf,.pdf" multiple class="gizli" onChange=${(e) => { const f = [...e.currentTarget.files]; e.currentTarget.value = ''; al(f); }} />
      <${Ikon} ad="yukle" boyut=${buyuk ? 26 : 15} />
      ${buyuk
        ? html`<span class="ne"><b>${mesgul ? cevir('Fatura okunuyor…') : c3('DESBAŞ su faturalarını buraya bırakın', 'Drop the DESBAŞ water bills here', 'Перетащите сюда счета DESBAŞ за воду')}</b><small>${c3('Bir ya da birçok PDF; okunur, kayıtlar kendiliğinden dolar, siz yalnız onaylarsınız.', 'One or many PDFs; they are read and records fill in automatically, you only confirm.', 'Один или несколько PDF: они распознаются, записи заполняются сами, вам остаётся подтвердить.')}</small></span><span class="d ana-d">${cevir('Dosya seç')}</span>`
        : html`<span>${mesgul ? cevir('Okunuyor…') : ipucu || cevir('PDF bırakın')}</span>`}
    </label>`;
  }

  /* ---------------- Kayıtlar: aylık fatura akışı ---------------- */
  function FisKarti({ x, enBuyuk }) {
    const f = x.k.fatura;
    const metrikler = [
      [c3('Tüketim', 'Consumption', 'Потребление'), x.m3 > 0 ? m3Yaz(x.m3) : c3('Tüketim yok', 'No consumption', 'Нет потребления')],
      [c3('Su', 'Water', 'Вода'), usd(x.su, 2)], [c3('Atık su', 'Waste water', 'Стоки'), usd(x.atik, 2)],
      ...(x.fiyat != null ? [[cevir('Birim fiyat'), fiyatYaz(x.fiyat)]] : []),
      ...(x.m3 > 0 ? [[c3('Günlük', 'Daily', 'В день'), `${K.sayiYaz(x.gunluk * 1000)} l`]] : []),
      ...(f && f.sayaclar ? [[c3('Sayaç', 'Meter', 'Счётчик'), `${f.sayaclar[0].suIlk} → ${f.sayaclar[0].suSon}`]] : []),
    ];
    const d = depo();
    const m = d.kayitlar('okuma').length ? S.mutabakat(d, x.k) : null;
    return html`<button type="button" class="en-fis dolu su" onClick=${() => kayitAc(x.k)}>
      <span class="en-fis-ust"><span class="en-tip su"><${Ikon} ad="dolum" boyut=${14} />${SU}</span>
        ${m && m.durum !== 'eksik' && html`<span class=${'rozet ' + (S.itirazEdilir(m) ? 'kritik' : 'iyi')} title=${m3('Ana {0} − teras {1} = {2}', 'Main {0} − terrace {1} = {2}', 'Основной {0} − терраса {1} = {2}', m3Yaz(m.anaM3), m3Yaz(m.terasM3), m3Yaz(m.beklenen))}>
          <${Ikon} ad=${S.itirazEdilir(m) ? 'uyari' : 'daire_tik'} boyut=${13} />${S.itirazEdilir(m) ? m3('Teras yansıtılmış · +{0}', 'Terrace billed · +{0}', 'Терраса в счёте · +{0}', m3Yaz(m.fazla)) : c3('Sayaçlarla tutuyor', 'Matches the meters', 'Сходится со счётчиками')}</span>`}
        ${(x.k.belge || []).length > 0 && html`<span class="en-pdf"><${Ikon} ad="belge" boyut=${13} />${f ? cevir('Faturadan') : cevir('Belge')}</span>`}</span>
      <span class="en-fis-govde"><b class="en-fis-tutar">${usd(x.usd, 2)}</b>
        <span class="en-metrikler">${metrikler.map(([ad, deger]) => html`<span class="en-metrik"><small>${ad}</small><b>${deger}</b></span>`)}</span></span>
      ${x.k.notlar && html`<span class="en-fis-not">${x.k.notlar}</span>`}
      <span class="en-cubuk"><i style=${{ width: `${enBuyuk > 0 && x.usd > 0 ? Math.max(3, (x.usd / enBuyuk) * 100) : 0}%` }} /></span>
    </button>`;
  }
  const ayinSonu = (ay) => `${ay}-${String(new Date(+ay.slice(0, 4), +ay.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
  function BekleyenFis({ ay }) {
    return html`<div class="en-fis bekliyor su">
      <span class="en-tip su"><${Ikon} ad="dolum" boyut=${14} />${SU}</span>
      <span class="en-fis-alt">${cevir('Fatura bekleniyor')}</span>
      <span class="en-fis-eylem"><${FaturaBirak} ipucu=${cevir('PDF bırakın')} />
        ${yaz() && html`<button type="button" class="en-elle" onClick=${() => K.ac(KayitFormu, { ilk: { tarih: ayinSonu(ay) } })}>${cevir('Elle gir')}</button>`}</span>
    </div>`;
  }

  function Kayitlar() {
    const d = depo();
    const [yil, setYil] = useState('hepsi');
    const [q, setQ] = useState('');
    const tum = S.satirlar(d);
    const yillar = [...new Set(tum.map((x) => x.ay.slice(0, 4)))].sort().reverse();
    const liste = tum.filter((x) => (yil === 'hepsi' || x.ay.startsWith(yil)) && ara(`${x.k.no || ''} ${S.ayAdi(x.ay)} ${tarihYaz(x.k.tarih)} ${x.k.notlar || ''}`, q));
    const son = S.sonAy(d);
    const aylik = new Map();
    for (const x of liste) { if (!aylik.has(x.ay)) aylik.set(x.ay, []); aylik.get(x.ay).push(x); }
    /* Kayıtlar arasında boş kalan aylar ve son kayıttan bu yana bitmiş aylar "fatura bekleniyor" kartıdır. */
    if (son && !q) {
      const ilk = tum[0].ay;
      for (let ay = ilk; ay <= S.ayKaydir(son, S.eksikAy(d)); ay = S.ayKaydir(ay, 1)) if ((yil === 'hepsi' || ay.startsWith(yil)) && !aylik.has(ay)) aylik.set(ay, []);
    }
    const aylar = [...aylik.keys()].sort().reverse();
    const gruplar = [...new Set(aylar.map((ay) => ay.slice(0, 4)))].map((y) => ({ yil: y, aylar: aylar.filter((ay) => ay.startsWith(y)) }));
    return html`<${K.Selam} baslik=${cevir('Kayıtlar')} sag=${html`${liste.length > 0 && html`<button class="d" onClick=${() => excelKayitlar([...liste].reverse())}><${Ikon} ad="indir" boyut=${15} />Excel</button>`}<${EkleDugmesi} />`}>
        ${c3('Her ay bir fatura. Karta tıklayıp düzeltin, eksik ayın kartına faturayı bırakın; birçok PDF’i birden de bırakabilirsiniz.', 'One bill per month. Click a card to correct it, drop the bill on a missing month’s card; you can also drop many PDFs at once.', 'Один счёт в месяц. Нажмите на карточку, чтобы исправить; перетащите счёт на карточку пропущенного месяца или сразу несколько PDF.')}<//>
      <${FaturaBirak} buyuk />
      <div class="tz-cipler">
        <select class="girdi kisa" style="min-width:110px" value=${yil} onChange=${(e) => setYil(e.target.value)}><option value="hepsi">${cevir('Bütün yıllar')}</option>${yillar.map((y) => html`<option value=${y}>${y}</option>`)}</select>
        <input class="girdi" style="max-width:260px;margin-left:8px;border-radius:99px" placeholder=${cevir('No, dönem, not…')} value=${q} onInput=${(e) => setQ(e.target.value)} />
      </div>
      ${gruplar.length ? gruplar.map((g) => {
        const satir = liste.filter((x) => x.ay.startsWith(g.yil));
        const top = S.topla(S.aylar(d, satir));
        const enBuyuk = Math.max(0, ...satir.map((x) => x.usd));
        return html`<section class="en-yil" key=${g.yil}>
          <header class="en-yil-bas"><h2>${g.yil}</h2><span>${usd(top.usd)} · ${m3Yaz(top.m3)} · ${NT.dil.m('{0} fatura', satir.length)}</span></header>
          ${g.aylar.map((ay) => {
            const a = aylik.get(ay);
            return html`<div class="en-ay ks-ay" key=${ay}>
              <div class="en-ay-ad"><b>${cevir(S.AY_ADLARI[+ay.slice(5, 7) - 1])}</b><small>${a.length ? m3Yaz(a.reduce((t, x) => t + x.m3, 0)) : cevir('eksik')}</small></div>
              <div class="en-fisler">${a.length ? a.map((x) => html`<${FisKarti} key=${x.k.id} x=${x} enBuyuk=${enBuyuk} />`) : html`<${BekleyenFis} ay=${ay} />`}</div>
            </div>`;
          })}
        </section>`;
      }) : html`<${K.Kart}><${BosDurum} ikon="dolum" baslik=${cevir('Bu süzgeçte kayıt yok')} /><//>`}`;
  }

  /* ---------------- Sayaçlar: ana sayaç + arkasına sıralı bağlı teras (DESBAŞ panel yıkama) sayacı ----------------
     Okumalar personelin attığı fotoğraflardan yönetimce elle girilir (Kamil, 2026-12-07): her ayın başı ve sonu. Bize düşen = ana − teras. */
  const SAYAC_RENK = { ana: 'var(--gr-1)', teras: 'var(--gr-4)' };
  const sayacKisa = (s) => (s === 'teras' ? c3('Teras', 'Terrace', 'Терраса') : c3('Ana', 'Main', 'Основной'));
  const okumaYaz = (n) => `${K.sayiYaz(sayi(n), Math.abs(sayi(n) - Math.round(sayi(n))) > 0.004 ? 2 : 0)} m³`;
  /* Bir okumanın önceki ve sonraki okumaları (aynı sayaç, tarih sırası), düzenlenen okuma hariç. */
  function komsular(d, sayac, tarih, id) {
    const l = S.okumalar(d, sayac).filter((x) => x.k.id !== id);
    return { once: [...l].reverse().find((x) => x.tarih <= tarih), sonra: l.find((x) => x.tarih > tarih), ayniGun: l.find((x) => x.tarih === tarih) };
  }
  function OkumaFormu({ okuma, ilk, kapat }) {
    const d = depo();
    const [f, setF] = useState(() => (okuma
      ? { tarih: okuma.tarih || '', sayac: okuma.sayac || 'ana', deger: girdiYaz(okuma.deger), notlar: okuma.notlar || '', belge: okuma.belge || [] }
      : { tarih: bugun(), sayac: 'ana', deger: '', notlar: '', belge: [], ...ilk }));
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const g = (k) => (e) => s(k)(e.target.value);
    const k = f.tarih ? komsular(d, f.sayac, f.tarih, okuma && okuma.id) : {};
    const deger = sayi(f.deger), dolu = String(f.deger).trim() !== '';
    const uyarilar = [
      k.ayniGun && m3('Bu sayaç için {0} gününe zaten bir okuma var ({1}); kaydederseniz yenisi geçer.', 'There is already a reading for this meter on {0} ({1}); if you save, the new one applies.', 'Для этого счётчика на {0} уже есть показание ({1}); при сохранении действует новое.', tarihYaz(f.tarih), okumaYaz(k.ayniGun.deger)),
      dolu && k.once && k.once.tarih !== f.tarih && deger < k.once.deger && m3('Değer önceki okumadan ({0}, {1}) küçük. Sayaç değiştiyse nota yazın.', 'The value is lower than the previous reading ({0}, {1}). If the meter was replaced, add a note.', 'Значение меньше предыдущего ({0}, {1}). Если счётчик заменили, укажите в примечании.', okumaYaz(k.once.deger), tarihYaz(k.once.tarih)),
      dolu && k.sonra && deger > k.sonra.deger && m3('Değer sonraki okumadan ({0}, {1}) büyük.', 'The value is higher than the next reading ({0}, {1}).', 'Значение больше следующего ({0}, {1}).', okumaYaz(k.sonra.deger), tarihYaz(k.sonra.tarih)),
    ].filter(Boolean);
    const hata = { tarih: !f.tarih && 'Tarih seçin', deger: (!dolu && c3('Sayaçtaki değeri yazın', 'Enter the meter value', 'Укажите показание счётчика')) || (deger < 0 && 'Eksi olamaz') };
    async function kaydet() {
      setDenendi(true);
      if (Object.values(hata).some(Boolean)) return;
      await d.kaydet([{ c: 'okuma', k: okuma ? okuma.id : uid(), v: { tarih: f.tarih, sayac: f.sayac, deger, notlar: f.notlar.trim(), belge: f.belge } }]);
      bildir(m3('{0} okuması kaydedildi: {1}.', '{0} reading saved: {1}.', 'Показание «{0}» сохранено: {1}.', sayacKisa(f.sayac), okumaYaz(deger)));
      kapat();
    }
    return html`<${Modal} baslik=${okuma ? `${S.sayacAdi(okuma.sayac)} · ${tarihYaz(okuma.tarih)}` : c3('Sayaç okuması ekle', 'Add meter reading', 'Добавить показание')} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${okuma} sil=${async () => (await K.sil('okuma', okuma, `${sayacKisa(okuma.sayac)} · ${tarihYaz(okuma.tarih)}`)) && kapat()} kapat=${kapat} kaydet=${kaydet} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(ev) => { ev.preventDefault(); kaydet(); }}>
        <div class="s12"><${K.Cipler} secenekler=${S.SAYACLAR.map((x) => [x, S.sayacAdi(x)])} deger=${f.sayac} degis=${s('sayac')} /></div>
        <${Alan} etiket=${c3('Okuma tarihi', 'Reading date', 'Дата показания')} sinif="s6" ipucu=${c3('Fotoğrafın çekildiği gün', 'The day the photo was taken', 'День, когда сделано фото')} hata=${denendi && hata.tarih}><input class="girdi" type="date" value=${f.tarih} onInput=${g('tarih')} /><//>
        <${Alan} etiket=${c3('Sayaçtaki değer', 'Meter value', 'Показание счётчика')} sinif="s6" hata=${denendi && hata.deger}>
          <div class="en-miktar"><input class="girdi sayi" inputmode="decimal" value=${f.deger} onInput=${g('deger')} autofocus=${!okuma} placeholder="0" /><span class="en-birim">m³</span></div><//>
        ${k.once && k.once.tarih !== f.tarih && dolu && deger >= k.once.deger && html`<div class="s12 en-fatura-bilgi"><${Ikon} ad="bilgi" boyut=${15} /><span>${m3('Önceki okumadan bu yana {0} ({1} → {2}, {3} gün)', '{0} since the previous reading ({1} → {2}, {3} days)', '{0} с предыдущего показания ({1} → {2}, {3} дн.)',
          okumaYaz(deger - k.once.deger), okumaYaz(k.once.deger), okumaYaz(deger), Math.round((Date.parse(f.tarih) - Date.parse(k.once.tarih)) / 864e5))}</span></div>`}
        ${uyarilar.map((u) => html`<div class="s12 uyari-kutu kritik"><${Ikon} ad="uyari" /><span>${u}</span></div>`)}
        <div class="s12"><${BelgeKutusu} baslik=${c3('Sayaç fotoğrafı', 'Meter photo', 'Фото счётчика')} ekler=${f.belge} degis=${s('belge')} ipucu=${c3('Personelin attığı fotoğraf; itirazda kanıt olur', 'The photo sent by staff; it is the evidence for an objection', 'Фото от персонала; служит доказательством при претензии')} /></div>
        <${Alan} etiket=${cevir('Not')}><input class="girdi" value=${f.notlar} onInput=${g('notlar')} placeholder=${c3('Örn: Fotoğrafı Ali attı, sayaç değişti', 'E.g. photo sent by Ali, meter replaced', 'Напр.: фото прислал Али, счётчик заменён')} /><//>
        ${okuma && html`<${GecmisBolumu} kayit=${okuma} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const okumaAc = (okuma) => K.ac(OkumaFormu, { okuma });
  const yeniOkuma = (ilk) => K.ac(OkumaFormu, { ilk });
  const OkumaDugmesi = () => yaz() && html`<button class="d ana-d tz-buyuk" onClick=${() => yeniOkuma()}><${Ikon} ad="arti" />${c3('Okuma ekle', 'Add reading', 'Добавить показание')}</button>`;

  /* Mutabakat durumunun rozeti. */
  function DurumRozeti({ m }) {
    const [sinif, ikon, yazi] = {
      dogru: ['iyi', 'daire_tik', c3('Teras düşülmüş', 'Terrace deducted', 'Терраса вычтена')],
      yansitilmis: ['kritik', 'uyari', c3('Teras suyu bize yazılmış', 'Terrace water billed to us', 'Вода террасы выставлена нам')],
      tutarsiz: ['kritik', 'uyari', c3('Sayaçlarla tutmuyor', 'Does not match the meters', 'Не сходится со счётчиками')],
      eksik: ['yok', 'saat', m3('Okuma eksik: {0}', 'Reading missing: {0}', 'Нет показания: {0}', m.eksik ? m.eksik.map(sayacKisa).join(', ') : '')],
    }[m.durum];
    return html`<span class=${'rozet ' + sinif}><${Ikon} ad=${ikon} boyut=${13} />${yazi}</span>`;
  }

  function ItirazPenceresi({ liste, kapat }) {
    const d = depo();
    const metin = S.itirazMetni(d, liste, b.kullanici || '');
    const ad = `desbas-itiraz-${liste.length === 1 ? liste[0].s.ay : `${liste[0].s.ay}_${liste.at(-1).s.ay}`}.txt`;
    const kopyala = async () => {
      try { await navigator.clipboard.writeText(metin); bildir(c3('İtiraz metni panoya kopyalandı.', 'Objection text copied to the clipboard.', 'Текст претензии скопирован.')); }
      catch { bildir(c3('Kopyalanamadı; metni seçip kopyalayın.', 'Could not copy; select the text and copy it.', 'Не удалось скопировать; выделите текст вручную.'), { tur: 'hata' }); }
    };
    return html`<${Modal} baslik=${c3('DESBAŞ’a itiraz metni', 'Objection text to DESBAŞ', 'Претензия в DESBAŞ')} kapat=${kapat}
      alt=${html`<div class="modal-alt-sag" style="display:flex;gap:8px;justify-content:flex-end;width:100%">
        <button class="d" onClick=${() => NT.c.indir(ad, metin)}><${Ikon} ad="indir" boyut=${15} />${c3('Metin indir', 'Download text', 'Скачать текст')}</button>
        <button class="d ana-d" onClick=${kopyala}><${Ikon} ad="kopya" boyut=${15} />${c3('Kopyala', 'Copy', 'Копировать')}</button></div>`}>
      <div class="modal-ic">
        <p class="soluk kucuk" style="margin:0 0 8px">${c3('Metin Türkçedir (alıcı DESBAŞ). Göndermeden önce okuyun; sayaç fotoğraflarını e-postaya ekleyin.', 'The text is in Turkish (the recipient is DESBAŞ). Read it before sending; attach the meter photos to the e-mail.', 'Текст на турецком (адресат DESBAŞ). Прочитайте перед отправкой; приложите фото счётчиков.')}</p>
        <textarea class="girdi ks-itiraz" rows="18" readonly onFocus=${(e) => e.target.select()}>${metin}</textarea>
      </div>
    <//>`;
  }
  const itirazAc = (liste) => K.ac(ItirazPenceresi, { liste });

  function MutabakatSatiri({ x }) {
    const { s, m } = x;
    const ac = () => kayitAc(s.k);
    return html`<li class=${'ks-mut ' + m.durum}>
      <button type="button" class="ne" onClick=${ac}><b>${S.ayAdi(s.ay)}</b>
        <small>${m.durum === 'eksik'
          ? m3('Faturada {0}', 'Billed {0}', 'В счёте {0}', m3Yaz(m.fatura))
          : m3('Ana {0} − teras {1} = {2} · faturada {3}', 'Main {0} − terrace {1} = {2} · billed {3}', 'Основной {0} − терраса {1} = {2} · в счёте {3}', m3Yaz(m.anaM3), m3Yaz(m.terasM3), m3Yaz(m.beklenen), m3Yaz(m.fatura))}
          ${m.tahmini ? html` · <i title=${c3('Okuma günü faturanın okuma gününe denk gelmedi; değer öncesi ve sonrasındaki okumalardan gün oranıyla hesaplandı.', 'The reading day did not match the bill’s reading day; the value is prorated from the readings before and after.', 'День показания не совпал с днём счёта; значение рассчитано пропорционально.')}>${c3('ara değer', 'prorated', 'расчётное')}</i>` : ''}</small></button>
      <${DurumRozeti} m=${m} />
      <span class="ks-mut-sag">${S.itirazEdilir(m)
        ? html`<b class="kritik">+${m3Yaz(m.fazla)} · ${usd(m.fazlaUsd, 2)}</b>${yaz() && html`<button type="button" class="en-elle" onClick=${() => itirazAc([x])}>${c3('İtiraz metni', 'Objection text', 'Претензия')}</button>`}`
        : html`<span class="soluk">${m.durum === 'eksik' ? '—' : usd(s.usd, 2)}</span>`}</span>
    </li>`;
  }

  /* Bir sayacın kartı: son okuma, bu ay ve geçen ay tüketimi, eksik okumalar, son okumalar. */
  function SayacKarti({ d, sayac, eksikler }) {
    const l = S.okumalar(d, sayac);
    const son = l.at(-1);
    const buAy = bugun().slice(0, 7);
    const gecen = S.ayKaydir(buAy, -1);
    const benim = eksikler.filter((e) => e.sayac === sayac);
    const ekle = () => yeniOkuma({ sayac });
    return html`<${K.Kart} sinif=${'ks-sayac ' + sayac} baslik=${S.sayacAdi(sayac)} sag=${yaz() && html`<button type="button" class="en-elle" onClick=${ekle}><${Ikon} ad="arti" boyut=${14} />${c3('Okuma', 'Reading', 'Показание')}</button>`}>
      ${son ? html`
        <div class="ks-sayac-ust"><span class="ks-sayac-deger"><small>${c3('Son okuma', 'Last reading', 'Последнее показание')} · ${tarihYaz(son.tarih)}</small><b>${okumaYaz(son.deger)}</b></span>
          <span class="ks-sayac-ay"><small>${m3('{0} tüketimi', '{0} consumption', 'Потребление: {0}', S.ayAdi(gecen))}</small><b>${(() => { const v = S.sayacAylik(d, sayac, gecen); return v == null ? '—' : m3Yaz(v); })()}</b></span></div>
        <div class="ks-sayac-durum">${benim.length
          ? benim.map((e) => html`<button type="button" class="rozet kritik" onClick=${() => yeniOkuma({ sayac, tarih: e.ne === 'son' ? S.ayinSonu(e.ay) : `${e.ay}-01` })}><${Ikon} ad="saat" boyut=${13} />${e.ne === 'son'
            ? m3('{0} sonu okuması yok', 'No end-of-{0} reading', 'Нет показания на конец: {0}', S.ayAdi(e.ay)) : m3('{0} başı okuması yok', 'No start-of-{0} reading', 'Нет показания на начало: {0}', S.ayAdi(e.ay))}</button>`)
          : html`<span class="rozet iyi"><${Ikon} ad="daire_tik" boyut=${13} />${c3('Okumalar güncel', 'Readings up to date', 'Показания актуальны')}</span>`}</div>
        <ul class="tz-akis">${[...l].reverse().slice(0, 5).map((x, i, a) => {
          const once = l[l.length - 2 - i];
          return html`<li key=${x.k.id} onClick=${() => okumaAc(x.k)}>
            <span class="ik"><${Ikon} ad=${(x.k.belge || []).length ? 'kamera' : 'saat'} /></span>
            <span class="ne"><b>${tarihYaz(x.tarih)}</b><small>${once ? `+${m3Yaz(x.deger - once.deger)} · ${Math.round((Date.parse(x.tarih) - Date.parse(once.tarih)) / 864e5)} ${c3('gün', 'days', 'дн.')}` : c3('ilk okuma', 'first reading', 'первое показание')}${x.k.notlar ? ` · ${x.k.notlar}` : ''}</small></span>
            <span class="miktar">${okumaYaz(x.deger)}</span></li>`;
        })}</ul>`
        : html`<${BosDurum} ikon="saat" baslik=${c3('Henüz okuma yok', 'No readings yet', 'Показаний пока нет')} aciklama=${sayac === 'teras'
          ? c3('Terastaki DESBAŞ sayacının fotoğrafından değeri girin.', 'Enter the value from the photo of the DESBAŞ meter on the terrace.', 'Внесите значение по фото счётчика DESBAŞ на террасе.')
          : c3('Ana su sayacımızın fotoğrafından değeri girin.', 'Enter the value from the photo of our main water meter.', 'Внесите значение по фото нашего основного счётчика.')} />`}
    <//>`;
  }

  function Sayaclar() {
    const d = depo();
    const okumaVar = d.kayitlar('okuma').length > 0;
    const eksikler = S.eksikOkumalar(d);
    const satir = S.satirlar(d);
    const mut = S.mutabakatlar(d, satir.slice(-12)).reverse();
    const kontrol = okumaVar ? mut.filter((x) => x.m.durum !== 'eksik' || x.m.eksik.length < 2) : [];
    const fazla = mut.filter((x) => S.itirazEdilir(x.m)).reverse();
    const buAy = bugun().slice(0, 7);
    const aylar = Array.from({ length: 12 }, (_, i) => S.ayKaydir(buAy, i - 12));
    const grafik = aylar.map((ay) => ({ ay, ana: S.sayacAylik(d, 'ana', ay), teras: S.sayacAylik(d, 'teras', ay) }));
    const toplamFazla = fazla.reduce((t, x) => t + x.m.fazlaUsd, 0);
    return html`<${K.Selam} baslik=${c3('Sayaçlar', 'Meters', 'Счётчики')} sag=${html`${okumaVar && html`<button class="d" onClick=${() => excelOkumalar(d)}><${Ikon} ad="indir" boyut=${15} />Excel</button>`}<${OkumaDugmesi} />`}>
        ${c3('Terastaki DESBAŞ sayacı (güneş paneli yıkama) ana sayacımızın arkasına sıralı bağlı; suyu bizim sayaçtan geçer. Bize düşen tüketim ana − teras. Personelin attığı fotoğraflardan her ayın başı ve sonu iki sayacı girin; fatura teras suyunu da içeriyorsa burada işaretlenir.',
          'The DESBAŞ meter on the terrace (solar panel washing) is connected in series behind our main meter; its water passes through ours. Our consumption is main − terrace. Enter both meters at the start and end of every month from the photos staff send; if a bill includes the terrace water it is flagged here.',
          'Счётчик DESBAŞ на террасе (мойка солнечных панелей) подключён последовательно за нашим основным; его вода проходит через наш счётчик. Наше потребление = основной − терраса. Вносите оба счётчика в начале и конце каждого месяца по фото от персонала; если счёт включает воду террасы, это отмечается здесь.')}<//>
      ${fazla.length > 0 && html`<div class="uyari-kutu kritik ks-itiraz-serit"><${Ikon} ad="uyari" />
        <span>${m3('{0} faturada teras suyu bize yansıtılmış: fazladan {1} m³ ≈ {2}.', 'Terrace water billed to us on {0} bills: an extra {1} m³ ≈ {2}.', 'Вода террасы выставлена нам в {0} счетах: лишние {1} м³ ≈ {2}.', fazla.length, kesirli(fazla.reduce((t, x) => t + x.m.fazla, 0)), usd(toplamFazla, 2))}</span>
        ${yaz() && html`<button class="d" onClick=${() => itirazAc(fazla)}><${Ikon} ad="belge" boyut=${15} />${fazla.length > 1 ? c3('Hepsi için itiraz metni', 'Objection text for all', 'Претензия по всем') : c3('İtiraz metni', 'Objection text', 'Претензия')}</button>`}</div>`}
      <div class="tz-izgara">
        <div class="tz-sutun">
          <${K.Kart} baslik=${c3('Aylık sayaç tüketimi (m³) · son 12 ay', 'Monthly meter consumption (m³) · last 12 months', 'Потребление по счётчикам (м³) · 12 мес.')}>
            <div class="ks-sayac-grafik"><${Sutunlar} lejant=${S.SAYACLAR.map((s) => [sayacKisa(s), SAYAC_RENK[s]])} olcekYaz=${(n) => K.sayiYaz(n)} veri=${grafik.map((x) => ({ anahtar: x.ay, ad: cevir(S.AY_KISA[+x.ay.slice(5, 7) - 1]), a: x.ana || 0, b: x.teras || 0,
              ipucu: `${S.ayAdi(x.ay)}: ${sayacKisa('ana')} ${x.ana == null ? '—' : m3Yaz(x.ana)} · ${sayacKisa('teras')} ${x.teras == null ? '—' : m3Yaz(x.teras)}${x.ana != null && x.teras != null ? ` · ${c3('bize düşen', 'ours', 'наше')} ${m3Yaz(x.ana - x.teras)}` : ''}` }))} /></div>
            <p class="soluk kucuk" style="margin:10px 0 0">${c3('Ay tüketimi önceki ayın son günü ile bu ayın son günü arasındaki farktır (faturanın okuma aralığı gibi).', 'A month’s consumption is the difference between the last day of the previous month and the last day of this month (like the bill’s reading period).', 'Потребление за месяц — разница между последним днём прошлого и текущего месяца (как в счёте).')}</p>
          <//>
          <${K.Kart} baslik=${c3('Fatura kontrolü', 'Bill check', 'Проверка счетов')} sag=${html`<span class="soluk kucuk">${c3('son 12 fatura', 'last 12 bills', 'последние 12 счетов')}</span>`}>
            ${!satir.length ? html`<${BosDurum} ikon="fatura" baslik=${cevir('Kayıt yok')} aciklama=${c3('Faturalar girildikçe sayaçlarla karşılaştırılır.', 'Bills are compared with the meters as they are entered.', 'Счета сравниваются со счётчиками по мере внесения.')} />`
              : !okumaVar ? html`<${BosDurum} ikon="saat" baslik=${c3('Okuma yok', 'No readings', 'Нет показаний')} aciklama=${c3('İki sayacın okumaları girilince her fatura “ana − teras” ile karşılaştırılır.', 'Once both meters have readings, every bill is compared with “main − terrace”.', 'Когда есть показания обоих счётчиков, каждый счёт сравнивается с «основной − терраса».')} />`
              : html`<ul class="ks-mutlar">${kontrol.map((x) => html`<${MutabakatSatiri} key=${x.s.k.id} x=${x} />`)}</ul>
                ${kontrol.length < mut.length && html`<p class="soluk kucuk" style="margin:8px 0 0">${m3('{0} eski faturanın dönemine ait okuma yok; geçmiş okumalar girildikçe listeye eklenir.', '{0} older bills have no readings for their period; they appear as past readings are entered.', 'Для {0} старых счетов нет показаний; они появятся по мере ввода прошлых показаний.', mut.length - kontrol.length)}</p>`}`}
          <//>
        </div>
        <div class="tz-sutun">${S.SAYACLAR.map((s) => html`<${SayacKarti} key=${s} d=${d} sayac=${s} eksikler=${eksikler} />`)}</div>
      </div>`;
  }

  /* ---------------- Rapor: yılın hikâyesi ---------------- */
  const ayHarfi = (i) => cevir(S.AY_KISA[i]).charAt(0);
  /* Ay ay maliyet: her ay bir sütun (alt su, üst atık su), üstünde tutar; arkadaki soluk çerçeve geçen yılın aynı ayı. */
  function AylikMaliyet({ o, gecen }) {
    const en = Math.max(1e-9, ...o.aylar.map((x) => x.usd), ...(gecen ? gecen.aylar.map((x) => x.usd) : []));
    const SOL = 6, GEN = 344, ALT = 176, YUK = 140;
    const adim = (GEN - SOL) / 12, w = adim * 0.56;
    const h = (v) => (v > 0 ? Math.max(1.5, (v / en) * YUK) : 0);
    return html`<svg class="en-aylik ks-aylik" viewBox="0 0 350 206" role="img" aria-label=${c3('Ay ay su maliyeti', 'Monthly water cost', 'Затраты на воду по месяцам')}>
      <line class="en-aylik-taban" x1=${SOL} x2=${GEN} y1=${ALT} y2=${ALT} />
      ${o.aylar.map((x, i) => {
        const cx = SOL + adim * i + adim / 2, su = h(x.su), at = h(x.usd) - su, g = gecen ? gecen.aylar[i].usd : 0;
        const ipucu = `${S.ayAdi(x.ay)}: ${x.n ? `${m3Yaz(x.m3)} · ${usd(x.usd, 2)}` : cevir('kayıt yok', 'no record')}${g ? ` · ${cevir('geçen yıl')} ${usd(g, 2)}` : ''}`;
        return html`<g class=${'en-aylik-sutun' + (x === o.enCok && x.m3 > 0 ? ' tepe' : '')}><title>${ipucu}</title>
          <rect class="alan" x=${cx - adim / 2} y="0" width=${adim} height=${ALT + 26} />
          ${g > 0 && html`<rect class="gecen" x=${(cx - w / 2 - 3).toFixed(1)} y=${(ALT - h(g)).toFixed(1)} width=${(w + 6).toFixed(1)} height=${h(g).toFixed(1)} rx="3" />`}
          ${su > 0 && html`<rect class="el" x=${(cx - w / 2).toFixed(1)} y=${(ALT - su).toFixed(1)} width=${w.toFixed(1)} height=${su.toFixed(1)} rx=${at > 0 ? 0 : 3} />`}
          ${at > 0 && html`<rect class="gz" x=${(cx - w / 2).toFixed(1)} y=${(ALT - su - at).toFixed(1)} width=${w.toFixed(1)} height=${at.toFixed(1)} rx="3" />`}
          ${x.n ? html`<text class="en-aylik-deger" x=${cx} y=${(ALT - Math.max(su + at, g > 0 ? h(g) : 0) - 5).toFixed(1)}>${usd(x.usd)}</text>` : html`<text class="en-aylik-deger bos" x=${cx} y=${(ALT - (g > 0 ? h(g) : 0) - 5).toFixed(1)}>–</text>`}
          <text class="en-aylik-ay" x=${cx} y=${ALT + 16}>${cevir(S.AY_KISA[i])}</text>
        </g>`;
      })}
    </svg>`;
  }
  /* Yıl yarışı: her yılın Ocak'tan itibaren birikmiş m³'ü; seçili yıl kalın. */
  function YilYarisi({ d, secili }) {
    const seriler = S.yaris(d, 'm3');
    const en = Math.max(1e-9, ...seriler.flatMap((s) => s.noktalar));
    const X = (i) => 44 + i * (262 / 11), Y = (v) => 168 - (v / en) * 148;
    return html`<svg class="en-yaris" viewBox="0 0 330 196" role="img" aria-label=${c3('Yıllara göre birikmiş su tüketimi', 'Cumulative water use by year', 'Накопленное потребление воды по годам')}>
      ${[0, 0.5, 1].map((k) => html`<g><line class="en-yaris-izgara" x1="44" x2="310" y1=${Y(en * k)} y2=${Y(en * k)} /><text class="en-yaris-olcek" x="40" y=${Y(en * k) + 3}>${k ? K.sayiYaz(en * k) : '0'}</text></g>`)}
      ${S.AY_KISA.map((_, i) => html`<text class="en-yaris-ay" x=${X(i)} y="186">${ayHarfi(i)}</text>`)}
      ${seriler.map((s) => {
        const son = s.noktalar.length - 1, sec = s.yil === secili;
        return html`<g class=${sec ? 'secili' : ''} key=${s.yil}><title>${s.yil}: ${m3Yaz(s.noktalar[son])}</title>
          <polyline points=${s.noktalar.map((v, i) => `${X(i)},${Y(v).toFixed(1)}`).join(' ')} />
          <circle cx=${X(son)} cy=${Y(s.noktalar[son]).toFixed(1)} r=${sec ? 4 : 2.5} />
          <text class="en-yaris-ad" x=${Math.min(X(son) + 6, 272)} y=${(Y(s.noktalar[son]) - 7).toFixed(1)}>${sec ? `${s.yil} · ${m3Yaz(s.noktalar[son])}` : s.yil}</text>
        </g>`;
      })}
    </svg>`;
  }

  function Rapor() {
    const d = depo();
    const yillar = S.yillar(d);
    const [secili, setSecili] = useState('');
    if (!yillar.length) return html`<${K.Selam} baslik=${cevir('Rapor')}>${cevir('Kayıt girildikçe yılın özeti burada oluşur.')}<//><${K.Kart}><${BosDurum} ikon="rapor" baslik=${cevir('Kayıt yok')} /><//>`;
    const yil = yillar.some((y) => y.yil === secili) ? secili : yillar[yillar.length - 1].yil;
    const o = S.yilOzeti(d, yil);
    const gecen = S.yilOzeti(d, String(+yil - 1));
    const donem = o.sonAy === 11 ? cevir('bütün yıl') : `${cevir(S.AY_ADLARI[0])}–${cevir(S.AY_ADLARI[o.sonAy])}`;
    const t = o.toplam;
    const teras = S.terasOzeti(d, yil);
    const fark = o.m3Degisim == null ? '' : Math.abs(o.m3Degisim) < 0.005 ? cevir('; geçen yılın aynı dönemiyle aynı')
      : NT.dil.m(o.m3Degisim < 0 ? '; geçen yılın aynı dönemine göre %{0} daha az' : '; geçen yılın aynı dönemine göre %{0} daha fazla', K.sayiYaz(Math.abs(o.m3Degisim) * 100));
    return html`<${K.Selam} baslik=${cevir('Rapor')} sag=${html`<button class="d" onClick=${() => excelAylik(d)}><${Ikon} ad="indir" boyut=${15} />Excel</button>`}>
        ${c3('Yılın hikâyesi: ne kadar su kullanıldı, hangi aylar ağır bastı, atık su fiyatı nasıl değişti. Ay ay döküm Excel çıktısındadır.', 'The year’s story: how much water was used, which months weighed most, how the waste water price moved. The monthly breakdown is in the Excel export.', 'История года: сколько воды израсходовано, какие месяцы выделялись, как менялась цена стоков. Помесячная разбивка — в выгрузке Excel.')}<//>
      <div class="en-yil-cipler" role="group" aria-label=${cevir('Yıl')}>${[...yillar].reverse().map((y) => html`<button type="button" class=${'en-yil-cip' + (y.yil === yil ? ' secili' : '')} aria-pressed=${y.yil === yil} onClick=${() => setSecili(y.yil)}>${y.yil}</button>`)}</div>
      <div class="en-hikaye"><small>${yil} · ${donem}</small>
        <b>${m3('{0} su kullanıldı, {1} ödendi', '{0} of water used, {1} paid', 'Израсходовано {0} воды, оплачено {1}', m3Yaz(t.m3), usd(t.usd))}${fark}.</b>
        <span>${m3('Atık suyun payı %{0}', 'Waste water share {0}%', 'Доля стоков {0}%', K.sayiYaz((o.atikPay || 0) * 100))} · ${fiyatYaz(o.fiyat)} · ${NT.dil.m('{0} fatura', t.n)}</span></div>
      <div class="en-rapor-izgara">
        <${K.Kart} baslik=${cevir('Ay ay maliyet')} sag=${html`<span class="gr-lejant">${LEJANT.map(([ad, renk]) => html`<span><i class="gr-kare" style=${{ background: renk }} />${ad}</span>`)}${gecen && html`<span><i class="en-gecen-kare" />${cevir('geçen yıl')}</span>`}</span>`}>
          <${AylikMaliyet} o=${o} gecen=${gecen} />
          <p class="soluk kucuk en-not">${c3('Sütunun altı su, üstü atık su; üstündeki rakam o ayın toplamı. Arkadaki soluk sütun geçen yılın aynı ayı.', 'The bottom of each bar is water, the top waste water; the number is the month’s total. The faint bar behind is the same month last year.', 'Нижняя часть столбца — вода, верхняя — стоки; число — итог месяца. Бледный столбец — тот же месяц прошлого года.')}</p>
        <//>
        <${K.Kart} baslik=${cevir('Yıl yarışı')}>
          <${YilYarisi} d=${d} secili=${yil} />
          <p class="soluk kucuk en-not">${c3('Yıl başından birikmiş tüketim (m³). Çizgi ne kadar alçaksa yıl o kadar tasarruflu gidiyor.', 'Cumulative consumption since the start of the year (m³). The lower the line, the more economical the year.', 'Накопленное с начала года потребление (м³). Чем ниже линия, тем экономнее год.')}</p>
        <//>
      </div>
      <div class="en-one-cikan">
        <div><small>${c3('En çok su kullanılan ay', 'Highest-use month', 'Месяц с наибольшим расходом')}</small><b>${S.ayAdi(o.enCok.ay)} · ${m3Yaz(o.enCok.m3)}</b><span>${usd(o.enCok.usd, 2)}</span></div>
        <div><small>${c3('En az su kullanılan ay', 'Lowest-use month', 'Месяц с наименьшим расходом')}</small><b>${S.ayAdi(o.enAz.ay)} · ${m3Yaz(o.enAz.m3)}</b><span>${usd(o.enAz.usd, 2)}</span></div>
        ${o.atikBirim
          ? html`<div><small>${c3('Atık su birim fiyatı (faturadan)', 'Waste water unit price (from bills)', 'Цена стоков (по счетам)')}</small><b>$${K.sayiYaz(o.atikBirim.en, 2)} – $${K.sayiYaz(o.atikBirim.enYuksek, 2)}</b><span>${m3('son fatura ${0}/m³; su fiyatı sabit kalabilir', 'last bill ${0}/m³; the water price may stay fixed', 'последний счёт ${0}/м³; цена воды может не меняться', K.sayiYaz(o.atikBirim.son, 2))}</span></div>`
          : html`<div><small>${c3('Birim fiyat', 'Unit price', 'Цена')}</small><b>${fiyatYaz(o.fiyat)}</b><span>${c3('su + atık su', 'water + waste water', 'вода + стоки')}</span></div>`}
        ${teras.kontrol > 0 && html`<a href="#/sayaclar" class=${teras.yansitilan ? 'ks-teras-ozet kritik' : 'ks-teras-ozet'}><small>${c3('Teras sayacı (DESBAŞ panel yıkama)', 'Terrace meter (DESBAŞ panel washing)', 'Счётчик террасы (мойка панелей DESBAŞ)')}</small>
          <b>${m3Yaz(teras.teras)}</b><span>${teras.yansitilan
            ? m3('{0} faturada bize yansıtılmış: +{1} ≈ {2}', 'billed to us on {0} bills: +{1} ≈ {2}', 'выставлено нам в {0} счетах: +{1} ≈ {2}', teras.yansitilan, m3Yaz(teras.fazlaM3), usd(teras.fazlaUsd, 2))
            : m3('{0} faturada düşülmüş', 'deducted on {0} bills', 'вычтено в {0} счетах', teras.kontrol)}</span></a>`}
      </div>`;
  }

  /* ---------------- Ayarlar ---------------- */
  function SuAyarlari() {
    const d = depo();
    const [f, setF] = useState(() => { const a = S.ayar(d); return { tedarikci: a.tedarikci, tesisat: a.tesisat }; });
    const s = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
    async function kaydet() {
      await d.kaydet([{ c: 'ayar', k: 'genel', v: { tedarikci: f.tedarikci.trim(), tesisat: f.tesisat.trim() } }]);
      bildir(c3('Kullanma Suyu ayarları kaydedildi.', 'Utility Water settings saved.', 'Настройки «Техническая вода» сохранены.'));
    }
    return html`<${K.AyarKarti} baslik=${c3('Tedarikçi ve tesisat', 'Supplier and installation', 'Поставщик и установка')} aciklama=${cevir('Bu sistemi kullanan herkes için ortaktır.')} sag=${yaz() && html`<button class="d ana-d kucuk-d" onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${cevir('Kaydet')}</button>`}>
      <div class="form-izgara">
        <${Alan} etiket=${cevir('Tedarikçi')} sinif="s6"><input class="girdi" value=${f.tedarikci} onInput=${s('tedarikci')} placeholder="DESBAŞ" /><//>
        <${Alan} etiket=${NT.ui.ALAN_ADLARI.tesisat} sinif="s6" ipucu=${c3('Yazılırsa farklı tesisatın faturası onayda uyarı verir (ör. 4-022_3289).', 'If set, a bill for another installation shows a warning (e.g. 4-022_3289).', 'Если указан, счёт другой установки вызовет предупреждение (напр. 4-022_3289).')}>
          <input class="girdi" value=${f.tesisat} onInput=${s('tesisat')} /><//>
      </div>
    <//>`;
  }
  function Ayarlar() {
    return html`<${K.AyarlarSayfasi} cop=${{ kayit: { ad: c3('Su faturası kaydı', 'Water bill record', 'Запись счёта за воду'), ozet: (r) => `${r.tarih ? S.ayAdi(r.tarih.slice(0, 7)) : ''} · ${m3Yaz(r.m3)} · ${usd(sayi(r.tutar), 2)}` },
      okuma: { ad: c3('Sayaç okuması', 'Meter reading', 'Показание счётчика'), ozet: (r) => `${sayacKisa(r.sayac)} · ${r.tarih ? tarihYaz(r.tarih) : ''} · ${okumaYaz(r.deger)}` } }}><${SuAyarlari} /><//>`;
  }

  /* ---------------- Excel ---------------- */
  const metin = (v, hiza) => ({ v: v ?? '', tur: 'metin', hiza });
  const tarihH = (v) => (v ? { v, tur: 'tarih' } : metin(''));
  const sayiH = (v) => (v === '' || v == null ? metin('') : { v: Number(v) || 0, tur: 'sayi' });
  const yuvarla = (n, b = 4) => (n == null ? null : Math.round(n * 10 ** b) / 10 ** b);
  function excelKayitlar(liste) {
    K.excel(`kullanma-suyu-kayitlari-${bugun()}.xlsx`, {
      sayfa: 'Kullanma suyu',
      sutunlar: [14, 12, 14, 10, 11, 11, 11, 10, 10, 10, 12, 12, 8, 34, 18].map((genislik) => ({ genislik })),
      baslik: ['No', 'Tarih', 'Dönem', 'Tüketim m³', 'Su USD', 'Atık su USD', 'Toplam USD', '$/m³', 'Su $/m³', 'Atık $/m³', 'İlk okuma', 'Son okuma', 'Belge', 'Not', 'Giren'],
      satirlar: liste.map((x) => { const f = x.k.fatura || {}; const s1 = (f.sayaclar || [])[0] || {};
        return { hucreler: [metin(x.k.no || ''), tarihH(x.k.tarih), metin(S.ayAdi(x.ay)), sayiH(x.m3), sayiH(x.su), sayiH(x.atik), sayiH(x.usd), sayiH(yuvarla(x.fiyat)),
          sayiH(f.suBirim ?? null), sayiH(f.atikBirim ?? null), sayiH(s1.suIlk ?? null), sayiH(s1.suSon ?? null), metin((x.k.belge || []).length ? 'Var' : 'Yok'), metin(x.k.notlar || '', 'sol'), metin(x.k._olusturan || x.k._degistiren || '')] }; }),
    });
  }
  function excelAylik(d) {
    K.excel(`kullanma-suyu-aylik-${bugun()}.xlsx`, {
      sayfa: 'Kullanma suyu aylık',
      sutunlar: [14, 12, 12, 12, 12, 10, 12].map((genislik) => ({ genislik })),
      baslik: ['Dönem', 'Tüketim m³', 'Su USD', 'Atık su USD', 'Toplam USD', '$/m³', 'Litre/gün'],
      satirlar: S.aylar(d).map((x) => ({ hucreler: [metin(S.ayAdi(x.ay)), sayiH(x.m3), sayiH(yuvarla(x.su, 2)), sayiH(yuvarla(x.atik, 2)), sayiH(yuvarla(x.usd, 2)),
        sayiH(x.m3 > 0 ? yuvarla(x.usd / x.m3) : null), sayiH(x.gun > 0 ? Math.round((x.m3 / x.gun) * 1000) : null)] })),
    });
  }

  function excelOkumalar(d) {
    const l = S.SAYACLAR.flatMap((s) => S.okumalar(d, s).map((x, i, a) => ({ s, x, once: a[i - 1] }))).sort((p, q) => (p.x.tarih < q.x.tarih ? -1 : p.x.tarih > q.x.tarih ? 1 : p.s < q.s ? -1 : 1));
    K.excel(`kullanma-suyu-sayac-okumalari-${bugun()}.xlsx`, {
      sayfa: 'Sayaç okumaları',
      sutunlar: [12, 30, 12, 14, 8, 8, 34, 18].map((genislik) => ({ genislik })),
      baslik: ['Tarih', 'Sayaç', 'Değer m³', 'Öncekinden m³', 'Gün', 'Foto', 'Not', 'Giren'],
      satirlar: l.map(({ s, x, once }) => ({ hucreler: [tarihH(x.tarih), metin(S.sayacAdi(s), 'sol'), sayiH(x.deger), sayiH(once ? yuvarla(x.deger - once.deger, 2) : null),
        sayiH(once ? Math.round((Date.parse(x.tarih) - Date.parse(once.tarih)) / 864e5) : null), metin((x.k.belge || []).length ? 'Var' : 'Yok'), metin(x.k.notlar || '', 'sol'), metin(x.k._olusturan || x.k._degistiren || '')] })),
    });
  }

  /* ---------------- Arama ---------------- */
  function arama(d, q) {
    return S.satirlar(d).filter((x) => ara(`${x.k.no || ''} ${S.ayAdi(x.ay)} ${x.k.notlar || ''}`, q)).reverse()
      .map((x) => ({ tur: SU, ad: `${x.k.no || ''} · ${S.ayAdi(x.ay)}`, ek: `${m3Yaz(x.m3)} · ${usd(x.usd, 2)}`, fn: () => kayitAc(x.k) }));
  }

  NT.kullanmasuUI = { KayitFormu, OkumaFormu, Sutunlar };
  K.calistir({
    sekmeler: [
      { id: 'genel', ad: 'Genel Bakış', ikon: 'ozet' },
      { id: 'kayitlar', ad: 'Kayıtlar', ikon: 'dolum', sayac: (d) => S.eksikAy(d) },
      { id: 'sayaclar', ad: c3('Sayaçlar', 'Meters', 'Счётчики'), ikon: 'saat', sayac: (d) => S.eksikOkumalar(d).length + S.mutabakatlar(d, S.satirlar(d).slice(-12)).filter((x) => S.itirazEdilir(x.m)).length },
      { id: 'rapor', ad: 'Rapor', ikon: 'rapor' },
      { id: 'ayarlar', ad: 'Ayarlar', ikon: 'ayar' },
    ],
    sayfalar: { genel: GenelBakis, kayitlar: Kayitlar, sayaclar: Sayaclar, rapor: Rapor, ayarlar: Ayarlar },
    eylemler: [{ ad: c3('Kayıt ekle', 'Add record', 'Добавить запись'), alt: c3('Kullanma suyu faturası', 'Utility water bill', 'Счёт за техническую воду'), ikon: 'arti', tus: 'K', fn: yeniKayit },
      { ad: c3('Okuma ekle', 'Add reading', 'Добавить показание'), alt: c3('Ana ya da teras sayacı', 'Main or terrace meter', 'Основной или террасный счётчик'), ikon: 'saat', tus: 'O', fn: () => yeniOkuma() }],
    arama,
    uzakKoleksiyonlar: ['kayit', 'okuma'],
  });
})();
