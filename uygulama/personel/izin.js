/* FR-034 alan doğrulaması ve tek A4, iki nüsha çıktı. İmzalar kâğıtta atılır. */
(function () {
  'use strict';
  const NT = window.NT, P = NT.personel;
  const tarihMi = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t||'') && NT.c.bugun(new Date(t+'T12:00:00'))===t;
  function eksikler(t) {
    const eksik=[];
    if (!String(t.sahip||'').trim()) eksik.push('Ad soyad');
    if (!String(t.bolum||'').trim()) eksik.push('Bölüm');
    if (!String(t.pozisyon||'').trim()) eksik.push('Pozisyon');
    if (!P.IZIN_TURLERI.some((x)=>x.id===t.izinTur)) eksik.push('İzin türü');
    if (!tarihMi(t.bas)) eksik.push('Başlangıç');
    if (!tarihMi(t.bit) || t.bit<t.bas) eksik.push('Bitiş');
    else if (tarihMi(t.bas) && NT.c.gunFarki(t.bas,t.bit)>366) eksik.push('İzin aralığı (en fazla 366 gün)');
    if (!Number.isInteger(t.gun) || t.gun<=0 || (tarihMi(t.bas) && tarihMi(t.bit) && t.gun!==P.gunSay(t.bas,t.bit,t.izinTur))) eksik.push('Süre (Gün)');
    if (!String(t.aciklama||'').trim()) eksik.push('Açıklama');
    if (String(t.bolum||'').length>80 || String(t.pozisyon||'').length>80 || String(t.aciklama||'').length>300) eksik.push('Alan uzunluğu');
    if (!tarihMi(t.isbasi) || t.isbasi<=t.bit) eksik.push('İşbaşı tarihi');
    return eksik;
  }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g,(x)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const tarih = (v) => v ? v.split('-').reverse().join('.') : '';
  function baskiHtml(t) {
    if (eksikler(t).length) throw new Error('FR-034 eksik: '+eksikler(t).join(', '));
    const izin = (t.izinTur==='yillik'?'☒':'☐')+' Yıllık　　'+(t.izinTur==='mazeret'?'☒':'☐')+' Mazeret　　'+
      (['raporlu','ucretsiz'].includes(t.izinTur)?'☒':'☐')+' Diğer: '+(['raporlu','ucretsiz'].includes(t.izinTur)?P.izinTuru(t.izinTur).ad:'');
    const degerler={...t,bas:tarih(t.bas),bit:tarih(t.bit),isbasi:tarih(t.isbasi),izin,
      durum:(t.durum==='onaylandi'?'☒':'☐')+' Onaylandı　　'+(t.durum==='reddedildi'?'☒':'☐')+' Onaylanmadı',
      onaylayan:t.karar?.kim||''};
    return P.izinSablonu.replace(/\{\{(\w+)\}\}/g,(_,key)=>esc(degerler[key]));
  }
  async function yazdir(t) {
    if (eksikler(t).length) { NT.ui.bildir('FR-034 eksik: '+eksikler(t).join(', '),{tur:'hata'}); return; }
    if (t.durum!=='onaylandi' && t.durum!=='reddedildi') { NT.ui.bildir('Çıktı için önce izin talebine karar verin.',{tur:'hata'}); return; }
    let alan=document.getElementById('fr034-baski');
    if (!alan) { alan=document.createElement('div');alan.id='fr034-baski';document.body.appendChild(alan); }
    alan.innerHTML=baskiHtml(t);
    await Promise.all([...alan.querySelectorAll('img')].map((img)=>img.decode().catch(()=>{})));
    // Kabul edilen en uzun bilgilerde de iki nüsha tek A4'e sığsın. Ölçüm baskı ile aynı genişliktedir.
    alan.style.height=''; alan.style.setProperty('--fr034-olcek','1');
    alan.classList.add('fr034-olc');
    const yukseklik=alan.querySelector('table').getBoundingClientRect().height;
    const olcek=Math.min(1,1040/yukseklik);
    alan.style.setProperty('--fr034-olcek',String(olcek));
    alan.style.height=(yukseklik*olcek)+'px';
    alan.classList.remove('fr034-olc');
    const temizle=()=>{alan.replaceChildren(); window.removeEventListener('afterprint',temizle);};
    window.addEventListener('afterprint',temizle);
    window.print();
  }
  P.izinEksikleri=eksikler;
  P.izinBaskiHtml=baskiHtml;
  P.izinYazdir=yazdir;
})();
