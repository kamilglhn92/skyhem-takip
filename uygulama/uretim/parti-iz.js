/* Parti izi (Kamil isteği, 09.12.2026): CTO hammadde isotankı → üretim partisi → son ürün isotankı → IBC/varil → sevkiyat.
   Pano: kendi verisini tutmaz. Zincir Üretim Stoku hareketlerinden, Satış sevkiyatlarından ve görseldeki geçmiş tablodan
   (Batch 1–21) çizilir. Geçmiş FR-011 kayıtları (#11–#22) doğruluğu şüpheli olduğu için kullanılmaz (Kamil kararı, 09.12).
   Aynı tank numarası zamanla yeniden kullanılır: iz tank numarasına değil, tankın dolum dönemine bağlanır. */
(function (root) {
  'use strict';
  const NT = (root.NT = root.NT || {});
  const kd = (v) => String(v ?? '').toUpperCase().replace(/İ/g, 'I').replace(/[^A-Z0-9]/g, '');
  const buyuk = (v) => String(v ?? '').toUpperCase().replace(/İ/g, 'I').replace(/ı/g, 'I');
  const SUTUN = { cto: 0, batch: 1, iso: 2, ibc: 3, varil: 3, kap: 3, sevk: 4 };

  /* Batch yazısı çözücü. "Batch #17-21 MIX", "17-18-19-20-21", "Battch #17 + Battch #18", "BATCH #3 + BATCH #20" → numara listesi.
     İki numaralı aralık (17-21) aradakileri de kapsar; "17-18-19" tek tek okunur. "20-A" alt parti olarak 20'ye bağlanır ve
     altlar'da tutulur (Kamil, 09.12: 20-A düz #20'dir); "#?" belirsizdir. Rakam dışında harf kalan yazı (LOT-D1 gibi) batch sayılmaz: nolar boş döner. */
  /* Kamil'in teyit ettiği eski Satış yazıları (09.12): "Batch #20-A" düz Batch #20'dir; "Battch #4 + Batch #?" içindeki belirsiz batch #8'dir. */
  const DUZELTMELER = { 'BATTCH#4+BATCH#?': '4 + 8' };
  function coz(yazi) {
    const ham = String(yazi ?? '').trim();
    const sonuc = { nolar: [], belirsiz: false, altlar: [], ham };
    if (!ham) return sonuc;
    const duzeltme = DUZELTMELER[buyuk(ham).replace(/\s+/g, '')];
    let s = buyuk(duzeltme || ham).replace(/B\s*A\s*T+\s*C\s*H/g, ' ').replace(/\bMIX\b|\bKARISIM\b/g, ' ').replace(/#/g, ' ');
    if (/\?/.test(s)) sonuc.belirsiz = true;
    s = s.replace(/(\d+)\s*-\s*([A-Z])(?![A-Z0-9])/g, (_, n, h) => { sonuc.altlar.push(n + '-' + h); return n; });
    if (/[A-Z]/.test(s.replace(/\bVE\b|\bAND\b/g, ''))) return sonuc;
    const l = [];
    for (const g of s.match(/\d+(?:\s*-\s*\d+)*/g) || []) {
      const x = g.split('-').map((v) => Number(v.trim()));
      if (x.length === 2 && x[1] > x[0] + 1 && x[1] - x[0] <= 40) for (let i = x[0]; i <= x[1]; i++) l.push(i);
      else l.push(...x);
    }
    sonuc.nolar = [...new Set(l.filter((n) => Number.isSafeInteger(n) && n > 0 && n < 100000))].sort((a, b) => a - b);
    return sonuc;
  }
  const batchYaz = (nolar) => (nolar.length ? 'Batch #' + nolar.join(', #') : '');

  /* Görseldeki tablo (Batch 1–21): [batch, CTO hammadde isotankı, son ürün ambalajı]. Stoğu etkilemez, yalnız iz için. */
  const GECMIS = [[1, 'TIFU 150633-7', 'COTU 220701-2'], [2, 'TIFU 150633-7', 'COTU 220701-2'], [3, 'TIFU 150633-7', 'IBC'], [4, 'TIFU 150633-7', 'IBC'],
    [5, 'ITGU 125039-0', 'NTTU 250178-9'], [6, 'ITGU 125039-0', 'NTTU 250178-9'], [7, 'ITGU 125039-0', 'NTTU 250178-9'], [8, 'ITGU 125039-0', 'IBC'],
    [9, 'ITGU 124048-9', 'NTTU 250174-7'], [10, 'ITGU 124048-9', 'NTTU 250174-7'], [11, 'ITGU 124048-9', 'NTTU 250174-7'], [12, 'TIFU 101364-4', 'COTU 220701-2'],
    [13, 'TIFU 101364-4', 'NTTU 250175-2'], [14, 'TIFU 101364-4', 'NTTU 250175-2'], [15, 'TIFU 101364-4', 'NTTU 250175-2'], [16, 'TIFU 101364-4', 'NTTU 250175-2'],
    [17, 'NPCU 126446-3', 'AAMU 261708-8'], [18, 'NPCU 126446-3', 'AAMU 261708-8'], [19, 'NPCU 126446-3', 'AAMU 261708-8'], [20, 'NPCU 126446-3', 'AAMU 261708-8'],
    [21, 'NPCU 126446-3', 'AAMU 261708-8']];

  /* Geçmiş CTO tanklarının giriş tarihi ve CTO sevkiyat partisi (isotank giriş listesi, 09.12.2026). ITGU tankları listede yok. */
  const CTO_GIRIS = { TIFU1506337: ['22.04.2024', 6], TIFU1013644: ['08.10.2024', 8], NPCU1264463: ['04.12.2023', 1] };

  /* Zincir grafiği. stok: Üretim Stoku deposu, satis: Satış deposu (ikisi de yoksa yalnız geçmiş çizilir).
     Düğüm: { id, tur, c (sütun), ad, alt, bilgi, kaynak[], bno (batch no), bs (satış kaleminin batch'leri), uyari }. Kenar: [kimden, kime, etiket]. */
  function zincir({ stok, satis, gecmis = true } = {}) {
    const N = new Map(), E = [], ust = new Map();
    const dugum = (n) => { if (!N.has(n.id)) N.set(n.id, { c: SUTUN[n.tur], kaynak: [], ...n }); return N.get(n.id); };
    const bag = (a, b, et) => { if (a && b && a !== b && !E.some((e) => e[0] === a && e[1] === b)) E.push([a, b, et || '']); };
    const kg = (g) => (g > 0 ? Math.round(g / 1000).toLocaleString(NT.dil?.yerel?.() || 'tr-TR') + ' kg' : '');
    const batch = (no, ek) => {
      const n = dugum({ id: 'B:' + no, tur: 'batch', bno: no, ad: 'Batch #' + no, alt: '', bilgi: '' });
      if (ek) Object.assign(n, ek);
      return n;
    };
    /* Yazısı okunamayan batch (örn. eski bir kayıt) kendi adıyla ayrı kutu olur. */
    const batchlar = (yazilar) => yazilar.flatMap((y) => {
      const r = coz(y);
      if (r.nolar.length) return r.nolar.map((no) => batch(no));
      return r.ham ? [dugum({ id: 'B:X:' + kd(r.ham), tur: 'batch', ad: r.ham, alt: 'Batch yazısı okunamadı', uyari: 'Bu yazı batch numarasına çevrilemedi.' })] : [];
    });

    if (gecmis) {
      const donemler = new Map();
      for (const [no, cto, hedef] of GECMIS) {
        const gi = CTO_GIRIS[kd(cto)];
        const c = dugum({ id: 'G:CTO:' + kd(cto), tur: 'cto', ad: cto, alt: gi ? 'Giriş ' + gi[0] + ' · CTO partisi ' + gi[1] : 'CTO hammadde isotankı',
          bilgi: gi ? 'Giriş tarihi ve CTO sevkiyat partisi isotank giriş listesinden (Nejdet, 09.12.2026). Tank işi bitince iade edildi.' : '', kaynak: ['Geçmiş tablo'], gecmis: true });
        const b = batch(no, { alt: 'Geçmiş kayıt', gecmis: true, bilgi: 'Görseldeki tablodan gelir, stoğu etkilemez. Geçmiş FR-011 kayıtları kullanılmaz.', kaynak: ['Geçmiş tablo'] });
        bag(c.id, b.id);
        if (hedef === 'IBC') {
          const i = dugum({ id: 'G:IBC:' + no, tur: 'ibc', ad: 'IBC', alt: 'Doğrudan IBC’ye · numaralar tutulmamış', bilgi: 'Ürün isotanka uğramadan IBC’ye alınmış. Yeni partilerde IBC numaraları dolumda yazılır.', kaynak: ['Geçmiş tablo'], gecmis: true });
          bag(b.id, i.id);
          ust.set(no, i.id);
          continue;
        }
        // Aynı tank arada başka partilerle boşalıp yeniden dolduysa yeni dönem (COTU 220701-2: Batch 1–2 ve Batch 12).
        const l = donemler.get(hedef) || [];
        let d = l[l.length - 1];
        if (!d || no - d.son > 1) { d = { sira: l.length + 1, nolar: [], son: no }; l.push(d); donemler.set(hedef, l); }
        d.nolar.push(no); d.son = no;
        const id = 'G:ISO:' + kd(hedef) + ':' + d.sira;
        const t = dugum({ id, tur: 'iso', ad: hedef, kaynak: ['Geçmiş tablo'], gecmis: true });
        t.alt = (d.sira > 1 ? d.sira + '. dolum dönemi · ' : 'Dolum dönemi · ') + batchYaz(d.nolar);
        t.bilgi = `Bu dönemde tanka ${batchYaz(d.nolar)} girdi.` + (d.sira > 1 ? ' Aynı tank daha önce başka partileri de taşıdı; dönemler ayrı tutulur.' : '');
        bag(b.id, id);
        ust.set(no, id);
      }
      for (const n of N.values()) if (n.tur === 'cto' && n.gecmis) {
        const l = E.filter((e) => e[0] === n.id).map((e) => N.get(e[1]).bno);
        n.bilgi = `Bu tanktaki CTO ${batchYaz(l)} üretiminde kullanıldı.`;
      }
    }

    /* Üretim Stoku: hareketler sırayla oynatılır; her tank dolum dönemi ve her ambalaj dolumu ayrı kutudur. */
    const kapNo = new Map(), ayrilan = new Map();
    if (stok && NT.uretimStoku) {
      const S = NT.uretimStoku;
      const s = S.hesapla(stok);
      const gram = new Map(), simdi = new Map(), donem = new Map(), kapSay = new Map();
      const tarih = (h) => (h.tarih ? NT.c?.tarihYaz?.(h.tarih) || h.tarih : '');
      function tankAc(h, id, yer, cins) {
        if ((gram.get(id) || 0) > 0 && simdi.has(id)) return N.get(simdi.get(id));
        const p = (donem.get(id) || 0) + 1;
        donem.set(id, p);
        const cto = cins === 'cto';
        const n = dugum({ id: 'K:' + id + ':' + p, tur: cto ? 'cto' : 'iso', ad: yer, alt: cto ? 'CTO hammadde isotankı' : 'Son ürün isotankı',
          bilgi: '', kaynak: ['Üretim Stoku › Stok girişi'], tarih: h.tarih, donem: p, lot: cto ? (h.partiler || []).filter(Boolean).join(', ') : '' });
        if (p > 1) n.alt += ' · ' + p + '. dönem';
        simdi.set(id, n.id);
        gram.set(id, 0);
        return n;
      }
      const kapAc = (no, ambalaj, h) => {
        const k = kd(no), p = (kapSay.get(k) || 0) + 1;
        kapSay.set(k, p);
        const n = dugum({ id: 'I:' + k + ':' + p, tur: ambalaj === 'Varil' ? 'varil' : 'ibc', ad: String(no), alt: '', bilgi: '', kaynak: ['Üretim Stoku › Ambalaj dolumu'], tarih: h.tarih, no: k });
        kapNo.set(k, n.id);
        return n;
      };
      const dus = (id, g) => { if (id) gram.set(id, (gram.get(id) || 0) - (g || 0)); };
      for (const h of s.hareketler) {
        if (h.tip === 'giris') {
          if (h.cins === 'gliserin') continue;
          const yazilar = h.partiler?.length ? h.partiler : [h.parti];
          if (h.tur === 'uretim' || String(h.kaynak).startsWith('URETIM:')) { simdi.set(h.kaynak, batchlar(yazilar).map((b) => b.id)); continue; }
          const t = tankAc(h, h.kaynak, h.yer, h.cins);
          gram.set(h.kaynak, (gram.get(h.kaynak) || 0) + h.gram);
          if (h.cins === 'urun') for (const b of batchlar(yazilar)) { bag(b.id, t.id, kg(h.gram)); if (b.bno) ust.set(b.bno, t.id); }
          else if (t.lot) t.bilgi = 'LOT: ' + t.lot;
        } else if (h.tip === 'tuketim') {
          const kaynak = simdi.get(h.kaynak);
          dus(h.kaynak, h.gram);
          for (const b of batchlar([h.parti])) {
            if (typeof kaynak === 'string') bag(kaynak, b.id, kg(h.gram));
            if (h.reaktor || h.gliserinKg) Object.assign(b, { reaktor: h.reaktor || b.reaktor, gliserinKg: h.gliserinKg || b.gliserinKg });
            if (!b.gecmis) { b.alt = [h.reaktor, h.urun, tarih(h)].filter(Boolean).join(' · '); b.kaynak = ['Üretim Stoku › Parti aç']; b.tarih = h.tarih; }
          }
        } else if (h.tip === 'aktar') {
          const once = simdi.get(h.kaynak);
          dus(h.kaynak, h.gram);
          const t = tankAc(h, h.hedef, h.yer, N.get(once)?.tur === 'cto' ? 'cto' : 'urun');
          gram.set(h.hedef, (gram.get(h.hedef) || 0) + h.gram);
          bag(once, t.id, kg(h.gram));
        } else if (h.tip === 'dolum' || h.tip === 'acilis_ibc') {
          const k = simdi.get(h.kaynak);
          const kaynaklar = Array.isArray(k) ? k : k ? [k] : batchlar(h.partiler || []).map((b) => b.id);
          dus(h.kaynak, h.gram);
          for (const i of h.ibcler || []) {
            const n = kapAc(i.no, h.ambalaj || 'IBC', h);
            n.gram = i.gram;
            for (const x of kaynaklar) bag(x, n.id, Array.isArray(k) ? 'doğrudan' : '');
          }
        } else if (h.tip === 'ibc_tamamla') {
          const kaynak = h.kaynakIbc ? kapNo.get(kd(h.kaynakIbc)) : simdi.get(h.kaynak);
          if (!h.kaynakIbc) dus(h.kaynak, h.gram);
          const hedef = kapNo.get(kd(h.hedefIbc));
          for (const x of [].concat(kaynak || [])) bag(x, hedef, kg(h.gram));
        } else if (h.tip === 'ibc_numune') {
          if (!h.kaynakIbc) dus(h.kaynak, h.gram);
        } else if (h.tip === 'ibc_dolum') {
          const kaynak = kapNo.get(kd(h.kaynakIbc));
          for (const i of h.ibcler || []) { const n = kapAc(i.no, 'Varil', h); n.gram = i.gram; bag(kaynak, n.id); }
        } else if (h.tip === 'sayim') {
          if (h.kaynak) gram.set(h.kaynak, h.gram);
        } else if (h.tip === 'ayir') {
          for (const no of h.numaralar || []) ayrilan.set(kd(no), h.siparis);
        } else if (h.tip === 'birak') {
          for (const no of h.numaralar || []) ayrilan.delete(kd(no));
        } else if (h.tip === 'tank_sevk') {
          // 2.9: isotank/dökme kalemi doğrudan tanktan müşteriye gider.
          const t = simdi.get(h.kaynak);
          dus(h.kaynak, h.gram);
          const v = dugum({ id: 'V:' + kd(h.siparis), tur: 'sevk', ad: String(h.siparis || 'Sevkiyat'), alt: tarih(h), bilgi: '', kaynak: ['Üretim Stoku › Sevk'] });
          if (typeof t === 'string') bag(t, v.id, kg(h.gram));
        } else if (h.tip === 'sevk') {
          const v = dugum({ id: 'V:' + kd(h.siparis), tur: 'sevk', ad: String(h.siparis || 'Sevkiyat'), alt: tarih(h), bilgi: '', kaynak: ['Üretim Stoku › Sevk'] });
          for (const no of h.numaralar || []) bag(kapNo.get(kd(no)), v.id);
        }
      }
      for (const [no, id] of kapNo) {
        const n = N.get(id), i = s.ibcler.get(no) || [...s.ibcler.values()].find((x) => kd(x.no) === no);
        const durum = !i ? 'Boşaldı' : i.durum === 'sevk' ? 'Sevk edildi' : i.durum === 'ayrildi' ? 'Siparişe ayrıldı' : i.konum || 'Depoda';
        n.alt = [kg(n.gram), durum].filter(Boolean).join(' · ');
        n.bilgi = i && i.durum !== 'sevk' ? 'Bu ambalaj hâlâ stokta: geri çağırma gerekirse nerede olduğu belli.' : '';
      }
      for (const n of N.values()) if (n.tur === 'iso' && !n.gecmis) {
        const l = E.filter((e) => e[1] === n.id && N.get(e[0]).bno).map((e) => N.get(e[0]).bno);
        n.bilgi = l.length ? `Bu dönemde tanka ${batchYaz(l)} girdi.` : '';
      }
    }

    /* Satış: stoktan hazırlanan sevkiyat IBC numaralarıyla bağlanır; eski kayıtlarda kalemdeki batch yazısı çözülür. */
    if (satis) {
      for (const sv of satis.kayitlar('sevk')) {
        if (sv.iptal) continue;
        const id = 'V:' + kd(sv.no || sv.id);
        const tarihS = sv.sevkTarihi || sv.siparisTarihi || '';
        const ozellik = { ad: sv.firma || sv.no || 'Sevkiyat', alt: [sv.no, sv.durum, tarihS && (NT.c?.tarihYaz?.(tarihS) || tarihS)].filter(Boolean).join(' · '),
          bilgi: [sv.ulke, sv.plaka && 'Plaka ' + sv.plaka].filter(Boolean).join(' · '), kaynak: ['Satış › Sevkiyat'], satisId: sv.id };
        // Sevk edilen ambalajlar (sevkAmbalajlari) ya da bu siparişe ayrılmış, henüz yola çıkmamış olanlar (EMIR/<sevk id>).
        const nolar = [...(sv.sevkAmbalajlari || []).map((a) => kd(a.no)), ...[...ayrilan].filter(([, sip]) => sip === 'EMIR/' + sv.id).map(([no]) => no)];
        const bagli = [...new Set(nolar.map((no) => kapNo.get(no)).filter(Boolean))];
        if (bagli.length || N.has(id)) {
          Object.assign(dugum({ id, tur: 'sevk' }), ozellik);
          for (const x of bagli) bag(x, id);
          continue;
        }
        (sv.kalemler || []).forEach((k, i) => {
          const yazi = (k.karisim || []).filter((p) => String(p.parti || '').trim()).length > 1 ? k.karisim.map((p) => String(p.parti || '').trim()).filter(Boolean).join(' + ') : k.parti;
          const r = coz(yazi);
          if (!r.ham) return;
          const uyari = r.belirsiz ? 'Batch yazısında “?” var: hangi batch olduğu belirsiz.'
            : !r.nolar.length ? 'Batch yazısı okunamadı.' : '';
          const v = dugum({ id, tur: 'sevk' });
          Object.assign(v, ozellik);
          const kid = 'S:' + sv.id + ':' + i;
          dugum({ id: kid, tur: k.ambalaj === 'Varil' ? 'varil' : k.ambalaj === 'IBC' ? 'ibc' : 'kap', ambalaj: k.ambalaj, ad: `${k.adet || ''} × ${k.ambalaj || ''}`.trim(), alt: '“' + r.ham + '”',
            bilgi: r.nolar.length ? `Satış’ta “${r.ham}” yazıyor; ${batchYaz(r.nolar)} olarak okundu.` : `Satış’ta “${r.ham}” yazıyor.`, kaynak: ['Satış kaydı'], bs: r.nolar, uyari });
          for (const no of r.nolar) bag(ust.get(no) || batch(no).id, kid);
          if (!r.nolar.length) for (const b of batchlar([yazi])) bag(b.id, kid);
          bag(kid, id);
        });
      }
    }
    for (const n of N.values()) if (n.tur === 'batch' && !n.gecmis && !n.alt) n.alt = n.kaynak.length ? '' : 'Satış kaydından';
    return { N, E };
  }

  /* Bağlı yol: düğümden ileri ve geri gidilen her şey. Karışım kalemleri (bs) yalnız seçilen batch'i içeriyorsa yanar. */
  function baglilar(id, E, N) {
    const o = N.get(id);
    const bnolar = o?.bno ? [o.bno] : o?.bs?.length ? o.bs : null;
    const engel = (x) => {
      if (!bnolar || x === id) return false;
      const n = N.get(x);
      return !!((n.bs?.length && !n.bs.some((b) => bnolar.includes(b))) || (n.bno && o.bs?.length && !o.bs.includes(n.bno)));
    };
    const ileri = new Set([id]), geri = new Set([id]);
    let d = true;
    while (d) {
      d = false;
      for (const [a, b] of E) {
        if (ileri.has(a) && !ileri.has(b) && !engel(b)) { ileri.add(b); d = true; }
        if (geri.has(b) && !geri.has(a) && !engel(a)) { geri.add(a); d = true; }
      }
    }
    return new Set([...ileri, ...geri]);
  }

  /* Haritalar: her CTO tankı (dönemi) ve CTO'su bilinmeyen her batch bir başlangıç. Harita = başlangıçtan ileri giden her şey. */
  function haritalar({ N, E }) {
    const gelen = new Set(E.map((e) => e[1]));
    const koklar = [...N.values()].filter((n) => n.tur === 'cto' || (n.tur === 'batch' && !E.some((e) => e[1] === n.id && N.get(e[0]).tur === 'cto')) || (!gelen.has(n.id) && n.tur !== 'sevk' && n.tur !== 'batch' && n.tur !== 'cto'));
    const l = koklar.map((k) => {
      const ids = new Set([k.id]);
      let d = true;
      while (d) { d = false; for (const [a, b] of E) if (ids.has(a) && !ids.has(b)) { ids.add(b); d = true; } }
      const b = [...ids].map((x) => N.get(x).bno).filter(Boolean).sort((x, y) => x - y);
      return { id: k.id, kok: k, ids, batchler: b, ad: k.tur === 'cto' ? k.ad + (b.length ? ' · #' + b.join(',') : '') : k.ad, gecmis: !!k.gecmis, en: Math.max(0, ...b), tarih: k.tarih || '' };
    });
    // Yeni kayıtlar önce: tarih, sonra en büyük batch.
    return l.sort((a, b) => (a.gecmis - b.gecmis) || String(b.tarih).localeCompare(String(a.tarih)) || b.en - a.en);
  }

  /* Arama: IBC/tank numarası, batch no (17 ya da Batch #17), müşteri adı. Sonuç: [{ harita, dugum }]. */
  function ara(g, liste, q) {
    const k = kd(q);
    if (!k) return [];
    const sayi = /^\d+$/.test(k) ? Number(k) : null;
    const uyar = (n) => {
      if (sayi != null && k.length < 3) return n.bno === sayi;
      if (sayi != null && n.bno === sayi) return true;
      if (/^BATCH\d+$/.test(k)) return n.bno === Number(k.slice(5));
      const a = kd(n.ad);
      return a.startsWith(k) || (k.length >= 3 && a.includes(k)) || (k.length >= 4 && kd(n.alt).includes(k));
    };
    const sonuc = [];
    for (const n of g.N.values()) {
      if (!uyar(n)) continue;
      const h = liste.find((x) => x.ids.has(n.id) && x.kok.tur === 'cto') || liste.find((x) => x.ids.has(n.id));
      if (h) sonuc.push({ harita: h.id, dugum: n.id });
    }
    return sonuc;
  }

  /* Sunum (?demo) için örnek yeni partiler: #23 isotank yoluyla, #24 doğrudan IBC. Gerçek kayıt yazmaz. */
  function ornekStok() {
    const l = [];
    const h = (tip, v, gun) => l.push({ id: 'ornek-' + (l.length + 1), _olusturma: l.length + 1, tip, tarih: NT.c?.gunEkle ? NT.c.gunEkle(NT.c.bugun(), -gun) : '2026-12-0' + (9 - gun), ...v });
    const t1 = 'ISO:NPCU1254444', t2 = 'ISO:TIFU3253686', u1 = 'ISO:NTTU2501747', u2 = 'URETIM:ECOSKY 3103|BATCH #24';
    h('giris', { tur: 'isotank', cins: 'cto', urun: 'CTO', yer: 'NPCU 125444-4', kaynak: t1, parti: 'LOT 24-118', partiler: ['LOT 24-118'], gram: 21500000, konum: 'Üretim sahası' }, 6);
    h('tuketim', { kaynak: t1, parti: 'BATCH #23', gram: 5000000, reaktor: 'P1', gliserinKg: 460, urun: 'Ecosky 3103' }, 5);
    h('giris', { tur: 'isotank', cins: 'urun', urun: 'Ecosky 3103', yer: 'NTTU 250174-7', kaynak: u1, parti: 'BATCH #23', partiler: ['BATCH #23'], gram: 5180000, konum: 'Depo-1' }, 4);
    const ibc = (onek, bas, adet) => Array.from({ length: adet }, (_, i) => ({ no: onek + String(bas + i).padStart(4, '0'), gram: 975000 }));
    const k1 = ibc('IBC-', 451, 4);
    h('dolum', { kaynak: u1, ambalaj: 'IBC', ibcler: k1, gram: 3900000, konum: 'Depo-1' }, 3);
    h('ayir', { numaralar: ['IBC-0451', 'IBC-0452'], siparis: 'EMIR/ornek-sv-a' }, 2);
    h('sevk', { numaralar: ['IBC-0451', 'IBC-0452'], siparis: 'SV-2026-0101' }, 1);
    h('giris', { tur: 'isotank', cins: 'cto', urun: 'CTO', yer: 'TIFU 325368-6', kaynak: t2, parti: 'LOT 24-131', partiler: ['LOT 24-131'], gram: 22000000, konum: 'Kor Kimya' }, 4);
    h('tuketim', { kaynak: t2, parti: 'BATCH #24', gram: 4800000, reaktor: 'P2', gliserinKg: 440, urun: 'Ecosky 3103' }, 2);
    h('giris', { tur: 'uretim', cins: 'urun', urun: 'Ecosky 3103', yer: 'BATCH #24', kaynak: u2, parti: 'BATCH #24', partiler: ['BATCH #24'], gram: 2925000, konum: 'Üretim sahası' }, 2);
    h('dolum', { kaynak: u2, ambalaj: 'IBC', ibcler: ibc('IBC-', 460, 3), gram: 2925000, konum: 'Depo-2' }, 1);
    h('ayir', { numaralar: ['IBC-0460', 'IBC-0461', 'IBC-0462'], siparis: 'EMIR/ornek-sv-b' }, 0);
    return { kayitlar: (c) => (c === 'stok' ? l : []) };
  }
  /* Satış'taki gerçek parti yazıları (09.12 canlı kayıtlar; müşteri adları sunumda gizli). */
  function ornekSatis() {
    const yazilar = [['Batch #3', 'IBC', 5], ['Batch #3', 'Varil', 1], ['Batch #3 + Batch #20', 'IBC', 2], ['Batch #4', 'IBC', 3], ['Battch #4 + Batch #?', 'IBC', 1],
      ['Batch #8', 'Varil', 4], ['Batch #17-21 MIX', 'IBC', 6], ['17-18-19-20-21', 'IBC', 2], ['Batch #17-21', 'IBC', 1],
      ['Battch #17 + Battch #18 + Battch #19 + Battch #20 + Battch #21', 'IBC', 1], ['Batch #20', 'Varil', 2], ['Batch #20-A', 'IBC', 3], ['Batch #21', 'Varil', 1], ['Batch #22', 'IBC', 4]];
    const l = yazilar.map(([parti, ambalaj, adet], i) => ({ id: 'ornek-sv-' + i, no: 'SV-2026-' + String(i + 1).padStart(4, '0'), firma: 'Müşteri ' + String.fromCharCode(67 + (i % 6)),
      durum: 'Teslim edildi', sevkTarihi: '', kalemler: [{ urun: 'Ecosky 3103', parti, ambalaj, adet }] }));
    l.push({ id: 'ornek-sv-a', no: 'SV-2026-0101', firma: 'Müşteri A', durum: 'Yolda', kalemler: [{ urun: 'Ecosky 3103', parti: 'Batch #23', ambalaj: 'IBC', adet: 2 }],
      sevkAmbalajlari: [{ no: 'IBC-0451' }, { no: 'IBC-0452' }] });
    l.push({ id: 'ornek-sv-b', no: 'SV-2026-0102', firma: 'Müşteri B', durum: 'Hazırlanıyor', kalemler: [{ urun: 'Ecosky 3103', parti: 'Batch #24', ambalaj: 'IBC', adet: 3 }] });
    return { kayitlar: (c) => (c === 'sevk' ? l : []) };
  }

  NT.partiIz = { coz, batchYaz, GECMIS, zincir, baglilar, haritalar, ara, ornekStok, ornekSatis, kd };
})(typeof window !== 'undefined' ? window : globalThis);
