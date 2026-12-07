/*
 * Yeni modüllerin (Satış, Su, Yemek, Yoklama) ortak iskeleti: sol menü, üst çubuk, giriş ekranı, pencere katmanı,
 * silme/çöp kutusu, ayarlar ve Excel yardımcıları. Numune kendi iskeletini (numune/tezgah.js) kullanır; görünüm aynıdır.
 *
 * Bir modül şunu çağırır:
 *   NT.kabuk.calistir({ sekmeler, sayfalar, eylemler, arama, uzakKoleksiyonlar, geri })
 *   geri: { yazi, adres } — "Tüm sistemler" yerine dönülecek yer (ör. personel görünümünde Personel paneli).
 * Modüller birbirini tanımaz; ortak olan yalnızca bu dosya, bağlantı ve görünümdür.
 */
(function () {
  'use strict';
  const NT = window.NT;
  const { html, render, useState, useEffect, useMemo, useRef } = window.htmPreact;
  const { Ikon, Avatar, Alan, BosDurum, GlobalKatman, AnaEkranLinki, bildir, onayla } = NT.ui;
  const { onceYaz, zamanYaz, tarihYaz, bugun, adetYaz, indir } = NT.c;
  const b = NT.baglanti;
  const { t: cevir, DilSecimi, useDil } = NT.dil;
  const depo = () => b.depo;
  document.documentElement.classList.add('tezgah');

  /* ---------------- Yazma kısıtı (Satış, Yemek): yalnız mimar / onay yetkilisi (Kamil, Farukcan, Baturhan) ya da kişiye özel "tam" yetki yazar, diğerleri görür ----------------
     Giriş ad + ortak erişim kodu olduğundan kısıt ada bakar; gerçek kimlik doğrulaması değildir: kodu bilen biri adını değiştirirse aşılır. */
  const YAZICILAR = ['kamil', 'farukcan'];
  const kisit = { var: false, ek: '', gizli: false };
  const yetkili = () => b.hesap ? !!(b.hesap.mimar || b.hesap.onay) : YAZICILAR.includes(NT.c.kucuk(String(b.kullanici || '').trim().split(/\s+/)[0]));
  /* Kişiye özel "tam" yetki (2.2): modüle Yönetici gibi yazar (ör. Alex ve Barlas Satış'a; sunucu: surum-2-2-modul-yetki.sql). */
  const yazabilir = () => !kisit.var || yetkili() || NT.c.modulYetki(b.modul.id) === 'tam';
  /* gizli: sistem yetkili olmayanlara hiç gösterilmez (Enerji); karşılama ekranı da kartı gizler (portal.js › ozel). */
  /* Canlıda personel rolü (mimar değil) yönetim modüllerini açamaz (sunucu da vermez; context/personel-paneli.md 2. aşama). */
  /* "Yok" yönetim modüllerini kapatır. Personel görünümü olan modüllerde kişinin kendi kaydı açık kalabilir. */
  const YONETIM_MODULLERI = ['satis', 'su', 'enerji', 'kullanmasu', 'klips'];
  const gorebilir = () => (!kisit.gizli || yetkili()) && !(NT.c.personelRolu() && YONETIM_MODULLERI.includes(b.modul.id))
    && !(b.modul.id === 'tedarik' && b.mod !== 'demo' && !NT.c.tedarikYetkili())
    && !(b.modul.id === 'yoklama' && !NT.c.personelAraciAcik('yoklama'))
    && !(NT.c.modulYetki(b.modul.id) === 'yok' && (YONETIM_MODULLERI.includes(b.modul.id) || !NT.c.personelGorunumu()));
  function yazmaKisitla({ ek = '', gizli = false } = {}) {
    kisit.var = true;
    kisit.ek = ek;
    kisit.gizli = gizli;
    const asil = NT.Depo.prototype.kaydet;
    NT.Depo.prototype.kaydet = function (ops) {
      /* Sunum modunun örnek verisi hazırlanırken (durum henüz 'hazir' değilken) engellenmez. Başka modülün deposu (Satış'taki klips) etkilenmez. */
      if (this === b.depo && b.durum === 'hazir' && !yazabilir()) {
        bildir(cevir("Bu sistemde kayıtları yalnız Kamil, Farukcan Bey ve Baturhan Bey girebilir."), { tur: 'hata' });
        return Promise.resolve([]);
      }
      return asil.call(this, ops);
    };
  }
  const saltAlt = (kapat) => html`<span class="soluk kucuk" style="margin-right:auto">${cevir("Yalnız görüntüleme")}</span><button class="d hayalet" onClick=${kapat}>${cevir("Kapat")}</button>`;

  /* ---------------- Tema ---------------- */
  const temaAl = () => { try { return localStorage.getItem('nt.tema') || 'oto'; } catch { return 'oto'; } };
  function temaUygula(t) {
    try { localStorage.setItem('nt.tema', t); } catch { /* yoksay */ }
    if (t === 'oto') document.documentElement.removeAttribute('data-tema');
    else document.documentElement.setAttribute('data-tema', t);
  }
  const koyuMu = () => {
    const t = document.documentElement.getAttribute('data-tema');
    return t ? t === 'koyu' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  };
  function TemaDugmesi() {
    const [, y] = useState(0);
    const koyu = koyuMu();
    return html`<button class="tz-tema" onClick=${() => { temaUygula(koyu ? 'acik' : 'koyu'); y((x) => x + 1); }} title=${koyu ? cevir("Aydınlık moda geç") : cevir("Karanlık moda geç")} aria-label=${cevir("Temayı değiştir")}><${Ikon} ad=${koyu ? 'gunes' : 'ay'} boyut=${17} /></button>`;
  }

  /* ---------------- Pencere katmanı (iç içe açılabilir: müşteri kartından sevkiyat açmak gibi) ---------------- */
  const katman = { yigin: [], dinle: new Set() };
  const katmanGuncelle = () => katman.dinle.forEach((f) => f());
  // Pencere içindeki bir bağlantıyla başka sayfaya geçilince (ör. sevkiyat penceresinden "Klipsler sayfası") açık pencereler kapanır.
  window.addEventListener('hashchange', () => { if (katman.yigin.length) { katman.yigin = []; katmanGuncelle(); } });
  function ac(B, props = {}) {
    const id = Math.random();
    const kapat = () => { katman.yigin = katman.yigin.filter((x) => x.id !== id); katmanGuncelle(); };
    katman.yigin = [...katman.yigin, { id, B, props: { ...props, kapat } }];
    katmanGuncelle();
    return kapat;
  }
  function Katman() {
    const [, y] = useState(0);
    useEffect(() => { const f = () => y((x) => x + 1); katman.dinle.add(f); return () => katman.dinle.delete(f); }, []);
    return html`${katman.yigin.map((x) => html`<${x.B} key=${x.id} ...${x.props} />`)}`;
  }

  /* ---------------- Kayıt yardımcıları ---------------- */
  /* ÖNEK-YYYY-NNNN; silinenler de sayılır ki numara tekrar verilmesin. */
  function yeniNo(d, c, onEk, tarih = bugun()) {
    const yil = String(tarih || bugun()).slice(0, 4);
    const re = new RegExp(`^${onEk}-${yil}-(\\d+)`);
    let en = 0;
    for (const r of d.kayitlar(c, { silinenler: true })) {
      const m = re.exec(r._asilNo || r.no || '');
      if (m) en = Math.max(en, +m[1]);
    }
    return `${onEk}-${yil}-${String(en + 1).padStart(4, '0')}`;
  }
  /* Çöp kutusuna gönderir; bildirimde "Geri al" vardır. */
  async function sil(c, r, ad) {
    const ne = ad || r.no || r.ad || cevir('Kayıt');
    if (!(await onayla(NT.dil.m("{0} silinsin mi? Çöp kutusuna gider; Ayarlar › Çöp kutusu’ndan geri alınabilir.", ne), { baslik: cevir("Sil"), evet: cevir("Sil"), tehlike: true }))) return false;
    const d = depo();
    await d.kaydet([{ op: 'del', c, k: r.id }]);
    bildir(NT.dil.m("{0} silindi.", ne), { eylem: { yazi: 'Geri al', fn: () => d.kaydet([{ op: 'undel', c, k: r.id }]) } });
    return true;
  }
  /* Gelişmiş Excel: NT.xlsx üzerine dosya adı + indirme. */
  function excel(dosyaAdi, secenek) {
    indir(dosyaAdi, NT.xlsx(secenek));
    bildir(cevir("Excel dosyası indirildi."));
  }
  const sayiYaz = (n, basamak = 0) => (Number(n) || 0).toLocaleString(NT.dil.yerel(), { minimumFractionDigits: basamak, maximumFractionDigits: basamak });

  /* ---------------- Sayfa parçaları ---------------- */
  /* bant: Genel Bakış'ın başlığı, karşılama ekranındaki bandın küçüğü (modülün yeşil tonunda; renkler tezgah.css › .tz-m-<modül>). */
  function Selam({ baslik, children, sag, bant }) {
    return html`<div class=${'tz-selam' + (bant ? ' tz-selam-bant' : '')}>${bant && html`<${NT.ui.BantSus} />`}<div><h1>${baslik}</h1>${children && html`<p>${children}</p>`}</div>
      ${sag && html`<div style="margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap">${sag}</div>`}</div>`;
  }
  function Kart({ baslik, sag, children, sinif = '', stil }) {
    return html`<section class=${'tz-kart ' + sinif} style=${stil}>
      ${(baslik || sag) && html`<div class="tz-kart-bas">${baslik && html`<h2>${baslik}</h2>`}<div class="sag">${sag}</div></div>`}
      ${children}
    </section>`;
  }
  /* Süzgeç çipleri: [[id, ad, sayı]] */
  function Cipler({ secenekler, deger, degis, children }) {
    return html`<div class="tz-cipler">${secenekler.map(([id, ad, n]) => html`<button class=${'tz-cip' + (deger === id ? ' secili' : '')} onClick=${() => degis(id)}>${cevir(ad)}${n != null && html`<span class="n">${n}</span>`}</button>`)}${children}</div>`;
  }
  function Kpi({ ad, deger, birim, alt, vurgu, ikon }) {
    return html`<div class=${'kart kpi' + (vurgu ? ' vurgu' : '')}><div class="ad">${ikon && html`<${Ikon} ad=${ikon} boyut=${15} />`}${cevir(ad)}</div>
      <div class="deger">${deger}${birim && html`<small>${cevir(birim)}</small>`}</div>${alt && html`<div class="alt">${typeof alt === 'string' ? cevir(alt) : alt}</div>`}</div>`;
  }
  /* Basit çubuk grafik: [{ ad, deger, etiket, ipucu, vurgu }] */
  function Cubuklar({ veri, yukseklik = 150 }) {
    const en = Math.max(1, ...veri.map((x) => x.deger));
    return html`<div class="cubuk-grafik" style=${{ height: yukseklik + 'px' }}>${veri.map((x) => html`<div class=${'sutun' + (x.vurgu ? ' bu-ay' : '')}>
      ${x.ipucu && html`<span class="ipucu-kutu">${x.ipucu}</span>`}
      <span class="deger">${x.deger ? x.etiket ?? x.deger : ''}</span>
      <div class="cubuk" style=${{ height: `${(x.deger / en) * (yukseklik - 40)}px` }} /><span class="ay">${cevir(x.ad)}</span></div>`)}</div>`;
  }
  /* Kayıt penceresinin alt düğmeleri: Sil (varsa) · Vazgeç · Kaydet */
  /* serbest: yazma kısıtından bağımsız (Satış içindeki klips pencereleri: klipsi herkes girer). */
  function FormAlt({ kayit, sil: silFn, kapat, kaydet, mesgul, ek, kaydetYazi = 'Kaydet', serbest = false }) {
    if (!serbest && !yazabilir()) return saltAlt(kapat);
    return html`${(kayit && silFn || ek) && html`<div class="sol">${kayit && silFn && html`<button class="d tehlike" onClick=${silFn}><${Ikon} ad="cop" />${cevir("Sil")}</button>`}${ek}</div>`}
      <button class="d hayalet" onClick=${kapat}>${cevir("Vazgeç")}</button>
      <button class="d ana-d" disabled=${mesgul} onClick=${kaydet}><${Ikon} ad="tik" />${mesgul ? cevir("Kaydediliyor…") : cevir(kaydetYazi)}</button>`;
  }

  /* Yazdıkça altta öneri listesi açılan metin kutusu (datalist'ten farkı: ek bilgi ve klavyeyle seçim). */
  function OneriGirdi({ deger, degis, oneriler, sec, placeholder, otomatikOdak, sinif = '' }) {
    const [acik, setAcik] = useState(false);
    const [i, setI] = useState(0);
    const liste = oneriler.slice(0, 8);
    const secVe = (x) => { setAcik(false); sec(x); };
    return html`<div class="oneri-kap">
      <input class=${'girdi ' + sinif} value=${deger} placeholder=${placeholder} autofocus=${otomatikOdak} autocomplete="off"
        onFocus=${() => setAcik(true)} onBlur=${() => setTimeout(() => setAcik(false), 150)}
        onInput=${(e) => { degis(e.target.value); setAcik(true); setI(0); }}
        onKeyDown=${(e) => {
          if (!acik || !liste.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, liste.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(i - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); secVe(liste[i]); }
          else if (e.key === 'Escape') setAcik(false);
        }} />
      ${acik && liste.length > 0 && html`<div class="oneri-liste">${liste.map((x, j) => html`<button type="button" class=${j === i ? 'secili' : ''} onMouseDown=${(e) => { e.preventDefault(); secVe(x); }}>
        <b>${x.ad}</b>${x.alt && html`<span>${x.alt}</span>`}</button>`)}</div>`}
    </div>`;
  }

  /* ---------------- Üst çubuk araması ---------------- */
  function Arama({ kaynak }) {
    const d = depo();
    const [q, setQ] = useState('');
    const [acik, setAcik] = useState(false);
    const [sec, setSec] = useState(0);
    const girdi = useRef();
    useEffect(() => {
      const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); girdi.current?.focus(); } };
      window.addEventListener('keydown', f);
      return () => window.removeEventListener('keydown', f);
    }, []);
    const sonuc = useMemo(() => (q.trim() ? kaynak(d, q).slice(0, 12) : []), [q, d.surum]);
    const calistir = (x) => { setQ(''); setAcik(false); girdi.current?.blur(); x.fn && x.fn(); };
    return html`<div class="tz-ara"><${Ikon} ad="ara" boyut=${16} />
      <input ref=${girdi} placeholder=${cevir("Ara…  (Ctrl K)")} value=${q} onFocus=${() => setAcik(true)} onBlur=${() => setTimeout(() => setAcik(false), 150)}
        onInput=${(e) => { setQ(e.target.value); setSec(0); setAcik(true); }}
        onKeyDown=${(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSec(Math.min(sec + 1, sonuc.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSec(Math.max(sec - 1, 0)); }
          else if (e.key === 'Enter' && sonuc[sec]) calistir(sonuc[sec]);
          else if (e.key === 'Escape') { setQ(''); e.target.blur(); }
        }} />
      ${acik && q.trim() && html`<div class="tz-ara-sonuc">${sonuc.length ? sonuc.map((x, i) => html`<button class=${i === sec ? 'secili' : ''} onMouseDown=${(e) => { e.preventDefault(); calistir(x); }}><span class="tur">${cevir(x.tur)}</span><span>${x.ad}</span><span class="ek">${x.ek}</span></button>`)
        : html`<div class="soluk kucuk" style="padding:10px 12px">${cevir("Sonuç yok")}</div>`}</div>`}
    </div>`;
  }

  /* ---------------- Ayarlar: profil, bulut, çöp kutusu (modül kendi bölümlerini araya ekler) ---------------- */
  function AyarKarti({ baslik, aciklama, sag, children, ic = true }) {
    return html`<section class="kart" style="margin-bottom:16px">
      <div class="kart-bas"><div><h2>${baslik}</h2>${aciklama && html`<div class="kucuk soluk" style="margin-top:2px">${aciklama}</div>`}</div><div class="sag">${sag}</div></div>
      ${ic ? html`<div class="kart-ic">${children}</div>` : children}
    </section>`;
  }
  function Profil() {
    const [ad, setAd] = useState(b.kullanici);
    const [t, setT] = useState(temaAl());
    return html`<${AyarKarti} baslik=${cevir("Profil")} aciklama=${cevir("Adınız her kaydın geçmişinde “kim yaptı” olarak görünür. Bütün sistemlerde ortaktır.")}>
      <div class="form-izgara">
        ${b.hesap ? html`<${Alan} etiket=${cevir("Adınız")} sinif="s6"><div class="ust-satir">${b.hesap.ad} <span class="kucuk soluk mono">${b.hesap.kullanici}</span></div>
            <div class="kucuk soluk">${cevir(b.hesap.rol === 'yonetici' ? 'Yönetici' : 'Personel')}${b.hesap.mimar ? ' · ' + cevir('Sistem mimarı') : ''}${b.hesap.onay ? ' · ' + cevir('Talepleri onaylar') : ''}</div><//>`
          : html`<${Alan} etiket=${cevir("Adınız")} sinif="s6"><div style="display:flex;gap:8px"><input class="girdi" value=${ad} onInput=${(e) => setAd(e.target.value)} />
          <button class="d" disabled=${!ad.trim() || ad.trim() === b.kullanici} onClick=${() => { b.kullaniciAyarla(ad); bildir(cevir("Adınız güncellendi.")); }}>${cevir("Kaydet")}</button></div><//>`}
        <${Alan} etiket=${cevir("Görünüm")} sinif="s6"><div class="segment">${[['oto', cevir('Sistem', 'System')], ['acik', cevir('Açık', 'Light')], ['koyu', cevir('Koyu', 'Dark')]].map(([id, yazi]) => html`<button class=${t === id ? 'secili' : ''} onClick=${() => { setT(id); temaUygula(id); }}>${yazi}</button>`)}</div><//>
        ${b.hesap && NT.c.gorunumSecilebilir() && !NT.c.cihazPersonel() && html`<${CihazGorunumu} />`}
      </div>
    <//>`;
  }
  /* Cihaz görünümü (2.2): yönetim yetkili hesap bu cihazda programı personel gibi kullanır (ör. telefonda). Yalnız bu cihazı etkiler;
     geri dönüş Personel paneli › Profil'dedir. */
  function CihazGorunumu() {
    const gec = async () => {
      if (!(await onayla(cevir('Bu cihazda program personel görünümüyle açılacak: yalnız Personel ve Üretim panelleri görünür. Öteki cihazlarınız değişmez. Geri dönmek için Personel paneli › Profil.', 'On this device the app will open in the staff view: only the Staff and Production panels are shown. Your other devices do not change. To switch back: Staff panel › Profile.'),
        { baslik: cevir('Bu cihazda personel görünümü', 'Staff view on this device'), evet: cevir('Personel görünümüne geç', 'Switch to staff view') }))) return;
      NT.c.cihazGorunumuAyarla(true);
      location.href = NT.c.adres('portal');
    };
    return html`<${Alan} etiket=${cevir('Bu cihaz', 'This device')} sinif="s12">
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="d" onClick=${gec}><${Ikon} ad="kisi" boyut=${15} />${cevir('Bu cihazda personel görünümünü kullan', 'Use the staff view on this device')}</button>
      <span class="kucuk soluk">${cevir('Örneğin telefonda: program personel ekranlarıyla açılır, yetkiniz değişmez.', 'For example on a phone: the app opens with the staff screens; your permissions do not change.')}</span></div><//>`;
  }
  function Bulut() {
    const d = depo();
    return html`<${AyarKarti} baslik=${cevir("Bulut bağlantısı")} aciklama=${cevir("Kayıtlar internet üzerinden tutulur; bu sistemi açan herkes aynı kayıtları görür. İnternet yokken son kayıtlarla çalışır, yenileri bağlantı gelince gönderir.")}
      sag=${html`<button class="d kucuk-d" onClick=${async () => { await d.tara(); bildir(d.hata ? d.hata : cevir("Eşitlendi."), d.hata ? { tur: 'hata' } : {}); }}><${Ikon} ad="senkron" boyut=${15} />${cevir("Şimdi eşitle")}</button>`}>
      <div class="form-izgara">
        <div class="s6"><div class="alt-satir">${cevir("Bağlantı")}</div><div class="ust-satir">${b.mod === 'demo' ? cevir("Sunum modu (kaydedilmez)") : d.cevrimici ? cevir("Bulut · bağlı") : cevir("Bulut · bağlantı yok")}</div></div>
        <div class="s3"><div class="alt-satir">${cevir("Toplam hareket")}</div><div class="ust-satir sayi">${adetYaz(d.olaylar.size)}</div></div>
        <div class="s3"><div class="alt-satir">${cevir("Son eşitleme")}</div><div class="ust-satir">${d.sonEsitleme ? onceYaz(d.sonEsitleme) : '—'}</div></div>
        ${window.NT_SURUM_AKTIF && html`<div class="s12 kucuk soluk">${cevir("Program sürümü")} ${NT.c.surumYaz(window.NT_SURUM_AKTIF.surum)} ${cevir("· güncellemeler kendiliğinden gelir")}</div>`}
        ${d.bekleyen.length > 0 && html`<div class="s12 uyari-kutu kritik"><${Ikon} ad="uyari" /><span>${d.bekleyen.length} ${cevir("değişiklik bu bilgisayarda bekliyor; internete ulaşılınca otomatik gönderilecek.")}</span></div>`}
        ${d.hata && html`<div class="s12 uyari-kutu yok"><${Ikon} ad="uyari" /><span>${d.hata}</span></div>`}
        ${b.mod === 'bulut' && html`<div class="s12 dugmeler"><button class="d hayalet" onClick=${async () => { if (await onayla(cevir("Bu bilgisayarda oturumunuz kapanır (bütün sistemler için); bir dahaki açılışta ad soyad ve şifre yeniden sorulur. Buluttaki kayıtlara dokunulmaz.", "You will be signed out on this computer (all trackers); your name and password will be asked again next time. Cloud records are not touched."), { baslik: cevir("Oturumu kapat", "Sign out"), evet: cevir("Oturumu kapat", "Sign out") })) b.ayril(); }}>${cevir("Oturumu kapat", "Sign out")}</button></div>`}
      </div>
    <//>`;
  }
  /* turler: { koleksiyon: { ad: 'Sevkiyat', ozet: (r) => metin } } */
  function CopKutusu({ turler, depo: baskaDepo }) {
    const d = baskaDepo || depo();
    const silinen = Object.keys(turler).flatMap((c) => d.kayitlar(c, { silinenler: true }).filter((r) => r._silindi).map((r) => ({ c, r })))
      .sort((a, x) => x.r._degisim - a.r._degisim);
    return html`<${AyarKarti} ic=${false} baslik=${cevir("Çöp kutusu")} aciklama=${cevir("Silinen kayıtlar kalıcı olarak kaybolmaz; buradan geri alınabilir.")}>
      ${silinen.length ? html`<div class="tablo-kap" style="max-height:340px"><table class="tablo"><thead><tr><th>${cevir("Tür")}</th><th>${cevir("Kayıt")}</th><th>${cevir("Silen")}</th><th></th></tr></thead><tbody>
        ${silinen.map(({ c, r }) => html`<tr key=${r.id}><td>${cevir(turler[c].ad)}</td><td>${r.no && html`<span class="etiket-kod">${r.no}</span> `}${turler[c].ozet(r)}</td>
          <td>${r._degistiren} <span class="soluk kucuk">· ${onceYaz(r._degisim)}</span></td>
          <td class="sag"><button class="d kucuk-d" onClick=${async () => { await d.kaydet([{ op: 'undel', c, k: r.id }]); bildir(cevir("Geri alındı.")); }}><${Ikon} ad="geri" boyut=${15} />${cevir("Geri al")}</button></td></tr>`)}
      </tbody></table></div>` : html`<${BosDurum} ikon="cop" baslik=${cevir("Çöp kutusu boş")} />`}
    <//>`;
  }
  function Yedek({ onEk }) {
    const d = depo();
    return html`<${AyarKarti} baslik=${cevir("Yedek")} aciklama=${cevir("Kayıtlar bulutta durur; yine de ara sıra tam yedek indirip saklamanızı öneririz.")}>
      <button class="d" onClick=${() => { indir(`${onEk}-yedek-${bugun()}.json`, JSON.stringify({ uygulama: 'SKYHEM Takip', modul: b.modul.id, tarih: new Date().toISOString(), olaylar: d.sirali }, null, 1), 'application/json'); bildir(cevir("Yedek indirildi.")); }}><${Ikon} ad="indir" />${cevir("Tam yedek indir")}</button>
    <//>`;
  }
  /* Hesaplar: yalnız sistem mimarı (Kamil) ve onay yetkilisi (Farukcan) görür. Şifresini unutan kişiye yeni geçici şifre verilir;
     kişi bir sonraki girişte kendi şifresini yeniden belirler. Yetki sunucu işlevinde ayrıca denetlenir. */
  function Hesaplar() {
    const [liste, setListe] = useState(null);
    const [hata, setHata] = useState('');
    const [secili, setSecili] = useState('');
    const [sifre, setSifre] = useState('');
    const [bekle, setBekle] = useState(false);
    const yukle = () => NT.oturum.islev({ islem: 'liste' }).then((j) => setListe(j.hesaplar || []), (e) => setHata(cevir(e.message)));
    useEffect(() => { yukle(); }, []);
    const ver = async () => {
      if (sifre.length < 8) return setHata(cevir("Geçici şifre en az 8 karakter olmalı."));
      setHata(''); setBekle(true);
      try { await NT.oturum.islev({ islem: 'sifirla', kullanici: secili, sifre }); bildir(cevir("Geçici şifre verildi; kişi ilk girişte kendi şifresini belirleyecek.")); setSifre(''); setSecili(''); yukle(); }
      catch (e) { setHata(cevir(e.message)); } finally { setBekle(false); }
    };
    return html`<${AyarKarti} baslik=${cevir("Hesaplar")} aciklama=${cevir("Kişisel hesaplar. Şifresini unutan kişiye buradan yeni geçici şifre verilir; kişi ilk girişte kendi şifresini belirler.")}>
      ${!liste ? html`<div class="kucuk soluk">${hata || cevir("Yükleniyor…")}</div>` : html`
        <table class="tablo" style="width:100%;text-align:left"><thead><tr><th>${cevir("Kişi")}</th><th>${cevir("Kullanıcı adı")}</th><th>${cevir("Rol")}</th><th>${cevir("Şifre")}</th><th>${cevir("Son giriş")}</th><th /></tr></thead>
          <tbody>${liste.map((h) => html`<tr><td>${h.ad}</td><td class="mono kucuk">${h.kullanici}</td><td>${cevir(h.rol === 'yonetici' ? 'Yönetici' : 'Personel')}${h.mimar ? ' + ' + cevir('mimar') : ''}</td>
            <td>${h.durum === 'yok' ? html`<span class="rozet yok">${cevir('Hesap yok')}</span>` : h.sifreBelirlendi ? cevir('Kendi şifresi') : html`<span class="soluk">${cevir('Geçici')}</span>`}</td><td class="kucuk">${h.sonGiris ? onceYaz(Date.parse(h.sonGiris)) : '—'}</td>
            <td><button class="d kucuk-d" onClick=${() => { setSecili(h.kullanici); setSifre(''); setHata(''); }}>${h.durum === 'yok' ? cevir("Hesabı aç") : cevir("Geçici şifre ver")}</button></td></tr>`)}</tbody></table>
        ${secili && html`<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center"><span class="mono">${secili}</span>
          <input class="girdi" type="password" style="max-width:260px" placeholder=${cevir("Yeni geçici şifre (en az 8 karakter)")} value=${sifre} onInput=${(e) => setSifre(e.target.value)} autocomplete="new-password" />
          <button class="d ana-d" disabled=${bekle} onClick=${ver}>${cevir("Ver")}</button><button class="d hayalet" onClick=${() => setSecili('')}>${cevir("Vazgeç")}</button></div>`}
        ${hata && html`<div class="uyari-kutu yok" style="margin-top:10px"><${Ikon} ad="uyari" /><span>${hata}</span></div>`}`}
    <//>`;
  }
  /* Telefon bildirimi (2.7, Yusuf Yılmaz'ın Öneri Postası önerisi): uygulama kapalıyken yeni iş emri telefona bildirim olarak gelir.
     Asıl iş ortak/bulut.js › NT.telefonBildirimi'nde. Personel › Profil ve yönetimde Ayarlar › Profil aynı bileşeni kullanır. Sunumda sunucuya gidilmez; durum ?bildirim=acik|kapali|anaEkran|engelli ile seçilebilir. */
  const sunumMu = () => b.mod === 'demo';
  const adresParam = (ad) => new URLSearchParams(location.search).get(ad);
  /* Yönetimde (Ayarlar › Profil) kart yalnız telefonda görünür; bilgisayar programında gizlenir. */
  const telefonBildirimiKarti = (baslik, ic, durum) => ['desteklenmez', 'yukleniyor'].includes(durum) ? null
    : html`<${AyarKarti} baslik=${baslik}><div class="telefon-bildirimi" data-test="telefon-bildirimi" data-durum=${durum}>${ic}</div><//>`;
  const BILDIRIM_DURUMLARI = ['acik', 'kapali', 'engelli', 'anaEkran', 'desteklenmez'];
  function useTelefonBildirimi() {
    const sunum = sunumMu() && BILDIRIM_DURUMLARI.includes(adresParam('bildirim')) ? adresParam('bildirim') : sunumMu() ? 'kapali' : '';
    const [durum, setDurum] = useState(sunum || 'yukleniyor');
    const yenile = () => (sunumMu() ? Promise.resolve() : NT.telefonBildirimi.durum().then(setDurum, () => setDurum('desteklenmez')));
    useEffect(() => { yenile(); const f = () => document.visibilityState === 'visible' && yenile(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
    return [durum, setDurum, yenile];
  }
  function TelefonBildirimi({ sarmal = telefonBildirimiKarti }) {
    const [durum, setDurum, yenile] = useTelefonBildirimi();
    const [bekle, setBekle] = useState(false);
    const yap = async (fn, mesaj) => {
      setBekle(true);
      try { if (sunumMu()) setDurum(fn === 'ac' ? 'acik' : 'kapali'); else { await NT.telefonBildirimi[fn](); await yenile(); } bildir(mesaj); }
      catch (e) {
        if (!sunumMu()) await yenile();
        bildir(e.name === 'IzinYok' ? cevir('Bildirim izni verilmedi. İsterseniz telefon ayarlarından açabilirsiniz.', 'Notification permission was not given. You can turn it on in the phone settings.')
          : e.name === 'BaglantiYok' ? cevir('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.', 'Could not reach the server. Check the internet connection.')
          : cevir('Bildirimler açılamadı. Biraz sonra yeniden deneyin.', 'Notifications could not be turned on. Try again later.'), { tur: 'hata' });
      } finally { setBekle(false); }
    };
    const dene = async () => {
      if (sunumMu()) { bildir(cevir('Sunumda deneme bildirimi gösterilmez.', 'No test notification in the presentation.')); return; }
      try { await NT.telefonBildirimi.dene(cevir('Deneme bildirimi', 'Test notification'), cevir('Bildirimler bu telefonda çalışıyor.', 'Notifications work on this phone.')); }
      catch { bildir(cevir('Deneme bildirimi gösterilemedi.', 'The test notification could not be shown.'), { tur: 'hata' }); }
    };
    const ios = sunumMu() ? adresParam('cihaz') !== 'android' : NT.telefonBildirimi.iosMu();
    let ic;
    if (durum === 'yukleniyor') ic = html`<p class="soluk kucuk">${cevir('Denetleniyor…', 'Checking…')}</p>`;
    else if (durum === 'acik') ic = html`<div class="uyari-kutu iyi"><${Ikon} ad="tik" /><span>${cevir('Bu telefonda açık. Sizi bekleyen yeni bir iş olduğunda uygulama kapalı olsa da bildirim gelir; dokununca ilgili sayfa açılır.', 'On for this phone. When something new needs you, you get a notification even if the app is closed; tap it to open the related page.')}</span></div>
      <div class="pn-ayar"><button class="d" onClick=${dene}><${Ikon} ad="bilgi" boyut=${15} />${cevir('Deneme bildirimi göster', 'Show a test notification')}</button>
        <button class="d hayalet" disabled=${bekle} onClick=${() => yap('kapat', cevir('Bu telefonda bildirimler kapatıldı.', 'Notifications are off on this phone.'))}>${cevir('Bildirimleri kapat', 'Turn notifications off')}</button></div>`;
    else if (durum === 'kapali') ic = html`<p class="kucuk">${cevir('Açarsanız, sizi bekleyen yeni bir iş olduğunda (iş emri, talep, duyuru gibi) uygulama kapalıyken bile telefonunuza bildirim gelir.', 'If you turn this on, you get a phone notification when something new needs you (a work order, a request, an announcement), even when the app is closed.')}</p>
      <button class="d ana-d pn-bildirim-ac" disabled=${bekle} onClick=${() => yap('ac', cevir('Bildirimler açıldı.', 'Notifications are on.'))}><${Ikon} ad="bilgi" boyut=${15} />${cevir('Bildirimleri aç', 'Turn notifications on')}</button>
      <p class="soluk kucuk">${cevir('Telefon izin soracak: “İzin ver” deyin.', 'The phone will ask for permission: choose “Allow”.')}</p>`;
    else if (durum === 'anaEkran') ic = html`<p class="kucuk">${cevir('iPhone’da bildirim için uygulamayı önce ana ekrana eklemeniz gerekir:', 'On iPhone, first add the app to the home screen:')}</p>
      <ol class="pn-bildirim-adimlar">
        <li>${cevir('Safari’nin altındaki Paylaş düğmesine (kare ve yukarı ok) dokunun.', 'Tap the Share button (square with an up arrow) at the bottom of Safari.')}</li>
        <li>${cevir('Listeden “Ana Ekrana Ekle”yi seçin, sağ üstte “Ekle”ye dokunun.', 'Choose “Add to Home Screen”, then tap “Add”.')}</li>
        <li>${cevir('Ana ekrandaki SKYHEM simgesinden uygulamayı açın, giriş yapın ve Profil’e dönüp “Bildirimleri aç”a dokunun.', 'Open the app from the SKYHEM icon on the home screen, sign in, come back to Profile and tap “Turn notifications on”.')}</li>
      </ol><p class="soluk kucuk">${cevir('iOS 16.4 ya da daha yenisi gerekir.', 'Requires iOS 16.4 or later.')}</p>`;
    else if (durum === 'engelli') ic = html`<div class="uyari-kutu yok"><${Ikon} ad="uyari" /><span>${ios
        ? cevir('Bildirim izni kapalı. iPhone Ayarlar › Bildirimler › SKYHEM’den “Bildirimlere İzin Ver”i açın, sonra buraya dönün.', 'Notification permission is off. Open iPhone Settings › Notifications › SKYHEM and turn on “Allow Notifications”, then come back.')
        : cevir('Bildirim izni kapalı. Adres çubuğundaki kilit simgesi (ya da Ayarlar › Uygulamalar › SKYHEM) › Bildirimler’den izin verin, sonra buraya dönün.', 'Notification permission is off. Allow it from the lock icon in the address bar (or Settings › Apps › SKYHEM) › Notifications, then come back.')}</span></div>`;
    else ic = html`<p class="soluk kucuk">${cevir('Bu cihazda telefon bildirimi kullanılamıyor. Telefonda Chrome’dan ya da ana ekrana eklenmiş SKYHEM uygulamasından açın (iPhone’da iOS 16.4 ve sonrası).', 'Phone notifications are not available on this device. Open the app on a phone in Chrome or from the SKYHEM icon on the home screen (iPhone: iOS 16.4 or later).')}</p>`;
    return sarmal(cevir('Telefon bildirimleri', 'Phone notifications'), ic, durum);
  }

  function AyarlarSayfasi({ aciklama, cop, children }) {
    return html`<${Selam} baslik=${cevir("Ayarlar")}>${aciklama || cevir("Buradaki ayarlar bu sistemi kullanan herkes için ortaktır (profil ve görünüm hariç).")}<//>
      <${Profil} />${(b.hesap || b.mod === 'demo') && html`<${TelefonBildirimi} />`}${b.hesap && (b.hesap.mimar || b.hesap.onay) && html`<${Hesaplar} />`}${children}<${Bulut} />${cop && yazabilir() && html`<${CopKutusu} turler=${cop} />`}<${Yedek} onEk=${b.modul.id} />`;
  }

  /* ---------------- İskelet ---------------- */
  const sekmeAl = (sekmeler) => { const s = (location.hash.match(/^#\/(\w+)/) || [])[1]; return sekmeler.some((x) => x.id === s) ? s : sekmeler[0].id; };
  function Iskelet({ ayar }) {
    const { sekmeler, sayfalar, arama } = ayar;
    const eylemler = yazabilir() ? ayar.eylemler || [] : [];
    const [sekme, setSekme] = useState(sekmeAl(sekmeler));
    const d = depo();
    useEffect(() => {
      const f = () => { setSekme(sekmeAl(sekmeler)); window.scrollTo(0, 0); };
      window.addEventListener('hashchange', f);
      return () => window.removeEventListener('hashchange', f);
    }, []);
    // Tek tuş kısayolları (yazı alanında ve açık pencerede çalışmaz)
    useEffect(() => {
      const f = (e) => {
        if (e.target.closest && e.target.closest('input, textarea, select')) return;
        if (document.querySelector('.perde') || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
        const x = eylemler.find((a) => a.tus && a.tus.toLowerCase() === e.key.toLowerCase());
        if (x) { e.preventDefault(); x.fn(); }
      };
      window.addEventListener('keydown', f);
      return () => window.removeEventListener('keydown', f);
    }, []);
    const cevrimici = (d.kisiler || []).filter((k) => Date.now() - k.t < 90000);
    const durum = d.hata ? 'hata' : d.bekleyen.length ? 'bekliyor' : '';
    const Sayfa = sayfalar[sekme] || sayfalar[sekmeler[0].id];
    return html`<div class=${'tz-iskelet tz-m-' + b.modul.id}>
      <aside class="tz-yan">
        <a class="tz-marka" href=${NT.ui.panelSecimiAdresi()} title=${cevir('Paneller', 'Panels')}><img src="uygulama/ortak/logo.svg" alt="SKYHEM" /><span>${cevir(b.modul.ad)}</span></a>
        ${ayar.geri ? html`<a class="tz-anaekran" href=${ayar.geri.adres}>← ${ayar.geri.yazi}</a>` : html`<${AnaEkranLinki} />`}
        <nav class="tz-menu" aria-label=${cevir("Sayfalar")}>${sekmeler.map((s) => {
          const n = s.sayac ? s.sayac(d) : 0;
          return html`<a href=${'#/' + s.id} class=${sekme === s.id ? 'aktif' : ''}><${Ikon} ad=${s.ikon} />${cevir(s.ad)}${n > 0 ? html`<span class="n">${n}</span>` : ''}</a>`;
        })}</nav>
        ${eylemler.length > 0 && html`<div class="tz-menu-baslik">${cevir("Hızlı işlem")}</div>
        <nav class="tz-menu tz-hizli-menu" aria-label=${cevir("Hızlı işlem")}>${eylemler.map((x) => html`<button type="button" onClick=${x.fn} title=${cevir(x.alt)}>
          <${Ikon} ad=${x.ikon} />${cevir(x.ad)}${x.tus && html`<kbd>${x.tus}</kbd>`}</button>`)}</nav>`}
        <div class="tz-yan-alt">
          ${b.mod === 'bulut' && html`<div class="kisiler" title=${cevrimici.map((k) => k.ad).join(', ')}>
            ${cevrimici.slice(0, 5).map((k) => html`<${Avatar} key=${k.cihaz} ad=${k.ad} kucuk />`)}
            <span class="yazi">${cevrimici.length <= 1 ? cevir("Şu an sadece siz") : cevir(`${cevrimici.length} kişi çevrimiçi`, `${cevrimici.length} people online`)}</span></div>`}
          <button class=${'tz-canli ' + durum} onClick=${() => d.tara()} title=${cevir(d.hata || "Şimdi eşitle")}><span class="nokta" />
            <span><b>${b.mod === 'demo' ? cevir("Sunum modu") : d.tabloEksik ? cevir("Bulut kurulumu bekleniyor") : d.hata ? cevir("Bağlantı sorunu") : d.bekleyen.length ? NT.dil.m("{0} değişiklik bekliyor", d.bekleyen.length) : cevir("Eşitlendi")}</b>
              ${b.mod === 'demo' ? cevir("Örnek veri · kaydedilmez") : NT.dil.m("Bulut · {0}", d.sonEsitleme ? onceYaz(d.sonEsitleme) : '—')}</span></button>
          <a class="tz-kullanici" href=${ayar.sayfalar.ayarlar ? '#/ayarlar' : '#/' + sekmeler[0].id}><${Avatar} ad=${b.kullanici || '?'} kucuk /><span>${b.kullanici}</span></a>
        </div>
      </aside>
      <div class="tz-ana">
        ${b.mod === 'demo' && html`<div class="sunum-seridi" role="alert"><${Ikon} ad="uyari" boyut=${16} /><span><b>${cevir("SUNUM MODU")}</b> ${d instanceof NT.SunumDepo ? cevir('· Örnek kayıtlar bu tarayıcıda paylaşılır.', '· Sample records are shared in this browser.') : cevir("· Örnek veriler. Burada girdiğiniz hiçbir şey kaydedilmez; sayfa kapanınca silinir.")}</span>${!ayar.geri && html`<a href=${NT.c.adres(b.modul.id, { demo: false })}>${cevir("Gerçek verilerle aç →")}</a>`}</div>`}
        <header class="tz-ust">${arama ? html`<${Arama} kaynak=${arama} />` : ''}<span style="flex:1" /><${DilSecimi} /><${TemaDugmesi} /></header>
        <main class=${'tz-icerik' + (sekme === 'ayarlar' ? ' tz-klasik' : '')}>${!yazabilir() && sekme !== 'ayarlar' && html`<div class="uyari-kutu bilgi" style="margin-bottom:14px"><${Ikon} ad="bilgi" /><span>${cevir("Bu sistemde kayıtları yalnız Kamil, Farukcan Bey ve Baturhan Bey girebilir; siz görüntüleyebilirsiniz")}${NT.dil.yerel() === "tr-TR" ? kisit.ek : ""}.</span></div>`}<${Sayfa} /></main>
      </div>
    </div>`;
  }

  /* Giriş, ilk şifre ve hesap kurulumu ekranları ortak/bilesenler.js'te (NT.ui.Kurulum; Numune de aynısını kullanır). */
  const Kurulum = (p) => html`<${NT.ui.Kurulum} ...${p} />`;

  /* ---------------- Sunum modu: bellekte depo + modülün örnek senaryosu ---------------- */
  class BellekDosya {
    constructor(ad) { this.kind = 'file'; this.name = ad; this.veri = new Blob([]); this.zaman = Date.now(); }
    async getFile() { return new File([this.veri], this.name, { lastModified: this.zaman }); }
    async createWritable({ keepExistingData = false } = {}) {
      const parcalar = keepExistingData ? [this.veri] : [];
      return { seek: async () => {}, write: async (v) => { parcalar.push(v); }, close: async () => { this.veri = new Blob(parcalar); this.zaman = Date.now(); } };
    }
  }
  class BellekDizin {
    constructor(ad) { this.kind = 'directory'; this.name = ad; this.c = new Map(); }
    async getDirectoryHandle(ad, { create } = {}) { return this.al(ad, create, () => new BellekDizin(ad)); }
    async getFileHandle(ad, { create } = {}) { return this.al(ad, create, () => new BellekDosya(ad)); }
    al(ad, create, yeni) {
      if (!this.c.has(ad)) {
        if (!create) throw Object.assign(new Error('Bulunamadı: ' + ad), { name: 'NotFoundError' });
        this.c.set(ad, yeni());
      }
      return this.c.get(ad);
    }
    async *entries() { yield* this.c.entries(); }
  }
  /* senaryo(depo, { kim, zamanla }) — kim(ad): kaydı yapan kişi; zamanla(evs, tarih): olayları o güne taşır. */
  function demoTanimla(senaryo, { paylas = false, depoAdi } = {}) {
    async function doldur(d) {
      const zamanli = [];
      await senaryo(d, {
        kim: (ad) => { d.kullanici = ad; },
        kaydet: async (ops, tarih) => { const evs = await d.kaydet(ops); if (tarih) zamanli.push(...evs.map((e) => [e, tarih])); return evs; },
      });
      const bg = bugun();
      for (const [e, t] of zamanli) {
        const z = Date.parse(t + 'T09:00:00') + ((e.id.charCodeAt(0) * 7919) % (8 * 3600e3));
        e.t = t >= bg ? Math.min(z, Date.now() - 60e3) : z;
      }
      d.yenidenHesapla();
    }
    async function depoAc(modul, kullanici) {
      const d = new NT.SunumDepo(modul, kullanici);
      try { await d.baslat(doldur); }
      catch (e) { d.kapat(); throw e; }
      d.kullanici = kullanici;
      return d;
    }
    NT.demo = {
      aktif: new URLSearchParams(location.search).has('demo'),
      async kur(bag) {
        bag.kullanici = new URLSearchParams(location.search).get('kullanici') || 'Farukcan Bey';
        const d = paylas ? await depoAc(depoAdi || bag.modul.id, bag.kullanici)
          : new NT.Depo({ dizin: new BellekDizin('Demo'), cihaz: bag.cihaz, kullanici: bag.kullanici });
        if (paylas) {
          bag.depo = d;
          bag.mod = 'demo';
        } else {
          await bag.ac(d, 'demo', { hazirYap: false });
          await doldur(d);
        }
        d.kullanici = bag.kullanici;
        d.kisiler = [{ cihaz: 'demo-k', ad: 'Kamil Gülhan', t: Date.now() }, { cihaz: bag.cihaz, ad: bag.kullanici, t: Date.now() }];
        bag.durdur();
        bag.durumYap('hazir');
      },
    };
    return depoAc;
  }

  /* ---------------- Başlat ---------------- */
  function ErisimKapali() {
    const aciklama = b.modul.id === 'tedarik' ? cevir('Bu sistem yalnız Farukcan Biçer hesabına açık.', 'This tracker is available only to Farukcan Biçer.')
      : NT.c.personelRolu() ? cevir("Bu sistem yönetim panelindedir.", "This tracker is in the management panel.")
      : b.modul.id === 'su' ? '' : cevir("Bu sistemi yalnız Kamil, Farukcan Bey ve Baturhan Bey görebilir.");
    return html`<div class=${'tz-iskelet tz-m-' + b.modul.id}><div class="tz-ana"><main class="tz-icerik" style="max-width:560px;margin:12vh auto 0">
      <${BosDurum} ikon="yasak" baslik=${NT.dil.m("{0} size açık değil", cevir(b.modul.ad))} aciklama=${aciklama} />
      <div style="display:flex;justify-content:center;margin-top:16px"><${AnaEkranLinki} /></div></main></div></div>`;
  }

  function calistir(ayar) {
    function Kok() {
      useDil();
      const [, y] = useState(0);
      const tik = () => y((x) => x + 1);
      useEffect(() => { const birak = b.abone(tik); tik(); return birak; }, []);
      useEffect(() => {
        if (!b.depo) return undefined;
        const baslangic = Date.now();
        tik();
        return b.depo.abone(({ yeni }) => {
          tik();
          // Sunum deposu kendi cihaz kimliğini taşır (ortak/depo.js › SunumDepo); kişinin kendi değişikliği "uzak" sayılmasın.
          const uzak = (yeni || []).filter((e) => e.d !== b.cihaz && e.d !== b.depo.cihaz && e.t > baslangic - 5000 && (ayar.uzakKoleksiyonlar || []).includes(e.c));
          if (uzak.length) bildir(NT.dil.m("{0} {1} yaptı.", [...new Set(uzak.map((e) => e.u))].join(', '), uzak.length === 1 ? cevir('bir değişiklik', 'one change') : NT.dil.m('{0} değişiklik', uzak.length)));
        });
      }, [b.depo]);
      const ic = b.durum === 'hazir' && !gorebilir() ? html`<${ErisimKapali} />`
        : b.durum === 'hazir' && b.depo ? html`<${Iskelet} ayar=${ayar} />`
        : b.durum === 'basliyor' ? html`<div style="display:grid;place-items:center;height:100vh;color:var(--soluk)">${cevir("Yükleniyor…")}</div>` : html`<${Kurulum} />`;
      return html`${ic}<${Katman} /><${GlobalKatman} />`;
    }
    render(html`<${Kok} />`, document.getElementById('uygulama'));
    b.baslat();
  }

  NT.kabuk = {
    yazmaKisitla, yazabilir, yetkili, gorebilir, saltAlt, calistir, ac, sil, yeniNo, excel, sayiYaz, demoTanimla, temaUygula, temaAl,
    Selam, Kart, Cipler, Kpi, Cubuklar, FormAlt, OneriGirdi, AyarKarti, AyarlarSayfasi, TelefonBildirimi, useTelefonBildirimi, CopKutusu, Kurulum, TemaDugmesi, Katman,
  };
})();

/* Ülke listesi (Türkçe adlar, tarayıcının kendi çevirisiyle). Kayıtta Türkçe ad saklanır. */
(function () {
  'use strict';
  const NT = window.NT;
  const KODLAR = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ ' +
    'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH ' +
    'KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA ' +
    'PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG ' +
    'US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW').split(' ');
  let liste;
  NT.kabuk.ulkeler = () => {
    if (!liste) {
      let ad = (k) => k;
      try { const dn = new Intl.DisplayNames(['tr'], { type: 'region' }); ad = (k) => (k === 'XK' ? 'Kosova' : dn.of(k)); } catch { /* eski tarayıcı */ }
      liste = [...new Set(KODLAR.map(ad))].sort(NT.c.trSirala);
    }
    return liste;
  };
})();
