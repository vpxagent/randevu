/* Randevu linki: salon.json dosyasını okur, sayfayı kurar, WhatsApp mesajını hazırlar.
   Sunucu, çerez, yerel kayıt ve dış istek yoktur. */
(function () {
  'use strict';

  var GUNLER = ['pazar', 'pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi'];
  var GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var GUN_KISA = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  var AY_ADI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var ADIMLAR = [
    { ad: 'Hizmet', baslik: 'Ne yaptırmak istersiniz?', ileri: 'Kişi seç' },
    { ad: 'Kişi', baslik: 'Kime gelmek istersiniz?', ileri: 'Gün ve saat seç' },
    { ad: 'Gün ve saat', baslik: 'Hangi gün, saat kaçta?', ileri: 'Bilgilerimi yaz' },
    { ad: 'Bilgiler', baslik: 'Salon size nasıl ulaşsın?', ileri: 'Özeti gör' },
    { ad: 'Özet', baslik: 'Her şey doğru mu?', ileri: 'Randevuyu gönder' }
  ];

  var S;            // salon.json
  var sayfa = document.getElementById('sayfa');
  var kutu = {};    // sık kullanılan öğeler
  var secim = { adim: 0, hizmetler: [], personel: 'farketmez', tarih: null, saat: null, ad: '', telefon: '', onay: false };

  /* ---------- Yardımcılar ---------- */
  function el(etiket, ozellik, cocuklar) {
    var n = document.createElement(etiket);
    Object.keys(ozellik || {}).forEach(function (k) {
      var v = ozellik[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    [].concat(cocuklar || []).forEach(function (c) { if (c) n.append(c); });
    return n;
  }
  function dk(ss) { var p = ss.split(':'); return +p[0] * 60 + +p[1]; }
  function saatYaz(m) { return String(Math.floor(m / 60)).padStart(2, '0') + '.' + String(m % 60).padStart(2, '0'); }
  function tl(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' TL'; }
  function sureYaz(d) {
    var s = Math.floor(d / 60), k = d % 60;
    return (s ? s + ' sa' : '') + (s && k ? ' ' : '') + (k ? k + ' dk' : '');
  }
  function guvenliLink(u) { return typeof u === 'string' && /^https:\/\//i.test(u) ? u : null; }
  // Görseller yalnızca salonun kendi klasöründen gelir
  function yerelGorsel(u) { return typeof u === 'string' && u && !/^[a-z]+:|^\/\//i.test(u) ? u : null; }

  /* Tarihler 'YYYY-AA-GG' metni olarak taşınır; saat dilimi kayması olmaz. */
  function simdi() { // Salonun saati: Türkiye
    var p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { tarih: p.year + '-' + p.month + '-' + p.day, dakika: +p.hour * 60 + +p.minute };
  }
  function gunEkle(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function haftaGunu(iso) { return new Date(iso + 'T00:00:00Z').getUTCDay(); }
  function tarihYaz(iso) { var p = iso.split('-'); return +p[2] + ' ' + AY_ADI[+p[1] - 1] + ' ' + p[0] + ' ' + GUN_ADI[haftaGunu(iso)]; }

  /* ---------- salon.json denetimi: hatayı sayfada açıkça söyler ---------- */
  function denetle(s) {
    var h = [], idler = [];
    function saatMi(x) { return typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x); }
    function sayiMi(x, enAz, enCok) { return typeof x === 'number' && x >= enAz && x <= enCok; }
    var r = s.randevu || {};
    [['saatAraligi', 5, 240], ['enAzKacDakikaOnce', 0, 10080], ['kacGunIleri', 1, 90]].forEach(function (a) {
      if (r[a[0]] !== undefined && !sayiMi(r[a[0]], a[1], a[2])) h.push('"' + a[0] + '" ' + a[1] + ' ile ' + a[2] + ' arasında, tırnaksız sayı olmalı.');
    });
    if (s.tema && !TEMALAR.hasOwnProperty(s.tema)) h.push('"tema" yalnızca "canli" ya da "sakin" olabilir.');
    ['zemin', 'metin', 'vurgu'].forEach(function (k) { var v = (s.renkler || {})[k]; if (v && !rgb(v)) h.push('"renkler" içinde "' + k + '" hatalı. Örnek: "#4A2C1F". Temanın rengi kalsın isterseniz boş bırakın.'); });
    if (s.foto !== undefined && typeof s.foto !== 'string') h.push('"foto" bir dosya yolu olmalı. Örnek: "salon.jpg". Boş bırakırsanız temanın fotoğrafı görünür.');
    if (!s.ad) h.push('"ad" boş: salonun adını yazın.');
    if (!/^90\d{10}$/.test(s.whatsapp || '')) h.push('"whatsapp" 90 ile başlayan 12 rakam olmalı. Örnek: 905321234567. Boşluk ve + koymayın.');
    if (!s.calismaSaatleri) h.push('"calismaSaatleri" yok.');
    else GUNLER.forEach(function (g) {
      var v = s.calismaSaatleri[g];
      if (v === undefined) h.push('"calismaSaatleri" içinde "' + g + '" eksik. Kapalıysa null yazın.');
      else if (v !== null && !(Array.isArray(v) && saatMi(v[0]) && saatMi(v[1]) && dk(v[0]) < dk(v[1]))) h.push('"' + g + '" saatleri hatalı. Örnek: ["10:00", "19:30"].');
    });
    if (!Array.isArray(s.hizmetler) || !s.hizmetler.length) h.push('"hizmetler" boş.');
    else s.hizmetler.forEach(function (x) {
      if (!x.id || !x.ad) h.push('Bir hizmetin "id" ya da "ad" alanı eksik.');
      if (idler.indexOf(x.id) > -1) h.push('Aynı hizmet "id" iki kez yazılmış: ' + x.id);
      idler.push(x.id);
      if (x.foto !== undefined && typeof x.foto !== 'string') h.push('"' + (x.ad || x.id) + '" için "foto" bir dosya yolu olmalı. Örnek: "gorsel/kesim.webp".');
      if (!sayiMi(x.sure, 5, 720) || !sayiMi(x.fiyat, 0, 1e6)) h.push('"' + (x.ad || x.id) + '" için "sure" ve "fiyat" tırnaksız sayı olmalı.');
    });
    if (!Array.isArray(s.personel) || !s.personel.length) h.push('"personel" boş.');
    else s.personel.forEach(function (p) {
      if (!p.id || !p.ad || !Array.isArray(p.hizmetler)) { h.push('Bir personelin "id", "ad" ya da "hizmetler" alanı eksik.'); return; }
      p.hizmetler.forEach(function (id) { if (idler.indexOf(id) < 0) h.push(p.ad + ' için yazılan "' + id + '" hizmeti listede yok.'); });
      (p.izinGunleri || []).forEach(function (g) { if (GUNLER.indexOf(g) < 0) h.push(p.ad + ' için izin günü hatalı: "' + g + '".'); });
    });
    (s.kapaliTarihler || []).forEach(function (t) { if (!/^\d{4}-\d\d-\d\d$/.test(t)) h.push('"kapaliTarihler" biçimi 2027-01-01 gibi olmalı: ' + t); });
    (s.doluSaatler || []).forEach(function (d) {
      if (!/^\d{4}-\d\d-\d\d$/.test(d.tarih || '') || !saatMi(d.saat)) h.push('"doluSaatler" içinde tarih ya da saat hatalı.');
      else if (d.sure !== undefined && !sayiMi(d.sure, 5, 1440)) h.push('"doluSaatler" içinde "sure" tırnaksız sayı olmalı: ' + d.tarih);
      else if (d.personel && d.personel !== 'hepsi' && !(s.personel || []).some(function (p) { return p.id === d.personel; })) h.push('"doluSaatler" içindeki personel listede yok: ' + d.personel);
    });
    return h;
  }
  function hataEkrani(liste) {
    sayfa.replaceChildren(el('main', { class: 'hata' }, [
      el('h1', { text: 'Randevu sayfası şu an açılamıyor' }),
      el('p', { text: 'Sayfanın sahibiyseniz salon.json dosyasında şunları düzeltin:' }),
      el('ul', {}, liste.map(function (t) { return el('li', { text: t }); }))
    ]));
  }

  /* ---------- Temalar: yalnızca renk ve ana fotoğraf değişir, düzen aynı kalır ----------
     salon.json "tema" ile seçilir. "renkler" ve "foto" doldurulursa temanın yerine geçer. */
  var ORTAK_GORSEL = new URL('../gorsel/', document.currentScript.src).pathname;
  var TEMALAR = {
    canli: { zemin: '#FDE6EC', metin: '#B5134A', vurgu: '#FFE07A', derin: [30, 0, 14], foto: 'kahraman.webp', fotoZemini: '#FD809D', suzgec: 'none' },
    sakin: { zemin: '#F7F4EF', metin: '#4A2C1F', vurgu: '#A9D3F5', derin: [28, 15, 10], foto: 'sakin.webp', fotoZemini: '#F0E8DE', suzgec: 'saturate(.5) sepia(.28)' }
  };
  function tema() { return TEMALAR[S.tema || 'canli']; }
  function anaFoto() { return S.foto === 'yok' ? null : yerelGorsel(S.foto) || ORTAK_GORSEL + tema().foto; }

  /* ---------- Renkler: üç renkten bütün tonlar türetilir ---------- */
  function rgb(hex) { var m = /^#([0-9a-f]{6})$/i.exec(hex || ''); return m ? [0, 2, 4].map(function (i) { return parseInt(m[1].substr(i, 2), 16); }) : null; }
  function karistir(a, b, oran) { return a.map(function (x, i) { return Math.round(x + (b[i] - x) * oran); }); }
  function parlak(c) { var l = c.map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * l[0] + .7152 * l[1] + .0722 * l[2]; }
  function karsitlik(a, b) { var x = parlak(a), y = parlak(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function okunur(zemin, adaylar) { return adaylar.concat([[0, 0, 0], [255, 255, 255]]).filter(function (c) { return karsitlik(zemin, c) >= 4.5; })[0]; }
  function renkleriUygula(r) {
    r = r || {};
    var T = tema(), zemin = rgb(r.zemin) || rgb(T.zemin);
    // Yazı hem zeminde hem de alt çubuk gibi hafif tonlu yüzeylerde okunmalı
    function ton(c) { return karistir(zemin, c, .07); }
    var metin = [rgb(r.metin) || rgb(T.metin), [0, 0, 0], [255, 255, 255]].filter(function (c) { return karsitlik(ton(c), c) >= 4.5 && karsitlik(zemin, c) >= 4.5; })[0]
      || okunur(zemin, []);
    var yuzey = ton(metin);
    var vurgu = rgb(r.vurgu) || rgb(T.vurgu);
    var soluk = metin;
    // İkincil metin: en zor yüzeyde bile 4,8:1 altına inmeden soluklaştırılır
    for (var o = .05; o < .5 && Math.min(karsitlik(zemin, karistir(metin, zemin, o)), karsitlik(yuzey, karistir(metin, zemin, o))) >= 4.8; o += .05) soluk = karistir(metin, zemin, o);
    // Kutu kenarı: her renk seçiminde en az 3:1 karşıtlık
    var kenar = metin;
    for (o = .5; o < 1; o += .05) if (karsitlik(yuzey, karistir(zemin, metin, o)) >= 3) { kenar = karistir(zemin, metin, o); break; }
    // Uzun yazılar için ana rengin koyusu; civa üstündeki yazı da en koyu metal tonunda okunmalı
    var koyu = karistir(metin, !rgb(r.metin) && T.derin || metin.map(function (x) { return x * .17; }), .62);
    if (karsitlik(zemin, koyu) < 7) koyu = metin;
    var gumus = karistir(zemin, metin, .1); // Zemin tonunda metal: logo, baş harfler, ikincil düğmeler
    function enKoyuMetal(c) { return c.map(function (x) { return x * .7; }); }
    var t = {
      koyu: koyu, gumus: gumus, 'civa-yazi': okunur(enKoyuMetal(gumus), [koyu]), 'vurgu-yazi': okunur(enKoyuMetal(vurgu), [koyu]),
      zemin: zemin, metin: metin, soluk: soluk, vurgu: vurgu,
      cizgi: karistir(zemin, metin, .22), yuzey: yuzey, kenar: kenar, bos: kenar,
      gri: karistir([222, 221, 222], zemin, .15), // Kapalı ve dolu: her temada nötr gri
      'foto-zemini': yerelGorsel(S.foto) ? karistir(zemin, metin, .22) : rgb(T.fotoZemini),
      'secim-yazi': okunur(metin, [[255, 255, 255]]),
      'metin-ustu': okunur(metin, [zemin]), 'vurgu-ustu': okunur(vurgu, [zemin, metin])
    };
    Object.keys(t).forEach(function (k) { document.documentElement.style.setProperty('--' + k, 'rgb(' + t[k].join(',') + ')'); });
    document.documentElement.style.setProperty('--suzgec', T.suzgec);
    document.head.append(el('meta', { name: 'theme-color', content: 'rgb(' + zemin.join(',') + ')' }));
  }

  /* ---------- Randevu hesabı ---------- */
  function secili() { return S.hizmetler.filter(function (h) { return secim.hizmetler.indexOf(h.id) > -1; }); }
  function toplamSure() { return secili().reduce(function (t, h) { return t + h.sure; }, 0); }
  function fiyatYaz() {
    var t = tl(secili().reduce(function (a, h) { return a + h.fiyat; }, 0));
    return secili().some(function (h) { return h.baslayan; }) ? t + ' ve üzeri' : t;
  }
  function yapabilenler() {
    return S.personel.filter(function (p) { return secim.hizmetler.every(function (id) { return p.hizmetler.indexOf(id) > -1; }); });
  }
  function personelAdi() {
    var p = S.personel.filter(function (x) { return x.id === secim.personel; })[0];
    return p ? p.ad : 'Fark etmez';
  }
  function mesai(iso) { return (S.kapaliTarihler || []).indexOf(iso) > -1 ? null : S.calismaSaatleri[GUNLER[haftaGunu(iso)]]; }

  // Gösterim için, tarih ve kişiye göre hep aynı çıkan örnek doluluk
  function ornekAraliklar(iso, p, acilis, kapanis) {
    var t = 2166136261, i, m = acilis, sonuc = [];
    var metin = iso + p.id;
    for (i = 0; i < metin.length; i++) t = Math.imul(t ^ metin.charCodeAt(i), 16777619);
    function sayi() { t = Math.imul(t ^ (t >>> 15), 2246822507) + 0x6D2B79F5 | 0; return ((t ^ (t >>> 13)) >>> 0) / 4294967296; }
    while (m < kapanis) {
      var uzun = 30 * (1 + Math.floor(sayi() * 3));
      if (sayi() < .24) sonuc.push([m, m + uzun]);
      m += uzun;
    }
    return sonuc;
  }
  function doluAraliklar(iso, p, acilis, kapanis) {
    var a = (S.doluSaatler || []).filter(function (d) { return d.tarih === iso && (!d.personel || d.personel === 'hepsi' || d.personel === p.id); })
      .map(function (d) { return [dk(d.saat), dk(d.saat) + (d.sure || 30)]; });
    return S.ornekDoluluk ? a.concat(ornekAraliklar(iso, p, acilis, kapanis)) : a;
  }
  function saatler(iso) {
    var m = mesai(iso), an = simdi(), r = S.randevu || {}, sure = toplamSure(), liste = [];
    if (!m || iso < an.tarih) return liste;
    var acilis = dk(m[0]), kapanis = dk(m[1]);
    var enErken = iso === an.tarih ? an.dakika + (r.enAzKacDakikaOnce || 0) : 0;
    var kisiler = yapabilenler().filter(function (p) {
      return (secim.personel === 'farketmez' || p.id === secim.personel) && (p.izinGunleri || []).indexOf(GUNLER[haftaGunu(iso)]) < 0;
    }).map(function (p) { return doluAraliklar(iso, p, acilis, kapanis); });
    if (!kisiler.length) return liste;
    for (var t = acilis; t + sure <= kapanis; t += r.saatAraligi || 30) {
      if (t < enErken) continue;
      liste.push({ dakika: t, bos: kisiler.some(function (dolu) { return dolu.every(function (d) { return t + sure <= d[0] || t >= d[1]; }); }) });
    }
    return liste;
  }
  function saatBos(iso, dakika) { return saatler(iso).some(function (s) { return s.dakika === dakika && s.bos; }); }

  function mesaj() {
    return (S.demo ? ['DENEME MESAJI, gerçek randevu değildir.', ''] : []).concat(['Merhaba ' + S.ad + ', randevu almak istiyorum.', '',
      'Hizmet: ' + secili().map(function (h) { return h.ad; }).join(', '),
      'Personel: ' + personelAdi(),
      'Tarih: ' + tarihYaz(secim.tarih),
      'Saat: ' + saatYaz(secim.saat) + ' (yaklaşık ' + sureYaz(toplamSure()) + ')',
      'Fiyat: ' + fiyatYaz(),
      'Ad: ' + secim.ad,
      'Telefon: ' + secim.telefon, '',
      'Onayınızı bekliyorum.']).join('\n');
  }
  function waLinki() { return 'https://wa.me/' + S.whatsapp + '?text=' + encodeURIComponent(mesaj()); }

  function telefonDuzelt(ham) {
    var r = ham.replace(/\D/g, '');
    if (/^\s*(\+|00)/.test(ham) && !/^(00)?90/.test(r)) { r = r.replace(/^00/, ''); return r.length >= 8 && r.length <= 15 ? '+' + r : null; }
    r = r.replace(/^(00)?90(?=0?5\d{9}$)/, '').replace(/^0/, '');
    return /^5\d{9}$/.test(r) ? '0' + r.slice(0, 3) + ' ' + r.slice(3, 6) + ' ' + r.slice(6, 8) + ' ' + r.slice(8) : null;
  }

  /* ---------- Üst bölüm ---------- */
  function saatOzeti() { // Ardışık aynı günleri birleştirir
    var sira = [1, 2, 3, 4, 5, 6, 0], gruplar = [];
    sira.forEach(function (g) {
      var m = S.calismaSaatleri[GUNLER[g]], y = m ? saatYaz(dk(m[0])) + '–' + saatYaz(dk(m[1])) : 'Kapalı', son = gruplar[gruplar.length - 1];
      if (son && son.y === y) son.b = g; else gruplar.push({ a: g, b: g, y: y });
    });
    return el('dl', { class: 'saatler' }, gruplar.map(function (g) {
      return el('div', {}, [el('dt', { text: GUN_ADI[g.a] + (g.a === g.b ? '' : '–' + GUN_ADI[g.b]) }), el('dd', { text: g.y })]);
    }));
  }
  function harfLogosu() { // Logo yoksa salon adının baş harflerinden civa damlası
    var harf = S.ad.trim().split(/\s+/).slice(0, 2).map(function (k) { return k.charAt(0).toLocaleUpperCase('tr'); }).join('');
    return el('span', { class: 'logo harf civa', 'aria-hidden': 'true' }, el('span', { text: harf }));
  }
  function ust() {
    var foto = anaFoto(), logo = yerelGorsel(S.logo), ig = guvenliLink(S.instagram);
    var harita = guvenliLink(S.haritaLinki) || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(S.ad + ' ' + S.adres);
    // Ad hangi uzunlukta olursa olsun sığsın diye başlık boyu harf sayısından hesaplanır
    var kok = document.documentElement.style;
    kok.setProperty('--ad-boy', S.ad.length); kok.setProperty('--kelime-boy', Math.max.apply(null, S.ad.split(/\s+/).map(function (k) { return k.length; })));
    var ust = el('header', { class: 'ust' + (foto ? '' : ' fotosuz') }, [
      foto ? el('div', { class: 'kahraman' }, el('img', { src: foto, alt: '', fetchpriority: 'high' })) : null,
      el('div', { class: 'kimlik' }, [
        logo ? el('img', { class: 'logo', src: logo, alt: S.ad + ' logosu' }) : harfLogosu(),
        el('h1', {}, S.ad.split(' ').map(function (k, i) { return el('span', { text: (i ? ' ' : '') + k }); })),
        S.tur ? el('p', { class: 'tur', text: S.tur }) : null,
        el('a', { class: 'dugme ana basla', href: '#randevu', text: 'Randevu al', onclick: function (e) { e.preventDefault(); kutu.akis.scrollIntoView({ block: 'start' }); kutu.baslik.focus({ preventScroll: true }); } })
      ]),
      el('div', { class: 'kunye' }, [
        S.adres ? el('p', { class: 'adres' }, el('a', { href: harita, target: '_blank', rel: 'noopener noreferrer' }, [S.adres, el('span', { class: 'gizli', text: ' (haritada aç, yeni sekme)' })])) : null,
        saatOzeti(),
        ig ? el('p', { class: 'insta' }, el('a', { href: ig, target: '_blank', rel: 'noopener noreferrer' }, [S.instagramYazisi || 'Instagram sayfamız', el('span', { class: 'gizli', text: ' (yeni sekme)' })])) : null
      ])
    ]);
    // Salon adının başladığı yer ölçülür; CSS fotoğrafı buna göre yerleştirir, ad yüzün üstüne binmez
    var ad = ust.querySelector('h1');
    function olc() { ust.style.setProperty('--ad-ust', Math.round(ad.getBoundingClientRect().top - ust.getBoundingClientRect().top) + 'px'); }
    if (foto && window.ResizeObserver) { var goz = new ResizeObserver(olc); goz.observe(ust); goz.observe(ad); goz.observe(ust.querySelector('.kunye')); }
    return ust;
  }

  /* ---------- Seçilebilir öğe: bütün seçimler aynı ahududu dolguyu kullanır; renk dokunulan noktadan yayılır ---------- */
  function secenek(o) {
    var giris = el('input', { type: o.tip, name: o.grup, value: o.deger, checked: o.secili, disabled: o.kapali, onchange: o.degisince, 'aria-describedby': o.aciklayan });
    return el('label', {
      class: 'sec ' + o.sinif + (o.kapali ? ' kapali' : ''),
      onpointerdown: function (e) {
        var m = this.querySelector('.metal'), k = m.getBoundingClientRect();
        m.style.setProperty('--x', (e.clientX - k.left) + 'px'); m.style.setProperty('--y', (e.clientY - k.top) + 'px');
      }
    }, [giris, o.on || null, el('span', { class: 'govde' }, [el('span', { class: 'metal civa', 'aria-hidden': 'true' }), el('span', { class: 'ic' }, o.icerik)])]);
  }

  /* ---------- Adımlar ---------- */
  function adimHizmet() {
    var gruplar = [];
    S.hizmetler.forEach(function (h) { var g = h.grup || 'Hizmetler'; if (gruplar.indexOf(g) < 0) gruplar.push(g); });
    kutu.adim.style.setProperty('--grup', gruplar.length);
    return gruplar.map(function (g) {
      return el('fieldset', { class: 'liste' }, [el('legend', { text: g })].concat(S.hizmetler.filter(function (h) { return (h.grup || 'Hizmetler') === g; }).map(function (h) {
        return secenek({
          tip: 'checkbox', grup: 'hizmet', deger: h.id, sinif: 'hizmet' + (yerelGorsel(h.foto) ? '' : ' yazili'), secili: secim.hizmetler.indexOf(h.id) > -1,
          degisince: function (e) {
            secim.hizmetler = secim.hizmetler.filter(function (id) { return id !== h.id; });
            if (e.target.checked) secim.hizmetler.push(h.id);
            var y = yapabilenler();
            if (secim.personel !== 'farketmez' && !y.some(function (p) { return p.id === secim.personel; })) secim.personel = 'farketmez';
            if (secim.saat !== null && !saatBos(secim.tarih, secim.saat)) secim.saat = null;
            uyar(y.length ? '' : 'Bu hizmetlerin hepsini tek kişi yapamıyor. Lütfen ayrı randevu alın ya da birini çıkarın.');
            cubuguYenile();
          },
          on: yerelGorsel(h.foto) ? el('span', { class: 'gorsel' }, el('img', { src: h.foto, alt: '', loading: 'lazy', onerror: function () { // Dosya bulunamazsa yazılı karta döner
            var k = this.closest('.hizmet'); if (k) { k.classList.add('yazili'); this.parentNode.remove(); }
          } })) : null,
          icerik: [el('span', { class: 'ad', text: h.ad }), el('span', { class: 'sure', text: sureYaz(h.sure) }), el('span', { class: 'fiyat' }, [tl(h.fiyat), h.baslayan ? el('small', { text: ' ve üzeri' }) : null]), el('span', { class: 'damla', 'aria-hidden': 'true' })]
        });
      })));
    });
  }

  function adimKisi() {
    var liste = [{ id: 'farketmez', ad: 'Fark etmez', gorev: 'Seçtiğiniz saatte kim boşsa' }].concat(yapabilenler());
    return el('fieldset', { class: 'liste' }, [el('legend', { class: 'gizli', text: 'Personel' })].concat(liste.map(function (p) {
      var foto = yerelGorsel(p.foto);
      return secenek({
        tip: 'radio', grup: 'personel', deger: p.id, sinif: 'kisi', secili: secim.personel === p.id,
        degisince: function () {
          secim.personel = p.id;
          if (secim.saat !== null && !saatBos(secim.tarih, secim.saat)) secim.saat = null;
          uyar(''); cubuguYenile();
        },
        icerik: [
          foto ? el('img', { class: 'yuz', src: foto, alt: '' }) : el('span', { class: 'yuz harf civa', 'aria-hidden': 'true' }, el('span', { text: p.id === 'farketmez' ? '?' : p.ad.charAt(0) })),
          el('span', { class: 'ad', text: p.ad }), el('span', { class: 'sure', text: p.gorev || '' })
        ]
      });
    })));
  }

  function adimGun() {
    var bugun = simdi().tarih, son = gunEkle(bugun, ((S.randevu || {}).kacGunIleri || 21) - 1);
    var ilk = gunEkle(bugun, -((haftaGunu(bugun) + 6) % 7)), takvim = [], iso;
    var saatKutusu = el('div', { class: 'saat-kutusu' }), saatDuyuru = el('p', { class: 'gizli', role: 'status' });
    if (secim.tarih && !saatler(secim.tarih).some(function (s) { return s.bos; })) { secim.tarih = null; secim.saat = null; }
    for (iso = ilk; iso <= son; iso = gunEkle(iso, 1)) takvim.push(gunHucresi(iso));
    function gunHucresi(g) {
      if (g < bugun) return el('span', { class: 'gecmis', 'aria-hidden': 'true', text: +g.slice(8) });
      var kapali = !mesai(g), dolu = !kapali && !saatler(g).some(function (s) { return s.bos; });
      var alt = kapali ? 'Kapalı' : dolu ? 'Dolu' : g === bugun ? 'Bugün' : AY_ADI[+g.slice(5, 7) - 1].slice(0, 3);
      return secenek({
        tip: 'radio', grup: 'gun', deger: g, sinif: 'gun' + (dolu ? ' tutulu' : ''), kapali: kapali || dolu, secili: secim.tarih === g,
        degisince: function () { secim.tarih = g; secim.saat = null; uyar(''); saatleriCiz(); cubuguYenile(); },
        icerik: [el('span', { class: 'gizli', text: tarihYaz(g) + (g === bugun ? ', bugün' : '') + (kapali ? ', kapalı' : dolu ? ', boş saat yok' : '') }), el('b', { 'aria-hidden': 'true', text: +g.slice(8) }), el('small', { 'aria-hidden': 'true', text: alt })]
      });
    }
    function saatleriCiz() {
      if (!secim.tarih) { saatKutusu.replaceChildren(el('p', { class: 'ipucu', text: 'Boş saatleri görmek için bir gün seçin.' })); return; }
      var hepsi = saatler(secim.tarih);
      saatDuyuru.textContent = tarihYaz(secim.tarih) + ', ' + hepsi.filter(function (s) { return s.bos; }).length + ' boş saat';
      saatKutusu.replaceChildren.apply(saatKutusu, [el('h3', { text: tarihYaz(secim.tarih) })].concat([['Sabah', 0, 720], ['Öğleden sonra', 720, 1020], ['Akşam', 1020, 1440]].map(function (d) {
        var l = hepsi.filter(function (s) { return s.dakika >= d[1] && s.dakika < d[2]; });
        if (!l.length) return '';
        return el('fieldset', { class: 'saat-grubu' }, [el('legend', { text: d[0] })].concat(l.map(function (s) {
          return secenek({
            tip: 'radio', grup: 'saat', deger: s.dakika, sinif: 'saat' + (s.bos ? '' : ' tutulu'), kapali: !s.bos, secili: secim.saat === s.dakika,
            degisince: function () { secim.saat = s.dakika; uyar(''); cubuguYenile(); },
            icerik: [saatYaz(s.dakika), s.bos ? null : el('span', { class: 'gizli', text: ' dolu' })]
          });
        })));
      })));
    }
    saatleriCiz();
    return [
      el('div', { class: 'gun-adlari', 'aria-hidden': 'true' }, GUN_KISA.map(function (g) { return el('span', { text: g }); })),
      el('fieldset', { class: 'takvim' }, [el('legend', { class: 'gizli', text: 'Gün' })].concat(takvim)),
      saatKutusu, saatDuyuru,
      el('p', { class: 'ipucu', text: 'Gri ve üstü çizili saatler dolu. Kesin onayı salon WhatsApp\'tan verir.' }), secilenGorseller()
    ];
  }

  function alan(o) {
    var hata = el('p', { class: 'alan-hatasi', id: o.id + '-hata' });
    var giris = el('input', { id: o.id, name: o.id, type: o.tip, autocomplete: o.oto, inputmode: o.klavye, maxlength: o.enCok, 'aria-describedby': o.id + '-hata', 'aria-required': 'true', oninput: function (e) { secim[o.id] = e.target.value; hata.textContent = ''; e.target.removeAttribute('aria-invalid'); } });
    giris.value = secim[o.id];
    return el('div', { class: 'alan' }, [el('label', { for: o.id, text: o.etiket }), giris, hata]);
  }
  function adimBilgi() {
    var d = { salonAdi: S.ad, adres: S.adres || '', telefon: '+' + S.whatsapp };
    return [
      alan({ id: 'ad', etiket: 'Adınız ve soyadınız', tip: 'text', oto: 'name', enCok: 60 }),
      alan({ id: 'telefon', etiket: 'Cep telefonunuz', tip: 'tel', oto: 'tel', klavye: 'tel', enCok: 20 }),
      el('div', { class: 'onay-satiri' }, [
        secenek({ tip: 'checkbox', grup: 'onay', deger: 'evet', sinif: 'onay', aciklayan: 'onay-hata', secili: secim.onay, degisince: function (e) { secim.onay = e.target.checked; e.target.removeAttribute('aria-invalid'); document.getElementById('onay-hata').textContent = ''; }, icerik: [el('span', { class: 'damla', 'aria-hidden': 'true' }), el('span', { text: KVKK.onay })] }),
        el('p', { class: 'alan-hatasi', id: 'onay-hata' })
      ]),
      el('details', { class: 'kvkk' }, [el('summary', { text: 'Aydınlatma metnini oku' })].concat(KVKK.metin.map(function (m) {
        return el('p', {}, [el('b', { text: m[0] + ' ' }), m[1].replace(/\{(\w+)\}/g, function (_, k) { return d[k]; })]);
      }))), secilenGorseller()
    ];
  }

  function ozetListesi() {
    return el('dl', { class: 'ozet' }, [
      ['Hizmet', secili().map(function (h) { return h.ad; }).join(', '), 0], ['Kişi', personelAdi(), 1],
      ['Tarih', tarihYaz(secim.tarih), 2], ['Saat', saatYaz(secim.saat) + ', yaklaşık ' + sureYaz(toplamSure()), 2],
      ['Ad', secim.ad, 3], ['Telefon', secim.telefon, 3]
    ].map(function (r) { return el('div', {}, [el('dt', { text: r[0] }), el('dd', { text: r[1] })]); })
      .concat(el('div', { class: 'toplam' }, [el('dt', { text: 'Fiyat' }), el('dd', { text: fiyatYaz() })])));
  }
  function secilenGorseller() { // Geniş ekranda formun altını seçilen hizmetlerin fotoğrafları, fotoğraf yoksa adları doldurur
    return el('div', { class: 'secilenler', 'aria-hidden': 'true' }, secili().slice(0, 4).map(function (h) {
      function sozlu() { return el('span', { class: 'sozlu', text: h.ad }); }
      return yerelGorsel(h.foto) ? el('img', { src: h.foto, alt: '', onerror: function () { this.replaceWith(sozlu()); } }) : sozlu();
    }));
  }
  function demoNotu() { return S.demo ? el('p', { class: 'demo-notu', text: 'Bu bir örnek sayfa. Mesaj "deneme" diye gider, gerçek randevu oluşmaz.' }) : null; }
  function adimOzet() {
    return [ozetListesi(), demoNotu() || '', el('p', { class: 'ipucu', text: 'Gönder dediğinizde WhatsApp açılır. Mesaj hazır gelir, siz yalnızca WhatsApp\'ın gönder tuşuna basarsınız.' }), secilenGorseller()];
  }

  function bitti() {
    var durum = el('p', { class: 'ipucu', role: 'status' });
    document.body.classList.add('bitti');
    kutu.akis.replaceChildren(
      el('h2', { tabindex: '-1', text: 'Salon WhatsApp\'tan onaylayacak' }),
      el('p', { text: 'WhatsApp\'ta açılan mesajı gönderdiyseniz talebiniz salona ulaştı. Onay gelene kadar randevunuz kesinleşmiş sayılmaz.' }),
      demoNotu() || '',
      ozetListesi(),
      el('div', { class: 'son-dugmeler' }, [
        el('a', { class: 'dugme', href: waLinki(), target: '_blank', rel: 'noopener noreferrer', text: 'WhatsApp mesajını yeniden aç' }),
        el('button', {
          class: 'dugme', type: 'button', text: 'Mesajı kopyala', onclick: function () {
            var p = navigator.clipboard ? navigator.clipboard.writeText(mesaj()) : Promise.reject();
            p.then(function () { durum.textContent = 'Mesaj kopyalandı. WhatsApp\'ta salona yapıştırıp gönderebilirsiniz.'; },
              function () { durum.textContent = 'Kopyalanamadı. "WhatsApp mesajını yeniden aç" düğmesini kullanın.'; });
          }
        }),
        el('button', { class: 'dugme', type: 'button', text: 'Yeni randevu al', onclick: function () { location.replace(location.pathname + location.search); } })
      ]), durum, secilenGorseller());
    kutu.akis.querySelector('h2').focus({ preventScroll: true });
    kutu.akis.scrollIntoView({ block: 'start' });
  }

  /* ---------- Akış ---------- */
  function uyar(t) { kutu.uyari.textContent = t; }
  function kisaTarih(iso) { var p = iso.split('-'); return +p[2] + ' ' + AY_ADI[+p[1] - 1] + ' ' + GUN_ADI[haftaGunu(iso)]; }
  function canliVeri() { // Seçildikçe dolan özet; henüz seçilmeyenler null kalır
    var n = secim.hizmetler.length;
    return {
      hizmet: n ? secili().map(function (h) { return h.ad; }).join(', ') : null,
      kisi: secim.adim > 0 || secim.personel !== 'farketmez' ? personelAdi() : null,
      gun: secim.tarih ? kisaTarih(secim.tarih) : null,
      saat: secim.saat !== null ? saatYaz(secim.saat) : null,
      sure: n ? sureYaz(toplamSure()) : null, fiyat: n ? fiyatYaz() : null
    };
  }
  function canliOzet(v) { // Bilgisayarda sağdaki sütun: satır satır dolan randevu kartı
    return [
      el('h2', { text: 'Randevunuz' }),
      el('dl', {}, [['Hizmet', v.hizmet], ['Kişi', v.kisi], ['Gün', v.gun], ['Saat', v.saat], ['Süre', v.sure]].map(function (r) {
        return el('div', { class: r[1] ? 'dolu' : '' }, [el('span', { class: 'damla', 'aria-hidden': 'true' }), el('dt', { text: r[0] }), el('dd', { text: r[1] || 'Seçilmedi' })]);
      })),
      el('p', { class: 'tutar' }, [el('span', { text: 'Toplam' }), el('b', { text: v.fiyat || '0 TL' })])
    ];
  }
  function cubuguYenile() {
    var n = secim.hizmetler.length, v = canliVeri();
    kutu.ozet.replaceChildren(el('b', { text: n ? fiyatYaz() : 'Hizmet seçin' }), n ? el('span', { text: v.saat ? v.gun + ', ' + v.saat : n + ' hizmet, ' + sureYaz(toplamSure()) }) : '');
    kutu.canli.replaceChildren.apply(kutu.canli, canliOzet(v));
    if (secim.adim === 4) kutu.ileri.href = waLinki();
  }
  function gecerli(adim) {
    if (adim === 0) {
      if (!secim.hizmetler.length) { uyar('Devam etmek için en az bir hizmet seçin.'); return false; }
      if (!yapabilenler().length) { uyar('Bu hizmetlerin hepsini tek kişi yapamıyor. Lütfen ayrı randevu alın ya da birini çıkarın.'); return false; }
    }
    if (adim === 2) {
      if (!secim.tarih) { uyar('Önce bir gün seçin.'); return false; }
      if (secim.saat === null) { uyar('Bir saat seçin.'); return false; }
      if (!saatBos(secim.tarih, secim.saat)) { secim.saat = null; ciz(); kutu.baslik.focus(); uyar('Seçtiğiniz saat artık uygun değil. Başka bir saat seçin.'); return false; }
    }
    if (adim === 3) {
      var ad = secim.ad.replace(/\s+/g, ' ').trim(), tel = telefonDuzelt(secim.telefon), ilk = null;
      [['ad', ad.length < 2 && 'Adınızı yazın.'], ['telefon', !tel && 'Cep telefonunuzu 05XX XXX XX XX biçiminde yazın.'], ['onay', !secim.onay && 'Devam etmek için kutuyu işaretleyin.']].forEach(function (h) {
        document.getElementById(h[0] + '-hata').textContent = h[1] || '';
        if (!h[1]) return;
        var g = kutu.adim.querySelector('[name="' + h[0] + '"]');
        g.setAttribute('aria-invalid', 'true');
        ilk = ilk || g;
      });
      if (ilk) { ilk.focus(); return false; }
      secim.ad = ad; secim.telefon = tel;
    }
    return true;
  }
  function git(adim, gecmis) {
    if (gecmis) history.pushState({ adim: adim }, '');
    secim.adim = adim; ciz();
    kutu.baslik.focus({ preventScroll: true });
    kutu.akis.scrollIntoView({ block: 'start' });
  }
  function ciz() {
    var a = ADIMLAR[secim.adim], son = secim.adim === 4;
    kutu.ilerleme.setAttribute('aria-label', 'Adım ' + (secim.adim + 1) + ' / 5: ' + a.ad);
    kutu.ilerleme.style.setProperty('--oran', (secim.adim + 1) * 20 + '%');
    document.body.dataset.adim = secim.adim;
    kutu.baslik.textContent = a.baslik;
    kutu.adim.replaceChildren.apply(kutu.adim, [].concat([adimHizmet, adimKisi, adimGun, adimBilgi, adimOzet][secim.adim]()));
    uyar('');
    kutu.geri.hidden = secim.adim === 0;
    // Son adımda gerçek bir bağlantı kullanılır: uygulama içi tarayıcılar açılır pencereyi engelleyebilir
    var ileri = son
      ? el('a', { class: 'dugme ana gonder', href: waLinki(), target: '_blank', rel: 'noopener noreferrer', text: a.ileri, onclick: gonder })
      : el('button', { class: 'dugme ana', type: 'button', text: a.ileri, onclick: function () { if (gecerli(secim.adim)) git(secim.adim + 1, true); } });
    kutu.ileri.replaceWith(ileri); kutu.ileri = ileri;
    cubuguYenile();
  }
  function gonder(e) {
    if (!saatBos(secim.tarih, secim.saat)) { // Sayfa uzun süre açık kaldıysa saat geçmiş olabilir
      e.preventDefault(); secim.saat = null; git(2, true);
      uyar('Seçtiğiniz saat artık uygun değil. Başka bir saat seçin.'); return;
    }
    setTimeout(bitti, 50); // Bağlantı önce açılsın
  }

  function kur() {
    document.title = S.ad + ' | Randevu al';
    renkleriUygula(S.renkler);
    kutu.ilerleme = el('div', { class: 'ilerleme', id: 'ilerleme', role: 'img' }, el('i', { class: 'civa' }));
    kutu.baslik = el('h2', { tabindex: '-1', 'aria-describedby': 'ilerleme' });
    kutu.adim = el('div', { class: 'adim' });
    kutu.uyari = el('p', { class: 'uyari', role: 'alert' });
    kutu.geri = el('button', { class: 'dugme geri', type: 'button', text: 'Geri', onclick: function () { history.back(); } });
    kutu.ozet = el('p', { class: 'cubuk-ozet' });
    kutu.ileri = el('span');
    kutu.akis = el('main', { class: 'akis', id: 'randevu' }, [
      kutu.ilerleme, kutu.baslik, kutu.adim
    ]);
    kutu.canli = el('div', { class: 'canli' });
    kutu.cubuk = el('section', { class: 'cubuk', 'aria-label': 'Seçimleriniz' }, [kutu.canli, kutu.uyari, kutu.geri, kutu.ozet, kutu.ileri]);
    sayfa.replaceChildren(
      S.demo ? el('p', { class: 'demo', text: 'Örnek sayfadır, gerçek randevu oluşturmaz.' }) : '',
      el('div', { class: 'duzen' }, [ust(), el('div', { class: 'alan-randevu' }, [kutu.akis, kutu.cubuk])]));
    history.replaceState({ adim: 0 }, '');
    addEventListener('popstate', function (e) {
      if (document.body.classList.contains('bitti')) { location.reload(); return; }
      git(e.state && e.state.adim < 5 ? Math.min(e.state.adim, secim.adim + 1) : 0, false);
    });
    ciz();
  }

  /* ---------- KVKK ---------- */
  var KVKK = {
    onay: 'KVKK aydınlatma metnini okudum.',
    metin: [
      ['Veri sorumlusu:', '{salonAdi}, {adres}, {telefon}.'],
      ['Veriler ve amaç:', 'Adınız, telefon numaranız ve randevu bilgileriniz (hizmet, personel, tarih, saat, fiyat); randevu talebinizi almak, onaylamak ve değişiklik olursa sizi aramak için işlenir.'],
      ['Toplama yöntemi ve hukuki sebep:', 'Bilgileriniz, bu sayfada hazırlanan mesajı WhatsApp\'tan bize göndermenizle elektronik ortamda toplanır. Hukuki sebep, işlemenin bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olmasıdır (KVKK m.5/2-c).'],
      ['Bu sayfa:', 'Bilgilerinizi kaydetmez, çerez ve analitik kullanmaz. Sayfayı barındıran GitHub, IP adresinizi teknik kayıt olarak işleyebilir.'],
      ['Aktarım:', 'Mesajınız WhatsApp (Meta) üzerinden iletildiği için verileriniz yurt dışına aktarılır.'],
      ['Haklarınız (KVKK m.11):', 'Verilerinizin işlenip işlenmediğini, amacını, amaca uygun kullanılıp kullanılmadığını ve aktarıldığı kişileri öğrenebilir; düzeltilmesini, silinmesini veya yok edilmesini ve bunların aktarılan kişilere bildirilmesini isteyebilir; otomatik analiz sonucu aleyhinize çıkan sonuca itiraz edebilir ve zararınızın giderilmesini talep edebilirsiniz.'],
      ['Başvuru:', 'Talebinizi {adres} adresine yazılı olarak veya mevzuattaki diğer yöntemlerle iletebilirsiniz. Başvurunuz en geç 30 gün içinde yanıtlanır.']
    ]
  };

  fetch('salon.json', { cache: 'no-cache' }).then(function (r) {
    if (!r.ok) throw new Error('salon.json bulunamadı. Dosya index.html ile aynı klasörde olmalı.');
    return r.text();
  }).then(function (t) {
    try { S = JSON.parse(t.replace(/^\uFEFF/, '')); } catch (e) { throw new Error('Yazım hatası var (çoğunlukla eksik virgül ya da tırnak): ' + e.message); }
    var h = denetle(S);
    if (h.length) hataEkrani(h); else kur();
  }).catch(function (e) { hataEkrani([e.message]); });
})();
