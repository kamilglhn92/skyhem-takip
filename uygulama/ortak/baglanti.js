/* Tarayıcı tarafı: kimlik (ad + erişim kodu), bulut deposunu açma, eşitleme zamanlayıcıları. */
(function () {
  'use strict';
  const NT = window.NT;
  const { uid } = NT.c;

  /* --- küçük IndexedDB anahtar-değer deposu (internet yokken açılabilmek için kayıtların kopyası) --- */
  function idb() {
    return new Promise((ok, hata) => {
      const r = indexedDB.open('numune-takip', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => hata(r.error);
    });
  }
  async function idbIslem(mod, fn) {
    const db = await idb();
    return new Promise((ok, hata) => {
      const tx = db.transaction('kv', mod);
      const r = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { db.close(); ok(r && r.result); };
      tx.onabort = () => { db.close(); hata(tx.error); };
    });
  }
  const idbAl = (k) => idbIslem('readonly', (s) => s.get(k));
  const idbYaz = (k, v) => idbIslem('readwrite', (s) => s.put(v, k));
  const idbSil = (k) => idbIslem('readwrite', (s) => s.delete(k));
  NT.idb = { al: idbAl, yaz: idbYaz, birlikteYaz: (liste) => idbIslem('readwrite', (s) => { for (const [k,v] of liste) s.put(v,k); }) };

  const ls = {
    al(k) { try { return localStorage.getItem(k); } catch { return null; } },
    yaz(k, v) { try { localStorage.setItem(k, v); } catch { /* yoksay */ } },
    sil(k) { try { localStorage.removeItem(k); } catch { /* yoksay */ } },
  };

  /* Kimlik: her tarayıcı kalıcı bir cihaz kodu alır. (?cihaz=... sadece test içindir.) */
  const url = new URLSearchParams(location.search);
  const cihaz = url.get('cihaz') || ls.al('nt.cihaz') || (() => { const c = uid(8); ls.yaz('nt.cihaz', c); return c; })();
  const anahtar = (k) => `nt.${k}.${cihaz}`;

  /* Modül: her sayfa (numune.html, satis.html …) kendi tablosunu ve önbelleğini kullanır; ad + erişim kodu ortaktır.
     Numune eski anahtarları korur (bekleyen kayıtlar ve önbellek kaybolmasın). Karşılama ekranı (depoYok) kendi depo açmaz. */
  const MODULLER = {
    numune: { ad: 'Numune Takip', tablo: 'olaylar', ek: '' },
    satis: { ad: 'Satış Takip', tablo: 'olaylar_satis', ek: '-satis' },
    su: { ad: 'İçme Suyu', tablo: 'olaylar_su', ek: '-su' },
    yemek: { ad: 'Yemek', tablo: 'olaylar_yemek', ek: '-yemek' },
    yoklama: { ad: 'Yoklama', tablo: 'olaylar_yoklama', ek: '-yoklama' },
    klips: { ad: 'Klips Takip', tablo: 'olaylar_klips', ek: '-klips' },
    enerji: { ad: 'Enerji', tablo: 'olaylar_enerji', ek: '-enerji' },
    kullanmasu: { ad: 'Kullanma Suyu', tablo: 'olaylar_kullanmasu', ek: '-kullanmasu' },
    tedarik: { ad: 'Tedarik Takip', tablo: 'olaylar_tedarik', ek: '-tedarik' },
    personel: { ad: 'Personel', tablo: 'olaylar_personel', ek: '-personel' },
    uretim: { ad: 'Üretim', tablo: 'olaylar_uretim', ek: '-uretim' },
    uretimstok: { ad: 'Üretim Stoku', tablo: 'olaylar_uretim_stok', ek: '-uretim-stok' },
  };
  const M = Object.assign({ id: 'numune' }, MODULLER[(window.NT_MODUL || {}).id || 'numune'] || {}, window.NT_MODUL || {});
  const onbellekAdi = (m) => 'bulut-olaylar' + m.ek;
  function hesapKapsami() {
    const h = NT.oturum.kim();
    return h ? JSON.stringify([h.kullanici || h.ad, h.rol, h.mimar, h.onay, h.yetki || {}]) : '';
  }
  const ilkKapsam = hesapKapsami();
  window.addEventListener('storage', (e) => {
    if ((e.key === 'nt.oturum' || e.key === null) && hesapKapsami() !== ilkKapsam) location.reload();
  });
  function kuyrukOku(anahtar) {
    const metin = ls.al(anahtar);
    if (!metin) return [];
    try {
      const liste = JSON.parse(metin);
      if (Array.isArray(liste)) return liste;
    } catch { /* Bozuk kopyayı aşağıda koru. */ }
    localStorage.setItem(anahtar + '.bozuk.' + Date.now(), metin);
    ls.sil(anahtar);
    return [];
  }
  const personelYemekOnbellek = 'bulut-olaylar-yemek-personel';

  /* Bir modülün bulut deposunu kurar (karşılama ekranı özet için salt okunur olarak da kullanır). */
  function depoOlustur(id, kod, kullanici) {
    const m = { id, ...MODULLER[id] };
    // Yemek personel düzeyinde (personel rolü ya da kişiye özel yetki): sunucu yalnız menüyü verir, öğün işlevlerle yazılır.
    const sinirliYemek = id === 'yemek' && NT.c.personelDuzeyi('yemek');
    const kapsam = hesapKapsami();
    const onbellek = onbellekAdi(m) + ':' + kapsam;
    const eski = anahtar('bekleyen' + m.ek);
    const bAnahtar = eski + ':' + kapsam;
    // Eski kuyruk cihaz ortaklıydı. Yalnız aynı yazarın olaylarını kendi kuyruğuna taşı.
    const eskiKuyruk = kuyrukOku(eski);
    if (Array.isArray(eskiKuyruk) && kullanici && !sinirliYemek) {
      const benim = eskiKuyruk.filter(e => e?.u === kullanici);
      if (benim.length) {
        const kayitli = kuyrukOku(bAnahtar);
        localStorage.setItem(bAnahtar, JSON.stringify([...new Map([...kayitli, ...benim].map(e => [e.id, e])).values()]));
        localStorage.setItem(eski, JSON.stringify(eskiKuyruk.filter(e => e?.u !== kullanici)));
      }
    }
    let bekleyen = [];
    try { bekleyen = kuyrukOku(bAnahtar); } catch { /* yoksay */ }
    return new NT.BulutDepo({
      kod,
      cihaz,
      kullanici: kullanici || 'İsimsiz',
      tablo: m.tablo,
      okumaTablosu: id === 'numune' && NT.c.sunucudaPersonel() ? 'numune_personel_olaylari' : m.tablo,
      bekleyen: sinirliYemek ? [] : bekleyen,
      bekleyenKaydet: sinirliYemek ? undefined : (l) => (l.length ? ls.yaz(bAnahtar, JSON.stringify(l)) : ls.sil(bAnahtar)),
      kilit: navigator.locks ? (fn) => navigator.locks.request('nt-yaz-' + cihaz + m.ek, fn) : undefined,
      onbellek: { al: () => idbAl(onbellek), yaz: (v) => idbYaz(onbellek, v) },
    });
  }

  const b = {
    cihaz,
    modul: M,
    MODULLER,
    depoOlustur,
    durum: 'basliyor', // basliyor | kurulum | hazir | hata
    mod: null, // bulut | demo
    hataMesaji: null,
    depo: null,
    kullanici: url.get('kullanici') || ls.al(anahtar('kullanici')) || ls.al('nt.kullanici') || '',
    kod: ls.al('nt.kod') || '',
    dinleyiciler: new Set(),

    abone(fn) { this.dinleyiciler.add(fn); return () => this.dinleyiciler.delete(fn); },
    bildir() { for (const fn of this.dinleyiciler) fn(); },

    kullaniciAyarla(ad) {
      this.kullanici = ad.trim();
      ls.yaz(anahtar('kullanici'), this.kullanici);
      ls.yaz('nt.kullanici', this.kullanici);
      if (this.depo) { this.depo.kullanici = this.kullanici; this.depo.varlikYaz(); }
      this.bildir();
    },

    /* Kişisel hesap (context/kararlar.md 2026-11-16): giriş ad soyad + şifreyle yapılır; ad hesaptan gelir, değiştirilemez.
       Ortak erişim kodu yalnız eski sürümler ve hesap kurulumu için sunucuda geçerli kalır. */
    hesap: null,
    hesapUygula() {
      const k = NT.oturum.kim();
      this.hesap = k;
      if (!k) return false;
      if (k.ad && k.ad !== this.kullanici) this.kullaniciAyarla(k.ad);
      // Güncelleyici (yukleyici.js, klasörde sabit) yalnız nt.kod doluysa güncelleme arar; hesapla girenlerde boş kalmasın.
      if (this.kod !== 'HESAP') { this.kod = 'HESAP'; ls.yaz('nt.kod', this.kod); }
      return true;
    },

    async baslat() {
      try {
        if (NT.demo && NT.demo.aktif) return await NT.demo.kur(this);
        if (!this.hesapUygula()) return this.durumYap('kurulum');
        if (!this.hesap.sifreBelirlendi) return this.durumYap('sifre');
        // Önceki sürümün hesaplar arasında paylaşılan çevrimdışı kopyalarını bırakma.
        await Promise.all([...Object.values(MODULLER).map(onbellekAdi), personelYemekOnbellek].map(idbSil));
        if (M.depoYok || (M.id === 'tedarik' && !NT.c.tedarikYetkili()) || (M.id === 'su' && NT.c.gercekHesap()?.yetki.su === 'yok')
          || (M.id === 'yoklama' && !NT.c.personelAraciAcik('yoklama'))) return this.durumYap('hazir');
        await this.bulutAc();
      } catch (e) {
        return this.hataYap(e);
      }
    },

    async girisYap(ad, sifre) {
      try { await NT.oturum.girisYap(ad, sifre); } catch (e) {
        throw Object.assign(new Error(e.message), { detay: e.detay });
      }
      this.hesapUygula();
      if (!this.hesap.sifreBelirlendi) return this.durumYap('sifre');
      location.reload();
    },

    async sifreBelirle(yeni) {
      await NT.oturum.sifreBelirle(yeni);
      this.hesapUygula();
      location.reload();
    },

    async bulutAc() {
      await this.ac(depoOlustur(M.id, this.kod, this.kullanici), 'bulut');
    },

    /* Bu bilgisayarın erişimini kaldırır (bütün modüller için). Bulut verilerine dokunmaz. */
    async ayril() {
      this.durdur();
      for (const m of Object.values(MODULLER)) await idbSil(onbellekAdi(m) + ':' + hesapKapsami()).catch(() => {});
      await idbSil(personelYemekOnbellek).catch(() => {});
      await NT.oturum.cikis();
      ls.sil('nt.kod');
      this.kod = '';
      this.hesap = null;
      this.depo = null;
      this.mod = null;
      this.durumYap('kurulum');
    },

    async ac(depo, mod, { hazirYap = true } = {}) {
      await depo.hazirla();
      await depo.tara();
      // Varsayılan tanımlar (ör. numunenin ürün listesi) yalnızca sunucu gerçekten boşsa yazılır; internetsizken boş görünmesi yanıltmasın.
      if (!depo.hata && M.ilkKurulum && !(M.id === 'numune' && NT.c.personelRolu())) await M.ilkKurulum(depo);
      this.depo = depo;
      this.mod = mod;
      this.baslatZamanlayicilar();
      if (hazirYap) this.durumYap('hazir');
    },

    baslatZamanlayicilar() {
      this.durdur();
      const dongu = async () => {
        if (!this.depo) return;
        await this.depo.tara();
        this.taraZaman = setTimeout(dongu, document.hidden ? 30000 : 5000);
      };
      this.taraZaman = setTimeout(dongu, 5000);
      const varlik = async () => {
        if (!this.depo) return;
        if (this.depo.kullanici && this.kullanici) this.depo.kullanici = this.kullanici;
        await this.depo.varlikYaz();
        await this.depo.varlikOku();
        this.bildir();
      };
      varlik();
      this.varlikZaman = setInterval(varlik, 30000);
      this.gorunurluk = () => { if (!document.hidden && this.depo) this.depo.tara(); };
      document.addEventListener('visibilitychange', this.gorunurluk);
      window.addEventListener('focus', this.gorunurluk);
      window.addEventListener('online', this.gorunurluk);
    },
    durdur() {
      clearTimeout(this.taraZaman);
      clearInterval(this.varlikZaman);
      if (this.gorunurluk) {
        document.removeEventListener('visibilitychange', this.gorunurluk);
        window.removeEventListener('focus', this.gorunurluk);
        window.removeEventListener('online', this.gorunurluk);
      }
    },

    durumYap(d) { this.durum = d; this.bildir(); },
    hataYap(e) {
      console.error(e);
      this.hataMesaji = e.message || String(e);
      this.hataKod = e.name === 'KodHatasi';
      this.durumYap('hata');
    },
  };

  NT.baglanti = b;
})();
