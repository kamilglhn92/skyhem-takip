(function () {
  'use strict';
  const NT = window.NT, T = NT.tedarik, I = NT.tedarikIslem;
  const { html, useState } = window.htmPreact;
  const { Ikon } = NT.ui;
  const { tarihYaz } = NT.c;
  const acikKontroller = [
    { ad:'Adet farkı', ikon:'uyari', ton:'kritik' },
    { ad:'Fiş bulunamadı', ikon:'belge', ton:'kritik' },
    { ad:'Onay bekliyor', ikon:'sayim', ton:'bilgi' },
    { ad:'Fatura bekliyor', ikon:'saat', ton:'bekliyor' },
  ];

  function donemler(veri) {
    return new Map(I.aySecenekleri(veri).map((ay) => [ay, {
      ay, listeler:[], fisler:[], faturalar:[], eslesmeler:[], onaylanan:0, tutar:0,
    }]));
  }
  function ozetle(veri) {
    const aylar = donemler(veri);
    for (const x of veri.listeler) aylar.get(T.ay(x.tarih)).listeler.push(x);
    for (const x of veri.fisler) aylar.get(T.ay(x.tarih)).fisler.push(x);
    for (const x of veri.faturalar) aylar.get(x.ay).faturalar.push(x);
    for (const x of veri.eslesmeler) {
      const d = aylar.get(x.ay);
      d.eslesmeler.push(x);
      if (x.onay) { d.onaylanan++; d.tutar += x.tutar; }
    }
    return aylar;
  }
  const aktifDonem = (d) => d.listeler.length || d.fisler.length || d.faturalar.length;

  function Kapanis({ d, ac }) {
    const toplam = d.eslesmeler.length, kalan = toplam - d.onaylanan;
    const oran = toplam ? 100 * d.onaylanan / toplam : 0;
    const yuzde = kalan ? Math.min(99,Math.round(oran)) : Math.round(oran);
    return html`<section class="td-g-kapanis" aria-labelledby="td-g-kapanis-baslik">
      <div class="td-g-kapanis-ic">
        <span class="td-g-kapanis-durum"><i></i>${!toplam ? 'Kayıt bekleniyor' : kalan ? 'Dönem açık' : 'Dönem kapandı'}</span>
        <h2 id="td-g-kapanis-baslik">Fatura kapanışı</h2>
        <dl><dt>Eşleşen net harcama</dt><dd>${d.onaylanan ? T.tl(d.tutar) : '—'}</dd></dl>
        <button type="button" class="td-g-kapanis-dugme" onClick=${ac}>Fatura kontrolünü aç <${Ikon} ad="ok" boyut=${16} /></button>
      </div>
      <div class="td-g-kapsam">
        <div class="td-g-halka" style=${{'--oran':oran+'%'}}>
          <span><strong>${toplam ? '%'+yuzde : '—'}</strong><small>eşleşme</small></span>
        </div>
        <span><b>${d.onaylanan} / ${toplam}</b> kalem onaylandı</span>
      </div>
    </section>`;
  }

  function Inceleme({ d, ac }) {
    const gruplar = T.grupla(d.eslesmeler,(x) => x.durum);
    return html`<section class="td-g-inceleme td-yuzey" aria-labelledby="td-g-inceleme-baslik">
      <h2 id="td-g-inceleme-baslik">İnceleme sırası</h2>
      ${d.onaylanan === d.eslesmeler.length ? html`<div class="td-g-sakin">
        <span class="td-g-isaret"><${Ikon} ad=${d.onaylanan ? 'tik' : 'belge'} boyut=${22} /></span>
        <div><b>${d.onaylanan ? 'Tüm kalemler eşleşti' : 'İncelenecek kalem yok'}</b>
          <p>${d.onaylanan ? 'Bu dönemin net harcaması rapora işlendi.' : 'Fiş ve faturalar kaydedildikçe burada görünecek.'}</p></div>
      </div>` : html`<div class="td-g-inceleme-kartlari">
        ${acikKontroller.filter(({ad}) => gruplar.has(ad)).map(({ad,ikon,ton}) => {
          const l = gruplar.get(ad), ilk = l[0];
          const firma = new Set(l.map((x) => x.tedarikci));
          const aciklama = ad === 'Adet farkı' && l.length === 1
            ? ilk.ad+' · fiş '+T.miktar(ilk.alinan,ilk.birim)+', fatura '+T.miktar(ilk.faturalanan,ilk.birim)
            : (firma.size === 1 ? ilk.tedarikci : firma.size+' tedarikçi');
          return html`<button type="button" class="td-g-inceleme-karti" key=${ad} onClick=${() => ac(ad)}>
            <span class=${'td-g-isaret '+ton}><${Ikon} ad=${ikon} boyut=${17} /></span>
            <span class="td-g-inceleme-adi"><b>${ad}</b><small>${aciklama}</small></span>
            <span class="td-g-inceleme-sayi">${l.length}<small>kalem</small></span><${Ikon} ad="ok" boyut=${14} />
          </button>`;
        })}
      </div>`}
    </section>`;
  }

  function Akis({ veri, d, git }) {
    const { p, hata } = I.usePersonelBaglantisi();
    const bekleyen = I.bekleyenTalepler(p,veri);
    const istek = new Set(bekleyen.map((x) => x.talep)).size;
    const urun = new Set(bekleyen.map(T.malzemeAnahtari)).size;
    const acikListe = d.listeler.filter((x) => I.listeDurumu(x,veri.giderler).acik).length;
    const acikFatura = d.eslesmeler.length - d.onaylanan;
    const kartlar = [
      { id:'havuz', ad:'Sipariş havuzu', ikon:'liste', kapsam:'Güncel', sayi:p ? urun : '—', birim:'ürün',
        bilgi:p ? istek+' onaylı istekten' : hata ? 'Personel bağlantısı açılamadı' : 'Personel istekleri yükleniyor' },
      { id:'listeler', ad:'Alışveriş listeleri', ikon:'kutu', sayi:d.listeler.length, birim:'liste',
        bilgi:d.fisler.length+' fiş · '+acikListe+' açık liste' },
      { id:'faturalar', ad:'Fatura kontrolü', ikon:'sayim', sayi:d.faturalar.length, birim:'fatura',
        bilgi:acikFatura ? acikFatura+' kalem incelemede' : d.onaylanan ? 'Mutabakat tamamlandı' : 'Mutabakat kaydı yok' },
    ];
    return html`<section class="td-g-akis" aria-labelledby="td-g-akis-baslik">
      <h2 id="td-g-akis-baslik">Tedarik akışı</h2>
      <div class="td-g-akis-kartlari">${kartlar.map((x) => html`<button type="button" class="td-g-akis-karti td-yuzey" key=${x.id} onClick=${() => git(x.id)}>
        <span class="td-g-akis-ust"><span class="td-g-isaret"><${Ikon} ad=${x.ikon} boyut=${19} /></span>
          ${x.kapsam && html`<small class="td-g-guncel"><i></i>${x.kapsam}</small>`}<${Ikon} ad="ok" boyut=${17} /></span>
        <span class="td-g-akis-ad">${x.ad}</span>
        <span class="td-g-akis-sayi"><b>${x.sayi}</b> ${x.birim}</span><small class="td-g-akis-bilgi">${x.bilgi}</small>
      </button>`)}</div>
    </section>`;
  }

  function Harcama({ ay, aylar, sec, karsilastir }) {
    const merkez = aylar.findIndex((x) => x.ay === ay);
    const baslangic = Math.max(0,Math.min(merkez - 2,aylar.length - 6));
    const grafik = aylar.slice(baslangic,baslangic + 6);
    const enYuksek = Math.max(1,...grafik.map((x) => x.tutar));
    return html`<section class="td-g-harcama td-yuzey" aria-labelledby="td-g-harcama-baslik">
      <header class="td-g-panel-bas"><div><h2 id="td-g-harcama-baslik">Harcamanın seyri</h2><p>Onaylanan net fatura tutarları</p></div>
        ${aylar.length > 1 && html`<button class="td-g-metin-dugme" type="button" onClick=${karsilastir}>Ayları karşılaştır <${Ikon} ad="ok" boyut=${14} /></button>`}
      </header>
      <div class="td-g-grafik">
        ${grafik.map((d) => {
          const kapali = d.eslesmeler.length > 0 && d.eslesmeler.length === d.onaylanan;
          const durum = !d.eslesmeler.length ? 'Kayıt yok' : kapali ? 'Kapandı' : 'Açık';
          return html`<button type="button" key=${d.ay} class=${'td-g-grafik-ay'+(kapali ? '' : ' acik')}
            aria-pressed=${d.ay === ay} aria-label=${T.ayYaz(d.ay,true)+' · '+(d.onaylanan ? T.tl(d.tutar) : 'Onaylı tutar yok')+' · '+durum} onClick=${() => sec(d.ay)}>
            <span class="td-g-grafik-alan" style=${{'--boy':Math.max(4,d.tutar / enYuksek * 70)+'%'}}>
              <span class="td-g-grafik-deger">${d.onaylanan ? T.tl(d.tutar) : '—'}</span><i aria-hidden="true"></i></span>
            <b>${T.ayYaz(d.ay)}</b><small>${durum}</small>
          </button>`;
        })}
      </div>
    </section>`;
  }

  function Hareketler({ d, ac, fisAc }) {
    const hareketler = [
      ...d.faturalar.map((x) => ({ ...x, tur:'Fatura', ikon:'sayim', eylem:'Tedarikçinin mutabakatını aç', tikla:() => ac(x.tedarikci) })),
      ...d.fisler.map((x) => ({ ...x, tur:'Fiş', ikon:'belge', eylem:'Fiş ayrıntısını aç', tikla:() => fisAc(x.id) })),
    ].sort((a,b) => b.tarih.localeCompare(a.tarih) || b.no.localeCompare(a.no)).slice(0,4);
    return html`<section class="td-g-hareketler td-yuzey" aria-labelledby="td-g-hareket-baslik">
      <header class="td-g-panel-bas"><div><h2 id="td-g-hareket-baslik">Son hareketler</h2><p>${T.ayYaz(d.ay,true)} · belge tarihine göre</p></div></header>
      ${hareketler.length ? html`<ol>${hareketler.map((x) => html`<li key=${x.id}>
        <button type="button" onClick=${x.tikla} title=${x.eylem}>
          <span class="td-g-isaret"><${Ikon} ad=${x.ikon} boyut=${15} /></span>
          <span><b>${x.tedarikci}</b><small>${x.tur} · ${x.no}</small></span>
          <time dateTime=${x.tarih}>${tarihYaz(x.tarih)}</time>
        </button></li>`)}</ol>` : html`<p class="td-g-hareket-bos">Bu dönemde fiş veya fatura yok.</p>`}
    </section>`;
  }

  NT.tedarikGenel = function Genel({ kayitAc, karsilastir, fisAc, donem }) {
    const veri = T.tedarikVerisi(I.depo());
    const ozet = ozetle(veri);
    const doluAylar = [...ozet.values()].filter(aktifDonem);
    const [ay,setAy] = useState(() => donem.ay || doluAylar.at(-1)?.ay || [...ozet.keys()].at(-1));
    const d = ozet.get(ay);
    const aylar = [...ozet.values()].filter((x) => x.ay === ay || aktifDonem(x));
    const sec = (a) => { donem.ay = a; setAy(a); };
    const git = (sekme,filtre) => kayitAc(sekme,ay,filtre);
    const faturaAc = (durum, firma) => git('faturalar',{ ilkDurum:durum, ilkFirma:firma });
    const kiyasla = () => {
      const secilen = aylar.findIndex((x) => x.ay === ay);
      const once = aylar[secilen - 1]?.ay;
      if (once) karsilastir(once,ay);
      else karsilastir(ay,aylar[secilen + 1].ay);
    };
    return html`<div class="td-genel">
      <${I.Baslik} baslik="Genel Bakış" yan=${html`<${I.AySec} veri=${veri} deger=${ay} sec=${sec} />`} />
      <div class="td-g-ana">
        <${Kapanis} d=${d} ac=${() => faturaAc()} />
        <${Inceleme} d=${d} ac=${faturaAc} />
      </div>
      <${Akis} veri=${veri} d=${d} git=${git} />
      <div class="td-g-alt">
        <${Harcama} ay=${ay} aylar=${aylar} sec=${sec} karsilastir=${kiyasla} />
        <${Hareketler} d=${d} ac=${(firma) => faturaAc('',firma)} fisAc=${fisAc} />
      </div>
    </div>`;
  };
})();
