(function () {
  'use strict';
  const NT = window.NT, T = NT.tedarik, D = NT.tedarikDemo, K = NT.kabuk;
  const { html, useState, useEffect } = window.htmPreact;
  const { Modal, Ikon, BosDurum, BelgeKutusu, ekAc, bildir } = NT.ui;
  const { uid, bugun, tarihYaz, ara, sayi } = NT.c;
  const depo = () => NT.baglanti.depo;
  const gunay = () => T.ay(bugun());
  const ilkDonem = () => D.aktif ? '2026-10' : gunay();
  const aySecenekleri = (veri) => [...new Set([...D.aylar, gunay(), T.ay(NT.c.gunEkle(gunay()+'-01',-1)), ...veri.listeler.map((x) => T.ay(x.tarih)),
    ...veri.fisler.map((x) => T.ay(x.tarih)), ...veri.faturalar.map((x) => x.ay)])].sort();
  const urun = (kod) => D.katalog.find((x) => x.kod === kod);
  const malzeme = (x) => urun(x.urun) || D.katalog.find((u) => T.norm(u.ad) === T.norm(x.ad) && u.birim === x.birim);
  const durumRengi = (durum) => ({ 'Eşleşti':'iyi', 'Onay bekliyor':'bilgi', 'Adet farkı':'kritik', 'Fiş bulunamadı':'yok', 'Fatura bekliyor':'kritik',
    'Tamamlandı':'iyi', 'Kısmen alındı':'kritik', 'Alışveriş bekliyor':'bilgi' })[durum] || '';
  const Etiket = ({ durum }) => html`<span class=${'rozet ' + durumRengi(durum)}>${durum}</span>`;
  const Bos = ({ yazi }) => html`<${BosDurum} ikon="kutu" baslik=${yazi} />`;
  const isaret = (n) => (n > 0 ? '+' : '') + T.paraKesir(n);
  const belgeDugmesi = (ek) => ek && html`<button class="d kucuk-d" type="button" onClick=${() => ekAc(ek)}><${Ikon} ad="belge" />${ek.ad}</button>`;
  function Baslik({ baslik, yan, children }) {
    return html`<header class="td-baslik"><div><h1>${baslik}</h1>${children && html`<p>${children}</p>`}</div><div class="td-eylem">${yan}</div></header>`;
  }
  function Secim({ ad, deger, sec, liste }) {
    return html`<label class="td-alan"><span>${ad}</span><select class="girdi" aria-label=${ad} value=${deger} onChange=${(e) => sec(e.currentTarget.value)}>
      ${liste.map((x) => html`<option key=${x[0]} value=${x[0]}>${x[1]}</option>`)}</select></label>`;
  }
  const secenek = (l, bos) => [...(bos ? [['',bos]] : []), ...l.map((x) => [x,x])];
  const tedarikciListesi = (s) => [...new Set([...D.tedarikciler,...s.fisler.map((x) => x.tedarikci),...s.faturalar.map((x) => x.tedarikci)])];
  const birimler = ['adet','koli','kutu','paket','takım','çift','rulo','kg','m','L'];
  function Metin({ ad, deger = '', sec, liste = [], zorunlu = false }) {
    const [id] = useState(() => 'td-sec-'+uid());
    return html`<label class="td-alan"><span>${ad}</span><input class="girdi" value=${deger} list=${liste.length ? id : undefined}
      required=${zorunlu} onInput=${(e) => sec(e.currentTarget.value)} />${liste.length > 0 &&
      html`<datalist id=${id}>${liste.map((x) => html`<option key=${x} value=${x} />`)}</datalist>`}</label>`;
  }
  const AySec = ({ ad = 'Dönem', veri, deger, sec }) => html`<${Secim} ad=${ad} deger=${deger} sec=${sec} liste=${aySecenekleri(veri).map((x) => [x,T.ayYaz(x,true)])} />`;
  function useYaz(kapat) {
    const [mesgul, setMesgul] = useState(false);
    const [hata, setHata] = useState('');
    async function yaz(islem) {
      if (mesgul) return;
      setMesgul(true); setHata('');
      try { await islem(); kapat(); }
      catch (e) { setHata(e.message); }
      finally { setMesgul(false); }
    }
    return { mesgul, hata, yaz };
  }
  const Hata = ({ yazi }) => yazi && html`<p class="uyari-kutu kritik" role="alert">${yazi}</p>`;
  function usePersonelBaglantisi() {
    const [p, setP] = useState(null);
    const [hata, setHata] = useState('');
    const [, yenile] = useState(0);
    useEffect(() => {
      let acik = true, birak;
      const b = NT.baglanti;
      const baglan = () => D.aktif ? D.personelHazirla(b.kullanici) : Promise.resolve(b.depoOlustur('personel',b.kod,b.kullanici));
      baglan().then((d) => {
        if (!acik) { d.kapat(); return; }
        setP(d);
        const iptal = d.abone(() => { yenile((x) => x + 1); if (!D.aktif) setHata(d.hata || ''); });
        const tara = () => d.tara().catch((e) => { if (acik) setHata(e.message); });
        const zaman = D.aktif ? null : setInterval(tara,8000);
        birak = () => { clearInterval(zaman); iptal(); d.kapat?.(); };
        if (!D.aktif) tara();
      }).catch((e) => { if (acik) setHata(e.message); });
      return () => { acik = false; birak?.(); };
    }, []);
    return { p, hata };
  }

  const bekleyenTalepler = (p, veri) => T.talepSatirlari(p,veri)
    .filter((x) => x.adet - x.ayrilan > 1e-8).map((x) => ({ ...x, urun: malzeme(x)?.kod }));

  function Havuz() {
    const { p, hata } = usePersonelBaglantisi();
    const [secili, setSecili] = useState([]);
    const [goster, setGoster] = useState('');
    const [arama, setArama] = useState('');
    const bekleyen = bekleyenTalepler(p, T.tedarikVerisi(depo()));
    const grup = [...T.grupla(bekleyen, T.malzemeAnahtari)];
    const secilen = grup.filter(([k]) => secili.includes(k)).flatMap(([,l]) => l);
    function listeyeAl() {
      const kaynaklar = secilen.map((x) => ({
        id: uid(), urun: x.urun, ad: malzeme(x)?.ad || x.ad, birim: x.birim, kategori: malzeme(x)?.kategori || 'Katalog dışı',
        adet: x.adet - x.ayrilan, kisi: x.kisi, bolum: x.bolum, not: x.not, talep: x.talep, talepSatir: x.talepSatir, talepNo: x.talepNo,
      }));
      K.ac(ListeFormu, { kaynaklar, personel: p, sonra: () => { setSecili([]); location.hash = '/listeler'; } });
    }
    return html`<${Baslik} baslik="Sipariş havuzu" yan=${html`<button class="d" onClick=${() => K.ac(ListeFormu)}><${Ikon} ad="arti" />Yeni alışveriş listesi</button>`}>
      Personel’de onaylanan istekler burada ürün ve birim bazında birikir.
    <//>
    <div class="td-havuz-band">
      <span><b>${grup.length}</b> ürün sırada</span><span><b>${new Set(bekleyen.map((x) => x.talep)).size}</b> açık talep</span>
      <span><b>${bekleyen.filter((x) => x.acil).length}</b> acil kalem</span>
      <a class="d kucuk-d" href=${NT.c.adres('personel', { kullanici: NT.baglanti.kullanici }) + '&gorunum=yonetim'}>Personel talepleri <${Ikon} ad="ok" /></a>
    </div>
    <section class="td-havuz">
      <div class="td-yuzey-bas td-bas-yalin"><h2>Bekleyen malzemeler</h2><input type="search" class="girdi" aria-label="Havuzda ara" placeholder="Ürün veya kişi ara" value=${arama} onInput=${(e) => setArama(e.currentTarget.value)} /></div>
      <${Hata} yazi=${hata} />
      ${!p && !hata && html`<p class="td-bos-yazi">Personel istekleri yükleniyor…</p>`}
      ${p && !grup.length && html`<${Bos} yazi="Onaylı ve ayrılmamış talep yok" />`}
      <div class="td-kayit-izgara td-havuz-izgara">${grup.filter(([,l]) => l.some((x) => ara(x.ad + ' ' + x.kisi + ' ' + x.bolum, arama))).map(([k, l]) => {
        const u = malzeme(l[0]), ad = u?.ad || l[0].ad;
        return html`<article class=${'td-havuz-grup td-yuzey' + (secili.includes(k) ? ' td-secili' : '')} key=${k}>
          <div class="td-havuz-satir">
            <label><input type="checkbox" aria-label=${ad + ' seç'} checked=${secili.includes(k)} onChange=${(e) => setSecili((s) => e.currentTarget.checked ? [...s,k] : s.filter((x) => x !== k))} /></label>
            <button class="td-satir-dugme" type="button" aria-expanded=${goster === k} onClick=${() => setGoster(goster === k ? '' : k)}>
              <span><b>${ad}</b><small>${l.length} istek · ${T.miktar(T.toplam(l, (x) => x.adet - x.ayrilan), l[0].birim)}${l.some((x)=>x.acil) ? ' · Acil istek var' : ''}</small></span>
              <span aria-hidden="true">${goster === k ? '−' : '+'}</span>
            </button>
          </div>
          ${goster === k && html`<ul class="td-alt-satirlar">${l.map((x) => html`<li key=${x.id}><b>${x.kisi}</b><strong>${T.miktar(x.adet - x.ayrilan,x.birim)}</strong><small>${[x.talepNo,x.bolum,x.not].filter(Boolean).join(' · ')}</small></li>`)}</ul>`}
        </article>`;
      })}</div>
      <footer class="td-yuzey-alt td-havuz-alt"><span>${secilen.length ? secili.length + ' ürün grubu seçildi' : 'Bir listeye almak için ürün seç'}</span>
        <button type="button" class="d ana-d" disabled=${!secilen.length} onClick=${listeyeAl}>Alışveriş listesi oluştur <${Ikon} ad="ok" /></button></footer>
    </section>`;
  }
  const bosKalem = () => ({ id:uid(), urun:D.katalog[0]?.kod || '', ad:'', birim:D.aktif ? '' : 'adet',
    kategori:'', adet:1, kisi:'', bolum:'', not:'' });
  function ListeFormu({ kaynaklar, personel, sonra, kapat }) {
    const [baslik, setBaslik] = useState(kaynaklar ? 'Onaylı malzeme istekleri' : '');
    const [tarih, setTarih] = useState(bugun);
    const [alan, setAlan] = useState(D.aktif ? 'Barlas' : '');
    const [kalemler, setKalemler] = useState(kaynaklar || [bosKalem()]);
    const { mesgul, hata, yaz } = useYaz(kapat);
    const gecmis = T.tedarikVerisi(depo()).listeler.flatMap((x) => x.kalemler);
    const degis = (id, alan, deger) => setKalemler((l) => l.map((x) => x.id === id ? { ...x, [alan]: deger } : x));
    function kaydet(e) {
      e.preventDefault();
      yaz(async () => {
        if (!baslik.trim() || !alan.trim() || !kalemler.length || kalemler.some((x) => !Number.isFinite(+x.adet) || +x.adet <= 0 ||
          (!urun(x.urun) && (!x.ad?.trim() || !x.birim?.trim())))) throw Error('Liste adını, alışverişi yapacak kişiyi ve kalemleri kontrol edin.');
        if (personel) {
          await personel.tara();
          if (!D.aktif && !personel.cevrimici) throw Error('Personel istekleri güncellenemedi.');
        }
        await depo().numuneIslem((d) => {
          const guncel = new Map(T.talepSatirlari(personel, T.tedarikVerisi(d)).map((x) => [x.id,x]));
          const v = { no: K.yeniNo(d, 'liste', 'AL', tarih), baslik: baslik.trim(), tarih, alan:alan.trim(),
            kalemler: kalemler.map((x) => {
              if (x.talep) {
                const g = guncel.get(x.talep + ':' + x.talepSatir);
                if (!g || g.adet - g.ayrilan + 1e-8 < +x.adet) throw Error('Havuz değişti. Güncel istekleri tekrar seçin.');
              }
              const u = urun(x.urun);
              return { ...x, ad:x.ad?.trim() || u.ad, birim:x.birim?.trim() || u.birim, kategori:x.kategori?.trim() || u?.kategori || 'Katalog dışı',
                kisi:x.kisi?.trim() || '', bolum:x.bolum?.trim() || '', adet:+x.adet };
            }) };
          return [{ c: 'liste', k: uid(), v }];
        });
        bildir('Alışveriş listesi kaydedildi.');
        sonra?.();
      });
    }
    return html`<${Modal} baslik="Yeni alışveriş listesi" genis kapat=${kapat}>
      <form class="modal-ic td-form" onSubmit=${kaydet}>
        <div class="td-form-ust"><label class="td-alan"><span>Liste adı</span><input required class="girdi" value=${baslik} onInput=${(e) => setBaslik(e.currentTarget.value)} /></label>
          <label class="td-alan"><span>Alışveriş tarihi</span><input required type="date" class="girdi" value=${tarih} onInput=${(e) => setTarih(e.currentTarget.value)} /></label>
          ${D.aktif ? html`<${Secim} ad="Alışverişi yapacak kişi" sec=${setAlan} deger=${alan} liste=${secenek(D.alicilar)} />`
            : html`<${Metin} ad="Alışverişi yapacak kişi" sec=${setAlan} deger=${alan} liste=${D.alicilar} zorunlu />`}</div>
        ${kalemler.map((x, i) => html`<div class="td-form-kalem" key=${x.id}>
          ${x.talep ? html`<span><b>${x.ad}</b><small>${x.kisi} · ${x.talepNo}</small></span>` : D.aktif
            ? html`<${Secim} ad=${'Ürün ' + (i+1)} deger=${x.urun} sec=${(v) => degis(x.id,'urun',v)} liste=${D.katalog.map((u) => [u.kod,u.ad])} />`
            : html`<${Metin} ad=${'Ürün ' + (i+1)} deger=${x.ad} sec=${(v) => degis(x.id,'ad',v)} liste=${[...new Set(gecmis.map((k) => k.ad))]} zorunlu />
                <${Metin} ad="Birim" deger=${x.birim} sec=${(v) => degis(x.id,'birim',v)} liste=${birimler} zorunlu />`}
          <label class="td-alan"><span>Miktar · ${x.birim || urun(x.urun)?.birim || 'adet'}</span><input required type="number" min="0.001" step="any" class="girdi" value=${x.adet} onInput=${(e) => degis(x.id,'adet',e.currentTarget.value)} /></label>
          ${!x.talep && html`<${D.aktif ? Secim : Metin} ad="Kullanacak kişi" deger=${x.kisi} sec=${(v) => degis(x.id,'kisi',v)} liste=${D.aktif ? secenek(D.kisiler,'Seçin') : [...new Set(gecmis.map((k) => k.kisi).filter(Boolean))]} />
            <${D.aktif ? Secim : Metin} ad="Bölüm" deger=${x.bolum} sec=${(v) => degis(x.id,'bolum',v)} liste=${D.aktif ? secenek(D.bolumler,'Seçin') : D.bolumler} />
            ${!D.aktif && html`<${Metin} ad="Kategori" deger=${x.kategori} sec=${(v) => degis(x.id,'kategori',v)} liste=${D.kategoriler} />`}
            <label class="td-alan"><span>İş / kullanım notu</span><input class="girdi" value=${x.not} onInput=${(e) => degis(x.id,'not',e.currentTarget.value)} /></label>
            ${kalemler.length > 1 && html`<button type="button" class="d ikon-d" aria-label="Kalemi kaldır" onClick=${() => setKalemler((l) => l.filter((k) => x.id !== k.id))}>×</button>`}`}
        </div>`)}
        <${Hata} yazi=${hata} />
        <div class="td-form-alt">${!kaynaklar && html`<button type="button" class="d" onClick=${() => setKalemler((l) => [...l,bosKalem()])}>+ Malzeme ekle</button>`}
          <button type="submit" class="d ana-d" disabled=${mesgul}>Listeyi kaydet</button></div>
      </form>
    <//>`;
  }
  function listeDurumu(liste, giderler) {
    const alim = T.grupla(giderler.filter((x) => x.liste === liste.id), (x) => x.satir);
    const alinan = (id) => T.toplam(alim.get(id) || []);
    const acik = liste.kalemler.filter((x) => x.adet - alinan(x.id) > 1e-8).length;
    const durum = !acik ? 'Tamamlandı' : alim.size ? 'Kısmen alındı' : 'Alışveriş bekliyor';
    return { alinan, acik, durum };
  }
  function ListeDetayi({ id, kapat }) {
    const s = T.tedarikVerisi(depo()), x = s.listeler.find((l) => l.id === id);
    const { alinan, durum } = listeDurumu(x, s.giderler);
    return html`<${Modal} baslik=${x.no + ' · ' + x.baslik} kapat=${kapat} genis
      alt=${html`<button class="d" onClick=${() => window.print()}><${Ikon} ad="yazici" />Yazdır</button>
        <button class="d ana-d" disabled=${durum === 'Tamamlandı'} onClick=${() => K.ac(FisFormu, { listeId:id })}>Fiş kaydet</button>`}>
      <div class="modal-ic td-print-content">
        <div class="td-belge-meta"><span>${tarihYaz(x.tarih)} · ${x.alan}</span><${Etiket} durum=${durum} /></div>
        <div class="td-belge-kalemleri">${x.kalemler.map((k) => {
          const adet = alinan(k.id), kalan = Math.max(0,k.adet-adet);
          return html`<article class="td-kalem-karti" key=${k.id}><b>${k.ad}</b><small>${[k.kisi,k.bolum,k.talepNo,k.not].filter(Boolean).join(' · ')}</small>
            <progress max=${k.adet} value=${Math.min(k.adet,adet)} aria-label=${k.ad+' karşılanma durumu'}></progress>
            <div><span>${T.miktar(adet,k.birim)} alındı / ${T.miktar(k.adet,k.birim)} istendi</span>
              ${kalan ? html`<strong>${T.miktar(kalan,k.birim)} açık</strong>` : html`<${Etiket} durum="Tamamlandı" />`}</div></article>`;
        })}</div>
        <div class="td-eylem">${s.fisler.filter((f) => f.liste === id).map((f) => html`<button class="d kucuk-d" key=${f.id} onClick=${() => K.ac(FisDetayi,{id:f.id})}>${f.no} · ${f.tedarikci}</button>`)}</div>
      </div>
    <//>`;
  }
  function Listeler({ ilkAy = '' }) {
    const s = T.tedarikVerisi(depo());
    const [filtre,setFiltre] = useState('');
    const [a,setAy] = useState(ilkAy);
    const listeler = s.listeler.filter((l) => !a || T.ay(l.tarih) === a)
      .map((l) => ({ ...l, ...listeDurumu(l,s.giderler) })).filter((l) => !filtre || l.durum === filtre)
      .sort((l,r) => r.tarih.localeCompare(l.tarih) || r.no.localeCompare(l.no));
    return html`<${Baslik} baslik="Alışveriş listeleri" yan=${html`<button class="d ana-d" onClick=${() => K.ac(ListeFormu)}><${Ikon} ad="arti" />Yeni liste</button>`}>
      İstenen, alınan ve eksik kalan miktarlar.
    <//>
    <div class="td-filtreler"><${Secim} ad="Dönem" deger=${a} sec=${setAy} liste=${[['','Tüm aylar'],...aySecenekleri(s).map((x) => [x,T.ayYaz(x,true)])]} />
      <${Secim} ad="Durum" deger=${filtre} sec=${setFiltre} liste=${secenek(['Alışveriş bekliyor','Kısmen alındı','Tamamlandı'],'Tümü')} /></div>
    <div class="td-kayit-izgara">${listeler.map((x) => html`<button type="button" class="td-kayit-kart td-yuzey" key=${x.id} onClick=${() => K.ac(ListeDetayi,{id:x.id})}>
      <span class="td-kayit-ust"><span class="td-kayit-kod">${x.no}</span><${Etiket} durum=${x.durum} /></span>
      <b class="td-kayit-ad">${x.baslik}</b><span class="td-kayit-alt"><span>${tarihYaz(x.tarih)} · ${x.alan}</span><strong>${x.kalemler.length} kalem${x.acik ? ' · '+x.acik+' açık' : ''}</strong></span>
    </button>`)}</div>${!listeler.length && html`<${Bos} yazi="Bu filtreye uygun liste yok" />`}`;
  }

  function FisFormu({ listeId, kapat }) {
    const s = T.tedarikVerisi(depo());
    const [liste, setListe] = useState(listeId || '');
    const l = s.listeler.find((x) => x.id === liste);
    const [tedarikci, setTedarikci] = useState('');
    const [no, setNo] = useState('');
    const [tarih, setTarih] = useState(bugun);
    const [ekler, setEkler] = useState([]);
    const [alinan, setAlinan] = useState({});
    const { yaz, mesgul, hata } = useYaz(kapat);
    function kaydet(e) {
      e.preventDefault();
      yaz(async () => {
        const v = { liste, tedarikci:tedarikci.trim(), no: no.trim(), tarih, ekler, alan: l?.alan };
        if (!l || !v.tedarikci || !v.no) throw Error('Listeyi, tedarikçiyi ve fiş numarasını seçin.');
        await depo().numuneIslem((d) => {
          const guncel = T.tedarikVerisi(d);
          if (guncel.fisler.some((x) => T.norm(x.tedarikci) === T.norm(v.tedarikci) && x.no === v.no && x.tarih.slice(0,4) === tarih.slice(0,4))) throw Error('Bu fiş numarası aynı tedarikçi için kayıtlı.');
          const kalan = listeDurumu(l, guncel.giderler).alinan;
          const kalemler = l.kalemler.filter((k) => +alinan[k.id] > 0).map((k) => {
            if (+alinan[k.id] + kalan(k.id) > k.adet + 1e-8) throw Error(k.ad + ' miktarı listedeki açığı aşıyor.');
            return { ...k, id: uid(), satir: k.id, adet: +alinan[k.id] };
          });
          if (!kalemler.length) throw Error('Alınan kalemlerden en az birinin miktarını girin.');
          return [{ c:'fis', k:uid(), v:{...v,kalemler} }];
        });
        bildir('Fiş kaydedildi. İlgili taleplerin alınan miktarı güncellendi.');
      });
    }
    return html`<${Modal} baslik="Alışveriş fişi kaydet" genis kapat=${kapat}>
      <form class="modal-ic td-form" onSubmit=${kaydet}>
        <${Secim} ad="Alışveriş listesi" deger=${liste} sec=${(v) => {setListe(v);setAlinan({});}} liste=${[['','Seçin'], ...s.listeler.filter((x) => x.id === liste || listeDurumu(x,s.giderler).acik).slice().reverse().map((x) => [x.id,x.no+' · '+x.baslik])]} />
        <div class="td-form-ust"><${D.aktif ? Secim : Metin} ad="Tedarikçi" deger=${tedarikci} sec=${setTedarikci} liste=${D.aktif ? secenek(D.tedarikciler,'Seçin') : tedarikciListesi(s)} zorunlu />
          <label class="td-alan"><span>Fiş numarası</span><input required class="girdi" value=${no} onInput=${(e) => setNo(e.currentTarget.value)} /></label>
          <label class="td-alan"><span>Alışveriş tarihi</span><input required class="girdi" type="date" value=${tarih} onInput=${(e) => setTarih(e.currentTarget.value)} /></label></div>
        ${l && l.kalemler.map((x) => {
          const kalan = Math.max(0,x.adet-listeDurumu(l,s.giderler).alinan(x.id));
          return kalan > 0 && html`<div class="td-form-kalem" key=${x.id}><span><b>${x.ad}</b><small>${x.kisi || x.bolum || 'Atanmamış'} · ${T.miktar(kalan,x.birim)} açık</small></span>
            <label class="td-alan"><span>Alınan miktar</span><input aria-label=${x.ad + ' · ' + (x.kisi || x.id)} class="girdi" type="number" min="0" max=${kalan} step="any" value=${alinan[x.id] || ''} onInput=${(e) => {const v=e.currentTarget.value;setAlinan((p) => ({...p,[x.id]:v}));}} /></label></div>`;
        })}
        <${BelgeKutusu} baslik="Fiş görseli veya PDF" ekler=${ekler} degis=${setEkler} />
        <${Hata} yazi=${hata} /><div class="td-form-alt"><button class="d ana-d" type="submit" disabled=${mesgul}>Fişi kaydet</button></div>
      </form>
    <//>`;
  }
  function FisDetayi({ id, kapat }) {
    const s = T.tedarikVerisi(depo()), f = s.fisler.find((x) => x.id === id);
    const l = s.listeler.find((x) => x.id === f.liste);
    return html`<${Modal} baslik=${f.no + ' · Alışveriş fişi'} kapat=${kapat} genis>
      <div class="modal-ic"><div class="td-belge-meta"><span>${f.tedarikci} · ${tarihYaz(f.tarih)}</span><span>Alışverişi yapan ${f.alan}</span></div>
        <div class="td-belge-kalemleri">${s.giderler.filter((x) => x.fis === id).map((k) => html`<article class="td-kalem-karti" key=${k.id}>
          <b>${k.ad}</b><small>${[k.kisi,k.bolum,k.not].filter(Boolean).join(' · ')}</small>
          <div><strong>${T.miktar(k.adet,k.birim)} alındı</strong><${Etiket} durum=${k.durum} /></div>
        </article>`)}</div>
        <div class="td-eylem">${l && html`<button class="d kucuk-d" onClick=${() => K.ac(ListeDetayi,{id:l.id})}>${l.no} · Listeyi aç</button>`}${f.ekler?.map(belgeDugmesi)}</div>
      </div><//>`;
  }
  function Fisler() {
    const s = T.tedarikVerisi(depo());
    const [a,setAy] = useState(ilkDonem);
    const [firma,setFirma] = useState('');
    const fisler = s.fisler.filter((f) => T.ay(f.tarih) === a && (!firma || f.tedarikci === firma)).sort((l,r) => r.tarih.localeCompare(l.tarih));
    return html`<${Baslik} baslik="Alışveriş fişleri" yan=${html`<button class="d ana-d" onClick=${() => K.ac(FisFormu)}><${Ikon} ad="arti" />Fiş kaydet</button>`}>
      Tedarikçilerden gelen fişlerin ürün ve miktar kayıtları.
    <//>
    <div class="td-filtreler"><${AySec} veri=${s} deger=${a} sec=${setAy} /><${Secim} ad="Tedarikçi" deger=${firma} sec=${setFirma} liste=${secenek(tedarikciListesi(s),'Tüm tedarikçiler')} /></div>
    ${[...T.grupla(fisler,(f)=>f.tarih)].map(([tarih, grup]) => html`<section class="td-fis-gunu" key=${tarih}>
      <h2>${tarihYaz(tarih)}</h2><div class="td-kayit-izgara">${grup.map((f) => html`<button type="button" class="td-kayit-kart td-fis-karti td-yuzey" key=${f.id} onClick=${() => K.ac(FisDetayi,{id:f.id})}>
        <span class="td-kayit-ust"><span class="td-kayit-kod">${f.no}</span><span>${f.kalemler.length} kalem</span></span>
        <b class="td-kayit-ad">${f.tedarikci}</b><span class="td-kayit-alt">Alışverişi yapan ${f.alan}</span>
      </button>`)}</div></section>`)}
    ${!fisler.length && html`<${Bos} yazi="Bu dönemde fiş yok" />`}`;
  }

  function FaturaFormu({ kapat, donem, belge }) {
    const s = T.tedarikVerisi(depo());
    const yeni = () => ({ id:uid(), urun:D.katalog[0]?.kod || '', ad:'', birim:'adet', adet:'1', fiyat:'' });
    const deger = (x) => x.urun || 'diger:' + T.malzemeAnahtari(x);
    const diger = new Map([...s.giderler, ...(belge?.kalemler || [])].filter((x) => !x.urun).map((x) => [deger(x),x]));
    const urunSecenekleri = [...D.katalog.map((u) => [u.kod,u.ad]), ...[...diger].map(([k,x]) => [k,x.ad + ' · ' + x.birim])];
    const [a,setAy] = useState(belge?.ay || donem);
    const [tedarikci,setTedarikci] = useState(belge?.tedarikci || '');
    const [tarih,setTarih] = useState(belge?.tarih || bugun());
    const [no,setNo] = useState(belge?.no || '');
    const [satirlar,setSatirlar] = useState(() => belge?.kalemler.map((k) => ({...k,id:uid(), urun:deger(k), fiyat:String(k.fiyat/100)})) || [yeni()]);
    const [ekler,setEkler] = useState(belge?.ekler || []);
    const { yaz, mesgul, hata } = useYaz(kapat);
    const degis = (id, alan, deger) => setSatirlar((l) => l.map((x) => x.id === id ? { ...x,[alan]:deger } : x));
    function kaydet(e) {
      e.preventDefault();
      yaz(async () => {
        const fiyatGecerli = (x) => /^\d+(?:[,.]\d{1,2})?$/.test(x.fiyat.trim()) && sayi(x.fiyat) >= 0;
        if (!tedarikci.trim() || !no.trim() || satirlar.some((x) => !Number.isFinite(+x.adet) || +x.adet <= 0 || !fiyatGecerli(x) ||
          (!D.aktif && (!x.ad?.trim() || !x.birim?.trim())))) throw Error('Tedarikçi, fatura numarası, miktar ve satır fiyatlarını kontrol edin.');
        await depo().numuneIslem((d) => {
          if (d.kayitlar('fatura').some((f) => f.id !== belge?.id && f.no === no.trim() && T.norm(f.tedarikci) === T.norm(tedarikci) && f.tarih.slice(0,4) === tarih.slice(0,4))) {
            throw Error('Bu fatura aynı tedarikçi için kaydedilmiş.');
          }
          const kalemler = satirlar.map((x) => {
            const u = D.aktif ? urun(x.urun) || diger.get(x.urun) : { ad:x.ad.trim(), birim:x.birim.trim() };
            const kaynak = s.giderler.find((g) => T.malzemeAnahtari(g) === T.malzemeAnahtari(u));
            const fiyat = Math.round(sayi(x.fiyat)*100);
            return { urun:u.kod || '',ad:u.ad,birim:u.birim,kategori:u.kategori || kaynak?.kategori || 'Katalog dışı', adet:+x.adet, fiyat, tutar:Math.round(+x.adet*fiyat) };
          });
          return [{ c:'fatura', k:belge?.id || uid(), v:{ no:no.trim(), tarih, ay:a, tedarikci:tedarikci.trim(), kalemler, ekler } }];
        });
        bildir('Fatura kaydedildi. Eşleştirme ekranı güncellendi.');
      });
    }
    return html`<${Modal} baslik=${belge ? 'Fatura düzenle' : 'Ay sonu faturası ekle'} genis kapat=${kapat}>
      <form class="modal-ic td-form" onSubmit=${kaydet}>
        <div class="td-form-ust"><${D.aktif ? Secim : Metin} ad="Tedarikçi" deger=${tedarikci} sec=${setTedarikci} liste=${D.aktif ? secenek(D.tedarikciler,'Seçin') : tedarikciListesi(s)} zorunlu />
          <${AySec} ad="Fiş dönemi" veri=${s} deger=${a} sec=${setAy} />
          <label class="td-alan"><span>Fatura tarihi</span><input required type="date" class="girdi" value=${tarih} onInput=${(e) => setTarih(e.currentTarget.value)} /></label>
          <label class="td-alan"><span>Fatura numarası</span><input required class="girdi" value=${no} onInput=${(e) => setNo(e.currentTarget.value)} /></label></div>
        <${BelgeKutusu} baslik="Fatura PDF’i" ekler=${ekler} degis=${setEkler} />
        <h3>Fatura kalemleri</h3>
        ${satirlar.map((x,i) => html`<div class="td-form-kalem" key=${x.id}>
          ${D.aktif ? html`<${Secim} ad=${'Ürün ' + (i+1)} deger=${x.urun} sec=${(v) => degis(x.id,'urun',v)} liste=${urunSecenekleri} />`
            : html`<${Metin} ad=${'Ürün ' + (i+1)} deger=${x.ad} sec=${(v) => degis(x.id,'ad',v)}
                liste=${[...new Set(s.giderler.filter((g) => g.ay===a && T.norm(g.tedarikci)===T.norm(tedarikci)).map((g) => g.ad))]} zorunlu />
              <${Metin} ad="Birim" deger=${x.birim} sec=${(v) => degis(x.id,'birim',v)} liste=${birimler} zorunlu />`}
          <label class="td-alan"><span>Fatura miktarı</span><input type="number" required min="0.001" step="any" class="girdi" value=${x.adet} onInput=${(e) => degis(x.id,'adet',e.currentTarget.value)} /></label>
          <label class="td-alan"><span>Net birim fiyatı · TL</span><input required inputmode="decimal" class="girdi" value=${x.fiyat} onInput=${(e) => degis(x.id,'fiyat',e.currentTarget.value)} /></label>
          ${satirlar.length > 1 && html`<button type="button" class="d ikon-d" aria-label="Kalemi kaldır" onClick=${() => setSatirlar((l) => l.filter((k) => x.id !== k.id))}>×</button>`}
        </div>`)}
        <${Hata} yazi=${hata} />
        <div class="td-form-alt"><button type="button" class="d" onClick=${() => setSatirlar((l) => [...l,yeni()])}>+ Fatura satırı</button><button class="d ana-d" type="submit" disabled=${mesgul}>Faturayı kaydet</button></div>
      </form><//>`;
  }
  function EslesmeDetayi({ id, kapat }) {
    const s = T.tedarikVerisi(depo()), x = s.eslesmeler.find((e) => e.id === id);
    const { mesgul, hata, yaz } = useYaz(kapat);
    const faturalar = [...new Set(x.belge.map((k) => k.fatura))].map((id) => s.faturalar.find((f) => f.id === id));
    async function onayla() {
      await depo().numuneIslem((d) => {
        const e = T.tedarikVerisi(d).eslesmeler.find((g) => g.id === id);
        if (!e?.uyumlu || e.imza !== x.imza) throw Error('Kayıtlar değişti. Karşılaştırmayı tekrar açın.');
        return [{ c:'mutabakat',k:id,v:{imza:e.imza} }];
      });
      bildir('Eşleşme onaylandı. Maliyet rapora işlendi.');
    }
    return html`<${Modal} baslik=${x.ad + ' · Fatura eşleştirme'} genis kapat=${kapat}
      alt=${html`<button class="d" onClick=${kapat}>Kapat</button>
        ${x.uyumlu && !x.onay && html`<button class="d ana-d" disabled=${mesgul} onClick=${() => yaz(onayla)}>Eşleşmeyi onayla</button>`}`}>
      <div class="modal-ic"><div class="td-belge-meta"><b>${x.tedarikci} · ${T.ayYaz(x.ay,true)}</b><${Etiket} durum=${x.durum} /></div>
        <div class="td-mutabakat-ozet"><div><small>Fiş miktarı</small><b>${T.miktar(x.alinan,x.birim)}</b></div>
          <div><small>Fatura miktarı</small><b>${T.miktar(x.faturalanan,x.birim)}</b></div>
          <div><small>Fark</small><b>${isaret(x.faturalanan-x.alinan)} ${x.birim}</b></div></div>
        <div class="td-eslesme-kolon">
          <section><h3>Fiş kalemleri</h3>${x.gercek.length ? x.gercek.map((f) => html`<div class="td-belge-satir" key=${f.fis + f.id}>
            <button class="td-metin-dugme" onClick=${() => K.ac(FisDetayi,{id:f.fis})}>${f.fisNo}</button><span>${T.miktar(f.adet,f.birim)}</span></div>`) : html`<p>Bu malzemeye ait fiş bulunamadı.</p>`}</section>
          <section><h3>Fatura kalemleri</h3>${x.belge.map((b) => html`<div class="td-belge-satir" key=${b.belgeSatir}><b>${b.faturaNo}</b><span>${T.miktar(b.adet,b.birim)} · ${T.tl(b.tutar)}</span></div>`)}
            ${faturalar.map((f) => html`<div class="td-eylem" key=${f.id}>${f.ekler?.map(belgeDugmesi)}<button class="d kucuk-d" onClick=${() => K.ac(FaturaFormu,{belge:f})}>Fatura kalemlerini düzenle</button></div>`)}
            ${!x.belge.length && html`<button class="d kucuk-d" onClick=${() => K.ac(FaturaFormu,{donem:x.ay})}>Fatura ekle</button>`}
          </section>
        </div><${Hata} yazi=${hata} />
      </div><//>`;
  }
  function FaturaKontrolu({ ilkAy, ilkFirma = '', ilkDurum = '' }) {
    const s = T.tedarikVerisi(depo());
    const [a,setAy] = useState(ilkAy || ilkDonem());
    const [firma,setFirma] = useState(ilkFirma);
    const [durum,setDurum] = useState(ilkDurum);
    const donem = s.eslesmeler.filter((x) => x.ay === a && (!firma || x.tedarikci === firma));
    const secili = donem.filter((x) => !durum || x.durum === durum);
    const sirali = [...secili].sort((x,y) => Number(x.onay) - Number(y.onay) || Number(y.durum === 'Adet farkı') - Number(x.durum === 'Adet farkı') || x.ad.localeCompare(y.ad,'tr'));
    return html`<${Baslik} baslik="Fatura kontrolü" yan=${html`<button class="d ana-d" onClick=${() => K.ac(FaturaFormu,{donem:a})}><${Ikon} ad="arti" />Fatura ekle</button>`}>
      Ayın fişleri ile faturadaki ürün ve miktarları karşılaştır.
    <//>
    <div class="td-havuz-band"><span><b>${donem.filter((x) => x.onay).length}</b> eşleşti</span>
      <span><b>${donem.filter((x) => x.durum === 'Adet farkı' || x.durum === 'Fiş bulunamadı').length}</b> uyuşmazlık</span>
      <span><b>${donem.filter((x) => x.durum === 'Fatura bekliyor').length}</b> fatura bekliyor</span>
      <span><b>${T.tl(T.toplam(donem.filter((x) => x.onay), (x) => x.tutar))}</b> rapora işlendi</span></div>
    <div class="td-filtreler"><${AySec} veri=${s} deger=${a} sec=${setAy} />
      <${Secim} ad="Tedarikçi" deger=${firma} sec=${setFirma} liste=${secenek([...new Set([...D.tedarikciler,...s.eslesmeler.map((x) => x.tedarikci)])],'Tüm tedarikçiler')} />
      <${Secim} ad="Durum" deger=${durum} sec=${setDurum} liste=${secenek(['Adet farkı','Onay bekliyor','Fatura bekliyor','Fiş bulunamadı','Eşleşti'],'Tümü')} /></div>
    <div class="td-kayit-izgara">${sirali.map((x) => html`<button type="button" class=${'td-kayit-kart td-fatura-kart td-yuzey'+(x.durum==='Adet farkı'?' td-fark-karti':'')} key=${x.id}
      aria-label=${x.ad} onClick=${() => K.ac(EslesmeDetayi,{id:x.id})}>
      <span class="td-kayit-ust"><small>${x.tedarikci}</small><${Etiket} durum=${x.durum} /></span>
      <b class="td-kayit-ad">${x.ad}</b>
      <span class="td-belge-olculer"><span><small>Fiş</small><b>${T.miktar(x.alinan,x.birim)}</b></span>
        <span><small>Fatura</small><b>${x.belge.length ? T.miktar(x.faturalanan,x.birim) : '—'}</b></span></span>
      <span class="td-kayit-alt"><span>${x.durum === 'Adet farkı' ? isaret(x.faturalanan-x.alinan)+' '+x.birim+' fark' : 'Net fatura tutarı'}</span><strong>${x.belge.length ? T.tl(x.tutar) : '—'}</strong></span>
    </button>`)}
      ${!sirali.length && html`<${Bos} yazi="Bu filtreye uygun eşleştirme yok" />`}
    </div>`;
  }

  NT.tedarikIslem = { Havuz, Listeler, Fisler, FaturaKontrolu, ListeFormu, FisDetayi, EslesmeDetayi,
    Baslik, Bos, Etiket, Secim, AySec, secenek, aySecenekleri, ilkDonem, depo, listeDurumu, usePersonelBaglantisi, bekleyenTalepler };
})();
