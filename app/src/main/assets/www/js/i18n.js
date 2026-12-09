/* Device-aware UI translations. Keeps the existing layout and controls intact. */
(() => {
  const KEY = 'mh3d.language';
  const device = (navigator.languages?.[0] || navigator.language || 'en').toLowerCase();
  const detected = device.startsWith('tr') ? 'tr' : 'en';
  let lang = detected;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'tr') lang = saved;
  } catch (_) {}

  const phrases = {
    'Language / Dil':'Language','Dil':'Language','Yüz & Saç':'Face & Hair','İstediğim karakter':'My Character','Yazdığımdan karakteri oluştur':'Create Character from Text',
    'Rastgele karakter oluştur':'Generate Random Character','Görünüm tipi':'Appearance','Yüz özellikleri':'Facial Features',
    'Göz rengi':'Eye Color','Saç rengi':'Hair Color','Kaş biçimi':'Eyebrow Style','Kaş rengi':'Eyebrow Color',
    'Kıyafet':'Clothing','Takım':'Outfit','Ayakkabı':'Shoes','Şapka':'Hat','Alt (pantolon/şort)':'Bottom (Pants/Shorts)',
    'Hareket':'Animation','Hareket ara…':'Search animations…','Hepsini seç':'Select All','Hiçbirini seçme':'Select None',
    'Önizlemek için hareketin adına dokun. Sağdaki kutuyu işaretlersen o hareket kaydedilen dosyaya eklenir.':'Tap an animation to preview it. Check the box on the right to include it in the exported file.',
    'Aksesuar':'Accessories','Hepsini göster':'Show All','Süzmeyi aç':'Enable Filter',
    'Kaydedilenler':'Saved Characters','Hazır karakterler':'Presets','Henüz kayıtlı karakter yok.':'No saved characters yet.',
    'Soldaki Kaydet butonuna bas.':'Tap the Save button on the left.','Hakkında':'About','Menü':'Menu',
    '3B insan karakteri oluşturma ve GLB/GLTF olarak dışa aktarma uygulaması.':'A 3D human character creator with GLB/GLTF export.','Karakter verisi':'Character Data','Kurtarma ceketi ve pantolonu: Elvaerwyn, punkduck — CC BY 4.0':'Rescue jacket and trousers: Elvaerwyn, punkduck — CC BY 4.0','Erkek tulumu ve yarış tulumları: Elvaerwyn — CC BY':'Men’s coveralls and racing suits: Elvaerwyn — CC BY','Tenis elbisesi: punkduck — CC BY 3.0':'Tennis dress: punkduck — CC BY 3.0','Kaynak: makehumancommunity.org':'Source: makehumancommunity.org','three.js — © Three.js Authors, MIT lisansı.':'three.js — © Three.js Authors, MIT License.','Menüyü aç':'Open menu','Menüyü kapat':'Close menu','Paneli sürükle veya dokun':'Drag or tap the panel','Kıyafetler (CC BY)':'Clothing (CC BY)','Lisanslar':'Licenses','Yazılım':'Software',
    'Bu kıyafetler uygulama için dönüştürülerek değiştirilmiştir (model biçimi ve doku renkleri).':'These clothes were converted and modified for the app (model format and texture colors).',
    'Yaş':'Age','Cinsiyet':'Gender','Kilo':'Weight','Kas':'Muscle','Boy ayarı':'Height','Ten':'Skin','Vücut':'Body',
    'Yüzü sıfırla':'Reset Face','Yüze odaklan':'Focus Face','Kamerayı sıfırla':'Reset Camera','Karakteri kaydet':'Save Character',
    'Karakter':'Character','Yükleniyor…':'Loading…','Yaş, cinsiyet, kilo, boy, göz ve saç rengi, saç modeli, yüz özellikleri ve giysiyi yazabilirsin.':'Describe age, gender, weight, height, eye and hair color, hairstyle, facial features, and clothing.',
    'Yazmadıkların rastgele seçilir.':'Anything you leave out will be randomized.',
    'Örn: 35 yaşında, kilolu, mavi gözlü, kıvırcık saçlı bir kadın. Siyah takım elbise giysin.':'E.g. a 35-year-old woman, overweight, with blue eyes and curly hair. Wearing a black suit.',
    'Hareketsiz (T-poz)':'Idle (T-pose)','Önizleme:':'Preview:','yok (T-poz)':'none (T-pose)',
    'GLB’ye eklenecek:':'To be included in GLB:','hiçbiri (hareketsiz kaydedilir)':'none (saved without animation)',
    'Tüm aksesuarlar gösteriliyor.':'Showing all accessories.','Soluk olanlar yakında eklenecek.':'Faded items will be added soon.',
    'Bu yaş ve cinsiyet için bu türde parça yok.':'No items of this type for this age and gender.',
    'Seçili karaktere göre:':'For selected character:',' yakında eklenecek.':' will be added soon.',
    'Bu hareket yalnızca 18 yaş ve üzeri karakterler için açıktır.':'This animation is only available for characters aged 18 and over.',
    '18 yaş altı karakterde yetişkin hareketleri dışa aktarılmaz.':'Adult animations are not exported for characters under 18.',
    'Karakter hazır':'Character ready','Karakter oluşturulamadı:':'Could not create character:','Karakter oluşturulamadı: ':'Could not create character: ',
    'Önce istediğin karakteri yaz':'Describe the character first',
    'Yazıdan bir özellik anlaşılamadı, rastgele oluşturuldu.':'No character details were recognized; a random character was generated.',
    'Sil?':'Delete?','Bu karakter zaten kayıtlı':'This character is already saved','Düz ten':'Plain skin',
    'Otomatik':'Automatic','Orijinal':'Original','Yok':'None','Standart':'Standard','Diğer':'Other',
    'Geçici kıyafet':'Temporary outfit','Kadın: geçici kıyafet':'Women: temporary outfit','Erkek: geçici kıyafet':'Men: temporary outfit',
    '2. Duruşlar':'2. Poses','4. Gövde ve nesne':'4. Body & Objects','5. İfade':'5. Expressions',
    '7. Aksiyon ve dövüş':'7. Action & Combat','9. Günlük ve sosyal etkileşim':'9. Daily & Social Interaction',
    '1. Temel hareketler':'1. Basic Animations','2. Duruşlar':'2. Poses','3. El ve kol':'3. Hands & Arms','4. Gövde ve nesne':'4. Body & Objects','5. İfade':'5. Expressions','6. Dans':'6. Dance','7. Aksiyon ve dövüş':'7. Action & Combat','8. Tepki ve hasar':'8. Reactions & Impact','9. Günlük ve sosyal etkileşim':'9. Daily & Social Interaction','10. Spor ve kondisyon':'10. Sports & Fitness','11. Geçiş ve dönüş':'11. Transitions & Turns','12. Çift hareketler':'12. Paired Animations',
    'Yürüme':'Walking','Koşma':'Running','Zıplama':'Jumping','Çömelme':'Squatting','Alkış':'Clapping',
    'Kalp işareti':'Heart Sign','İşaret etme':'Pointing','Eğilme':'Bending','Uzanıp alma':'Reaching & Picking Up',
    'İtme':'Pushing','Çekme':'Pulling','Sevinç':'Joy','Üzüntü':'Sadness','Düşünme':'Thinking','Konuşma':'Talking',
    'Gülme':'Laughing','Ağlama':'Crying','Şaşırma':'Surprise','Çarliston':'Charleston','Şevko halayı':'Şevko Folk Dance',
    'Kaçınma (Dodge)':'Dodge','Yere düşme / Kalkma':'Fall / Get Up','Silah tutma / Nişan alma':'Hold Weapon / Aim',
    'Tökezleme':'Stumble','İrkilme (Korku / Sıçrama)':'Startle (Fear / Flinch)','Bayılma / Yıkılma':'Faint / Collapse',
    'Kapı açma / Kapama':'Open / Close Door','Eşya taşıma':'Carry Object','Baş sallama (Evet / Hayır)':'Nod Head (Yes / No)',
    'El uzatma / El sıkışma':'Reach Out / Shake Hands','Kucak açma':'Open Arms','Öpücük gönderme':'Blow a Kiss',
    'Esneme / Isınma':'Stretching / Warm-up','Şınav':'Push-ups','Fırlatma / Yakalama':'Throw / Catch','Yüzme':'Swimming',
    'Gizli yürüme':'Sneaking','Yürümeye başlama / Durma':'Start Walking / Stop',
    'Oturmaya geçiş / Ayağa kalkma':'Sit Down / Stand Up','90° / 180° Dönme':'90° / 180° Turn',
    'Kadın şık takım 01':'Women’s Elegant Suit 01','Kadın spor takım 01':'Women’s Sportswear 01',
    'Fötr şapka (eğik)':'Tilted Fedora','Fötr şapka 01':'Fedora 01','Günlük takım 01':'Casual Outfit 01',
    'Günlük takım 02':'Casual Outfit 02','Günlük takım 03':'Casual Outfit 03','Günlük takım 04':'Casual Outfit 04',
    'Günlük takım 05':'Casual Outfit 05','Günlük takım 06':'Casual Outfit 06','İş takımı 01':'Work Outfit 01',
    'Şık takım 01':'Elegant Outfit 01','Ayakkabı 02':'Shoes 02','Ayakkabı 03':'Shoes 03','Ayakkabı 04':'Shoes 04',
    'Ayakkabı 05':'Shoes 05','Ayakkabı 06':'Shoes 06','Kadın takım 01':'Women’s Outfit 01','Kadın takım 02':'Women’s Outfit 02',
    'Erkek ayakkabı 01':'Men’s Shoes 01','Basit tişört (erkek)':'Basic T-shirt (Men)','Basit tişört (kadın)':'Basic T-shirt (Women)',
    'Straplez üst':'Strapless Top','Tişört (içeri atılmış)':'Tucked-in T-shirt','Korse üst':'Bodice Top',
    'Balıkçı kazağı':'Fisherman Sweater','Kot şort':'Denim Shorts','Yün pantolon':'Wool Trousers',
    'Kurtarma ceketi (kadın)':'Rescue Jacket (Women)','Kurtarma ceketi (erkek)':'Rescue Jacket (Men)',
    'Kurtarma pantolonu (kadın)':'Rescue Trousers (Women)','Kurtarma pantolonu (erkek)':'Rescue Trousers (Men)',
    'Tulum (erkek)':'Coveralls (Men)','Yarış tulumu (kadın)':'Racing Suit (Women)','Yarış tulumu (erkek)':'Racing Suit (Men)',
    'Doktor önlüğü':'Doctor’s Coat','Polis üniforması':'Police Uniform','Aşçı kıyafeti':'Chef Uniform',
    'Hemşire forması':'Nurse Uniform','Öğretmen takımı':'Teacher Outfit','İnşaat tulumu':'Construction Overalls',
    'Garson kıyafeti':'Waiter Uniform','Çiftçi salopeti':'Farmer Overalls','Eşofman takımı':'Tracksuit',
    'İnşaat kaskı':'Hard Hat','Aşçı şapkası':'Chef Hat','Erkek mayo':'Men’s Swim Trunks',
    'Şort + yüzme üstü':'Shorts + Swim Top','Haşema (tam kapalı)':'Modest Full-Coverage Swimwear',
    'Uzun deniz şortu':'Long Board Shorts','Yüzme tişörtü + şort':'Swim Shirt + Shorts',
    'Kas gövde (erkek)':'Muscular Body (Men)','Kas gövde (kadın)':'Muscular Body (Women)',
    'Yaşlı · Afrikalı kadın':'Older · African Woman','Yaşlı · Afrikalı erkek':'Older · African Man',
    'Yaşlı · Asyalı kadın':'Older · Asian Woman','Yaşlı · Asyalı erkek':'Older · Asian Man',
    'Yaşlı · Avrupalı kadın':'Older · European Woman','Yaşlı · Avrupalı erkek':'Older · European Man',
    'Orta yaş · Afrikalı kadın':'Middle-aged · African Woman','Orta yaş · Afrikalı erkek':'Middle-aged · African Man',
    'Orta yaş · Asyalı kadın':'Middle-aged · Asian Woman','Orta yaş · Asyalı erkek':'Middle-aged · Asian Man',
    'Orta yaş · Avrupalı kadın':'Middle-aged · European Woman','Orta yaş · Avrupalı erkek':'Middle-aged · European Man',
    'Genç · Afrikalı kadın':'Young · African Woman','Genç · Afrikalı erkek':'Young · African Man',
    'Genç · Asyalı kadın':'Young · Asian Woman','Genç · Asyalı erkek':'Young · Asian Man',
    'Genç · Avrupalı kadın':'Young · European Woman','Genç · Avrupalı erkek':'Young · European Man'
  };
  const words = {
    'Karakter':'Character','Karakterler':'Characters','karakter':'character','yaş':'years old','Kadın':'Woman','kadın':'woman',
    'Erkek':'Man','erkek':'man','yaşında':'years old','yaşlı':'Older','Genç':'Young','genç':'young',
    'Afrikalı':'African','afrikalı':'African','Asyalı':'Asian','asyalı':'Asian','Avrupalı':'European','avrupalı':'European',
    'çocuk':'child','bebek':'baby','yetişkin':'adult','Göz':'Eye','göz':'eye','Saç':'Hair','saç':'hair',
    'Yüz':'Face','yüz':'face','Kaş':'Eyebrow','kaş':'eyebrow','Burun':'Nose','burun':'nose','Ağız':'Mouth','ağız':'mouth',
    'Dudak':'Lip','dudak':'lip','Çene':'Chin','çene':'chin','Yanak':'Cheek','yanak':'cheek','Alın':'Forehead','alın':'forehead',
    'boyutu':'size','boyut':'size','açıklığı':'openness','aralığı':'spacing','eğimi':'tilt','yüksekliği':'height',
    'genişliği':'width','kalınlığı':'thickness','dolgunluğu':'fullness','öne':'forward','çıkıklığı':'projection',
    'biçimi':'style','rengi':'color','Görünüm':'Appearance','tipi':'type','Kıyafet':'Clothing','kıyafet':'clothing',
    'aksesuar':'accessory','Hareket':'Animation','hareket':'animation','seçili':'selected','Yok':'None','yok':'none',
    'Standart':'Standard','standart':'standard','Otomatik':'Automatic','otomatik':'automatic','Orijinal':'Original',
    'Düz':'Plain','düz':'plain','Ten':'Skin','ten':'skin','Vücut':'Body','vücut':'body','Kilo':'Weight','kilo':'weight',
    'Kas':'Muscle','kas':'muscle','Cinsiyet':'Gender','cinsiyet':'gender','Boy':'Height','boy':'height',
    'Kısa':'Short','kısa':'short','Uzun':'Long','uzun':'long','Büyük':'Large','büyük':'large','Küçük':'Small','küçük':'small',
    'Geniş':'Wide','geniş':'wide','Dar':'Narrow','dar':'narrow','Renk':'Color','renk':'color',
    'Siyah':'Black','siyah':'black','Beyaz':'White','beyaz':'white','Gri':'Gray','gri':'gray',
    'Kırmızı':'Red','kırmızı':'red','Pembe':'Pink','pembe':'pink','Mavi':'Blue','mavi':'blue',
    'Yeşil':'Green','yeşil':'green','Sarı':'Yellow','sarı':'yellow','Kahve':'Brown','kahve':'brown',
    'Kahverengi':'Brown','kahverengi':'brown','Kızıl':'Red','kızıl':'red','hazır':'ready','Hazır':'Ready',
    'Kaydet':'Save','kaydet':'save','kaydedildi':'saved','oluştur':'create','oluşturuldu':'created',
    'Rastgele':'Random','rastgele':'random','Önizleme':'Preview','önizleme':'preview','yakında':'soon',
    'eklenecek':'will be added','Soluk':'Faded','soluk':'faded','Tüm':'All','tüm':'all','Hepsi':'All','hepsi':'all',
    'göster':'show','Göster':'Show','Açık':'Open','açık':'open','Kapalı':'Closed','kapalı':'closed',
    'sıfırla':'reset','Doktor':'Doctor','Hemşire':'Nurse','Öğretmen':'Teacher','Aşçı':'Chef','İtfaiyeci':'Firefighter',
    'Çiftçi':'Farmer','Tamirci':'Mechanic','Sporcu':'Athlete','Garson':'Waiter','Polis':'Police Officer',
    'İş':'Work','insanı':'person','İnşaat':'Construction','işçisi':'worker','Bebek':'Baby','Çocuk':'Child',
    'Ergen':'Teenager','Yetişkin':'Adult','Yaşlı':'Older','Örgü':'Braid','At':'Pony','kuyruğu':'tail',
    'Kıvırcık':'Curly','Avrupa':'Europe','Asya':'Asia','Afrika':'Africa','Karışık':'Mixed'
  };
  const escapeRx = s => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const phraseList = Object.entries(phrases).sort((a,b) => b[0].length-a[0].length);
  const wordList = Object.entries(words).sort((a,b) => b[0].length-a[0].length);
  function tr(s) {
    let out = s;
    for (const [a,b] of phraseList) out = out.split(a).join(b);
    for (const [a,b] of wordList) {
      const re = new RegExp('(^|[^\\p{L}\\p{N}])'+escapeRx(a)+'(?=$|[^\\p{L}\\p{N}])','giu');
      out = out.replace(re, (_,p) => p+b);
    }
    return out;
  }
  const attrs = ['placeholder','title','aria-label','aria-description','alt'];
  function visit(node) {
    if (lang !== 'en' || !node) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || parent.closest('textarea,[contenteditable="true"],#languageSelect')) return;
      const v = tr(node.nodeValue);
      if (v !== node.nodeValue) node.nodeValue = v;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches('#languageSelect')) return;
      for (const a of attrs) {
        const v = node.getAttribute(a);
        if (v) { const next = tr(v); if (next !== v) node.setAttribute(a,next); }
      }
      for (const child of node.childNodes) visit(child);
    }
  }
  function init() {
    const select = document.getElementById('languageSelect');
    if (select) {
      select.value = lang;
      select.addEventListener('change', () => {
        try { localStorage.setItem(KEY, select.value); } catch (_) {}
        location.reload();
      });
    }
    document.documentElement.lang = lang;
    if (lang === 'en') visit(document.body);
    const observer = new MutationObserver(records => {
      if (lang !== 'en') return;
      for (const r of records) {
        if (r.type === 'characterData') visit(r.target);
        else for (const n of r.addedNodes) visit(n);
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();