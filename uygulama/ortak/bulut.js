/*
 * Bulut (Supabase) veri deposu. depo.js'deki Depo'nun aynısı; yalnızca okuma/yazma klasör yerine
 * internet üzerinden yapılır. Böylece farklı bilgisayarlar (ortak ağ olmadan) aynı kayıtları görür.
 *
 * Kurallar aynı: olaylar yalnızca EKLENİR (sunucu silme/değiştirmeye izin vermez), herkes tüm olayları
 * okuyup zamana göre birleştirir. Aynı olay iki kez gönderilirse sunucu ikincisini yok sayar.
 *
 * Erişim: her istekte x-nt-kod başlığında kullanıcının girdiği erişim kodu gider. Kod uygulama
 * dosyalarında yazmaz; sunucu yalnızca kodun özetini (sha256) bilir.
 *
 * İnternet yokken: son görülen kayıtlar bu bilgisayarda (IndexedDB) saklıdır, uygulama onlarla açılır;
 * yeni kayıtlar bekletilir ve bağlantı gelince gönderilir.
 */
(function () {
  'use strict';
  const NT = window.NT;

  const SUNUCU = 'https://ocwfhzngqzcsxojmiaqo.supabase.co';
  const ANAHTAR = 'sb_publishable_X8DEW9HdL9RIa5zM7bxZfw_m20QlMp-'; // herkese açık anahtar; asıl koruma erişim kodudur
  const SAYFA = 1000;
  const ORTUSME = 200; // aynı anda yazılan olaylar sıra dışı görünebilir; son 200 olayı her taramada yeniden iste
  const EK_SINIRI = 8 * 1024 * 1024;
  const ALANLAR = ['id', 't', 'd', 'u', 'op', 'c', 'k', 'v'];

  function hataYap(mesaj, ad, detay) {
    return Object.assign(new Error(mesaj), { name: ad, detay });
  }

  /* ---------------- Kişisel hesap oturumu (Supabase Auth; context/kararlar.md 2026-11-16) ----------------
     Kişi adını soyadını ve şifresini yazar; "Kamil Gülhan" → kullanıcı adı "kamil.gulhan" (küçük harf, Türkçe harfsiz).
     Hesaplar e-postasızdır: arka planda iç adres kullanılır, hiçbir yere posta gitmez. Hesabı yalnız sunucu işlevi açar.
     Oturum bu tarayıcıda saklanır (nt.oturum) ve bütün sayfalarca paylaşılır; erişim belirteci süresi dolmadan yenilenir. */
  const IC_ALAN = 'hesap.skyhem.invalid';
  const OTURUM = 'nt.oturum';
  const HARF = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  function kullaniciAdi(adSoyad) {
    return String(adSoyad || '').toLocaleLowerCase('tr-TR').replace(/[çğıiöşüâîû]/g, (h) => HARF[h])
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.\s-]/g, '').trim().split(/[\s.]+/).filter(Boolean).join('.');
  }
  const oturumOku = () => { try { return JSON.parse(localStorage.getItem(OTURUM) || 'null'); } catch { return null; } };
  const oturumYaz = (o) => { try { o ? localStorage.setItem(OTURUM, JSON.stringify(o)) : localStorage.removeItem(OTURUM); } catch { /* yoksay */ } };
  function oturumYap(j) {
    return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), user: j.user };
  }
  async function authIstek(yol, { method = 'POST', govde, belirtec } = {}) {
    let r;
    try {
      r = await fetch(`${SUNUCU}/auth/v1/${yol}`, {
        method,
        headers: { apikey: ANAHTAR, 'Content-Type': 'application/json', ...(belirtec ? { Authorization: 'Bearer ' + belirtec } : {}) },
        body: govde !== undefined ? JSON.stringify(govde) : undefined,
        cache: 'no-store',
      });
    } catch (e) {
      throw hataYap('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.', 'BaglantiYok', e.message);
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw hataYap(j.msg || j.error_description || j.message || `Sunucu hatası (${r.status}).`, r.status === 400 || r.status === 401 || r.status === 403 ? 'OturumHatasi' : 'SunucuHatasi', j.error_code || j.error);
    return j;
  }
  let yenileniyor = null;
  async function yenile(eski) {
    const kilitli = async () => {
      const simdiki = oturumOku(); // başka sekme yenilemiş olabilir
      if (!simdiki || simdiki.user?.id !== eski.user?.id) throw hataYap('Oturum değişti.', 'OturumHatasi');
      if (simdiki.refresh_token !== eski.refresh_token && simdiki.expires_at - Date.now() / 1000 > 60) return simdiki;
      try {
        const o = oturumYap(await authIstek('token?grant_type=refresh_token', { govde: { refresh_token: (simdiki || eski).refresh_token } }));
        if (oturumOku()?.refresh_token !== simdiki.refresh_token) throw hataYap('Oturum değişti.', 'OturumHatasi');
        oturumYaz(o);
        return o;
      } catch (e) {
        if (e.name === 'OturumHatasi' && oturumOku()?.refresh_token === simdiki.refresh_token) {
          oturumYaz(null);
          location.reload();
        } // oturum geçersiz: yeniden giriş istenir
        throw e;
      }
    };
    return navigator.locks ? navigator.locks.request('nt-oturum-yenile', kilitli) : kilitli();
  }
  const oturum = {
    kullaniciAdi,
    var: () => !!oturumOku(),
    /* Hesap bilgisi: { ad, rol: personel|yonetici, mimar, onay, kullanici, yetki, sifreBelirlendi }. Ekranlar için etkin hesaptır:
       cihaz görünümü personel ise personel gibi (ortak/cekirdek.js › etkinHesap; sunucudaki yetki değişmez). */
    kim() {
      const o = oturumOku();
      if (!o || !o.user) return null;
      const a = o.user.app_metadata || {};
      const h = NT.c.etkinHesap({ ad: a.ad || '', rol: a.rol || '', mimar: !!a.mimar, onay: !!a.onay, kullanici: a.kullanici || '',
        yetki: a.yetki && typeof a.yetki === 'object' ? a.yetki : {} });
      return { ...h, sifreBelirlendi: !!(o.user.user_metadata || {}).sifre_belirlendi };
    },
    async girisYap(adSoyad, sifre) {
      const ka = kullaniciAdi(adSoyad);
      // Tek kelimelik ad da olabilir (Alex, sekreter kararı 2026-11-17); yanlış ad "Ad soyad veya şifre yanlış" döner.
      if (!ka) throw hataYap('Adınızı ve soyadınızı yazın.', 'OturumHatasi');
      try {
        const o = oturumYap(await authIstek('token?grant_type=password', { govde: { email: `${ka}@${IC_ALAN}`, password: sifre } }));
        oturumYaz(o);
        return oturum.kim();
      } catch (e) {
        if (e.name === 'OturumHatasi') throw hataYap('Ad soyad veya şifre yanlış.', 'OturumHatasi');
        throw e;
      }
    },
    /* Geçerli erişim belirteci; süresi bitmek üzereyse yenilenir. Oturum yoksa null. */
    async belirtec() {
      const o = oturumOku();
      if (!o) return null;
      if (o.expires_at - Date.now() / 1000 > 60) return o.access_token;
      if (!yenileniyor) yenileniyor = yenile(o).finally(() => { yenileniyor = null; });
      try { return (await yenileniyor).access_token; } catch (e) {
        if (e.name === 'BaglantiYok') return o.access_token; // internet yok: eski belirteçle dene, kayıtlar bekletilir
        return null;
      }
    },
    /* İlk girişte (ve istenince) kişinin kendi şifresini belirlemesi. */
    async sifreBelirle(yeni) {
      if (String(yeni).length < 8) throw hataYap('Şifre en az 8 karakter olmalı.', 'OturumHatasi');
      const ilk = oturumOku();
      const t = await oturum.belirtec();
      if (!t) throw hataYap('Oturum kapanmış; yeniden giriş yapın.', 'OturumHatasi');
      let user;
      try {
        user = await authIstek('user', { method: 'PUT', belirtec: t, govde: { password: yeni, data: { sifre_belirlendi: true } } });
      } catch (e) {
        if (e.detay === 'same_password') throw hataYap('Yeni şifre geçici şifreden farklı olmalı.', 'OturumHatasi');
        if (e.detay === 'weak_password') throw hataYap('Bu şifre çok zayıf; daha uzun ve tahmin edilmesi zor bir şifre seçin.', 'OturumHatasi');
        throw e;
      }
      const o = oturumOku();
      if (!ilk || !o || o.user.id !== ilk.user.id || user.id !== ilk.user.id) throw hataYap('Oturum değişti. Yeniden giriş yapın.', 'OturumHatasi');
      oturumYaz({ ...o, user });
      return oturum.kim();
    },
    async cikis() {
      const o = oturumOku();
      oturumYaz(null);
      if (o) authIstek('logout?scope=local', { belirtec: o.access_token }).catch(() => {});
    },
    /* Sunucu işlevi: hesapları kurma (erişim koduyla), listeleme ve geçici şifre verme (yetkili oturumla). */
    async islev(govde, { kod } = {}) {
      const t = await oturum.belirtec();
      let r;
      try {
        r = await fetch(`${SUNUCU}/functions/v1/hesaplar`, {
          method: 'POST',
          headers: { apikey: ANAHTAR, 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}), ...(kod ? { 'x-nt-kod': kod } : {}) },
          body: JSON.stringify(govde),
          cache: 'no-store',
        });
      } catch (e) {
        throw hataYap('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.', 'BaglantiYok', e.message);
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw hataYap(j.hata || `Sunucu hatası (${r.status}).`, 'SunucuHatasi');
      return j;
    },
  };
  NT.oturum = oturum;

  /* Sunucu reddini kullanıcıya "neden + ne yapmalı" diye çevirir (Kamil kuralı 18.12: her işlemde yönlendirici mesaj).
     SQL kalıbı: raise exception 'neden' using hint = 'ne yapmalı';  → e.message = neden, e.ipucu = ne yapmalı.
     Gövde kesilmez: eskiden ilk 200 karakter tutulduğu için uzun mesajlarda JSON bozuluyor, ekranda "Sunucu hatası (400)" kalıyordu.
     Ad (name) değerleri eskisiyle aynı kalır: KodHatasi (oturum/yetki), SunucuHatasi (diğerleri); kullanıcıya dönük ret ayrıca red: true taşır. */
  const dilde = (tr, en, ru) => NT.dil?.t ? NT.dil.t(tr, en, ru) : tr;
  function sunucuHatasi(durum, metin) {
    let j = null;
    try { j = JSON.parse(metin); } catch { /* düz metin gövde */ }
    const kod = String(j?.code || '');
    const detay = String(metin || '').slice(0, 4000);
    const ipucu = typeof j?.hint === 'string' && j.hint.trim() ? j.hint.trim() : undefined;
    if (durum === 401 || /^PGRST30/.test(kod)) {
      return Object.assign(hataYap(oturum.var() ? 'Oturumunuz kabul edilmedi; yeniden giriş yapın.' : 'Erişim kodu kabul edilmedi.', 'KodHatasi', detay), {
        ipucu: oturum.var() ? dilde('Oturumun süresi dolmuş olabilir. Çıkış yapıp adınız ve şifrenizle yeniden girin.', 'Your session may have expired. Sign out and sign in again with your name and password.', 'Возможно, сеанс истёк. Выйдите и войдите снова с именем и паролем.') : undefined,
      });
    }
    if (durum === 403 || kod === '42501' || /row-level security/.test(metin)) {
      if (!oturum.var()) return hataYap('Erişim kodu kabul edilmedi.', 'KodHatasi', detay);
      // Oturum geçerli: sorun girişte değil yetkide. Kullanıcıyı yeniden girişe yollamak işe yaramaz.
      return Object.assign(hataYap(dilde('Sunucu bu işlemi yetki kuralları nedeniyle kabul etmedi.', 'The server refused this action under its permission rules.', 'Сервер отклонил действие по правилам доступа.'), 'KodHatasi', detay), {
        yetki: true, red: true,
        ipucu: ipucu || dilde('Formdaki bilgiler duruyor. Sayfayı yenileyip tekrar deneyin; yine olmazsa hesabınızın bu işlem için yetkisi yoktur, yetki için Kamil’e başvurun.', 'Your entries are kept. Refresh the page and try again; if it still fails, your account is not permitted to do this. Ask Kamil for access.', 'Введённые данные сохранены. Обновите страницу и повторите; если не помогает, у вашей учётной записи нет прав на это действие. Обратитесь к Kamil за доступом.'),
      });
    }
    // raise exception (P0001), uygulamanın kendi hata kodları (PZ…) ve geçersiz değer (22023): mesaj kullanıcı içindir.
    if (j?.message && (kod === 'P0001' || /^P[Z0-9]/.test(kod) || kod === '22023')) {
      return Object.assign(hataYap(String(j.message), 'SunucuHatasi', detay), { red: true, ipucu });
    }
    return Object.assign(hataYap(dilde('Sunucu işlemi tamamlayamadı.', 'The server could not complete the action.', 'Сервер не смог выполнить действие.'), 'SunucuHatasi', detay), {
      durum,
      ipucu: dilde('Bilgiler kaydedilmedi. Sayfayı yenileyip tekrar deneyin; sürerse ekranın görüntüsünü Kamil’e iletin.', 'Nothing was saved. Refresh the page and try again; if it continues, send a screenshot to Kamil.', 'Ничего не сохранено. Обновите страницу и повторите; если ошибка повторяется, отправьте снимок экрана Kamil.'),
    });
  }

  async function istek(kod, yol, { method = 'GET', govde, prefer, sure = 20000 } = {}) {
    const belirtec = await oturum.belirtec();
    if (!belirtec) throw hataYap('Oturum kapanmış. Yeniden giriş yapın.', 'KodHatasi');
    const iptal = new AbortController();
    const z = setTimeout(() => iptal.abort(), sure);
    let r;
    try {
      r = await fetch(`${SUNUCU}/rest/v1/${yol}`, {
        method,
        headers: {
          apikey: ANAHTAR,
          ...(belirtec ? { Authorization: 'Bearer ' + belirtec } : {}),
          // Kişisel veri istekleri yalnız hesabın erişim belirteciyle yapılır.
          ...(govde !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(prefer ? { Prefer: prefer } : {}),
        },
        body: govde !== undefined ? JSON.stringify(govde) : undefined,
        signal: iptal.signal,
        cache: 'no-store',
      });
    } catch (e) {
      throw hataYap('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.', 'BaglantiYok', e.name === 'AbortError' ? 'zaman aşımı' : e.message);
    } finally {
      clearTimeout(z);
    }
    if (!r.ok) throw sunucuHatasi(r.status, await r.text().catch(() => ''));
    if (r.status === 201 || r.status === 204) return null;
    return r.json();
  }

  /* Girilen kod doğru mu? (yanlış kodla sunucu hata vermez, sadece boş liste döner; bu yüzden ayrıca sorulur) */
  async function kodDogrula(kod) {
    return (await istek(kod, 'rpc/erisim_var', { method: 'POST', govde: {} })) === true;
  }

  function base64(dosya) {
    return new Promise((ok, red) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1] || '');
      r.onerror = () => red(r.error);
      r.readAsDataURL(dosya);
    });
  }

  /* Bağlantı ya da bekleyen gönderim yüzünden yapılamayan işlem: neden + ne yapmalı (2.9). */
  function baglantiGerek(depo, neden) {
    return Object.assign(new Error(neden), {
      ipucu: !depo.cevrimici
        ? dilde('İnternet bağlantısını kontrol edip tekrar deneyin; formdaki bilgiler duruyor.', 'Check the internet connection and try again; your entries are still in the form.', 'Проверьте подключение к интернету и повторите; введённые данные сохранились в форме.')
        : dilde('Önce bekleyen değişiklikler gönderilmeli; birkaç saniye sonra tekrar deneyin. Sürerse ekranın görüntüsünü Kamil’e iletin.', 'Pending changes must be sent first; try again in a few seconds. If it persists, send a screenshot to Kamil.', 'Сначала нужно отправить ожидающие изменения; повторите через несколько секунд. Если не помогает, отправьте снимок экрана Камилю.'),
    });
  }

  class BulutDepo extends NT.Depo {
    /* onbellek: { al(): Promise<{sonSira, olaylar}|null>, yaz(veri): Promise } */
    constructor({ kod, onbellek, tablo = 'olaylar', okumaTablosu = tablo, ...o }) {
      super({ ...o, dizin: null });
      this.kod = kod;
      this.tablo = tablo; // her modülün kendi olay tablosu (numune: olaylar, satış: olaylar_satis …)
      this.okumaTablosu = okumaTablosu;
      this.onbellek = onbellek;
      this.sonSira = 0;
      this.ekOnbellek = new Map();
      this.cevrimici = false;
    }

    async hazirla() {
      const kayitli = await this.onbellek.al().catch(() => null);
      if (kayitli && Array.isArray(kayitli.olaylar)) {
        for (const e of kayitli.olaylar) this.ekle(e);
        this.sonSira = kayitli.sonSira || 0;
        this.yenidenHesapla();
      }
      try {
        if (!(await kodDogrula(this.kod))) throw hataYap('Erişim kodu yanlış.', 'KodHatasi');
        this.cevrimici = true;
      } catch (e) {
        // İnternet yoksa ve daha önce kayıt indirilmişse yine de açıl; kod yanlışsa açılma.
        if (e.name !== 'BaglantiYok' || !this.olaylar.size) throw e;
        this.hata = e.message + ' Son indirilen kayıtlar gösteriliyor; yeni kayıtlar bekletilip bağlantı gelince gönderilecek.';
      }
      this.logDizin = true; // Depo.gonder() bu alanı arar
      return { yeni: false };
    }

    /* Kuralla reddedilen (P0001/PZ, yetki değil) — bağlantı beklemek çözmez. */
    static kuralReddi(e) { return !!(e && e.red && !e.yetki); }

    async partiGonder(parti) {
      const satirlar = parti.map((e) => Object.fromEntries(ALANLAR.map((a) => [a, e[a] ?? null])));
      if (this.okumaTablosu === 'numune_personel_olaylari') {
        await this.rpc('numune_personel_gonder', { hareketler: satirlar });
      } else await this.kilit(() => istek(this.kod, `${this.tablo}?on_conflict=id`, {
        method: 'POST', govde: satirlar, prefer: 'resolution=ignore-duplicates,return=minimal', sure: 60000,
      }));
    }

    /* Toplu gönderim kuralla reddedildi: olayları tek tek gönderip reddedileni bul; onu kuyruktan ve ekrandan
       çıkar, kullanıcıya nedenini ve ne yapacağını söyle. Kalanlar gönderilmeye devam eder (Kamil kararı 18.12). */
    async reddedilenleriAyikla(parti) {
      const reddedilen = [];
      try {
        for (const e of parti) {
          try { await this.partiGonder([e]); } catch (h) {
            if (!BulutDepo.kuralReddi(h)) throw h;
            reddedilen.push(h);
            this.olaylar.delete(e.id);
          }
          this.bekleyen = this.bekleyen.filter((x) => x.id !== e.id);
          this.bekleyenKaydet(this.bekleyen);
        }
      } finally {
        if (reddedilen.length) {
          this.yenidenHesapla();
          const h = reddedilen[0];
          const metin = [reddedilen.length > 1
            ? NT.dil?.m ? NT.dil.m('Sunucu {0} değişikliği kabul etmedi; ekrandan geri alındı.', reddedilen.length) : `Sunucu ${reddedilen.length} değişikliği kabul etmedi; ekrandan geri alındı.`
            : dilde('Sunucu bir değişikliği kabul etmedi; ekrandan geri alındı.', 'The server rejected a change; it was undone on screen.', 'Сервер отклонил изменение; оно отменено на экране.'), h.message].filter(Boolean).join(' ');
          const ipucu = h.ipucu || dilde('Ekrandaki güncel bilgilere göre işlemi yeniden yapın.', 'Redo the action based on the current figures on screen.', 'Повторите действие по актуальным данным на экране.');
          this.sonRed = { metin, ipucu, zaman: Date.now() };
          console.warn('Reddedilen olaylar', reddedilen.map((x) => x.detay));
          NT.ui?.bildir?.(metin, { tur: 'hata', ipucu });
        }
      }
    }

    async gonder() {
      if (this.gonderiliyor || !this.bekleyen.length) return;
      this.gonderiliyor = true;
      try {
        while (this.bekleyen.length) {
          const parti = this.bekleyen.slice(0, 500);
          try { await this.partiGonder(parti); } catch (e) {
            if (!BulutDepo.kuralReddi(e)) throw e;
            await this.reddedilenleriAyikla(parti);
            continue;
          }
          this.bekleyen = this.bekleyen.slice(parti.length);
          this.bekleyenKaydet(this.bekleyen);
        }
        this.hata = null;
      } catch (e) {
        this.hata = (e.name === 'KodHatasi' ? [e.message, e.ipucu].filter(Boolean).join(' ') : 'Kayıt sunucuya gönderilemedi: ' + e.message) +
          ' Değişiklikler bu bilgisayarda bekletiliyor, bağlantı gelince gönderilecek.';
      } finally {
        this.gonderiliyor = false;
        this.bildir({});
      }
    }

    // İş emri ve stok işlemleri sunucu doğrulamadan yerel günlüğe eklenmez.
    // Numune dışındaki tablolarda (Personel talepleri vb.) güncel kayıtla hazırlanan olaylar doğrudan o tabloya yazılır;
    // sunucu (RLS) reddederse işlem hata verir, yerel günlüğe eklenmez.
    async numuneIslem(hazirla) {
      const kosulluIslev = this.tablo === 'olaylar' ? 'numune_kosullu_kaydet'
        : this.tablo === 'olaylar_tedarik' ? 'tedarik_kosullu_kaydet' : '';
      if (!kosulluIslev) {
        await this.tara();
        if (!this.cevrimici || this.bekleyen.length) throw baglantiGerek(this, dilde('İşlem için sunucu bağlantısı gerekir.', 'This action needs a server connection.', 'Для этого действия нужно подключение к серверу.'));
        if (this.sirali.length !== this.olaylar.size) this.yenidenHesapla();
        const olaylar = this.olayOlustur(hazirla(this));
        if (!olaylar.length) return olaylar;
        await this.kilit(() => istek(this.kod, `${this.tablo}?on_conflict=id`, {
          method: 'POST', govde: olaylar.map((e) => Object.fromEntries(ALANLAR.map((a) => [a, e[a] ?? null]))), prefer: 'resolution=ignore-duplicates,return=minimal',
        }));
        for (const e of olaylar) this.ekle(e);
        this.yenidenHesapla();
        this.bildir({ yerel: olaylar });
        return olaylar;
      }
      for (let deneme = 0; deneme < 3; deneme++) {
        await this.tara();
        if (!this.cevrimici || this.bekleyen.length) {
          throw baglantiGerek(this, dilde('İşlem için sunucu bağlantısı ve güncel stok gerekir.', 'This action needs a server connection and up-to-date stock.', 'Для этого действия нужны подключение к серверу и актуальный остаток.'));
        }
        // Paralel tarama yeni satırları almış ama henüz birleştirmemiş olabilir.
        if (this.sirali.length !== this.olaylar.size) this.yenidenHesapla();
        const sira = this.sonSira;
        const olaylar = this.olayOlustur(hazirla(this));
        if (!olaylar.length) return olaylar;
        const yazildi = await istek(this.kod, 'rpc/' + kosulluIslev, {
          method: 'POST', govde: { beklenen_sira: sira, hareketler: olaylar },
        });
        if (yazildi === true) {
          if (this.okumaTablosu === 'numune_personel_olaylari') {
            await this.tara();
            return olaylar;
          }
          for (const e of olaylar) this.ekle(e);
          this.yenidenHesapla();
          this.bildir({ yerel: olaylar });
          return olaylar;
        }
      }
      await this.tara();
      throw Object.assign(new Error(dilde('Bu sırada başka biri kayıt girdi; işlem üç denemede de güncel kayıtlarla eşleşmedi.', 'Someone else saved records meanwhile; the action did not match the current records in three tries.', 'Тем временем кто-то внёс записи; за три попытки действие не совпало с актуальными данными.')), {
        ipucu: dilde('Ekrandaki güncel bilgileri kontrol edip tekrar deneyin.', 'Check the updated figures on screen and try again.', 'Проверьте обновлённые данные на экране и повторите.'),
      });
    }

    async tara() {
      const yeni = [];
      const oncekiSira = this.sonSira;
      try {
        let bas = Math.max(0, this.sonSira - ORTUSME);
        for (;;) {
          const sayfa = await istek(this.kod, `${this.okumaTablosu}?select=sira,${ALANLAR.join(',')}&sira=gt.${bas}&order=sira.asc&limit=${SAYFA}`);
          for (const s of sayfa) {
            const { sira, ...e } = s;
            if (e.u === null) delete e.u;
            if (e.v === null) delete e.v;
            if (this.ekle(e)) yeni.push(e);
            if (sira > this.sonSira) this.sonSira = sira;
          }
          if (sayfa.length < SAYFA) break;
          bas = sayfa[sayfa.length - 1].sira;
        }
        this.sonEsitleme = Date.now();
        this.cevrimici = true;
        this.tabloEksik = false;
        if (this.hata && !this.bekleyen.length) this.hata = null;
      } catch (e) {
        this.cevrimici = false;
        this.tabloEksik = this.tablo === 'olaylar_uretim_stok' && e.name === 'SunucuHatasi' && /"code"\s*:\s*"PGRST205"/.test(e.detay);
        this.hata = this.tabloEksik ? 'Üretim Stoku’nun bulut kurulumu bekleniyor.'
          : e.name === 'KodHatasi' ? [e.message, e.ipucu].filter(Boolean).join(' ')
          : dilde('Sunucuya ulaşılamadı. Son indirilen kayıtlar gösteriliyor; bağlantı gelince kendiliğinden eşitlenir.', 'The server could not be reached. The last downloaded records are shown; they sync on their own once connected.', 'Сервер недоступен. Показаны последние загруженные записи; синхронизация произойдёт сама при подключении.');
      }
      if (this.bekleyen.length) await this.gonder();
      if (yeni.length) this.yenidenHesapla();
      // Bu bilgisayarın kendi yazdıkları da sunucuda görüldüğünde (sıra ilerler) kopyaya girsin.
      if (yeni.length || this.sonSira !== oncekiSira) {
        this.onbellek.yaz({ sonSira: this.sonSira, olaylar: this.sirali }).catch(() => {});
      }
      this.bildir(yeni.length ? { yeni } : {});
      return yeni;
    }

    async varlikYaz(ekstra = {}) {
      try {
        await istek(this.kod, 'kisiler?on_conflict=cihaz', {
          method: 'POST', govde: [{ cihaz: this.cihaz, ad: this.kullanici, t: Date.now(), ...ekstra }],
          prefer: 'resolution=merge-duplicates,return=minimal',
        });
      } catch { /* çevrimiçi göstergesi kritik değil */ }
    }
    async varlikOku() {
      try { this.kisiler = await istek(this.kod, 'kisiler?select=cihaz,ad,t'); } catch { /* yoksay */ }
      return this.kisiler;
    }

    /* Sunucu işlevi (ör. isimsiz bildirim); hesap ya da erişim koduyla. */
    rpc(ad, govde = {}) {
      return istek(this.kod, 'rpc/' + ad, { method: 'POST', govde });
    }

    /* gizli: sağlık raporu gibi görseller; sunucuda yalnız yönetim ve ekleyen görür. talep: personel talebinin görseli;
       talepler gibi yalnız yönetim kadrosu, onay yetkilisi ve ekleyen görür (asama2.sql › ekler). */
    async ekYaz(dosya, { gizli = false, talep = false, isFotografi = false, menu = false } = {}) {
      if (dosya.size > EK_SINIRI) throw new Error(`Dosya çok büyük (${Math.round(dosya.size / 1048576)} MB). En fazla 8 MB yüklenebilir.`);
      const uzanti = (dosya.name.match(/\.[a-z0-9]{1,5}$/i) || [''])[0].toLowerCase();
      // Modül ekleri, belge kaydına bağlanmadan önce de ilgili erişim kuralına tabidir.
      const onEk = this.tablo === 'olaylar_su' ? 'su-' : this.tablo === 'olaylar_tedarik' ? 'tedarik-' : '';
      const ad = `${onEk}${NT.c.uid(12)}${uzanti}`;
      const bilgi = { dosya: ad, ad: dosya.name, tur: dosya.type || '', boyut: dosya.size };
      await istek(this.kod, 'ekler', { method: 'POST', govde: { ...bilgi, veri: await base64(dosya), ...(isFotografi ? { is_fotografi: true } : {}), ...((menu || this.tablo === 'olaylar_uretim') ? { personel_ortak: true } : {}), ...(gizli ? { gizli: true } : {}), ...(talep ? { talep: true } : {}) }, prefer: 'return=minimal', sure: 120000 });
      this.ekOnbellek.set(ad, dosya);
      return bilgi;
    }
    async ekOku(ad) {
      if (this.ekOnbellek.has(ad)) return this.ekOnbellek.get(ad);
      const sorgu = '?dosya=eq.' + encodeURIComponent(ad) + '&select=ad,tur,veri';
      let [r] = await istek(this.kod, 'ekler' + sorgu, { sure: 120000 });
      if (!r && NT.c.sunucudaPersonel()) [r] = await istek(this.kod, 'numune_personel_fotograflari' + sorgu, { sure: 120000 });
      if (!r) throw hataYap('Ek dosya sunucuda bulunamadı.', 'NotFoundError');
      const ikili = atob(r.veri);
      const bayt = new Uint8Array(ikili.length);
      for (let i = 0; i < ikili.length; i++) bayt[i] = ikili.charCodeAt(i);
      const f = new File([bayt], r.ad || ad, { type: r.tur || '' });
      this.ekOnbellek.set(ad, f);
      return f;
    }
  }

  NT.BulutDepo = BulutDepo;
  const uygulamaOnerisiYaz = (panel, metin) => istek('', 'uygulama_onerileri', {
    method: 'POST', govde: { panel, metin }, prefer: 'return=minimal',
  });
  /* suzgec: PostgREST koşulu (örn. "gonderen=eq.Ad", "durum=in.(kabul,devam)"). Görebileceğini sunucu belirler (surum-2-1-talep-oneri.sql). */
  const oneriSorgusu = (alanlar, offset, limit, suzgec) => `uygulama_onerileri?select=${alanlar}&order=olusturuldu.desc,id.desc&offset=${offset}&limit=${limit}${suzgec ? '&' + suzgec : ''}`;
  async function uygulamaOnerileriniOku(offset, limit, suzgec = '') {
    try {
      return await istek('', oneriSorgusu('id,panel,metin,gonderen,olusturuldu,durum,karar_notu,karar_veren,karar_tarihi', offset, limit, suzgec));
    } catch (e) {
      // 2.1 sunucu kuralı (karar sütunları) yayın gününe kadar canlıda yok: eski sütunlarla oku, hepsi "Yeni" görünür.
      if (e.name !== 'SunucuHatasi' || !/42703|column/i.test(e.detay || '')) throw e;
      const kayitlar = await istek('', oneriSorgusu('id,panel,metin,gonderen,olusturuldu', offset, limit, suzgec.startsWith('durum=') ? '' : suzgec));
      return kayitlar.map((x) => ({ ...x, durum: 'yeni' }));
    }
  }
  /* Karar ve silme yalnız onay yetkilisinde (sunucu kuralı). */
  const uygulamaOnerisiKarar = (id, durum, karar_notu) => istek('', 'uygulama_onerileri?id=eq.' + encodeURIComponent(id), {
    method: 'PATCH', govde: { durum, karar_notu }, prefer: 'return=minimal',
  });
  const uygulamaOnerisiSil = (id) => istek('', 'uygulama_onerileri?id=eq.' + encodeURIComponent(id), { method: 'DELETE', prefer: 'return=minimal' });
  const surumOkunduMu = async (surum) =>
    (await istek('', 'uygulama_surum_okuma?select=surum&surum=eq.' + encodeURIComponent(surum), { sure: 7000 })).length > 0;
  const surumOkunduYaz = (surum) => istek('', 'uygulama_surum_okuma', {
    method: 'POST', govde: { surum }, prefer: 'resolution=ignore-duplicates,return=minimal', sure: 7000,
  });
  const surumNotlari = async (surum, kod) => (
    await istek(kod, 'uygulama_surum?select=notlar&surum=eq.' + encodeURIComponent(surum), { sure: 7000 })
  )[0]?.notlar || '';
  async function surumHedefliNotlari(surum) {
    try {
      const satirlar = await istek('', 'uygulama_surum_notu?select=metin&surum=eq.' + encodeURIComponent(surum) + '&order=sira', { sure: 7000 });
      return satirlar.map((x) => x.metin);
    } catch (e) {
      if (e.name === 'SunucuHatasi' && /"code"\s*:\s*"(PGRST205|42P01)"/.test(e.detay || '')) return [];
      throw e;
    }
  }
  /* İşlem defteri hiçbir cihaz önbelleğine yazılmaz; yetki her okumada sunucuda denetlenir. */
  const islemKayitlariniOku = (sorgu) => istek('', 'islem_kaydi?' + sorgu);
  const izinTalebiDuzenle = (anahtar,bilgiler) => istek('', 'rpc/izin_talebi_duzenle', { method:'POST', govde:{anahtar,bilgiler} });
  const uretimFormlariniOku = () => istek('', 'uretim_form_sablonlari?select=kod,ad,excel_adi,sayfa_sayisi,onizleme_veri&order=kod');
  /* 2.11 Personel › Formlar: 01 KALİTE-EYS'teki boş formlar (grup 'genel' | 'bakim'); hesabı olan herkes okur.
     Orijinal dosya Excel ya da Word olabilir (kaynak_tur), yazdırmalık PDF her formda vardır. */
  const personelFormlariniOku = () => istek('', 'personel_form_sablonlari?select=kod,ad,grup,sira,kaynak_adi,sayfa_sayisi,onizleme_veri&order=sira,kod');
  const tedarikTalepDurumu = (anahtarlar) => istek('', 'rpc/tedarik_talep_durumu', { method:'POST', govde:{anahtarlar} });
  async function formSablonuOku(tablo, kod, excel) {
    const alan = excel ? 'excel_veri' : 'pdf_veri';
    const [form] = await istek('', tablo + '?select=' + alan + '&kod=eq.' + encodeURIComponent(kod));
    if (!form) throw hataYap('Form bulunamadı.', 'NotFoundError');
    const dosya = Uint8Array.from(atob(form[alan]), (karakter) => karakter.charCodeAt(0));
    const tur = excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';
    return new Blob([dosya], { type: tur });
  }
  const uretimFormuOku = (kod, excel = false) => formSablonuOku('uretim_form_sablonlari', kod, excel);
  async function personelFormuOku(kod, kaynak = false) {
    const alan = kaynak ? 'kaynak_veri,kaynak_tur' : 'pdf_veri';
    const [form] = await istek('', 'personel_form_sablonlari?select=' + alan + '&kod=eq.' + encodeURIComponent(kod));
    if (!form) throw hataYap('Form bulunamadı.', 'NotFoundError');
    const veri = kaynak ? form.kaynak_veri : form.pdf_veri;
    const dosya = Uint8Array.from(atob(veri), (karakter) => karakter.charCodeAt(0));
    return new Blob([dosya], { type: kaynak ? form.kaynak_tur : 'application/pdf' });
  }

  /* ---------------- Telefon bildirimi (2.7, Yusuf Yılmaz'ın önerisi; context/kararlar.md 2026-12-07) ----------------
     Uygulama kapalıyken yeni iş emri telefona bildirim olarak gelir (Web Push). Yalnız telefon sürümünde çalışır: hizmet çalışanı
     (sw.js) telefon sitesinde kayıtlıdır. iPhone'da önce Safari › Paylaş › Ana Ekrana Ekle, sonra ana ekrandaki simgeden açılır
     (iOS 16.4 ve sonrası). Genel VAPID anahtarı sunucudan okunur; gizli anahtar yalnız Supabase sırlarındadır.
     durum(): 'acik' | 'kapali' | 'engelli' (izin reddedilmiş) | 'anaEkran' (iPhone, ana ekrana eklenmemiş) | 'desteklenmez' */
  const telefonBildirimi = (() => {
    const ESITLEME = 'nt.bildirim.esitlendi';
    const iosMu = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const kuruluMu = () => (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    const destek = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window.PushManager === 'function' && typeof window.Notification === 'function';
    const bayt = (s) => { const h = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(h, (x) => x.charCodeAt(0)); };
    const kayit = async () => (destek() ? (await navigator.serviceWorker.getRegistration()) || null : null);
    const sunucuyaYaz = (abone) => {
      const j = abone.toJSON();
      return istek('', 'rpc/bildirim_abone_ol', { method: 'POST', govde: { adres: j.endpoint, anahtar: j.keys.p256dh, gizli: j.keys.auth, aciklama: navigator.userAgent.slice(0, 300) }, sure: 10000 });
    };
    async function durum() {
      if (!destek()) return iosMu() && !kuruluMu() ? 'anaEkran' : 'desteklenmez';
      const k = await kayit();
      if (!k || !k.pushManager) return iosMu() && !kuruluMu() ? 'anaEkran' : 'desteklenmez';
      if (Notification.permission === 'denied') return 'engelli';
      const abone = await k.pushManager.getSubscription();
      return abone && Notification.permission === 'granted' ? 'acik' : 'kapali';
    }
    /* Düğmeye basınca çağrılır (izin penceresi yalnız kullanıcı dokunuşuyla açılır). */
    async function ac() {
      const k = await kayit();
      if (!k || !k.pushManager) throw hataYap('Bu cihazda bildirim desteklenmiyor.', 'Desteklenmez');
      const izin = await Notification.requestPermission();
      if (izin !== 'granted') throw hataYap('Bildirim izni verilmedi.', 'IzinYok');
      let abone = await k.pushManager.getSubscription();
      if (!abone) {
        const genel = await istek('', 'rpc/bildirim_genel_anahtari', { method: 'POST', govde: {}, sure: 10000 });
        if (!genel) throw hataYap('Bildirimler sunucuda henüz kurulmadı.', 'SunucuHatasi');
        abone = await k.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bayt(genel) });
      }
      await sunucuyaYaz(abone);
      try { localStorage.setItem(ESITLEME, String(Date.now())); } catch { /* yoksay */ }
    }
    async function kapat() {
      const k = await kayit();
      const abone = k && k.pushManager && (await k.pushManager.getSubscription());
      if (!abone) return;
      await istek('', 'rpc/bildirim_abonelikten_cik', { method: 'POST', govde: { adres: abone.endpoint }, sure: 10000 }).catch(() => {});
      await abone.unsubscribe();
    }
    /* Açık abonelik günde bir sunucuya yeniden yazılır: push adresi değişebilir, telefonda hesap değişmiş olabilir. */
    async function esitle() {
      try {
        if (!oturum.var() || !destek() || Notification.permission !== 'granted') return;
        if (Date.now() - Number(localStorage.getItem(ESITLEME) || 0) < 86400000) return;
        const k = await kayit();
        const abone = k && k.pushManager && (await k.pushManager.getSubscription());
        if (!abone) return;
        await sunucuyaYaz(abone);
        localStorage.setItem(ESITLEME, String(Date.now()));
      } catch { /* bir sonraki açılışta yeniden denenir */ }
    }
    /* Yerel deneme: sunucuya gitmeden bu telefonda bir bildirim gösterir. */
    async function dene(baslik, govde) {
      const k = await kayit();
      if (!k) throw hataYap('Bu cihazda bildirim desteklenmiyor.', 'Desteklenmez');
      await k.showNotification(baslik, { body: govde, icon: 'simge-192.png', badge: 'simge-192.png', tag: 'skyhem-deneme', data: { adres: 'SKYHEM%20Takip.html' } });
    }
    return { durum, ac, kapat, esitle, dene, iosMu };
  })();
  if (typeof window !== 'undefined') setTimeout(() => telefonBildirimi.esitle(), 5000);

  NT.telefonBildirimi = telefonBildirimi;
  NT.bulut = { kodDogrula, sunucuHatasi, SUNUCU, uygulamaOnerisiYaz, uygulamaOnerileriniOku, uygulamaOnerisiKarar, uygulamaOnerisiSil, surumOkunduMu, surumOkunduYaz, surumNotlari, surumHedefliNotlari, islemKayitlariniOku, izinTalebiDuzenle, uretimFormlariniOku, uretimFormuOku, personelFormlariniOku, personelFormuOku, tedarikTalepDurumu };
})();
