(function () {
  'use strict';
  const NT = window.NT, K = NT.kabuk, T = NT.tedarik, D = NT.tedarikDemo, I = NT.tedarikIslem;
  const { html, useState } = window.htmPreact;
  const { Baslik, Bos, Etiket, Secim, AySec, secenek, depo } = I;
  const { Ikon, Modal } = NT.ui;
  const { tarihYaz, ara } = NT.c;
  const q = new URLSearchParams(location.search);
  const kullanici = q.get('kullanici');
  const geri = NT.c.adres('portal', { panel: 'yonetim', kullanici });
  if (q.has('demo') && !NT.c.tedarikSunumuAcik(q)) {
    location.replace(NT.c.personelGorunumu() ? NT.c.adres('personel', { kullanici }) : geri);
    return;
  }
  const sonra = I.ilkDonem();
  const once = D.aktif ? '2026-09' : T.ay(NT.c.gunEkle(sonra + '-01', -1));
  const tercih = { once, sonra, kisi:'', bolum:'', firma:'', kategori:'' };
  const genelDonem = { ay:'' };
  let faturaAyi = sonra;
  let gidis = null;
  const gidilen = () => T.tedarikVerisi(depo());
  const kisaAy = (a) => T.ayYaz(a);
  const isaretliTL = (k) => (Math.round(k) > 0 ? '+' : '') + T.tl(k);
  const isaretliMiktar = (n) => (n > 0 ? '+' : '') + T.paraKesir(n);
  const fiyati = (l) => {
    const fiyatli = l.filter((x) => x.tutar != null);
    return fiyatli.length ? T.toplam(fiyatli, (x) => x.tutar) / T.toplam(fiyatli) : null;
  };
  const farkYazi = (b,a) => a > 0 ? (b > a ? '+' : '') + ((b - a) / a).toLocaleString('tr-TR',{ style:'percent',maximumFractionDigits:1 }) : '—';
  const listeAdlari = (s, alan, degerler = []) => [...new Set([...degerler, ...s.giderler.map((x) => x[alan]).filter(Boolean)])].sort((a,b) => a.localeCompare(b,'tr'));
  const urunAnahtari = (x) => T.malzemeAnahtari(x);
  const kisiAnahtari = (x) => [urunAnahtari(x), x.kisi].join('|');
  function urunAc(ornek, kisi, once, sonra) { K.ac(UrunDetayi, { ornek, kisi, once, sonra }); }
  function kayitAc(sekme, ay, filtre) {
    if (sekme === 'faturalar') faturaAyi = ay;
    gidis = { sekme, secimler:{ ilkAy:ay, ...filtre } };
    location.hash = '/' + sekme;
  }
  function kayitSayfasi(sekme, Sayfa) {
    return function KayitSayfasi() {
      const [secimler] = useState(() => {
        const deger = gidis?.sekme === sekme ? gidis.secimler : sekme === 'faturalar' ? { ilkAy:faturaAyi } : {};
        gidis = null;
        return deger;
      });
      return html`<${Sayfa} ...${secimler} />`;
    };
  }
  function GenelSayfasi() {
    return html`<${NT.tedarikGenel} donem=${genelDonem} kayitAc=${kayitAc}
      fisAc=${(id) => K.ac(I.FisDetayi,{id})}
      karsilastir=${(once,sonra) => {
        Object.assign(tercih,{once,sonra,kisi:'',bolum:'',firma:'',kategori:''});
        location.hash = '/karsilastir';
      }} />`;
  }

  function DonemKarti({ once, sonra, ozetA, ozetB, neden }) {
    const fark = ozetB.tutar - ozetA.tutar;
    const bileşenler = [['Miktar etkisi',neden.miktar], ['Birim fiyat etkisi',neden.fiyat], ['Diğer hareketler',neden.diger]];
    const en = Math.max(1,...bileşenler.map(([,v]) => Math.abs(v)));
    return html`<section class="td-kopru" aria-label="Eşleşen harcama">
      <div class="td-kopru-bas"><div><span class="td-kopru-etiket">Eşleşen net harcama</span><h2>${T.tl(ozetB.tutar)}</h2></div>
        <div class="td-kopru-degisim"><b>${farkYazi(ozetB.tutar,ozetA.tutar)}</b><span>${isaretliTL(fark)} fark</span></div></div>
      <div class="td-kopru-aylar"><span>${kisaAy(once)} <b>${T.tl(ozetA.tutar)}</b></span><span>${kisaAy(sonra)} <b>${T.tl(ozetB.tutar)}</b></span></div>
      <div class="td-kopru-neden" aria-label="Harcama değişiminin bileşenleri">
        ${bileşenler.map(([ad,v]) => html`<div key=${ad}>
          <span>${ad}</span><b>${isaretliTL(v)}</b><i class=${v < 0 ? 'eksi' : ''} style=${{width:Math.abs(v)/en*100+'%'}} aria-hidden="true" />
        </div>`)}
      </div>
    </section>`;
  }
  function DonemOzeti({ a, b, tekrar, ay, acik }) {
    return html`<section class="td-ozet-yuzey" aria-label="Dönem göstergeleri">
      <div><span><${Ikon} ad="kutu" /> Alınan ürün çeşidi</span><strong>${b.urunler}</strong><small>Baz ayda ${a.urunler} ürün</small></div>
      <div><span><${Ikon} ad="saat" /> Tekrar eden alım</span><strong>${tekrar.length}</strong><small>Aynı kişi ve ürün · iki ayda</small></div>
      <button class="td-ozet-fatura" type="button" onClick=${() => kayitAc('faturalar',ay)}>
        <span><${Ikon} ad="belge" /> Fatura kontrolü</span><strong>${acik}</strong><small>${acik ? 'Açık kalemi incele' : 'Tüm satırlar eşleşti'} →</small>
      </button>
    </section>`;
  }
  function KategoriGrafik({ once, sonra, ayA, ayB, kategori, sec }) {
    const veri = T.karsilastir(once, sonra, (x) => x.kategori).map((x) => ({
      ad:x.id, once:T.toplam(x.once,(r)=>r.tutar || 0), sonra:T.toplam(x.sonra,(r)=>r.tutar || 0),
    })).sort((a,b)=>b.sonra-a.sonra || b.once-a.once);
    const en = Math.max(1,...veri.flatMap((x)=>[x.once,x.sonra]));
    return html`<section class="td-yuzey td-kategoriler"><div class="td-yuzey-bas"><div><h2>Kategorilere göre harcama</h2><p>Eşleşen fatura tutarları</p></div>
      <span class="td-lejant"><span><i />${kisaAy(ayA)}</span><span><i />${kisaAy(ayB)}</span></span></div>
      ${!veri.length && html`<${Bos} yazi="Bu seçimde alım yok" />`}
      <div class="td-kategori-cubuklar">${veri.map(({ad,once,sonra}) => html`<button type="button" class="td-kategori-cubuk" key=${ad} aria-pressed=${kategori === ad}
        aria-label=${ad+' · '+kisaAy(ayA)+' '+T.tl(once)+' · '+kisaAy(ayB)+' '+T.tl(sonra)} onClick=${() => sec(kategori === ad ? '' : ad)}>
        <b>${ad}</b><span class="td-kat-gorsel" aria-hidden="true"><i style=${{width:once/en*100+'%'}} /><i style=${{width:sonra/en*100+'%'}} /></span>
        <span class="td-kat-sayi"><small>${T.tl(once)}</small><strong>${T.tl(sonra)}</strong></span></button>`)}</div>
    </section>`;
  }
  function TekrarPaneli({ tekrar, ayA, ayB, tum }) {
    const ilk = tekrar.slice(0, 4);
    return html`<section class="td-yuzey td-tekrar">
      <div class="td-yuzey-bas"><div><h2>Tekrar alımlar</h2><p>Aynı kişiye iki dönemde giden ürünler</p></div><span class="td-tekrar-ikon"><${Ikon} ad="saat" /></span></div>
      ${!ilk.length && html`<${Bos} yazi="Bu seçimde tekrar alım yok" />`}
      ${ilk.map((x) => {
        const o = x.sonra[0], a = T.toplam(x.once), b = T.toplam(x.sonra);
        return html`<button class="td-tekrar-satir" key=${x.id} onClick=${() => urunAc(o,o.kisi,ayA,ayB)}><span><b>${o.ad}</b><small>${o.kisi}</small></span>
          <span class="td-tekrar-miktar"><b>${T.paraKesir(a)} <i>→</i> ${T.paraKesir(b)}</b><small>${o.birim}</small></span><${Ikon} ad="ok" boyut=${14} /></button>`;
      })}
      ${tekrar.length > 0 && html`<button class="td-metin-dugme td-tum-tekrar" onClick=${tum}>Tüm tekrar alımları göster →</button>`}
    </section>`;
  }
  const tabloTipleri = [['urun','Ürün karşılaştırması'],['tekrar','Tekrar alımlar'],['fiyat','Fiyat değişimi']];
  function satirVerisi(once, sonra, tekrar, kip, q) {
    const karsilastirma = kip === 'tekrar' ? tekrar : T.karsilastir(once,sonra,urunAnahtari);
    return karsilastirma.map((x) => {
      const o = x.sonra[0] || x.once[0];
      const miktarA = T.toplam(x.once), miktarB = T.toplam(x.sonra), fiyatA = fiyati(x.once), fiyatB = fiyati(x.sonra);
      const netA = x.once.some((r) => r.tutar != null) ? T.toplam(x.once,(r)=>r.tutar || 0) : null;
      const netB = x.sonra.some((r) => r.tutar != null) ? T.toplam(x.sonra,(r)=>r.tutar || 0) : null;
      return { ...x,o,miktarA,miktarB,fiyatA,fiyatB,netA,netB, eksik:x.sonra.some((r) => r.tutar == null) };
    }).filter((x) => ara([x.o.ad,x.o.urun,x.o.kisi,x.o.kategori].join(' '), q))
      .filter((x) => kip !== 'fiyat' || (x.fiyatA != null && x.fiyatB != null && Math.round(x.fiyatA) !== Math.round(x.fiyatB)))
      .sort((a,b) => kip === 'fiyat' ? Math.abs(b.fiyatB-b.fiyatA) - Math.abs(a.fiyatB-a.fiyatA) : (b.netB || 0) - (a.netB || 0));
  }
  function excel(satirlar, ayA, ayB, kip) {
    const adet = (v) => v == null ? { v:'' } : { v, tur:'sayi' };
    K.excel('tedarik-'+ayA+'-'+ayB+'.xlsx', { sayfa:'Tedarik karşılaştırma',
      baslik:[kip === 'bolum' ? 'Bölüm' : kip === 'tedarikci' ? 'Tedarikçi' : 'Ürün','Kategori','Kişi','Birim',ayA+' miktar',ayB+' miktar',ayA+' birim TL',ayB+' birim TL',ayA+' harcama TL',ayB+' harcama TL'],
      sutunlar:[36,24,24,12,18,18,18,18,18,18].map((genislik)=>({genislik})),
      satirlar:satirlar.map((x) => ({hucreler:[
        {v:x.o.ad},{v:x.o.kategori},{v:kip === 'tekrar' ? x.o.kisi : ''},{v:x.o.birim},
        adet(x.miktarA),adet(x.miktarB),adet(x.fiyatA == null ? null : x.fiyatA/100),adet(x.fiyatB == null ? null : x.fiyatB/100),
        adet(x.netA == null ? null : x.netA/100),adet(x.netB == null ? null : x.netB/100),
      ]})),
    });
  }
  function KarsilastirmaKarti({ x, ayA, ayB, kip, kirilim, ac }) {
    const grup = kirilim === 'bolum' || kirilim === 'tedarikci';
    const fiyat = kip === 'fiyat';
    const fark = fiyat ? farkYazi(x.fiyatB,x.fiyatA) : isaretliMiktar(x.miktarB-x.miktarA);
    return html`<button type="button" class="td-karsilastirma-karti td-yuzey" onClick=${ac}>
      <span class="td-karsilastirma-karti-bas"><span><b>${x.o.ad}</b>
        ${!grup && html`<small>${kip === 'tekrar' ? x.o.kisi : x.o.kategori}</small>`}</span>
        <strong class="td-fark-rozeti">${fark}${!fiyat && html`<small>${grup ? 'ürün çeşidi' : x.o.birim}</small>`}</strong></span>
      <span class="td-donem-cifti">
        ${[[ayA,x.miktarA,x.fiyatA,x.netA], [ayB,x.miktarB,x.fiyatB,x.netB]].map(([ay,adet,birim,net]) => html`<span class="td-donem-parcasi" key=${ay}>
          <small>${kisaAy(ay)}</small><b>${fiyat ? T.tl(birim) : grup ? T.paraKesir(adet)+' ürün' : T.miktar(adet,x.o.birim)}</b>
          <span>${fiyat ? T.miktar(adet,x.o.birim) : T.tl(net)}${fiyat ? ' alındı' : ''}</span>
        </span>`)}
      </span>
      ${x.eksik && html`<small class="td-kart-uyari">Eşleşmemiş fiş var</small>`}
    </button>`;
  }
  function Karsilastirma() {
    const veri = gidilen();
    const [f,setF] = useState(() => ({...tercih}));
    const [kip,setKip] = useState('urun');
    const [q,setQ] = useState('');
    const [sayfa,setSayfa] = useState(1);
    const [gore,setGore] = useState('urun');
    const ayA = f.once, ayB = f.sonra;
    const gecerli = (x) => (!f.kisi || x.kisi === f.kisi) && (!f.bolum || x.bolum === f.bolum) &&
      (!f.firma || x.tedarikci === f.firma) && (!f.kategori || x.kategori === f.kategori);
    const once = veri.giderler.filter((x) => x.ay === ayA && gecerli(x));
    const sonra = veri.giderler.filter((x) => x.ay === ayB && gecerli(x));
    const [ozetA,ozetB] = [T.donemOzeti(once),T.donemOzeti(sonra)];
    const tekrar = T.karsilastir(once.filter((x)=>x.kisi),sonra.filter((x)=>x.kisi),kisiAnahtari)
      .filter((x)=>x.once.length && x.sonra.length).sort((a,b) => Number(b.sonra[0].urun === 'FR-04') - Number(a.sonra[0].urun === 'FR-04') || b.sonra.length-a.sonra.length);
    const acik = veri.eslesmeler.filter((x) => !x.onay && x.ay === ayB && (!f.firma || x.tedarikci === f.firma) &&
      (!f.kisi && !f.bolum && !f.kategori || x.gercek.some(gecerli))).length;
    const veriKipi = kip === 'urun' && gore !== 'urun' ? gore : kip;
    const bolumlu = veriKipi === 'bolum';
    const tedarikcili = veriKipi === 'tedarikci';
    const satirlar = bolumlu || tedarikcili
      ? T.karsilastir(once,sonra,(x) => x[bolumlu?'bolum':'tedarikci'] || 'Atanmamış').filter((x) => ara(x.id,q)).map((x) => ({
        ...x, o:{ ad:x.id,kategori:'',birim:'' }, netA:T.donemOzeti(x.once).tutar, netB:T.donemOzeti(x.sonra).tutar,
        miktarA:new Set(x.once.map((g)=>g.urun)).size, miktarB:new Set(x.sonra.map((g)=>g.urun)).size,
      })).sort((a,b)=>b.netB-a.netB)
      : satirVerisi(once,sonra,tekrar,kip,q);
    const sayfaSiniri = 8, sayfaSayisi = Math.max(1,Math.ceil(satirlar.length/sayfaSiniri)), aktif = Math.min(sayfa,sayfaSayisi);
    const gosterilen = satirlar.slice((aktif-1)*sayfaSiniri,aktif*sayfaSiniri);
    const sec = (alan) => (deger) => { tercih[alan] = deger; setF((p)=>({...p,[alan]:deger})); setSayfa(1); };
    function degistir() {
      Object.assign(tercih,{ once:ayB, sonra:ayA });
      setF({...tercih}); setSayfa(1);
    }
    function tabloSec(x) { setKip(x);setSayfa(1); }
    return html`<${Baslik} baslik="Ayları karşılaştır" yan=${html`<button class="d" onClick=${() => excel(satirlar,ayA,ayB,veriKipi)}><${Ikon} ad="indir" />Excel</button>
      <button class="d ana-d" onClick=${() => {location.hash='/havuz';}}><${Ikon} ad="liste" />Sipariş havuzu</button>`}>Fiş dönemine göre alım miktarı, fatura fiyatı ve tekrar eden ihtiyaçlar.<//>
    <div class="td-karsilastirma-kontrol">
      <div class="td-aylar"><${AySec} ad="Baz ay" veri=${veri} deger=${ayA} sec=${sec('once')} /><button type="button" class="d td-ay-degistir" aria-label="Ayların yerini değiştir" onClick=${degistir}>⇄</button>
        <${AySec} ad="Karşılaştırılan ay" veri=${veri} deger=${ayB} sec=${sec('sonra')} /></div>
      <div class="td-filtreler">
        <${Secim} ad="Bölüm" deger=${f.bolum} sec=${sec('bolum')} liste=${secenek(listeAdlari(veri,'bolum',D.bolumler),'Tüm bölümler')} />
        <${Secim} ad="Kullanacak kişi" deger=${f.kisi} sec=${sec('kisi')} liste=${secenek(listeAdlari(veri,'kisi',D.kisiler),'Tüm kişiler')} />
        <${Secim} ad="Tedarikçi" deger=${f.firma} sec=${sec('firma')} liste=${secenek(listeAdlari(veri,'tedarikci',D.tedarikciler),'Tüm tedarikçiler')} />
        <${Secim} ad="Kategori" deger=${f.kategori} sec=${sec('kategori')} liste=${secenek(listeAdlari(veri,'kategori',D.kategoriler),'Tüm kategoriler')} />
      </div>
    </div>
    <div class="td-ana-izgara">
      <${DonemKarti} once=${ayA} sonra=${ayB} ozetA=${ozetA} ozetB=${ozetB} neden=${T.fiyatFarki(once,sonra)} />
      <${DonemOzeti} a=${ozetA} b=${ozetB} tekrar=${tekrar} ay=${ayB} acik=${acik} />
      <${KategoriGrafik} once=${once} sonra=${sonra} ayA=${ayA} ayB=${ayB} kategori=${f.kategori} sec=${sec('kategori')} />
      <${TekrarPaneli} tekrar=${tekrar} ayA=${ayA} ayB=${ayB} tum=${() => { tabloSec('tekrar');document.getElementById('td-rapor').scrollIntoView({block:'start'}); }} />
    </div>
    <section class="td-rapor" id="td-rapor">
      <div class="td-yuzey-bas td-bas-yalin"><div class="td-sekme-kumesi" aria-label="Görünüm">
        ${tabloTipleri.map(([id,ad]) => html`<button class="d kucuk-d" key=${id} aria-pressed=${kip===id} onClick=${() => tabloSec(id)}>${ad}</button>`)}</div>
        <input class="girdi" type="search" aria-label="Raporda ara" placeholder="Raporda ara" value=${q} onInput=${(e) => {setQ(e.currentTarget.value);setSayfa(1);}} /></div>
      ${kip === 'urun' && html`<div class="td-kirilim"><${Secim} ad="Kırılım" deger=${gore} sec=${(v)=>{setGore(v);setSayfa(1);}} liste=${[['urun','Ürün'],['bolum','Bölüm'],['tedarikci','Tedarikçi']]} /></div>`}
      <div class="td-kayit-izgara td-karsilastirma-kartlari">${gosterilen.map((x) => html`<${KarsilastirmaKarti} key=${x.id} x=${x} ayA=${ayA} ayB=${ayB} kip=${kip} kirilim=${veriKipi}
        ac=${() => bolumlu || tedarikcili ? sec(bolumlu?'bolum':'firma')(x.id === 'Atanmamış' ? '' : x.id) : urunAc(x.o,kip==='tekrar'?x.o.kisi:f.kisi,ayA,ayB)} />`)}</div>
      ${!gosterilen.length && html`<${Bos} yazi="Bu filtrede kayıt yok" />`}
      ${satirlar.length > 0 && html`<footer class="td-yuzey-alt"><span>${satirlar.length} sonuç · ${aktif} / ${sayfaSayisi}</span>
        <div class="td-eylem"><button class="d kucuk-d" disabled=${aktif<=1} onClick=${() => setSayfa(aktif-1)}>Önceki</button>
          <button class="d kucuk-d" disabled=${aktif>=sayfaSayisi} onClick=${() => setSayfa(aktif+1)}>Sonraki</button></div></footer>`}
    </section>`;
  }
  function UrunDetayi({ ornek, kisi, once, sonra, kapat }) {
    const s = gidilen();
    const [secili,setSecili] = useState(kisi || '');
    const h = s.giderler.filter((x) => urunAnahtari(x) === urunAnahtari(ornek) && (!secili || x.kisi === secili));
    const ilgili = h.filter((x) => x.ay === once || x.ay === sonra);
    const [a,b] = [once,sonra].map((ay) => h.filter((x) => x.ay === ay));
    return html`<${Modal} baslik=${ornek.ad} genis kapat=${kapat}>
      <div class="modal-ic">
        <div class="td-belge-meta"><span>${ornek.kategori} · ${ornek.urun || 'Katalog dışı'}</span>
          <${Secim} ad="Kullanacak kişi" deger=${secili} sec=${setSecili} liste=${secenek([...new Set(s.giderler.filter((x)=>urunAnahtari(x)===urunAnahtari(ornek)).map((x)=>x.kisi).filter(Boolean))],'Tüm kişiler')} /></div>
        <div class="td-mutabakat-ozet">
          ${[[once,a],[sonra,b]].map(([ay,l])=>html`<div key=${ay}><small>${T.ayYaz(ay,true)}</small><b>${T.miktar(T.toplam(l),ornek.birim)}</b><span>${T.tl(fiyati(l))} birim fiyat</span></div>`)}
          <div><small>İki ayın miktar farkı</small><b>${isaretliMiktar(T.toplam(b)-T.toplam(a))} ${ornek.birim}</b></div>
        </div>
        <h3>Alım izi</h3>
        ${!ilgili.length && html`<${Bos} yazi="Bu dönemlerde seçilen kişiye ait alım yok" />`}
        <ol class="td-iz-listesi">${[...ilgili].sort((x,y)=>y.tarih.localeCompare(x.tarih)).map((x) => html`<li key=${x.fis+x.id}>
          <span class="td-iz-nokta" aria-hidden="true"></span>
          <article class="td-iz-karti">
            <header><time dateTime=${x.tarih}>${tarihYaz(x.tarih)}</time><${Etiket} durum=${x.durum} /></header>
            <b>${x.kisi || x.bolum || 'Atanmamış'}</b>
            <p>${[x.bolum,x.not].filter(Boolean).join(' · ')}${x.alan ? ' · Alışveriş: ' + x.alan : ''}</p>
            <footer><strong>${T.miktar(x.adet,x.birim)} alındı</strong><button class="td-metin-dugme" onClick=${() => K.ac(I.FisDetayi,{id:x.fis})}>${x.fisNo} →</button></footer>
          </article>
        </li>`)}</ol>
      </div>
    <//>`;
  }
  function urunKumesi(giderler) {
    const veri = new Map(D.katalog.map((x) => ({...x,urun:x.kod})).map((x) => [urunAnahtari(x),x]));
    for (const x of giderler) if (!veri.has(urunAnahtari(x))) veri.set(urunAnahtari(x),x);
    return [...veri.values()];
  }
  function Urunler() {
    const s = gidilen();
    const [q,setQ] = useState(''), [kat,setKat] = useState('');
    const liste = urunKumesi(s.giderler).filter((x) => (!kat || x.kategori===kat) && ara(x.ad+' '+(x.urun || ''),q));
    const hepsi = T.grupla(s.giderler,urunAnahtari);
    return html`<${Baslik} baslik="Ürün geçmişi">Gerçekleşen alımlar, kişi ve bölüm izi, fatura kaynaklı birim fiyatlar.<//>
    <div class="td-filtreler"><label class="td-alan"><span>Ürün ara</span><input class="girdi" value=${q} type="search" onInput=${(e)=>setQ(e.currentTarget.value)} /></label>
      <${Secim} ad="Kategori" deger=${kat} sec=${setKat} liste=${secenek(listeAdlari(s,'kategori',D.kategoriler),'Tüm kategoriler')} /></div>
    <div class="td-urun-izgara">${liste.map((x)=>{
      const h = [...(hepsi.get(urunAnahtari(x)) || [])].sort((a,b)=>b.tarih.localeCompare(a.tarih));
      const son = h.find((g)=>g.tutar!=null)?.ay;
      return html`<button class="td-urun" key=${urunAnahtari(x)} onClick=${()=>urunAc(x,'',tercih.once,tercih.sonra)}>
        <span class="td-tekrar-ikon"><${Ikon} ad=${x.kategori==='Teknik ofis'?'belge':'kutu'} /></span>
        <span><b>${x.ad}</b><small>${x.kategori} · ${x.birim}</small></span>
        <span class="td-urun-fiyat"><b>${son ? T.tl(fiyati(h.filter((g)=>g.ay===son))) : '—'}</b><small>${son ? kisaAy(son) + ' ort.' : 'Fiyat bekliyor'}</small></span></button>`;
    })}</div>${!liste.length && html`<${Bos} yazi="Bu filtreye uygun ürün yok" />`}`;
  }

  K.calistir({
    geri:{ adres:geri, yazi:'Yönetim paneli' },
    sekmeler:[
      { id:'genel', ad:'Genel Bakış', ikon:'ozet' },
      { id:'karsilastir', ad:'Ay karşılaştırma', ikon:'rapor' },
      { id:'havuz', ad:'Sipariş havuzu', ikon:'liste' },
      { id:'listeler', ad:'Alışveriş listeleri', ikon:'kutu' },
      { id:'fisler', ad:'Fişler', ikon:'belge' },
      { id:'faturalar', ad:'Fatura kontrolü', ikon:'sayim' },
      { id:'urunler', ad:'Ürün geçmişi', ikon:'stok' },
    ],
    sayfalar:{ genel:GenelSayfasi, karsilastir:Karsilastirma, havuz:I.Havuz,
      listeler:kayitSayfasi('listeler',I.Listeler), fisler:I.Fisler,
      faturalar:kayitSayfasi('faturalar',I.FaturaKontrolu), urunler:Urunler },
    eylemler:[{ ad:'Yeni alışveriş listesi', ikon:'arti', fn:()=>K.ac(I.ListeFormu) }],
    arama:(d, q) => urunKumesi(T.tedarikVerisi(d).giderler).filter((x)=>ara(x.ad+' '+(x.urun || ''),q)).slice(0,10).map((x)=>({
      tur:'Ürün', ad:x.ad, ek:x.kategori, fn:()=>urunAc(x,'',tercih.once,tercih.sonra),
    })),
  });
})();
