/* İçme Suyu faturasının açık başlıklarla belirtilmiş alanlarını okur. */
(function (kok) {
  'use strict';
  const NT = kok.NT ||= {};
  const harf = { ç:'c', ğ:'g', ı:'i', ö:'o', ş:'s', ü:'u' };
  const anahtar = (s) => s.toLocaleLowerCase('tr').replace(/[çğıöşü]/g,(h) => harf[h]).replace(/\s+/g,' ').trim();
  const para = /^(?:₺|tl|try)?\s*((?:\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,\d{2})?)\s*(tl|try|₺)?$/i;
  function tutarOku(s) {
    const m = para.exec(s.trim());
    if (!m || (!m[1].includes(',') && !m[2] && !/^(₺|tl|try)/i.test(s.trim()))) return null;
    const tutar = Number(m[1].replace(/[.\s]/g,'').replace(',','.'));
    return Number.isFinite(tutar) ? tutar : null;
  }
  function satirlar(ogeler) {
    const satir = [];
    for (const oge of [...ogeler].sort((a,b) => b[1]-a[1] || a[0]-b[0])) {
      const son = satir.at(-1);
      if (son && Math.abs(oge[1]-son[0][1]) < 3) son.push(oge);
      else satir.push([oge]);
    }
    return satir.map((s) => s.sort((a,b) => a[0]-b[0]).map((x)=>x[2]).join(' ').trim());
  }
  function oku(ogeler) {
    const satir = satirlar(ogeler).map(anahtar);
    const tutarBasliklari = [/^(?:odenecek tutar|odenecek toplam(?: tutar)?|tahsil edilecek tutar)\b/, /^(?:vergiler dahil toplam(?: tutar)?|kdv dahil toplam(?: tutar)?|genel toplam)\b/];
    let tutar = null;
    for (const baslik of tutarBasliklari) {
      const bulunan = new Set(satir.flatMap((s,i) => {
        const m = baslik.exec(s);
        if (!m) return [];
        const deger = s.slice(m[0].length).replace(/^\s*[:=]\s*/,'').trim();
        const v = tutarOku(deger || satir[i+1] || '');
        return v == null ? [] : [v];
      }));
      if (bulunan.size) {
        if (bulunan.size === 1) tutar = [...bulunan][0];
        break;
      }
    }
    const no = satir.map((s) => /^(?:fatura (?:no(?:su)?|numarasi)|belge (?:no|numarasi))\s*[:.]?\s*([a-z0-9][a-z0-9./-]{3,})$/i.exec(s)).find(Boolean);
    const tarih = satir.map((s) => /^(?:fatura tarihi|duzenleme tarihi)\s*[:.]?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/.exec(s)).find(Boolean);
    const iso = tarih ? tarih[3]+'-'+tarih[2].padStart(2,'0')+'-'+tarih[1].padStart(2,'0') : '';
    const tarihDegeri = iso ? new Date(iso+'T00:00:00Z') : null;
    return { tutar, faturaNo:no?.[1].toUpperCase() || '',
      faturaTarihi:tarihDegeri && Number.isFinite(+tarihDegeri) && tarihDegeri.toISOString().slice(0,10) === iso ? iso : '' };
  }
  NT.suFatura = { oku };
})(typeof window !== 'undefined' ? window : globalThis);
