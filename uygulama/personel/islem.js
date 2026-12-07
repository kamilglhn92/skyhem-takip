/* İşlem kaydı: yalnız Farukcan ve Baturhan. Sunucu kaynaklı, salt okunur, sayfalı zaman çizgisi. */
(function () {
  'use strict';
  const NT = window.NT;
  const { html, useState, useEffect } = window.htmPreact;
  const { c } = NT.personel;
  const { Ikon, Avatar, Alan, BosDurum } = NT.ui;
  const DEMO = new URLSearchParams(location.search).has('demo');
  const MODULLER = {
    numune: ['Numune', 'Samples'], satis: ['Satış', 'Sales'], su: ['İçme suyu', 'Water'], yemek: ['Yemek', 'Meals'],
    yoklama: ['Yoklama', 'Attendance'], enerji: ['Enerji', 'Energy'], kullanmasu: ['Kullanma suyu', 'Utility water', 'Техническая вода'], personel: ['Personel', 'Staff'],
    uretim: ['Üretim', 'Production'], uretimstok: ['Üretim Stoku', 'Production stock'], klips: ['Klips', 'Clips'],
    oneri: ['Öneri Postası', 'Suggestion mail'], ekler: ['Belgeler', 'Attachments'],
  };
  const ISLEMLER = { ekle: ['Eklendi', 'Created'], duzenle: ['Güncellendi', 'Updated'], sil: ['Silindi', 'Deleted'],
    geri_al: ['Geri alındı', 'Restored'], onay: ['Onaylandı', 'Approved'], ret: ['Reddedildi', 'Declined'] };
  const ALANLAR = { no: 'Numara', durum: 'Durum', tur: 'Tür', tip: 'Hareket', urun: 'Ürün', parti: 'Parti', adet: 'Adet', gram: 'Gram',
    ambalaj: 'Ambalaj', tarih: 'Tarih', ay: 'Ay', yil: 'Yıl', donem: 'Dönem', bolum: 'Bölüm', pozisyon: 'Pozisyon', isbasi: 'İşbaşı',
    bas: 'Başlangıç', bit: 'Bitiş', gun: 'Gün', izinTur: 'İzin türü', cikis: 'Çıkış saati', donus: 'Dönüş saati', saat: 'Süre (saat)', aciklama: 'Açıklama', karar: 'Karar', rapor: 'Rapor',
    metin: 'Metin', sahip: 'Talep sahibi', gorseller: 'Görseller', alanlar: 'Form alanları', degisiklikler: 'Değişiklikler' };
  const ad = (liste, key) => liste[key] ? c(...liste[key]) : key;
  const yetkili = () => {
    if (DEMO) return ['farukcan', 'baturhan'].includes(NT.c.kucuk(new URLSearchParams(location.search).get('kullanici') || 'Farukcan').split(/\s/)[0]);
    const h = NT.c.hesap();
    return !!h?.onay && ['farukcan.bicer', 'baturhan.kahvecioglu'].includes(h.kullanici);
  };
  const tarih = (z) => new Date(z).toLocaleDateString(NT.dil.yerel(), { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
  const saat = (z) => new Date(z).toLocaleTimeString(NT.dil.yerel(), { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
  const temizAra = (s) => String(s || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80);
  function sorgu(f, sayfa) {
    const q = new URLSearchParams({ select: 'sira,zaman,modul,koleksiyon,islem,kayit,referans,yapan,kimlik,alanlar,ozet',
      order: 'zaman.desc,sira.desc', offset: sayfa * 50, limit: 51 });
    if (f.modul) q.set('modul', 'eq.' + f.modul);
    if (f.islem) q.set('islem', 'eq.' + f.islem);
    if (temizAra(f.yapan)) q.set('yapan', 'ilike.*' + temizAra(f.yapan) + '*');
    if (f.bas) q.append('zaman', 'gte.' + f.bas + 'T00:00:00+03:00');
    if (f.bit) q.append('zaman', 'lt.' + NT.c.gunEkle(f.bit, 1) + 'T00:00:00+03:00');
    if (temizAra(f.ara)) q.set('or', '(referans.ilike.*' + temizAra(f.ara) + '*,kayit.ilike.*' + temizAra(f.ara) + '*)');
    return q.toString();
  }
  function ornekler() {
    const simdi = Date.now();
    return [
      ['personel','onay','TL-2026-0042','Deniz Yılmaz','talep',{ durum: 'onaylandi', tur: 'izin' }],
      ['uretimstok','ekle','DE-2026-0018','Eren Demir','stok',{ tip: 'dolum', urun: 'Örnek ürün', adet: 4 }],
      ['satis','duzenle','SV-2026-0031','Deniz Yılmaz','sevk',{ durum: 'Yola çıktı' }],
      ['numune','ekle','NH-2026-0019','Eren Demir','dolum',{ ambalaj: '1L', adet: 6 }],
      ['personel','ekle','BD-2026-0008','İsimsiz','bildirim',{ tur: 'ramak' }],
      ['su','ekle','SU-2026-0011','Eren Demir','teslim',{ adet: 12 }],
    ].map(([modul,islem,referans,yapan,koleksiyon,ozet],i) => ({ sira: 100-i, zaman: new Date(simdi-i*3600000).toISOString(),
      modul,islem,referans,yapan,koleksiyon,ozet,alanlar: Object.keys(ozet),kayit: 'ornek-'+i,kimlik: yapan==='İsimsiz'?'isimsiz':i===5?'gecmis':'hesap' }));
  }
  const kimlikYazi = (k) => k==='hesap' ? c('Hesapla doğrulandı', 'Verified account') : k==='gecmis' ? c('Eski kayıt · ad doğrulanmamış', 'Historical entry · unverified name')
    : k==='isimsiz' ? c('İsimsiz bildirim', 'Anonymous report') : c('Sistem işlemi', 'System action');

  function Ekran() {
    const [f,setF] = useState({ modul:'',islem:'',yapan:'',ara:'',bas:'',bit:'' });
    const [sayfa,setSayfa] = useState(0);
    const [yenile,setYenile] = useState(0);
    const [sonuc,setSonuc] = useState({ liste:[],bekliyor:true,hata:'' });
    const [acik,setAcik] = useState(null);
    const degis = (key,value) => { setSayfa(0); setAcik(null); setF((p)=>({...p,[key]:value})); };
    const gecerli = !f.bas || !f.bit || f.bas<=f.bit;
    useEffect(() => {
      if (!yetkili() || !gecerli) return undefined;
      let aktif = true;
      setSonuc({liste:[],bekliyor:true,hata:''});
      const z = setTimeout(async () => {
        try {
          let liste;
          if (DEMO) liste = ornekler().filter((x)=>(!f.modul || x.modul===f.modul) && (!f.islem || x.islem===f.islem)
            && NT.c.ara(x.yapan,temizAra(f.yapan)) && NT.c.ara(x.referans+' '+x.kayit,temizAra(f.ara))
            && (!f.bas || x.zaman>=f.bas+'T00:00:00+03:00') && (!f.bit || x.zaman<NT.c.gunEkle(f.bit,1)+'T00:00:00+03:00')).slice(sayfa*50,sayfa*50+51);
          else liste = await NT.bulut.islemKayitlariniOku(sorgu(f,sayfa));
          if (aktif) setSonuc({liste,bekliyor:false,hata:''});
        } catch (e) { if (aktif) setSonuc({liste:[],bekliyor:false,hata:e.message}); }
      },250);
      return () => { aktif=false; clearTimeout(z); };
    },[JSON.stringify(f),sayfa,yenile,gecerli]);
    if (!yetkili()) return html`<${BosDurum} ikon="kilit" baslik=${c('Bu bölüme erişiminiz yok', 'Access restricted')} />`;
    const liste = sonuc.liste.slice(0,50);
    let onceki = '';
    return html`<section class="ik-defter">
      <div class="ik-baslik"><div><span class="ik-ust">SKYHEM · ${c('İşlem defteri','Activity journal')}</span><h1>${c('Kim, ne yaptı?','Who did what?')}</h1>
        <p>${c('Bütün iş modüllerinin kayıt hareketleri, tek zaman çizgisinde.','Record activity from every work module, on one timeline.')}</p></div>
        <button class="d" onClick=${()=>{setSayfa(0);setYenile((n)=>n+1);}} disabled=${sonuc.bekliyor}><${Ikon} ad="yenile" />${c('Yenile','Refresh')}</button></div>
      <div class="ik-moduller" role="group" aria-label=${c('Modül filtresi','Module filter')}>
        ${[['', ['Tümü','All']],...Object.entries(MODULLER)].map(([key,isim])=>html`<button type="button" class=${f.modul===key?'aktif':''} aria-pressed=${f.modul===key} onClick=${()=>degis('modul',key)}>${c(...isim)}</button>`)}
      </div>
      <div class="ik-filtreler">
        <${Alan} etiket=${c('Kişi','Person')}><input class="girdi" value=${f.yapan} onInput=${(e)=>degis('yapan',e.target.value)} placeholder=${c('Ad ile süz','Filter by name')} /><//>
        <${Alan} etiket=${c('İşlem','Action')}><select class="girdi" value=${f.islem} onChange=${(e)=>degis('islem',e.target.value)}><option value="">${c('Bütün işlemler','All actions')}</option>${Object.entries(ISLEMLER).map(([key,isim])=>html`<option value=${key}>${c(...isim)}</option>`)}</select><//>
        <${Alan} etiket=${c('Başlangıç','From')}><input class="girdi" type="date" value=${f.bas} onInput=${(e)=>degis('bas',e.target.value)} /><//>
        <${Alan} etiket=${c('Bitiş','To')}><input class="girdi" type="date" value=${f.bit} onInput=${(e)=>degis('bit',e.target.value)} /><//>
        <${Alan} etiket=${c('Kayıt ara','Find record')}><input class="girdi" value=${f.ara} onInput=${(e)=>degis('ara',e.target.value)} placeholder="TL-, SV-, DE-…" /><//>
      </div>
      <div class="ik-ozet"><span>${c('Bu sayfada','On this page')} <b>${liste.length}</b> ${c('hareket','actions')}</span>
        <span>${new Set(liste.map((x)=>x.yapan)).size} ${c('kişi / kaynak','people / sources')} · ${new Set(liste.map((x)=>x.modul)).size} ${c('modül','modules')}</span>
        <button class="d hayalet kucuk-d" onClick=${()=>{setF({modul:'',islem:'',yapan:'',ara:'',bas:'',bit:''});setSayfa(0);}}>${c('Filtreleri temizle','Clear filters')}</button></div>
      ${!gecerli ? html`<div class="uyari-kutu">${c('Bitiş başlangıçtan önce olamaz.','End cannot be before start.')}</div>`
        : sonuc.bekliyor ? html`<p role="status">${c('İşlem kayıtları yükleniyor…','Loading activity…')}</p>`
        : sonuc.hata ? html`<div class="uyari-kutu" role="alert">${sonuc.hata}</div>`
        : !liste.length ? html`<${BosDurum} ikon="liste" baslik=${c('Bu filtrelerde hareket yok','No activity matches these filters')} />`
        : html`<div class="ik-cizgi">${liste.map((x)=>{
          const gun = tarih(x.zaman), yeni = gun!==onceki; onceki=gun;
          return html`<div key=${x.sira}>${yeni && html`<h2 class="ik-gun">${gun}</h2>`}
            <article class=${'ik-hareket ik-'+x.islem}><span class="ik-saat">${saat(x.zaman)}</span>
              <button class="ik-satir" onClick=${()=>setAcik(acik===x.sira?null:x.sira)} aria-expanded=${acik===x.sira}>
                <${Avatar} ad=${x.yapan} /><span class="ik-metin"><b>${x.yapan}</b><span>${ad(ISLEMLER,x.islem)} · ${x.referans || x.koleksiyon}</span><small>${kimlikYazi(x.kimlik)}</small></span>
                <span class="ik-modul">${ad(MODULLER,x.modul)}</span><${Ikon} ad="ok" boyut=${16} /></button>
              ${acik===x.sira && html`<div class="ik-detay"><b>${c('Kayıt','Record')}: ${x.referans || x.kayit}</b><p>${kimlikYazi(x.kimlik)}</p>
                <dl>${Object.entries(x.ozet||{}).map(([key,value])=>html`<div><dt>${NT.dil.t(ALANLAR[key]||key)}</dt><dd>${String(value)}</dd></div>`)}</dl>
                <p>${c('Yazılan alanlar','Submitted fields')}: ${(x.alanlar||[]).map((key)=>NT.dil.t(ALANLAR[key]||key)).join(', ') || '—'}</p></div>`}
            </article></div>`;
        })}</div>`}
      <nav class="ik-sayfalar" aria-label=${c('İşlem sayfaları','Activity pages')}><button class="d" disabled=${!sayfa || sonuc.bekliyor} onClick=${()=>setSayfa((n)=>n-1)}>${c('Önceki','Previous')}</button>
        <span>${c('Sayfa','Page')} ${sayfa+1}</span><button class="d" disabled=${sonuc.liste.length<=50 || sonuc.bekliyor} onClick=${()=>setSayfa((n)=>n+1)}>${c('Sonraki','Next')}</button></nav>
      <p class="ik-not">${c('Geçmiş kayıtların adları eski kayıttan gelir. Yeni hareketlerde işlemi yapan hesap doğrulanır. İsimsiz bildirimlerin kimliği gösterilmez.','Historical names come from old records. New actions identify the verified account. Anonymous reporters remain anonymous.')}</p>
    </section>`;
  }
  NT.islemKaydi = { Ekran, yetkili, sorgu };
})();
