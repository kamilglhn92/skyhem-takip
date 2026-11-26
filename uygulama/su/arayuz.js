/* İçme Suyu — arayüz: genel bakış, siparişler, faturalar (ay sonu kontrol), fiyatlar, ayarlar. */
(function () {
  'use strict';
  const NT = window.NT;
  const cevir = NT.dil.t;
  const { html, useState } = window.htmPreact;
  const { Ikon, Modal, Alan, AdetGirdi, BosDurum, Ekler, BelgeKutusu, GecmisBolumu, KisiSec, bildir, onayla } = NT.ui;
  /* Su fişi bu tarihten sonraki teslimatlarda beklenir; eski teslimatların fişi yok. */
  const FIS_BASLANGIC = '2026-11-05';
  const fisEksik = (t) => t.tarih >= FIS_BASLANGIC && !(t.fisBelge || []).length;
  const K = NT.kabuk;
  const S = NT.su;
  const { bugun, uid, sayi, tarihYaz, gunFarki, ara, AYLAR } = NT.c;
  const b = NT.baglanti;
  const depo = () => b.depo;
  const lt = (n) => `${K.sayiYaz(n)} L`;
  const tl = (n) => `${K.sayiYaz(n, Math.abs(n - Math.round(n)) > 0.004 ? 2 : 0)} ₺`;
  const isaretli = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + tl(Math.abs(n));
  const adetYazi = (x) => S.URUNLER.filter((u) => sayi(x[u.id]) > 0).map((u) => `${sayi(x[u.id])} ${cevir(u.birim)}`).join(' + ') || '—';

  Object.assign(NT.ui.ALAN_ADLARI, {
    damacana: 'Damacana', bardak: 'Bardak su (koli)', limonata: 'Limonata (koli)', kisi: 'Kişi', fisBelge: 'Su fişi', siparis: 'Sipariş', kdv: 'KDV (%)', aciklama: 'Açıklama', kapandi: 'Kalanı kapatıldı', kapanisNot: 'Kapanış notu',
    tutar: 'Fatura tutarı', faturaNo: 'Fatura no', faturaTarihi: 'Fatura tarihi', ay: 'Dönem', tedarikci: 'Su firması', mesaj: 'WhatsApp mesajı',
    koliBardak: 'Koli içi bardak', bardakMl: 'Bardak (ml)', damacanaL: 'Damacana (L)',
  });
  NT.ui.DEGER_YAZ.siparis = (v) => depo()?.kayit('siparis', v)?.no || v;
  NT.ui.DEGER_YAZ.ay = (v) => S.ayAdi(v);

  /* ---------------- Çizimler: damacana ve bardak su kolisi ---------------- */
  const R = { s: 'var(--bilgi)', f: 'color-mix(in srgb, var(--bilgi) 30%, var(--yuzey))', z: 'var(--yuzey)', k: 'color-mix(in srgb, var(--bilgi) 75%, var(--murekkep))' };
  function Cizim({ tur, boyut = 1 }) {
    if (!['damacana', 'bardak', 'limonata'].includes(tur)) return null;
    return html`<span class=${'su-cizim nt-su-resim nt-su-' + tur} aria-hidden="true" style=${{ width: 34 * boyut, height: 42 * boyut }}></span>`;
  }

  /* ---------------- Durum ---------------- */
  const ROZET = { Bekliyor: ['kritik', 'saat'], 'Kısmi geldi': ['mor', 'uyari'], Geldi: ['iyi', 'daire_tik'], Kapatıldı: ['', 'tik'], İptal: ['yok', 'kapat'] };
  function DurumRozeti({ ad }) {
    const [r, ik] = ROZET[ad] || ['', 'bilgi'];
    return html`<span class=${'rozet ' + r}><${Ikon} ad=${ik} />${cevir(ad)}</span>`;
  }
  function KontrolRozeti({ x, buAy }) {
    if (x.kontrol === 'esit') return html`<span class="rozet iyi"><${Ikon} ad="daire_tik" />${cevir("Eşleşiyor")}</span>`;
    if (x.kontrol === 'fark') return html`<span class="rozet yok"><${Ikon} ad="uyari" />${cevir("Fark var")}</span>`;
    if (x.kontrol === 'bekliyor') return x.ay === buAy ? html`<span class="rozet bilgi"><${Ikon} ad="saat" />${cevir("Ay sürüyor")}</span>` : html`<span class="rozet kritik"><${Ikon} ad="fatura" />${cevir("Fatura bekleniyor")}</span>`;
    return html`<span class="soluk">—</span>`;
  }

  /* Bir sebep sorup onaylayan küçük pencere (iptal, kalanı kapatma). */
  function NedenPenceresi({ baslik, aciklama, evet, placeholder, tehlike, tamam, kapat }) {
    const [neden, setNeden] = useState('');
    return html`<${Modal} dar baslik=${baslik} kapat=${kapat} alt=${html`<button class="d hayalet" onClick=${kapat}>${cevir("Vazgeç")}</button>
      <button class=${'d ' + (tehlike ? 'tehlike' : 'ana-d')} onClick=${async () => { await tamam(neden.trim()); kapat(); }}>${cevir(evet)}</button>`}>
      <div class="modal-ic"><p style="margin:0 0 12px">${cevir(aciklama)}</p>
        <${Alan} etiket=${cevir("Not (isteğe bağlı)")}><input class="girdi" value=${neden} onInput=${(e) => setNeden(e.target.value)} autofocus placeholder=${cevir(placeholder)} /><//></div>
    <//>`;
  }
  function iptalEt(s) {
    K.ac(NedenPenceresi, {
      baslik: NT.dil.m('{0} iptal edilsin mi?', s.no), aciklama: 'Kayıt silinmez; Siparişler › İptal’de kalır, hesaba girmez.', evet: 'İptal et', tehlike: true, placeholder: 'Örn: Yanlışlıkla verildi',
      tamam: async (neden) => { await depo().kaydet([{ c: 'siparis', k: s.id, v: { iptal: true, iptalNeden: neden, iptalTarihi: bugun() } }]); bildir(NT.dil.m("{0} iptal edildi.", s.no)); },
    });
  }
  function kalaniKapat(s) {
    const x = S.durum(depo(), s);
    K.ac(NedenPenceresi, {
      baslik: NT.dil.m('{0}: kalan gelmeyecek mi?', s.no), aciklama: NT.dil.m('Bekleyen {0} gelmeyecek olarak işaretlenir ve sipariş kapanır. Gelenler hesapta kalır.', adetYazi(x.kalan)), evet: 'Siparişi kapat', placeholder: 'Örn: Kalanı bir sonraki siparişe eklendi',
      tamam: async (neden) => { await depo().kaydet([{ c: 'siparis', k: s.id, v: { kapandi: true, kapanisNot: neden } }]); bildir(NT.dil.m("{0} kapatıldı.", s.no)); },
    });
  }

  /* ---------------- Sipariş kartı ---------------- */
  function SiparisKarti({ s }) {
    const d = depo();
    const x = S.durum(d, s);
    const f = S.fiyatBul(d, s.tarih);
    const miktar = x.acik ? s : x.gelen;
    const tutar = S.URUNLER.reduce((t, u) => t + sayi(miktar[u.id]) * sayi(f && f[u.id]), 0) * (1 + sayi(f && f.kdv) / 100);
    const gun = gunFarki(s.tarih || bugun(), bugun());
    const bilgi = s.iptal ? `${cevir('İptal edildi')} · ${s.iptalNeden || cevir('Neden yazılmamış')}` : x.acik ? (gun <= 0 ? cevir('Bugün sipariş edildi') : NT.dil.m('{0} gündür bekleniyor', gun))
      : x.ad === 'Kapatıldı' ? `${cevir('Kapatıldı', 'Closed')} · ${s.kapanisNot ? cevir(s.kapanisNot) : cevir('kalanı gelmedi', 'remainder not delivered')}` : `${cevir('Geldi')} ${tarihYaz(x.son)}`;
    return html`<div class="tz-gonderi su-kart" style=${s.iptal ? 'opacity:.72' : ''}>
      <div class="bas"><span class="etiket-kod">${s.no}</span><span class="firma" onClick=${() => siparisAc(s)}>${tarihYaz(s.tarih)}</span><${DurumRozeti} ad=${x.ad} />
        <span class=${'gun' + (x.acik && gun >= 3 ? ' gec' : '')}>${bilgi}</span></div>
      <div class="su-kalemler">${S.URUNLER.filter((u) => sayi(s[u.id]) > 0 || x.gelen[u.id] > 0).map((u) => html`<span class="su-kalem"><${Cizim} tur=${u.id} boyut=${0.75} />
          <span><b>${sayi(s[u.id])} ${cevir(u.birim)}</b> ${cevir(u.ad)}<small>${s.iptal ? cevir("iptal") : x.kalan[u.id] > 0 ? (x.gelen[u.id] ? `${x.gelen[u.id]} geldi · ${x.kalan[u.id]} ${s.kapandi ? 'gelmedi' : 'bekleniyor'}` : s.kapandi ? cevir("gelmedi") : cevir("bekleniyor")) : x.gelen[u.id] > sayi(s[u.id]) ? NT.dil.m("{0} geldi", x.gelen[u.id]) : cevir("tamamı geldi")}</small></span></span>`)}
        <span class="su-toplam">${lt(S.litre(d, miktar))}<small>${tl(tutar)}</small></span></div>
      <div class="alt">
        ${x.acik ? html`<button class="d ana-d kucuk-d" onClick=${() => teslimAc(s)}><${Ikon} ad="tik" boyut=${15} />${cevir("Geldi")}</button>`
          : html`<span class="soluk kucuk">${x.teslimler.length > 1 ? NT.dil.m("{0} teslimatta geldi", x.teslimler.length) : s.notlar || ''}</span>`}
        ${x.teslimler.filter(fisEksik).length > 0 && html`<button class="tz-alarm" style="border:0;cursor:pointer" onClick=${() => teslimAc(s, x.teslimler.find(fisEksik))}><${Ikon} ad="uyari" />${cevir("Su fişi yok")}</button>`}
        <span class="bosluk" />
        ${s.iptal && html`<button class="d hayalet kucuk-d" onClick=${() => depo().kaydet([{ c: 'siparis', k: s.id, v: { iptal: false } }])}><${Ikon} ad="geri" boyut=${15} />${cevir("İptali geri al")}</button>`}
        ${x.acik && !x.teslimler.length && html`<button class="d hayalet kucuk-d" onClick=${() => iptalEt(s)}><${Ikon} ad="kapat" boyut=${15} />${cevir("İptal et")}</button>`}
        ${x.acik && x.teslimler.length > 0 && html`<button class="d hayalet kucuk-d" onClick=${() => kalaniKapat(s)} title=${cevir("Kalan gelmeyecek")}><${Ikon} ad="kapat" boyut=${15} />${cevir("Kalanı kapat")}</button>`}
        ${x.ad === 'Kapatıldı' && html`<button class="d hayalet kucuk-d" onClick=${() => depo().kaydet([{ c: 'siparis', k: s.id, v: { kapandi: false } }])}><${Ikon} ad="geri" boyut=${15} />${cevir("Yeniden aç")}</button>`}
        <button class="d hayalet kucuk-d" onClick=${() => siparisAc(s)}><${Ikon} ad="kalem" boyut=${15} />${cevir("Düzenle")}</button>
      </div>
    </div>`;
  }
  const KartIzgara = ({ liste }) => html`<div class="su-izgara">${liste.map((s) => html`<${SiparisKarti} key=${s.id} s=${s} />`)}</div>`;

  /* Ürün seçimi: çizim + adet */
  function UrunAdet({ u, deger, degis, ipucu, odak }) {
    return html`<div class=${'su-urun' + (sayi(deger) > 0 ? ' secili' : '')}>
      <${Cizim} tur=${u.id} boyut=${1.25} />
      <div class="su-urun-ad"><b>${u.ad}</b><span class="soluk kucuk">${ipucu}</span></div>
      <${AdetGirdi} deger=${deger} degis=${degis} otomatikOdak=${odak} />
      <span class="soluk kucuk su-birim">${u.birim}</span>
    </div>`;
  }

  /* ---------------- Sipariş penceresi (yeni: "Su sipariş et"; kayıtlı: düzenle + teslimatlar) ---------------- */
  function SiparisFormu({ kayit, kapat }) {
    const d = depo();
    const [f, setF] = useState(() => (kayit ? { ...kayit, kisi: kayit.kisi || '', notlar: kayit.notlar || '' } : { tarih: bugun(), kisi: '', ...S.sonAdetler(d), notlar: '' }));
    const [denendi, setDenendi] = useState(false);
    const [mesgul, setMesgul] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const fiyat = S.fiyatBul(d, f.tarih || bugun());
    const tutar = S.URUNLER.reduce((t, u) => t + sayi(f[u.id]) * sayi(fiyat && fiyat[u.id]), 0) * (1 + sayi(fiyat && fiyat.kdv) / 100);
    const bos = !S.URUNLER.some((u) => sayi(f[u.id]) > 0);
    const kisiEksik = (!kayit || kayit.kisi) && !f.kisi.trim();
    const metin = S.whatsappMetni(d, f);
    const x = kayit ? S.durum(d, kayit) : null;
    const a = S.ayar(d);

    async function kaydet(whatsapp) {
      setDenendi(true);
      if (bos || !f.tarih || kisiEksik) return;
      // Pencere tıklamayla aynı anda açılmalı; yoksa tarayıcı açılır pencereyi engeller.
      if (whatsapp) { window.open(S.whatsappAdresi(d, metin), '_blank'); navigator.clipboard?.writeText(metin).catch(() => {}); }
      setMesgul(true);
      try {
        const v = { tarih: f.tarih, kisi: f.kisi.trim(), damacana: sayi(f.damacana), bardak: sayi(f.bardak), limonata: sayi(f.limonata), notlar: f.notlar.trim() };
        if (kayit) {
          await d.kaydet([{ c: 'siparis', k: kayit.id, v }]);
          bildir(NT.dil.m("{0} güncellendi.", kayit.no));
        } else {
          const no = K.yeniNo(d, 'siparis', 'SU', f.tarih);
          await d.kaydet([{ c: 'siparis', k: uid(), v: { no, ...v } }]);
          bildir(NT.dil.m("{0} kaydedildi · {1}{2}", no, S.liste(v), whatsapp ? ' · ' + cevir('mesaj WhatsApp’ta açıldı', 'message opened in WhatsApp') : ''));
        }
        kapat();
      } finally { setMesgul(false); }
    }
    const silFn = async () => {
      if (x && x.teslimler.length && !(await NT.ui.onayla(NT.dil.m('{0} siparişinin {1} teslimatı var; sipariş silinirse bunlar da hesaptan çıkar. Gelmiş bir siparişi silmek yerine düzeltmeniz önerilir.', kayit.no, x.teslimler.length), { baslik: 'Teslimatlı sipariş', evet: 'Yine de sil', tehlike: true }))) return;
      if (await K.sil('siparis', kayit, kayit.no)) kapat();
    };
    return html`<${Modal} genis baslik=${kayit ? NT.dil.m("Sipariş {0}", kayit.no) : cevir("Su sipariş et")} kapat=${kapat} sag=${x && html`<${DurumRozeti} ad=${x.ad} />`}
      alt=${kayit ? html`<${K.FormAlt} kayit=${kayit} sil=${silFn} kapat=${kapat} kaydet=${() => kaydet(false)} mesgul=${mesgul}
          ek=${x.acik && html`<button class="d" onClick=${() => { kapat(); teslimAc(kayit); }}><${Ikon} ad="tik" />${cevir("Geldi")}</button>`} />`
        : html`<button class="d hayalet" onClick=${kapat}>${cevir("Vazgeç")}</button>
          <button class="d" disabled=${mesgul} onClick=${() => kaydet(false)}><${Ikon} ad="tik" />${cevir("Yalnızca kaydet")}</button>
          <button class="d ana-d" disabled=${mesgul} onClick=${() => kaydet(true)}><${Ikon} ad="whatsapp" />${cevir("Kaydet ve WhatsApp’ta gönder")}</button>`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(false); }}>
        <div class="s12 su-urunler">${S.URUNLER.map((u, i) => html`<${UrunAdet} key=${u.id} u=${u} deger=${f[u.id]} degis=${s(u.id)} odak=${!kayit && i === 0}
          ipucu=${x ? (x.gelen[u.id] ? NT.dil.m("{0} geldi", x.gelen[u.id]) : '') : u.id === 'bardak' ? NT.dil.m("Koli içi {0} bardak", a.koliBardak) : u.id === 'limonata' ? cevir("Litre hesabına girmez") : NT.dil.m("{0} litre", a.damacanaL)} />`)}
          ${denendi && bos && html`<div class="hata-yazi">${cevir("En az bir ürün için adet girin.")}</div>`}</div>
        <${Alan} etiket=${cevir("Sipariş tarihi")} sinif="s4" ipucu=${cevir("Fiyat bu tarihe göre alınır")} hata=${denendi && !f.tarih && 'Tarih seçin'}><input class="girdi" type="date" value=${f.tarih} onInput=${(e) => s('tarih')(e.target.value)} /><//>
        <${Alan} etiket=${cevir("Tahmini")} sinif="s8"><div class="girdi su-tahmin">${lt(S.litre(d, f))} · <b>${tl(tutar)}</b>
          <span class="soluk kucuk">${fiyat ? `(damacana ${tl(sayi(fiyat.damacana))}, koli ${tl(sayi(fiyat.bardak))}${sayi(fiyat.limonata) ? `, limonata ${tl(sayi(fiyat.limonata))}` : ''}${sayi(fiyat.kdv) ? `, KDV %${fiyat.kdv}` : ''})` : cevir("(fiyat girilmemiş)")}</span></div><//>
        <${Alan} etiket=${cevir("Siparişi veren")} sinif="s4" hata=${denendi && kisiEksik && 'Kişiyi seçin'}><${KisiSec} etiket=${cevir("Siparişi veren")} deger=${f.kisi} degis=${s('kisi')} liste=${NT.ui.kisiListesi([...d.kayitlar('siparis'), ...d.kayitlar('teslim'), ...d.kayitlar('fatura'), ...d.kayitlar('fiyat')].map((r) => r.kisi))} /><//>
        <${Alan} etiket=${cevir("Not")} sinif="s8"><input class="girdi" value=${f.notlar} onInput=${(e) => s('notlar')(e.target.value)} placeholder=${cevir("Örn: Salı gelecekmiş")} /><//>
        ${!kayit && html`<div class="s12 su-mesaj"><div class="su-mesaj-bas"><${Ikon} ad="whatsapp" boyut=${16} /><b>${cevir("WhatsApp mesajı")}</b>
            <span class="soluk kucuk">${a.tedarikci || cevir("Su firması")}${a.telefon ? ' · ' + a.telefon : cevir(" · numara Ayarlar’da girilmemiş, kişiyi WhatsApp’ta siz seçersiniz")}</span></div>
          <div class="su-balon">${metin}</div></div>`}
        ${kayit && html`<div class="s12 form-bolum">${cevir("Teslimatlar")}</div>
          <div class="s12">${x.teslimler.length ? html`<div class="tablo-kap"><table class="tablo"><thead><tr><th>${cevir("Tarih")}</th><th class="sag">${cevir("Damacana")}</th><th class="sag">${cevir("Bardak koli")}</th><th class="sag">${cevir("Limonata")}</th><th class="sag">${cevir("Litre")}</th><th class="sag">${cevir("Tutar")}</th><th>${cevir("Not")}</th></tr></thead><tbody>
            ${x.teslimler.map((t) => html`<tr class="tik" onClick=${() => teslimAc(kayit, t)}><td>${tarihYaz(t.tarih)}</td><td class="sag sayi">${sayi(t.damacana) || '—'}</td><td class="sag sayi">${sayi(t.bardak) || '—'}</td><td class="sag sayi">${sayi(t.limonata) || '—'}</td>
              <td class="sag sayi">${lt(S.litre(d, t))}</td><td class="sag sayi">${tl(S.teslimTutar(d, t).toplam)}</td><td class="kucuk">${t.notlar || ''}</td></tr>`)}
          </tbody></table></div>` : html`<p class="soluk" style="margin:0">${cevir("Henüz teslimat yok. Su gelince “Geldi” ile işaretleyin.")}</p>`}</div>
          ${(kayit.iptal || kayit.kapandi) && html`<div class="s12 uyari-kutu bilgi"><${Ikon} ad="bilgi" /><span>${kayit.iptal ? NT.dil.m("İptal edildi{0}{1}", kayit.iptalTarihi ? ' · ' + tarihYaz(kayit.iptalTarihi) : '', kayit.iptalNeden ? ' · ' + kayit.iptalNeden : '') : NT.dil.m("Kalanı kapatıldı{0}", kayit.kapanisNot ? ' · ' + kayit.kapanisNot : '')}</span></div>`}
          <${GecmisBolumu} kayit=${kayit} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const siparisAc = (s) => K.ac(SiparisFormu, { kayit: s });
  const yeniSiparis = () => K.ac(SiparisFormu, {});

  /* ---------------- "Geldi": teslimat girişi (kısmi teslim olabilir) ---------------- */
  function TeslimPenceresi({ siparis, kayit, kapat }) {
    const d = depo();
    const x = S.durum(d, siparis);
    // Düzenlemede bu teslimat "daha önce gelen"den düşülür ki kalan doğru görünsün.
    const onceki = (u) => x.gelen[u] - (kayit ? sayi(kayit[u]) : 0);
    const kalanIlk = (u) => Math.max(0, sayi(siparis[u]) - onceki(u));
    const [f, setF] = useState(() => (kayit ? { tarih: kayit.tarih, kisi: kayit.kisi || '', fisBelge: kayit.fisBelge || [], damacana: sayi(kayit.damacana), bardak: sayi(kayit.bardak), limonata: sayi(kayit.limonata), notlar: kayit.notlar || '' }
      : { tarih: bugun(), kisi: '', fisBelge: [], damacana: kalanIlk('damacana'), bardak: kalanIlk('bardak'), limonata: kalanIlk('limonata'), notlar: '' }));
    const [kapatSec, setKapatSec] = useState(false);
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const bos = !S.URUNLER.some((u) => sayi(f[u.id]) > 0);
    const kisiEksik = (!kayit || kayit.kisi) && !f.kisi.trim();
    const eksik = S.URUNLER.filter((u) => sayi(f[u.id]) < kalanIlk(u.id)).map((u) => ({ u, n: kalanIlk(u.id) - sayi(f[u.id]) }));
    async function kaydet() {
      setDenendi(true);
      if (bos || !f.tarih || kisiEksik) return;
      if (!kayit && !f.fisBelge.length && !(await onayla(cevir("Su fişinin görseli yüklenmedi. Yine de kaydedilsin mi?"), { baslik: cevir("Su fişi yok"), evet: cevir("Yine de kaydet") }))) return;
      const v = { siparis: siparis.id, tarih: f.tarih, kisi: f.kisi.trim(), fisBelge: f.fisBelge, damacana: sayi(f.damacana), bardak: sayi(f.bardak), limonata: sayi(f.limonata), notlar: f.notlar.trim() };
      const ops = [{ c: 'teslim', k: kayit ? kayit.id : uid(), v }];
      if (!kayit && kapatSec && eksik.length) ops.push({ c: 'siparis', k: siparis.id, v: { kapandi: true, kapanisNot: 'Kalanı gelmedi' } });
      await d.kaydet(ops);
      const kalanYazi = eksik.map((e) => `${e.n} ${cevir(e.u.birim)}`).join(' + ');
      bildir(kayit ? cevir("Teslimat güncellendi.") : `${siparis.no}: ${S.liste(v)} ${cevir('geldi', 'delivered')}${eksik.length ? (kapatSec ? ' · ' + cevir('sipariş kapatıldı', 'order closed') : ' · ' + NT.dil.m('{0} bekleniyor', kalanYazi)) : ''}.`);
      kapat();
    }
    const silFn = async () => (await K.sil('teslim', kayit, NT.dil.m('{0} teslimatı', tarihYaz(kayit.tarih)))) && kapat();
    return html`<${Modal} baslik=${kayit ? NT.dil.m("Teslimat · {0}", siparis.no) : NT.dil.m("Su geldi · {0}", siparis.no)} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${kayit} sil=${silFn} kapat=${kapat} kaydet=${kaydet} kaydetYazi=${kayit ? cevir("Kaydet") : cevir("Geldi olarak kaydet")} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <div class="s12 soluk">${cevir("Sipariş:")} ${tarihYaz(siparis.tarih)} · ${S.liste(siparis) || '—'}</div>
        <div class="s12 su-urunler">${S.URUNLER.map((u, i) => html`<${UrunAdet} key=${u.id} u=${u} deger=${f[u.id]} degis=${s(u.id)} odak=${i === 0}
          ipucu=${NT.dil.m("Sipariş {0}{1} · kalan {2}", sayi(siparis[u.id]), onceki(u.id) ? ` · ${cevir('önce gelen', 'received earlier')} ${onceki(u.id)}` : '', kalanIlk(u.id))} />`)}
          ${denendi && bos && html`<div class="hata-yazi">${cevir("Gelen adedi yazın.")}</div>`}</div>
        <${Alan} etiket=${cevir("Geliş tarihi")} sinif="s4" ipucu=${cevir("Fatura dönemi bu tarihin ayıdır")} hata=${denendi && !f.tarih && 'Tarih seçin'}><input class="girdi" type="date" value=${f.tarih} onInput=${(e) => s('tarih')(e.target.value)} /><//>
        <${Alan} etiket=${cevir("Not")} sinif="s8"><input class="girdi" value=${f.notlar} onInput=${(e) => s('notlar')(e.target.value)} placeholder=${cevir("Örn: Kalan 5 koli Salı gelecek")} /><//>
        <${Alan} etiket=${cevir("Teslim alan")} sinif="s4" hata=${denendi && kisiEksik && 'Kişiyi seçin'}><${KisiSec} etiket=${cevir("Teslim alan")} deger=${f.kisi} degis=${s('kisi')} liste=${NT.ui.kisiListesi([...d.kayitlar('siparis'), ...d.kayitlar('teslim'), ...d.kayitlar('fatura'), ...d.kayitlar('fiyat')].map((r) => r.kisi))} /><//>
        <div class="s8"><${BelgeKutusu} foto kamera baslik=${cevir("Su fişi")} ekler=${f.fisBelge} degis=${s('fisBelge')} ipucu=${cevir("Su fişinin fotoğrafı")} /></div>
        ${!kayit && eksik.length > 0 && !bos && html`<div class="s12 uyari-kutu kritik"><${Ikon} ad="uyari" /><span>
          ${cevir("Eksik geldi:")} <b>${eksik.map((e) => `${e.n} ${cevir(e.u.birim)}`).join(' + ')}</b> ${cevir("bekleniyor olarak kalacak.")}
          <label style="display:flex;gap:8px;align-items:center;margin-top:6px;cursor:pointer"><input type="checkbox" checked=${kapatSec} onChange=${(e) => setKapatSec(e.target.checked)} />${cevir("Kalanı gelmeyecek — siparişi kapat")}</label></span></div>`}
        ${kayit && html`<${GecmisBolumu} kayit=${kayit} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const teslimAc = (siparis, kayit) => K.ac(TeslimPenceresi, { siparis, kayit });
  /* Hızlı işlem "Su geldi": tek bekleyen sipariş varsa doğrudan açar. */
  function suGeldi() {
    const d = depo();
    const acik = d.kayitlar('siparis').filter((s) => S.acikMi(d, s));
    if (!acik.length) return bildir(cevir("Bekleyen sipariş yok. Önce “Su sipariş et” ile sipariş girin."));
    if (acik.length === 1) return teslimAc(acik[0]);
    location.hash = '#/siparisler';
  }

  /* ---------------- Ay sonu: fatura girişi ve karşılaştırma ---------------- */
  function FaturaPenceresi({ ay, kapat }) {
    const d = depo();
    const x = S.aylar(d).find((y) => y.ay === ay) || { ay, adet: S.bosAdet(), tutar: S.bosAdet(), haric: 0, kdv: 0, toplam: 0, litre: 0, teslimler: [], fatura: null };
    const fk = x.fatura;
    const [f, setF] = useState({ tutar: fk && fk.tutar !== '' && fk.tutar != null ? String(fk.tutar).replace('.', ',') : '', faturaNo: fk?.faturaNo || '', faturaTarihi: fk?.faturaTarihi || '', kisi: fk?.kisi || '', notlar: fk?.notlar || '', ekler: fk?.ekler || [] });
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
    const girildi = String(f.tutar).trim() !== '';
    const fark = girildi ? sayi(f.tutar) - x.toplam : 0;
    /* Tutar girildiyse tarih ve kişi zorunlu; kişisi olmayan eski faturada kişi aranmaz. */
    const tarihEksik = girildi && !f.faturaTarihi && (!fk || fk.faturaTarihi);
    const kisiEksik = girildi && !f.kisi.trim() && (!fk || fk.kisi);
    async function kaydet() {
      setDenendi(true);
      if (tarihEksik || kisiEksik) return;
      await d.kaydet([{ c: 'fatura', k: fk ? fk.id : S.faturaAnahtari(ay), v: { ay, tutar: girildi ? sayi(f.tutar) : '', faturaNo: f.faturaNo.trim(), faturaTarihi: f.faturaTarihi, kisi: f.kisi.trim(), notlar: f.notlar, ekler: f.ekler } }]);
      bildir(!girildi ? NT.dil.m("{0} kaydedildi.", S.ayAdi(ay)) : Math.abs(fark) < 0.01 ? NT.dil.m("{0} faturası eşleşiyor.", S.ayAdi(ay)) : `${S.ayAdi(ay)}: fatura hesaptan ${tl(Math.abs(fark))} ${fark > 0 ? 'fazla' : 'eksik'}.`, Math.abs(fark) >= 0.01 && girildi ? { tur: 'hata' } : {});
      kapat();
    }
    const liste = S.fiyatlar(d);
    return html`<${Modal} genis baslik=${NT.dil.m("{0} · fatura kontrolü", S.ayAdi(ay))} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${fk} sil=${async () => (await K.sil('fatura', fk, NT.dil.m('{0} faturası', S.ayAdi(ay)))) && kapat()} kapat=${kapat} kaydet=${kaydet} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <div class="s12 su-serit">
          ${S.URUNLER.map((u) => html`<div><small>${cevir(u.ad)}</small><b>${x.adet[u.id]} ${u.birim}</b><span>${tl(x.tutar[u.id])}</span></div>`)}
          <div><small>${cevir("Hesaplanan (KDV dahil)")}</small><b>${tl(x.toplam)}</b><span>${x.kdv ? NT.dil.m("KDV {0}", tl(x.kdv)) : cevir("KDV yok")}</span></div>
          <div><small>${cevir("Su")}</small><b>${lt(x.litre)}</b><span>${x.teslimler.length} ${cevir("teslimat")}</span></div>
        </div>
        <${Alan} etiket=${cevir("Fatura tutarı (KDV dahil, ₺)")} sinif="s4" ipucu=${cevir("Gelen faturadaki toplam")}><input class="girdi sayi" inputmode="decimal" value=${f.tutar} onInput=${(e) => s('tutar')(e.target.value)} autofocus placeholder=${K.sayiYaz(x.toplam, 2)} /><//>
        <${Alan} etiket=${cevir("Fatura no")} sinif="s4"><input class="girdi mono" value=${f.faturaNo} onInput=${(e) => s('faturaNo')(e.target.value)} /><//>
        <${Alan} etiket=${cevir("Fatura tarihi")} sinif="s4" hata=${denendi && tarihEksik && 'Tarih seçin'}><input class="girdi" type="date" value=${f.faturaTarihi} onInput=${(e) => s('faturaTarihi')(e.target.value)} /><//>
        ${girildi && html`<div class=${'s12 uyari-kutu ' + (Math.abs(fark) < 0.01 ? 'iyi' : 'yok')}><${Ikon} ad=${Math.abs(fark) < 0.01 ? 'daire_tik' : 'uyari'} /><span>
          ${Math.abs(fark) < 0.01 ? html`<b>${cevir("Eşleşiyor.")}</b> ${cevir("Fatura, teslimatların tutarıyla aynı.")}` : html`<b>${cevir("Fark var: fatura")} ${tl(Math.abs(fark))} ${fark > 0 ? cevir("fazla") : cevir("eksik")}.</b> ${cevir("Aşağıdaki teslimatları ve Fiyatlar sayfasını kontrol edin.")}`}</span></div>`}
        <${Alan} etiket=${cevir("Giren")} sinif="s4" hata=${denendi && kisiEksik && 'Kişiyi seçin'}><${KisiSec} etiket=${cevir("Giren")} deger=${f.kisi} degis=${s('kisi')} liste=${NT.ui.kisiListesi([...d.kayitlar('siparis'), ...d.kayitlar('teslim'), ...d.kayitlar('fatura'), ...d.kayitlar('fiyat')].map((r) => r.kisi))} /><//>
        <${Alan} etiket=${cevir("Not")} sinif="s8"><input class="girdi" value=${f.notlar} onInput=${(e) => s('notlar')(e.target.value)} /><//>
        <${Alan} etiket=${cevir("Ekler")} ipucu=${cevir("Fatura PDF’i veya fotoğrafı (en fazla 8 MB)")}><${Ekler} ekler=${f.ekler} degis=${s('ekler')} /><//>
        <div class="s12 form-bolum">${cevir("Bu ayın teslimatları")}</div>
        <div class="s12">${x.teslimler.length ? html`<div class="tablo-kap"><table class="tablo"><thead><tr><th>${cevir("Geliş")}</th><th>${cevir("Sipariş")}</th><th class="sag">${cevir("Damacana")}</th><th class="sag">${cevir("Bardak koli")}</th><th class="sag">${cevir("Limonata")}</th><th class="sag">${cevir("Birim fiyat")}</th><th class="sag">${cevir("Tutar")}</th></tr></thead><tbody>
          ${x.teslimler.map((t) => { const sp = d.kayit('siparis', t.siparis); const h = S.teslimTutar(d, t, liste); return html`<tr class="tik" onClick=${() => teslimAc(sp, t)}>
            <td>${tarihYaz(t.tarih)}</td><td><span class="etiket-kod">${sp.no}</span> <span class="soluk kucuk">${tarihYaz(sp.tarih)}</span></td>
            <td class="sag sayi">${sayi(t.damacana) || '—'}</td><td class="sag sayi">${sayi(t.bardak) || '—'}</td><td class="sag sayi">${sayi(t.limonata) || '—'}</td>
            <td class="sag kucuk soluk">${h.fiyat ? `${tl(sayi(h.fiyat.damacana))} / ${tl(sayi(h.fiyat.bardak))}${sayi(t.limonata) ? ` / ${tl(sayi(h.fiyat.limonata))}` : ''}` : '—'}</td><td class="sag sayi">${tl(h.toplam)}</td></tr>`; })}
          <tr><td colspan="6"><b>${cevir("Toplam")}</b></td><td class="sag sayi"><b>${tl(x.toplam)}</b></td></tr>
        </tbody></table></div>` : html`<p class="soluk" style="margin:0">${cevir("Bu ay teslimat yok.")}</p>`}</div>
        ${fk && html`<${GecmisBolumu} kayit=${fk} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }
  const faturaAc = (ay) => K.ac(FaturaPenceresi, { ay });
  /* Hızlı işlem "Fatura gir": faturası girilmemiş en eski geçmiş ay; yoksa geçen ay. */
  function faturaGir() {
    const d = depo();
    const bgAy = bugun().slice(0, 7);
    const bekleyen = S.aylar(d).find((x) => x.kontrol === 'bekliyor' && x.ay < bgAy);
    if (bekleyen) return faturaAc(bekleyen.ay);
    const g = new Date(); g.setDate(1); g.setMonth(g.getMonth() - 1);
    faturaAc(`${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}`);
  }

  /* ---------------- Fiyat penceresi (zam) ---------------- */
  function FiyatPenceresi({ kayit, kapat }) {
    const d = depo();
    const son = S.fiyatlar(d).slice(-1)[0];
    const [f, setF] = useState(() => (kayit ? { ...kayit, damacana: String(kayit.damacana ?? ''), bardak: String(kayit.bardak ?? ''), limonata: String(kayit.limonata ?? ''), kisi: kayit.kisi || '', kdv: String(kayit.kdv ?? 0), aciklama: kayit.aciklama || '' }
      : { tarih: bugun(), damacana: son ? String(son.damacana) : '', bardak: son ? String(son.bardak) : '', limonata: son && son.limonata != null ? String(son.limonata) : '', kdv: son ? String(son.kdv ?? 0) : '0', kisi: '', aciklama: '' }));
    const [denendi, setDenendi] = useState(false);
    const s = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
    const ayni = d.kayitlar('fiyat').find((x) => x.tarih === f.tarih && x.id !== kayit?.id);
    const sonraki = S.fiyatlar(d).find((x) => x.tarih > f.tarih && x.id !== kayit?.id);
    const etkilenen = d.kayitlar('siparis').filter((x) => !x.iptal && x.tarih >= f.tarih && (!sonraki || x.tarih < sonraki.tarih)).length;
    const hata = !f.tarih ? 'Tarih seçin' : ayni ? 'Bu tarihte zaten bir fiyat var; onu düzenleyin' : !(sayi(f.damacana) > 0 || sayi(f.bardak) > 0 || sayi(f.limonata) > 0) ? 'En az bir fiyat yazın' : (!kayit || kayit.kisi) && !f.kisi.trim() ? 'Giren kişiyi seçin' : '';
    async function kaydet() {
      setDenendi(true);
      if (hata) return;
      await d.kaydet([{ c: 'fiyat', k: kayit ? kayit.id : uid(), v: { tarih: f.tarih, damacana: sayi(f.damacana), bardak: sayi(f.bardak), limonata: sayi(f.limonata), kisi: f.kisi.trim(), kdv: sayi(f.kdv), aciklama: f.aciklama.trim() } }]);
      bildir(kayit ? cevir("Fiyat güncellendi.") : NT.dil.m("{0} itibarıyla yeni fiyat kaydedildi.", tarihYaz(f.tarih)));
      kapat();
    }
    return html`<${Modal} baslik=${kayit ? cevir("Fiyatı düzenle") : cevir("Yeni fiyat (zam)")} kapat=${kapat}
      alt=${html`<${K.FormAlt} kayit=${kayit} sil=${async () => (await K.sil('fiyat', kayit, NT.dil.m('{0} fiyatı', tarihYaz(kayit.tarih)))) && kapat()} kapat=${kapat} kaydet=${kaydet} />`}>
      <form class="modal-ic form-izgara" onSubmit=${(e) => { e.preventDefault(); kaydet(); }}>
        <${Alan} etiket=${cevir("Geçerlilik başlangıcı")} sinif="s6" hata=${denendi && hata}><input class="girdi" type="date" value=${f.tarih} onInput=${s('tarih')} /><//>
        <${Alan} etiket=${cevir("KDV (%)")} sinif="s6" ipucu=${cevir("Fiyata KDV dahilse 0")}><input class="girdi sayi" inputmode="decimal" value=${f.kdv} onInput=${s('kdv')} /><//>
        <${Alan} etiket=${cevir("Damacana (₺)")} sinif="s6"><input class="girdi sayi" inputmode="decimal" value=${f.damacana} onInput=${s('damacana')} autofocus /><//>
        <${Alan} etiket=${cevir("Bardak su koli (₺)")} sinif="s6"><input class="girdi sayi" inputmode="decimal" value=${f.bardak} onInput=${s('bardak')} /><//>
        <${Alan} etiket=${cevir("Limonata koli (₺)")} sinif="s6"><input class="girdi sayi" inputmode="decimal" value=${f.limonata} onInput=${s('limonata')} /><//>
        <${Alan} etiket=${cevir("Giren")} sinif="s6" hata=${denendi && (!kayit || kayit.kisi) && !f.kisi.trim() && 'Kişiyi seçin'}><${KisiSec} etiket=${cevir("Giren")} deger=${f.kisi} degis=${(v) => setF((p) => ({ ...p, kisi: v }))} liste=${NT.ui.kisiListesi([...d.kayitlar('siparis'), ...d.kayitlar('teslim'), ...d.kayitlar('fatura'), ...d.kayitlar('fiyat')].map((r) => r.kisi))} /><//>
        <${Alan} etiket=${cevir("Açıklama")} sinif="s6"><input class="girdi" value=${f.aciklama} onInput=${s('aciklama')} placeholder=${cevir("Örn: Ekim zammı")} /><//>
        <div class="s12 uyari-kutu bilgi"><${Ikon} ad="bilgi" /><span>${cevir("Sipariş tarihi")} ${tarihYaz(f.tarih)}${sonraki ? NT.dil.m(" – {0} öncesi", tarihYaz(sonraki.tarih)) : cevir(" ve sonrası")} ${cevir("olan siparişler bu fiyatla hesaplanır (şu an")} ${etkilenen} ${cevir("sipariş). Daha önceki siparişlerin tutarı değişmez.")}</span></div>
        ${kayit && html`<${GecmisBolumu} kayit=${kayit} />`}
        <button type="submit" class="gizli" />
      </form>
    <//>`;
  }

  /* ---------------- Genel bakış ---------------- */
  function GenelBakis() {
    const d = depo();
    const bg = bugun();
    const bgAy = bg.slice(0, 7);
    const l = S.aylar(d);
    const buAy = l.find((x) => x.ay === bgAy);
    const yil = l.filter((x) => x.ay.startsWith(bg.slice(0, 4)));
    const acik = d.kayitlar('siparis').filter((s) => S.acikMi(d, s)).sort((a, x) => (a.tarih < x.tarih ? -1 : 1));
    const fiyat = S.fiyatBul(d, bg);
    const grafik = S.aylikLitre(d);
    const kontrol = l.filter((x) => x.toplam > 0 || x.faturaVar).slice(-6).reverse();
    const bekleyenFatura = l.filter((x) => x.kontrol === 'bekliyor' && x.ay < bgAy);
    const farkli = l.filter((x) => x.kontrol === 'fark');
    const sonTeslim = S.gecerliTeslimler(d).sort((a, x) => (a.tarih < x.tarih ? 1 : a.tarih > x.tarih ? -1 : x._olusturma - a._olusturma)).slice(0, 6);
    const saat = new Date().getHours();
    const adK = (b.kullanici || '').split(' ')[0];
    const enEski = acik[0] ? gunFarki(acik[0].tarih, bg) : 0;
    return html`
      <${K.Selam} bant baslik=${`${cevir(saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar')}${adK ? ', ' + adK : ''}.`}
        sag=${html`${acik.length > 0 && html`<button class="d tz-buyuk" onClick=${suGeldi}><${Ikon} ad="tik" />${cevir("Su geldi")}</button>`}
          <button class="d ana-d tz-buyuk" onClick=${yeniSiparis}><${Ikon} ad="dolum" />${cevir("Su sipariş et")}</button>`}>
        ${cevir("Bu ay")} <b class="v">${lt(buAy ? buAy.litre : 0)}</b> ${cevir("su geldi.")}
        ${acik.length ? html` <b>${acik.length} ${cevir("sipariş")}</b> ${cevir("bekleniyor.")}` : cevir(" Bekleyen sipariş yok.")}
        ${bekleyenFatura.length > 0 && html` <b>${bekleyenFatura.length} ${cevir("ayın")}</b> ${cevir("faturası girilmedi.")}`}
      <//>
      <div class="kpi-sira">
        <${K.Kpi} vurgu ikon="dolum" ad="Bu ay" deger=${K.sayiYaz(buAy ? buAy.litre : 0)} birim="L" alt=${buAy ? adetYazi(buAy.adet) : cevir("Henüz teslimat yok")} />
        <${K.Kpi} ikon="fatura" ad="Bu ay tutar" deger=${tl(buAy ? buAy.toplam : 0)} alt=${cevir("Teslim edilenler, KDV dahil")} />
        <${K.Kpi} ikon="saat" ad="Bekleyen sipariş" deger=${acik.length} alt=${acik.length ? NT.dil.m("En eskisi {0}", enEski ? NT.dil.m('{0} gündür', enEski) : cevir('bugün verildi')) : cevir("Hepsi geldi")} />
        <${K.Kpi} ikon="rapor" ad=${NT.dil.m('{0} toplamı', bg.slice(0, 4))} deger=${K.sayiYaz(yil.reduce((t, x) => t + x.litre, 0))} birim="L" alt=${tl(yil.reduce((t, x) => t + x.toplam, 0))} />
      </div>
      <div class="tz-izgara">
        <div class="tz-sutun">
          <${K.Kart} baslik=${cevir("Bekleyen siparişler")} sag=${html`<a href="#/siparisler" style="color:var(--ana)">${cevir("Tümü →")}</a>`}>
            ${acik.length ? html`<${KartIzgara} liste=${acik} />` : html`<p class="soluk" style="margin:0">${cevir("Bekleyen sipariş yok. Su azalınca “Su sipariş et” ile WhatsApp mesajını tek dokunuşla hazırlayın.")}</p>`}
          <//>
          <${K.Kart} baslik=${cevir("Aylık su (litre)")} sag=${html`<a href="#/faturalar" style="color:var(--ana)">${cevir("Faturalar →")}</a>`}>
            <${K.Cubuklar} veri=${grafik.map((x) => ({ ad: AYLAR[+x.ay.slice(5) - 1], deger: x.litre, etiket: K.sayiYaz(x.litre), ipucu: `${S.ayAdi(x.ay)}: ${lt(x.litre)} · ${tl(x.toplam)}`, vurgu: x.ay === bgAy }))} />
          <//>
        </div>
        <div class="tz-sutun">
          <${GuncelFiyat} fiyat=${fiyat} baglanti />
          <${K.Kart} baslik=${cevir("Fatura kontrolü")} sag=${farkli.length > 0 && html`<span class="rozet yok">${farkli.length} ${cevir("ayda fark")}</span>`}>
            ${kontrol.length ? html`<div class="su-kontrol">${kontrol.map((x) => html`<button onClick=${() => faturaAc(x.ay)}><span>${S.ayAdi(x.ay)}<small>${tl(x.toplam)}${x.faturaVar ? NT.dil.m(" · fatura {0}", tl(sayi(x.fatura.tutar))) : ''}</small></span><${KontrolRozeti} x=${x} buAy=${bgAy} /></button>`)}</div>`
              : html`<p class="soluk" style="margin:0">${cevir("Henüz teslimat yok.")}</p>`}
          <//>
          <${K.Kart} baslik=${cevir("Son gelenler")}>
            ${sonTeslim.length ? html`<ul class="tz-akis">${sonTeslim.map((t) => { const sp = d.kayit('siparis', t.siparis); return html`<li onClick=${() => teslimAc(sp, t)}>
              <span class="ik dolum"><${Ikon} ad="dolum" /></span><span class="ne"><b>${adetYazi(t)}</b><small>${sp.no} · ${tarihYaz(t.tarih)}</small></span>
              <span class="miktar">${lt(S.litre(d, t))}</span></li>`; })}</ul>` : html`<p class="soluk" style="margin:0">${cevir("Henüz teslimat yok.")}</p>`}
          <//>
        </div>
      </div>`;
  }

  /* ---------------- Siparişler ---------------- */
  function Siparisler() {
    const d = depo();
    const [f, setF] = useState('acik');
    const [q, setQ] = useState('');
    const tum = d.kayitlar('siparis').filter((s) => ara(`${s.no} ${tarihYaz(s.tarih)} ${s.notlar || ''} ${S.liste(s)}`, q)).map((s) => ({ s, x: S.durum(d, s) }));
    const g = { acik: tum.filter((y) => y.x.acik), gelen: tum.filter((y) => !y.x.acik && !y.s.iptal), iptal: tum.filter((y) => y.s.iptal), hepsi: tum };
    const liste = [...g[f]].sort((a, x) => (f === 'acik' ? (a.s.tarih < x.s.tarih ? -1 : 1) : a.s.tarih < x.s.tarih ? 1 : a.s.tarih > x.s.tarih ? -1 : x.s._olusturma - a.s._olusturma)).map((y) => y.s);
    return html`<${K.Selam} baslik=${cevir("Siparişler")} sag=${html`<button class="d" onClick=${() => excelSiparis(d)}><${Ikon} ad="indir" boyut=${15} />Excel</button>
        <button class="d ana-d tz-buyuk" onClick=${yeniSiparis}><${Ikon} ad="dolum" />${cevir("Su sipariş et")}</button>`}>
        ${cevir("Su gelince karttaki “Geldi” ile işaretleyin. Eksik gelirse gelen adedi yazın; kalan bekleniyor olarak kalır.")}<//>
      <${K.Cipler} secenekler=${[['acik', 'Bekleyen', g.acik.length], ['gelen', 'Gelen', g.gelen.length], ['iptal', 'İptal', g.iptal.length], ['hepsi', 'Tümü', g.hepsi.length]]} deger=${f} degis=${setF}>
        <input class="girdi" style="max-width:300px;margin-left:8px;border-radius:99px" placeholder=${cevir("Sipariş no, tarih, not…")} value=${q} onInput=${(e) => setQ(e.target.value)} />
      <//>
      ${liste.length ? html`<${KartIzgara} liste=${liste} />` : html`<div class="tz-kart"><p class="soluk" style="margin:0">${cevir("Bu süzgeçte sipariş yok.")}</p></div>`}`;
  }

  /* ---------------- Faturalar (ay sonu karşılaştırma + litre) ---------------- */
  function Faturalar() {
    const d = depo();
    const bg = bugun();
    const bgAy = bg.slice(0, 7);
    const hepsi = S.aylar(d);
    const yillar = [...new Set(hepsi.map((x) => x.ay.slice(0, 4)).concat(bg.slice(0, 4)))].sort().reverse();
    const [yil, setYil] = useState(bg.slice(0, 4));
    const satirlar = S.yilAylari(d, yil, hepsi);
    const top = (fn) => satirlar.reduce((t, x) => t + fn(x), 0);
    const faturali = satirlar.filter((x) => x.faturaVar);
    return html`<${K.Selam} baslik=${cevir("Faturalar")} sag=${html`<button class="d" onClick=${() => excelFatura(satirlar, yil)}><${Ikon} ad="indir" boyut=${15} />Excel</button>
        <select class="girdi kisa" value=${yil} onChange=${(e) => setYil(e.target.value)}>${yillar.map((y) => html`<option value=${y}>${y}</option>`)}</select>`}>
        ${cevir("Her ay gelen sular, siparişin tarihindeki fiyatla hesaplanır. Ay sonunda gelen faturanın tutarını aya tıklayıp girin; tutmazsa kırmızı görünür.")}<//>
      <div class="kpi-sira">
        <${K.Kpi} vurgu ikon="dolum" ad=${NT.dil.m('{0} su', yil)} deger=${K.sayiYaz(top((x) => x.litre))} birim="L" alt=${adetYazi({ damacana: top((x) => x.adet.damacana), bardak: top((x) => x.adet.bardak), limonata: top((x) => x.adet.limonata) })} />
        <${K.Kpi} ikon="fatura" ad="Hesaplanan" deger=${tl(top((x) => x.toplam))} alt=${cevir("KDV dahil")} />
        <${K.Kpi} ikon="tik" ad="Girilen faturalar" deger=${tl(faturali.reduce((t, x) => t + sayi(x.fatura.tutar), 0))} alt=${NT.dil.m("{0} ay", faturali.length)} />
        <${K.Kpi} ikon="uyari" ad="Kontrol" deger=${satirlar.filter((x) => x.kontrol === 'fark').length} alt=${NT.dil.m("ayda fark · {0} ay fatura bekleniyor", satirlar.filter((x) => x.kontrol === 'bekliyor' && x.ay < bgAy).length)} />
      </div>
      <${K.Kart}>
        ${satirlar.length ? html`<div class="tablo-kap"><table class="tablo su-fatura-tablo"><thead><tr><th>${cevir("Dönem")}</th><th class="sag">${cevir("Damacana")}</th><th class="sag">${cevir("Bardak koli")}</th><th class="sag">${cevir("Limonata")}</th><th class="sag">${cevir("Hesaplanan")}</th><th class="sag">${cevir("Fatura")}</th><th class="sag">${cevir("Fark")}</th><th>${cevir("Durum")}</th><th class="sag">${cevir("Litre")}</th><th class="sag">${cevir("Yıl içi toplam")}</th></tr></thead><tbody>
          ${satirlar.map((x) => html`<tr class="tik" onClick=${() => faturaAc(x.ay)}><td><b>${S.ayAdi(x.ay)}</b></td>
            <td class="sag sayi">${x.adet.damacana ? html`${x.adet.damacana} <span class="soluk kucuk">· ${tl(x.tutar.damacana)}</span>` : html`<span class="soluk">—</span>`}</td>
            <td class="sag sayi">${x.adet.bardak ? html`${x.adet.bardak} <span class="soluk kucuk">· ${tl(x.tutar.bardak)}</span>` : html`<span class="soluk">—</span>`}</td>
            <td class="sag sayi">${x.adet.limonata ? html`${x.adet.limonata} <span class="soluk kucuk">· ${tl(x.tutar.limonata)}</span>` : html`<span class="soluk">—</span>`}</td>
            <td class="sag sayi"><b>${x.toplam ? tl(x.toplam) : '—'}</b></td><td class="sag sayi">${x.faturaVar ? tl(sayi(x.fatura.tutar)) : html`<span class="soluk">—</span>`}</td>
            <td class="sag sayi" style=${x.kontrol === 'fark' ? 'color:var(--yok);font-weight:700' : ''}>${x.faturaVar ? (Math.abs(x.fark) < 0.01 ? '0' : isaretli(x.fark)) : html`<span class="soluk">—</span>`}</td>
            <td><${KontrolRozeti} x=${x} buAy=${bgAy} /></td><td class="sag sayi">${x.litre ? lt(x.litre) : html`<span class="soluk">—</span>`}</td><td class="sag sayi soluk">${x.litre ? lt(x.kumulatif) : ''}</td></tr>`)}
          <tr><td><b>${cevir("Toplam")}</b></td><td class="sag sayi">${top((x) => x.adet.damacana)}</td><td class="sag sayi">${top((x) => x.adet.bardak)}</td><td class="sag sayi">${top((x) => x.adet.limonata)}</td><td class="sag sayi"><b>${tl(top((x) => x.toplam))}</b></td>
            <td class="sag sayi">${tl(faturali.reduce((t, x) => t + sayi(x.fatura.tutar), 0))}</td><td></td><td></td><td class="sag sayi"><b>${lt(top((x) => x.litre))}</b></td><td></td></tr>
        </tbody></table></div>` : html`<${BosDurum} ikon="fatura" baslik=${NT.dil.m("{0} yılında kayıt yok", yil)} />`}
      <//>`;
  }

  /* ---------------- Fiyatlar ---------------- */
  function Fiyatlar() {
    const d = depo();
    const liste = S.fiyatlar(d);
    const guncel = S.fiyatBul(d, bugun(), liste);
    const a = S.ayar(d);
    const kullanim = (f, i) => { const son = liste[i + 1]; return d.kayitlar('siparis').filter((s) => !s.iptal && s.tarih >= f.tarih && (!son || s.tarih < son.tarih)).length; };
    return html`<${K.Selam} baslik=${cevir("Fiyatlar")} sag=${html`<button class="d ana-d tz-buyuk" onClick=${() => K.ac(FiyatPenceresi, {})}><${Ikon} ad="arti" />${cevir("Yeni fiyat (zam)")}</button>`}>
        ${cevir("Zam gelince yeni fiyatı geçerlilik tarihiyle ekleyin. Her sipariş, verildiği tarihteki fiyatla hesaplanır; eski siparişler değişmez.")}<//>
      <div class="tz-izgara">
        <${K.Kart} baslik=${cevir("Fiyat geçmişi")}>
          ${liste.length ? html`<div class="tablo-kap"><table class="tablo"><thead><tr><th>${cevir("Geçerlilik")}</th><th class="sag">${cevir("Damacana")}</th><th class="sag">${cevir("Bardak koli")}</th><th class="sag">${cevir("Limonata")}</th><th class="sag">${cevir("KDV")}</th><th>${cevir("Açıklama")}</th><th class="sag">${cevir("Sipariş")}</th></tr></thead><tbody>
            ${liste.map((f, i) => [f, i]).reverse().map(([f, i]) => html`<tr class="tik" onClick=${() => K.ac(FiyatPenceresi, { kayit: f })}>
              <td>${tarihYaz(f.tarih)}${f === guncel ? html` <span class="rozet iyi">${cevir("Güncel")}</span>` : ''}</td><td class="sag sayi">${tl(sayi(f.damacana))}</td><td class="sag sayi">${tl(sayi(f.bardak))}</td><td class="sag sayi">${sayi(f.limonata) ? tl(sayi(f.limonata)) : html`<span class="soluk">—</span>`}</td>
              <td class="sag sayi">%${sayi(f.kdv)}</td><td>${f.aciklama || html`<span class="soluk">—</span>`}</td><td class="sag sayi">${kullanim(f, i)}</td></tr>`)}
          </tbody></table></div>` : html`<${BosDurum} ikon="fatura" baslik=${cevir("Fiyat girilmemiş")} aciklama=${cevir("Tutarların hesaplanması için en az bir fiyat ekleyin.")} />`}
        <//>
        <div class="tz-sutun">
          <${GuncelFiyat} fiyat=${guncel} />
          <${K.Kart} baslik=${cevir("Litre hesabı")} sag=${html`<a href="#/ayarlar" style="color:var(--ana)">${cevir("Değiştir →")}</a>`}>
            <div class="su-fiyat">
              <div><${Cizim} tur="damacana" boyut=${0.8} /><span>${cevir("Damacana")}<small>${cevir("bir damacana")}</small></span><b>${K.sayiYaz(sayi(a.damacanaL))} L</b></div>
              <div><${Cizim} tur="bardak" boyut=${0.8} /><span>${cevir("Bardak su koli")}<small>${a.koliBardak} ${cevir("bardak ×")} ${a.bardakMl} ml</small></span><b>${K.sayiYaz((sayi(a.koliBardak) * sayi(a.bardakMl)) / 1000, 1)} L</b></div>
              <div><${Cizim} tur="limonata" boyut=${0.8} /><span>${cevir("Limonata koli")}<small>${cevir("Litre hesabına girmez")}</small></span><b class="soluk">—</b></div>
            </div>
          <//>
        </div>
      </div>`;
  }

  /* Güncel fiyat kartı: Genel Bakış ve Fiyatlar (Kamil'in önerisi, 2.2: limonata fiyatı Fiyatlar'da da görünsün). */
  function GuncelFiyat({ fiyat, baglanti }) {
    return html`<${K.Kart} baslik=${cevir("Güncel fiyat")} sag=${baglanti && html`<a href="#/fiyatlar" style="color:var(--ana)">${cevir("Fiyatlar →")}</a>`}>
      ${fiyat ? html`<div class="su-fiyat">${S.URUNLER.map((u) => html`<div><${Cizim} tur=${u.id} boyut=${0.8} /><span>${cevir(u.ad)}<small>${cevir(u.birim)} ${cevir("başına")}</small></span><b>${sayi(fiyat[u.id]) ? tl(sayi(fiyat[u.id])) : html`<span class="soluk">—</span>`}</b></div>`)}</div>
        <p class="soluk kucuk" style="margin:10px 0 0">${tarihYaz(fiyat.tarih)} ${cevir("itibarıyla")}${sayi(fiyat.kdv) ? NT.dil.m(" · KDV %{0}", fiyat.kdv) : cevir(" · KDV dahil")}${fiyat.aciklama ? ' · ' + fiyat.aciklama : ''}</p>`
        : html`<p class="soluk" style="margin:0">${cevir("Fiyat girilmemiş.")} ${baglanti && html`<a href="#/fiyatlar">${cevir("Fiyat ekleyin →")}</a>`}</p>`}
    <//>`;
  }

  /* ---------------- Ayarlar ---------------- */
  function SuAyarlari() {
    const d = depo();
    const [f, setF] = useState(() => { const a = S.ayar(d); return { ...a, koliBardak: String(a.koliBardak), bardakMl: String(a.bardakMl), damacanaL: String(a.damacanaL) }; });
    const s = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
    const ornek = String(f.mesaj || S.VARSAYILAN.mesaj).replace(/\{liste\}/g, '10 damacana ve 10 koli bardak su');
    async function kaydet() {
      await d.kaydet([{ c: 'ayar', k: 'genel', v: { tedarikci: f.tedarikci.trim(), telefon: f.telefon.trim(), mesaj: f.mesaj.trim() || S.VARSAYILAN.mesaj,
        koliBardak: sayi(f.koliBardak) || S.VARSAYILAN.koliBardak, bardakMl: sayi(f.bardakMl) || S.VARSAYILAN.bardakMl, damacanaL: sayi(f.damacanaL) || S.VARSAYILAN.damacanaL } }]);
      bildir(cevir("Su ayarları kaydedildi."));
    }
    return html`<${K.AyarKarti} baslik=${cevir("Su firması ve hesap")} aciklama=${cevir("Bu sistemi kullanan herkes için ortaktır.")} sag=${html`<button class="d ana-d kucuk-d" onClick=${kaydet}><${Ikon} ad="tik" boyut=${15} />${cevir("Kaydet")}</button>`}>
      <div class="form-izgara">
        <${Alan} etiket=${cevir("Su firması")} sinif="s6"><input class="girdi" value=${f.tedarikci} onInput=${s('tedarikci')} placeholder=${cevir("Siparişin verildiği bayi")} /><//>
        <${Alan} etiket=${cevir("WhatsApp numarası")} sinif="s6" ipucu=${cevir("Girilirse mesaj doğrudan bu kişiye açılır")}><input class="girdi" type="tel" value=${f.telefon} onInput=${s('telefon')} placeholder=${cevir("0 5xx xxx xx xx")} /><//>
        <${Alan} etiket=${cevir("Sipariş mesajı")} ipucu=${NT.dil.m("{liste} yerine sipariş yazılır. Örnek: {0}", ornek)}><textarea class="girdi" rows="2" value=${f.mesaj} onInput=${s('mesaj')} /><//>
        <${Alan} etiket=${cevir("Koli içi bardak")} sinif="s4"><input class="girdi sayi" inputmode="numeric" value=${f.koliBardak} onInput=${s('koliBardak')} /><//>
        <${Alan} etiket=${cevir("Bardak (ml)")} sinif="s4"><input class="girdi sayi" inputmode="numeric" value=${f.bardakMl} onInput=${s('bardakMl')} /><//>
        <${Alan} etiket=${cevir("Damacana (litre)")} sinif="s4"><input class="girdi sayi" inputmode="decimal" value=${f.damacanaL} onInput=${s('damacanaL')} /><//>
      </div>
    <//>`;
  }
  function Ayarlar() {
    return html`<${K.AyarlarSayfasi} cop=${{
      siparis: { ad: 'Sipariş', ozet: (r) => `${tarihYaz(r.tarih)} · ${S.liste(r)}` },
      teslim: { ad: 'Teslimat', ozet: (r) => `${tarihYaz(r.tarih)} · ${S.liste(r)}` },
      fatura: { ad: 'Fatura', ozet: (r) => `${S.ayAdi(r.ay)} · ${r.tutar !== '' && r.tutar != null ? tl(sayi(r.tutar)) : cevir('tutarsız', 'no amount')}` },
      fiyat: { ad: 'Fiyat', ozet: (r) => `${tarihYaz(r.tarih)} · damacana ${tl(sayi(r.damacana))}, koli ${tl(sayi(r.bardak))}` },
    }}><${SuAyarlari} /><//>`;
  }

  /* ---------------- Excel ---------------- */
  const metin = (v, hiza) => ({ v: v ?? '', tur: 'metin', hiza });
  const tarihH = (v) => (v ? { v, tur: 'tarih' } : metin(''));
  const sayiH = (v) => (v === '' || v == null ? metin('') : { v: Number(v) || 0, tur: 'sayi' });
  /* Eski tablodaki gibi: her teslimat × ürün bir satır; sipariş adedi ilk satırda. */
  function excelSiparis(d) {
    const liste = S.fiyatlar(d);
    const a = S.ayar(d);
    const satirlar = [];
    const siparisler = d.kayitlar('siparis').sort((x, y) => (x.tarih < y.tarih ? -1 : x.tarih > y.tarih ? 1 : x._olusturma - y._olusturma));
    for (const s of siparisler) {
      const x = S.durum(d, s);
      for (const u of S.URUNLER) {
        const tl2 = x.teslimler.filter((t) => sayi(t[u.id]) > 0);
        if (!sayi(s[u.id]) && !tl2.length) continue;
        const f = S.fiyatBul(d, s.tarih, liste);
        const birim = sayi(f && f[u.id]);
        const kdvO = sayi(f && f.kdv) / 100;
        const satir = (t, ilk) => {
          const n = t ? sayi(t[u.id]) : 0;
          const haric = n * birim;
          return { cizili: !!s.iptal, hucreler: [tarihH(s.tarih), metin(s.no), metin(u.excel), ilk ? sayiH(sayi(s[u.id])) : metin(''), tarihH(t && t.tarih), t ? sayiH(n) : metin(''), sayiH(birim),
            t ? sayiH(haric) : metin(''), t ? sayiH(haric * kdvO) : metin(''), t ? sayiH(haric * (1 + kdvO)) : metin(''), metin(t ? S.ayAdi(t.tarih.slice(0, 7)) : ''),
            t ? sayiH(S.litre(d, { [u.id]: n }, a)) : metin(''), metin(x.ad), metin([ilk ? s.notlar : '', t && t.notlar].filter(Boolean).join(' · '), 'sol'), metin(s.kisi || ''), metin(t ? t.kisi || '' : ''), metin(t ? ((t.fisBelge || []).length ? 'Var' : 'Yok') : '')] };
        };
        if (!tl2.length) satirlar.push(satir(null, true));
        tl2.forEach((t, i) => satirlar.push(satir(t, i === 0)));
      }
    }
    K.excel(`su-siparisleri-${bugun()}.xlsx`, {
      sayfa: 'Su siparişleri',
      sutunlar: [12, 14, 13, 9, 12, 9, 9, 11, 9, 11, 14, 8, 12, 34, 18, 18, 9].map((genislik) => ({ genislik })),
      baslik: ['Sipariş tarihi', 'Sipariş no', 'Cinsi', 'Sipariş adedi', 'Teslim tarihi', 'Teslim adedi', 'Birim fiyat ₺', 'Tutar (KDV hariç) ₺', 'KDV ₺', 'Toplam ₺', 'Fatura dönemi', 'Litre', 'Durum', 'Açıklama', 'Siparişi veren', 'Teslim alan', 'Su fişi'],
      satirlar,
    });
  }
  function excelFatura(satirlar, yil) {
    const durum = { esit: 'Eşleşiyor', fark: 'Fark var', bekliyor: 'Fatura bekleniyor', yok: '' };
    K.excel(`su-faturalari-${yil}.xlsx`, {
      sayfa: `Su ${yil}`,
      sutunlar: [14, 10, 12, 10, 12, 10, 12, 10, 14, 13, 11, 17, 14, 10, 12].map((genislik) => ({ genislik })),
      baslik: ['Dönem', 'Damacana adet', 'Damacana ₺', 'Bardak koli adet', 'Bardak koli ₺', 'Limonata koli adet', 'Limonata ₺', 'KDV ₺', 'Hesaplanan (KDV dahil) ₺', 'Fatura tutarı ₺', 'Fark ₺', 'Durum', 'Fatura no', 'Litre', 'Yıl içi litre'],
      satirlar: satirlar.map((x) => ({ hucreler: [metin(S.ayAdi(x.ay)), sayiH(x.adet.damacana), sayiH(x.tutar.damacana), sayiH(x.adet.bardak), sayiH(x.tutar.bardak), sayiH(x.adet.limonata), sayiH(x.tutar.limonata), sayiH(x.kdv), sayiH(x.toplam),
        x.faturaVar ? sayiH(sayi(x.fatura.tutar)) : metin(''), x.faturaVar ? sayiH(x.fark) : metin(''), metin(durum[x.kontrol]), metin(x.fatura?.faturaNo || ''), sayiH(x.litre), sayiH(x.kumulatif)] })),
    });
  }

  /* ---------------- Arama ---------------- */
  function arama(d, q) {
    const l = [];
    for (const s of d.kayitlar('siparis')) {
      if (ara(`${s.no} ${tarihYaz(s.tarih)} ${s.notlar || ''} ${S.liste(s)}`, q)) l.push({ tur: 'Sipariş', ad: `${s.no} · ${S.liste(s)}`, ek: `${tarihYaz(s.tarih)} · ${S.durum(d, s).ad}`, fn: () => siparisAc(s) });
    }
    for (const x of S.aylar(d)) if (ara(`${S.ayAdi(x.ay)} fatura ${x.fatura?.faturaNo || ''}`, q)) l.push({ tur: 'Fatura', ad: S.ayAdi(x.ay), ek: tl(x.toplam), fn: () => faturaAc(x.ay) });
    return l;
  }

  NT.suUI = { Cizim, SiparisFormu, TeslimPenceresi, FaturaPenceresi };
  K.calistir({
    sekmeler: [
      { id: 'genel', ad: 'Genel Bakış', ikon: 'ozet' },
      { id: 'siparisler', ad: 'Siparişler', ikon: 'dolum', sayac: (d) => d.kayitlar('siparis').filter((s) => S.acikMi(d, s)).length },
      { id: 'faturalar', ad: 'Faturalar', ikon: 'fatura', sayac: (d) => { const bgAy = bugun().slice(0, 7); return S.aylar(d).filter((x) => x.kontrol === 'fark' || (x.kontrol === 'bekliyor' && x.ay < bgAy)).length; } },
      { id: 'fiyatlar', ad: 'Fiyatlar', ikon: 'etiket' },
      { id: 'ayarlar', ad: 'Ayarlar', ikon: 'ayar' },
    ],
    sayfalar: { genel: GenelBakis, siparisler: Siparisler, faturalar: Faturalar, fiyatlar: Fiyatlar, ayarlar: Ayarlar },
    eylemler: [
      { ad: 'Su sipariş et', alt: 'Sipariş kaydı + WhatsApp mesajı', ikon: 'dolum', tus: 'S', fn: yeniSiparis },
      { ad: 'Su geldi', alt: 'Bekleyen siparişin teslimatı', ikon: 'tik', tus: 'G', fn: suGeldi },
      { ad: 'Fatura gir', alt: 'Ay sonu fatura kontrolü', ikon: 'fatura', tus: 'F', fn: faturaGir },
    ],
    arama,
    uzakKoleksiyonlar: ['siparis', 'teslim', 'fatura', 'fiyat'],
  });
})();
