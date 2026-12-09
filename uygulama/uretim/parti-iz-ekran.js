/* Üretim › Partiler › Parti izi: ambalaj resimleriyle beş sütunlu akış haritası (Kamil isteği, 09.12.2026).
   Hammadde (CTO) → Üretim partisi → Son ürün isotankı → IBC/varil → Sevkiyat. Bir kutuya tıklayınca geriye ve ileriye bağlı yol yanar.
   Veri: Üretim Stoku ve Satış (salt okunur), geçmiş tablo. Sunumda (?demo) örnek #23 (isotank yoluyla) ve #24 (doğrudan IBC). */
(function () {
  'use strict';
  const NT = window.NT;
  const { html, useState, useEffect, useMemo, useRef } = window.htmPreact;
  const P = NT.partiIz;
  const c = (tr, en) => (NT.dil ? NT.dil.t(tr, en) : tr);
  const m = (tr, en, ...a) => c(tr, en).replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? ''));
  const RESIM = { cto: 'nt-amb-isotank', batch: 'pi-amb-reaktor', iso: 'pi-amb-iso', ibc: 'nt-amb-IBC', varil: 'nt-amb-Varil', kap: 'nt-amb-IBC', sevk: 'nt-amb-dokme' };
  const SUTUNLAR = [['Hammadde (CTO)', 'Raw material (CTO)', 'Üretim Stoku', 'Production stock'], ['Üretim partisi', 'Production batch', 'Parti aç', 'Open batch'],
    ['Son ürün isotankı', 'Product isotank', 'Stok girişi', 'Stock entry'], ['IBC / varil', 'IBC / drum', 'Ambalaj dolumu', 'Filling'], ['Sevkiyat', 'Shipment', 'Satış', 'Sales']];
  const ARA = 124, UST = 70, GEN = 150;

  /* Canlıda Üretim Stoku ve Satış depoları salt okunur açılır (30 sn'de bir taranır). Satış'a erişim yoksa yalnız stok ve geçmiş çizilir. */
  function useIzVerisi() {
    const b = NT.baglanti;
    const [v, set] = useState({ hazir: false });
    useEffect(() => {
      if (b.mod === 'demo') { set({ hazir: true, ornek: true, stok: P.ornekStok(), satis: P.ornekSatis(), n: 0 }); return undefined; }
      let aktif = true;
      const depolar = [];
      const ac = async (modul) => {
        try {
          const d = b.depoOlustur(modul, b.kod, b.kullanici);
          depolar.push(d);
          const k = await d.onbellek?.al().catch(() => null);
          if (k && k.olaylar) { for (const e of k.olaylar) d.ekle(e); d.sonSira = k.sonSira || 0; d.yenidenHesapla(); }
          d.cevrimici = true;
          await d.tara().catch(() => {});
          return d;
        } catch (e) { console.error(e); return null; }
      };
      Promise.all([ac('uretimstok'), ac('satis')]).then(([stok, satis]) => {
        if (!aktif) return;
        set({ hazir: true, stok, satis, n: 0 });
        const yenile = () => set((x) => ({ ...x, n: x.n + 1 }));
        for (const d of [stok, satis]) if (d) d.abone?.(yenile);
      });
      const zaman = setInterval(() => depolar.forEach((d) => d.tara?.().catch(() => {})), 30000);
      return () => { aktif = false; clearInterval(zaman); depolar.forEach((d) => d.kapat?.()); };
    }, []);
    return v;
  }

  /* Sütun içi sıra: ebeveynlerin ortalama sırasına göre (çizgiler daha az kesişir). */
  function yerlesim(ids, g, W) {
    const N = [...ids].map((id) => g.N.get(id));
    const sut = [0, 1, 2, 3, 4].map((x) => N.filter((n) => n.c === x));
    const sira = new Map();
    sut.forEach((s, x) => {
      if (x > 0) {
        const ort = (n) => { const l = g.E.filter((e) => e[1] === n.id && sira.has(e[0])).map((e) => sira.get(e[0])); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 1e9; };
        s.sort((a, b) => ort(a) - ort(b) || (a.bno || 0) - (b.bno || 0));
      }
      s.forEach((n, i) => sira.set(n.id, i - (s.length - 1) / 2));
    });
    const satir = Math.max(1, ...sut.map((s) => s.length));
    const yer = new Map();
    sut.forEach((s, x) => s.forEach((n) => yer.set(n.id, { x: 10 + (W * (x + 0.5)) / 5, y: UST + (satir * ARA) / 2 + sira.get(n.id) * ARA })));
    return { N, yer, yukseklik: UST + satir * ARA + 16, isotanksiz: !sut[2].length && sut[3].some((n) => n.tur === 'ibc' || n.tur === 'varil') };
  }

  function Dugum({ n, y, secili, sis, sec }) {
    return html`<button type="button" class=${'pi-dugum pi-' + n.tur + (secili ? ' sec' : '') + (sis ? ' sis' : '') + (n.gecmis ? ' gecmis' : '')} data-id=${n.id}
      style=${{ left: y.x + 'px', top: y.y + 'px' }} title=${[n.ad, n.alt].filter(Boolean).join(' · ')} onClick=${(e) => { e.stopPropagation(); sec(n.id); }} aria-pressed=${secili ? 'true' : 'false'}>
      ${n.uyari ? html`<span class="pi-rz u">${c('soru', 'check')}</span>` : ''}
      <span class=${'nt-amb-resim pi-resim ' + RESIM[n.tur]} aria-hidden="true"></span>
      <span class="pi-ad">${n.ad}</span>${n.alt ? html`<span class="pi-alt-yazi">${n.alt}</span>` : ''}</button>`;
  }

  function Detay({ g, harita, secili }) {
    const n = secili && g.N.get(secili);
    if (!n) {
      return html`<h2>${harita ? harita.ad : c('Parti izi', 'Batch trace')}</h2>
        <p>${harita?.gecmis ? c('Görseldeki tablodan gelen geçmiş zincir. IBC/varil kutuları Satış’taki parti yazılarıdır.', 'Historical chain from the batch table. IBC/drum boxes are the batch texts in Sales.')
          : c('Kayıtlardan çizilen zincir: Üretim Stoku hareketleri ve Satış sevkiyatları.', 'Chain drawn from records: production stock movements and sales shipments.')}</p>
        <p class="soluk">${c('Bir kutuya tıklayın: geriye (nereden geldi) ve ileriye (nereye gitti) bağlı yol yanar.', 'Click a box to light up where it came from and where it went.')}</p>`;
    }
    const iz = P.baglilar(n.id, g.E, g.N);
    const ad = (x) => g.N.get(x).ad;
    const geri = [...iz].filter((x) => g.N.get(x).c < n.c).map(ad), ileri = [...iz].filter((x) => g.N.get(x).c > n.c).map(ad);
    const tekil = (l) => [...new Set(l)];
    return html`<h2>${n.ad}</h2>${n.alt ? html`<p class="soluk">${n.alt}</p>` : ''}${n.bilgi ? html`<p>${n.bilgi}</p>` : ''}
      ${n.reaktor || n.gliserinKg ? html`<p>${[n.reaktor && m('Reaktör {0}', 'Reactor {0}', n.reaktor), n.gliserinKg && m('gliserin {0} kg', 'glycerine {0} kg', n.gliserinKg)].filter(Boolean).join(' · ')}</p>` : ''}
      <p>${(n.kaynak || []).map((k) => html`<span class="pi-kaynak">${k}</span>`)}</p>
      ${geri.length ? html`<p><b>${c('Geriye:', 'Back:')}</b> ${tekil(geri).join(' · ')}</p>` : ''}
      ${ileri.length ? html`<p><b>${c('İleriye:', 'Forward:')}</b> ${tekil(ileri).join(' · ')}</p>` : ''}
      ${n.uyari ? html`<div class="uyari-kutu kritik">${n.uyari}</div>` : ''}`;
  }

  /* bul: açılışta aranacak yazı (Parti dosyasından "Parti izinde göster" ile gelir, örn. "Batch #17"). */
  function PartiIzi({ bul = '' }) {
    const v = useIzVerisi();
    const g = useMemo(() => (v.hazir ? P.zincir({ stok: v.stok, satis: v.satis }) : null), [v.hazir, v.n]);
    const liste = useMemo(() => (g ? P.haritalar(g) : []), [g]);
    const [hid, setHid] = useState('');
    const [secili, setSecili] = useState('');
    const [q, setQ] = useState(bul);
    const [W, setW] = useState(1040);
    const kutu = useRef(null);
    useEffect(() => {
      const el = kutu.current;
      if (!el || typeof ResizeObserver === 'undefined') return undefined;
      const ro = new ResizeObserver(() => setW(Math.max(1020, el.clientWidth - 20)));
      ro.observe(el);
      return () => ro.disconnect();
    }, [g]);
    const sonuc = useMemo(() => (g && q ? P.ara(g, liste, q) : []), [g, liste, q]);
    useEffect(() => { if (sonuc.length) { setHid(sonuc[0].harita); setSecili(sonuc[0].dugum); } }, [sonuc]);
    if (!v.hazir) return html`<p class="soluk">${c('Kayıtlar yükleniyor…', 'Loading records…')}</p>`;
    const h = liste.find((x) => x.id === hid) || liste[0];
    if (!h) return html`<${NT.ui.BosDurum} ikon="dolum" baslik=${c('İz yok', 'No trace')} />`;
    const L = yerlesim(h.ids, g, W);
    const iz = secili && h.ids.has(secili) ? P.baglilar(secili, g.E, g.N) : null;
    const kenarlar = g.E.filter((e) => h.ids.has(e[0]) && h.ids.has(e[1]));
    const r = GEN / 2;
    const sec = (id) => setSecili((x) => (x === id ? '' : id));
    return html`<div class="pi">
      ${v.ornek ? html`<div class="uyari-kutu bilgi pi-not">${c('Sunum: Batch #23 ve #24 örnek yeni partilerdir; Batch 1–21 görseldeki tablodan, satış yazıları canlı kayıtlardan alındı (müşteri adları gizli).', 'Demo: batches #23 and #24 are sample new batches; batches 1–21 come from the batch table.')}</div>` : ''}
      ${!v.ornek && !v.satis ? html`<div class="uyari-kutu bilgi pi-not">${c('Satış kayıtlarına erişim yok: sevkiyat sütunu yalnız stoktan gelir.', 'No access to sales records: shipments come from stock only.')}</div>` : ''}
      <div class="pi-ust">
        <div class="tz-cipler pi-cipler" role="group" aria-label=${c('Zincir seç', 'Choose a chain')}>${liste.map((x) => html`<button type="button" class=${'tz-cip' + (x.id === h.id ? ' secili' : '') + (x.gecmis ? ' gecmis' : '')}
          onClick=${() => { setHid(x.id); setSecili(''); setQ(''); }}>${x.ad}</button>`)}</div>
        <input type="search" class="girdi pi-ara" aria-label=${c('Parti izinde ara', 'Search the trace')} placeholder=${c('Ara: IBC no, tank, 17, müşteri…', 'Search: IBC no, tank, 17, customer…')} value=${q} onInput=${(e) => setQ(e.currentTarget.value)} />
      </div>
      ${q && !sonuc.length ? html`<p class="soluk kucuk">${c('Eşleşen kutu yok.', 'No matching box.')}</p>` : ''}
      <section class="tz-kart pi-kart">
        <div class="pi-kaydir" ref=${kutu}><div class="pi-harita" style=${{ height: L.yukseklik + 'px', width: W + 20 + 'px' }} onClick=${() => setSecili('')}>
          <div class="pi-basliklar">${SUTUNLAR.map(([a, ae, alt, alte]) => html`<div><b>${c(a, ae)}</b>${c(alt, alte)}</div>`)}</div>
          <svg class="pi-hat" aria-hidden="true">${kenarlar.map(([a, b, et]) => {
            const p = L.yer.get(a), s = L.yer.get(b);
            const x1 = p.x + r, x2 = s.x - r, mx = (x1 + x2) / 2;
            const sinif = iz ? (iz.has(a) && iz.has(b) ? 'vur' : 'sis') : '';
            return html`<path class=${sinif} d=${`M${x1} ${p.y} C${mx} ${p.y} ${mx} ${s.y} ${x2} ${s.y}`} />${et ? html`<text x=${mx} y=${(p.y + s.y) / 2 - 6} text-anchor="middle">${et}</text>` : ''}`;
          })}</svg>
          ${L.isotanksiz ? html`<div class="pi-bos" style=${{ left: 10 + (W * 2.5) / 5 + 'px', top: UST + (L.yukseklik - UST - 16) / 2 + 'px' }}>${c('Isotank yok: mal doğrudan IBC’ye', 'No isotank: filled straight into IBCs')}</div>` : ''}
          ${L.N.map((n) => html`<${Dugum} key=${n.id} n=${n} y=${L.yer.get(n.id)} secili=${secili === n.id} sis=${iz && !iz.has(n.id)} sec=${sec} />`)}
        </div></div>
        <p class="pi-ipucu soluk kucuk">${c('Dar ekranda harita yana kayar.', 'On narrow screens the map scrolls sideways.')}</p>
      </section>
      <div class="pi-alt">
        <section class="tz-kart pi-detay"><${Detay} g=${g} harita=${h} secili=${h.ids.has(secili) ? secili : ''} /></section>
        <section class="tz-kart pi-lejant"><h2>${c('Kutular nereden gelir', 'Where the boxes come from')}</h2><ul>
          <li><b>${c('CTO tankı:', 'CTO tank:')}</b> ${c('Üretim Stoku’na hammadde girişi.', 'Raw material entry in production stock.')}</li>
          <li><b>${c('Parti:', 'Batch:')}</b> ${c('Üretim Stoku › Parti aç (CTO tankından kg düşer). Batch 1–21 görseldeki tablodan gelir; geçmiş FR-011 kayıtları kullanılmaz.', 'Production stock › Open batch. Batches 1–21 come from the batch table.')}</li>
          <li><b>${c('Son ürün isotankı:', 'Product isotank:')}</b> ${c('Stok girişi. Aynı tank yeniden dolarsa yeni dönem olarak ayrı kutu olur. Mal doğrudan IBC’ye alınırsa bu sütun atlanır.', 'Stock entry. A refilled tank gets a new period box.')}</li>
          <li><b>${c('IBC / varil:', 'IBC / drum:')}</b> ${c('Ambalaj dolumu; batch kendiliğinden geçer. Eski kayıtlarda Satış’taki batch yazısı okunur.', 'Filling; the batch is carried over automatically.')}</li>
          <li><b>${c('Sevkiyat:', 'Shipment:')}</b> ${c('Satış kaydı ve müşteri.', 'Sales record and customer.')}</li></ul>
          <p class="soluk kucuk">${c('Parti izi bir panodur, veri tutmaz.', 'The batch trace is a dashboard; it stores no data.')}</p></section>
      </div></div>`;
  }

  NT.partiIzEkrani = PartiIzi;
})();
