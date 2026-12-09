/* Device-aware UI translations. Keeps the existing layout and controls intact. */
(() => {
  const KEY = 'mh3d.language';
  const device = (navigator.languages?.[0] || navigator.language || 'en').toLowerCase();
  const supported = ['en','tr','es','pt','ru','fr','id'];
  const detected = supported.find(x => device === x || device.startsWith(x + '-')) || 'en';
  let lang = detected;
  try {
    const saved = localStorage.getItem(KEY);
    if (supported.includes(saved)) lang = saved;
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

  const localeNames = {en:'English',tr:'Türkçe',es:'Español',pt:'Português',ru:'Русский',fr:'Français',id:'Bahasa Indonesia'};
  const localePhrases = {
    es:{
      'Karakter':'Personaje','Yüz & Saç':'Cara y cabello','Kıyafet':'Ropa','Hareket':'Animación','Aksesuar':'Accesorios','İstediğim karakter':'Mi personaje','Yazdığımdan karakteri oluştur':'Crear personaje a partir del texto','Rastgele karakter oluştur':'Crear personaje aleatorio','Görünüm tipi':'Apariencia','Yüz özellikleri':'Rasgos faciales','Göz rengi':'Color de ojos','Saç rengi':'Color de cabello','Kaş biçimi':'Forma de cejas','Kaş rengi':'Color de cejas','Takım':'Conjunto','Ayakkabı':'Zapatos','Şapka':'Sombrero','Alt (pantolon/şort)':'Parte inferior (pantalón/shorts)','Hareket ara…':'Buscar animaciones…','Hepsini seç':'Seleccionar todo','Hiçbirini seçme':'No seleccionar ninguno','Hepsini göster':'Mostrar todo','Süzmeyi aç':'Activar filtro','Kaydedilenler':'Guardados','Hazır karakterler':'Personajes predefinidos','Henüz kayıtlı karakter yok.':'Aún no hay personajes guardados.','Hakkında':'Acerca de','Menü':'Menú','Yaş':'Edad','Cinsiyet':'Género','Kilo':'Peso','Kas':'Músculo','Boy ayarı':'Altura','Ten':'Piel','Vücut':'Cuerpo','Yüzü sıfırla':'Restablecer rostro','Yüze odaklan':'Enfocar rostro','Kamerayı sıfırla':'Restablecer cámara','Karakteri kaydet':'Guardar personaje','Karakter hazır':'Personaje listo','Yok':'Ninguno','Standart':'Estándar','Otomatik':'Automático','Orijinal':'Original','Renk':'Color','Siyah':'Negro','Beyaz':'Blanco','Gri':'Gris','Kırmızı':'Rojo','Pembe':'Rosa','Mavi':'Azul','Yeşil':'Verde','Sarı':'Amarillo','Kahverengi':'Marrón','Kadın':'Mujer','Erkek':'Hombre','Genç':'Joven','Yaşlı':'Mayor','Çocuk':'Niño','Bebek':'Bebé','Kaydet':'Guardar','Önizleme:':'Vista previa:','Yükleniyor…':'Cargando…','Önce istediğin karakteri yaz':'Primero describe el personaje','Sil?':'¿Eliminar?'
    },
    pt:{
      'Karakter':'Personagem','Yüz & Saç':'Rosto e cabelo','Kıyafet':'Roupa','Hareket':'Animação','Aksesuar':'Acessórios','İstediğim karakter':'Meu personagem','Yazdığımdan karakteri oluştur':'Criar personagem a partir do texto','Rastgele karakter oluştur':'Criar personagem aleatório','Görünüm tipi':'Aparência','Yüz özellikleri':'Características faciais','Göz rengi':'Cor dos olhos','Saç rengi':'Cor do cabelo','Kaş biçimi':'Formato da sobrancelha','Kaş rengi':'Cor da sobrancelha','Takım':'Conjunto','Ayakkabı':'Sapatos','Şapka':'Chapéu','Alt (pantolon/şort)':'Parte inferior (calça/shorts)','Hareket ara…':'Pesquisar animações…','Hepsini seç':'Selecionar tudo','Hiçbirini seçme':'Não selecionar nenhum','Hepsini göster':'Mostrar tudo','Süzmeyi aç':'Ativar filtro','Kaydedilenler':'Salvos','Hazır karakterler':'Personagens predefinidos','Henüz kayıtlı karakter yok.':'Ainda não há personagens salvos.','Hakkında':'Sobre','Menü':'Menu','Yaş':'Idade','Cinsiyet':'Gênero','Kilo':'Peso','Kas':'Músculo','Boy ayarı':'Altura','Ten':'Pele','Vücut':'Corpo','Yüzü sıfırla':'Redefinir rosto','Yüze odaklan':'Focar no rosto','Kamerayı sıfırla':'Redefinir câmera','Karakteri kaydet':'Salvar personagem','Karakter hazır':'Personagem pronto','Yok':'Nenhum','Standart':'Padrão','Otomatik':'Automático','Orijinal':'Original','Renk':'Cor','Siyah':'Preto','Beyaz':'Branco','Gri':'Cinza','Kırmızı':'Vermelho','Pembe':'Rosa','Mavi':'Azul','Yeşil':'Verde','Sarı':'Amarelo','Kahverengi':'Marrom','Kadın':'Mulher','Erkek':'Homem','Genç':'Jovem','Yaşlı':'Idoso','Çocuk':'Criança','Bebek':'Bebê','Kaydet':'Salvar','Önizleme:':'Pré-visualização:','Yükleniyor…':'Carregando…','Önce istediğin karakteri yaz':'Descreva o personagem primeiro','Sil?':'Excluir?'
    },
    ru:{
      'Karakter':'Персонаж','Yüz & Saç':'Лицо и волосы','Kıyafet':'Одежда','Hareket':'Анимация','Aksesuar':'Аксессуары','İstediğim karakter':'Мой персонаж','Yazdığımdan karakteri oluştur':'Создать персонажа по описанию','Rastgele karakter oluştur':'Создать случайного персонажа','Görünüm tipi':'Внешность','Yüz özellikleri':'Черты лица','Göz rengi':'Цвет глаз','Saç rengi':'Цвет волос','Kaş biçimi':'Форма бровей','Kaş rengi':'Цвет бровей','Takım':'Комплект','Ayakkabı':'Обувь','Şapka':'Шляпа','Alt (pantolon/şort)':'Низ (брюки/шорты)','Hareket ara…':'Поиск анимаций…','Hepsini seç':'Выбрать всё','Hiçbirini seçme':'Снять выделение','Hepsini göster':'Показать всё','Süzmeyi aç':'Включить фильтр','Kaydedilenler':'Сохранённые','Hazır karakterler':'Готовые персонажи','Henüz kayıtlı karakter yok.':'Сохранённых персонажей пока нет.','Hakkında':'О приложении','Menü':'Меню','Yaş':'Возраст','Cinsiyet':'Пол','Kilo':'Вес','Kas':'Мышцы','Boy ayarı':'Рост','Ten':'Кожа','Vücut':'Тело','Yüzü sıfırla':'Сбросить лицо','Yüze odaklan':'Фокус на лице','Kamerayı sıfırla':'Сбросить камеру','Karakteri kaydet':'Сохранить персонажа','Karakter hazır':'Персонаж готов','Yok':'Нет','Standart':'Стандарт','Otomatik':'Автоматически','Orijinal':'Оригинал','Renk':'Цвет','Siyah':'Чёрный','Beyaz':'Белый','Gri':'Серый','Kırmızı':'Красный','Pembe':'Розовый','Mavi':'Синий','Yeşil':'Зелёный','Sarı':'Жёлтый','Kahverengi':'Коричневый','Kadın':'Женщина','Erkek':'Мужчина','Genç':'Молодой','Yaşlı':'Пожилой','Çocuk':'Ребёнок','Bebek':'Младенец','Kaydet':'Сохранить','Önizleme:':'Предпросмотр:','Yükleniyor…':'Загрузка…','Önce istediğin karakteri yaz':'Сначала опишите персонажа','Sil?':'Удалить?'
    },
    fr:{
      'Karakter':'Personnage','Yüz & Saç':'Visage et cheveux','Kıyafet':'Vêtements','Hareket':'Animation','Aksesuar':'Accessoires','İstediğim karakter':'Mon personnage','Yazdığımdan karakteri oluştur':'Créer un personnage à partir du texte','Rastgele karakter oluştur':'Créer un personnage aléatoire','Görünüm tipi':'Apparence','Yüz özellikleri':'Traits du visage','Göz rengi':'Couleur des yeux','Saç rengi':'Couleur des cheveux','Kaş biçimi':'Forme des sourcils','Kaş rengi':'Couleur des sourcils','Takım':'Tenue','Ayakkabı':'Chaussures','Şapka':'Chapeau','Alt (pantolon/şort)':'Bas (pantalon/short)','Hareket ara…':'Rechercher des animations…','Hepsini seç':'Tout sélectionner','Hiçbirini seçme':'Tout désélectionner','Hepsini göster':'Tout afficher','Süzmeyi aç':'Activer le filtre','Kaydedilenler':'Enregistrés','Hazır karakterler':'Personnages prédéfinis','Henüz kayıtlı karakter yok.':'Aucun personnage enregistré.','Hakkında':'À propos','Menü':'Menu','Yaş':'Âge','Cinsiyet':'Genre','Kilo':'Poids','Kas':'Muscles','Boy ayarı':'Taille','Ten':'Peau','Vücut':'Corps','Yüzü sıfırla':'Réinitialiser le visage','Yüze odaklan':'Centrer le visage','Kamerayı sıfırla':'Réinitialiser la caméra','Karakteri kaydet':'Enregistrer le personnage','Karakter hazır':'Personnage prêt','Yok':'Aucun','Standart':'Standard','Otomatik':'Automatique','Orijinal':'Original','Renk':'Couleur','Siyah':'Noir','Beyaz':'Blanc','Gri':'Gris','Kırmızı':'Rouge','Pembe':'Rose','Mavi':'Bleu','Yeşil':'Vert','Sarı':'Jaune','Kahverengi':'Marron','Kadın':'Femme','Erkek':'Homme','Genç':'Jeune','Yaşlı':'Âgé','Çocuk':'Enfant','Bebek':'Bébé','Kaydet':'Enregistrer','Önizleme:':'Aperçu :','Yükleniyor…':'Chargement…','Önce istediğin karakteri yaz':'Décrivez d’abord le personnage','Sil?':'Supprimer ?'
    },
    id:{
      'Karakter':'Karakter','Yüz & Saç':'Wajah & Rambut','Kıyafet':'Pakaian','Hareket':'Animasi','Aksesuar':'Aksesori','İstediğim karakter':'Karakter Saya','Yazdığımdan karakteri oluştur':'Buat Karakter dari Teks','Rastgele karakter oluştur':'Buat Karakter Acak','Görünüm tipi':'Penampilan','Yüz özellikleri':'Fitur Wajah','Göz rengi':'Warna Mata','Saç rengi':'Warna Rambut','Kaş biçimi':'Bentuk Alis','Kaş rengi':'Warna Alis','Takım':'Pakaian','Ayakkabı':'Sepatu','Şapka':'Topi','Alt (pantolon/şort)':'Bawahan (Celana/Shorts)','Hareket ara…':'Cari animasi…','Hepsini seç':'Pilih Semua','Hiçbirini seçme':'Jangan Pilih Apa Pun','Hepsini göster':'Tampilkan Semua','Süzmeyi aç':'Aktifkan Filter','Kaydedilenler':'Tersimpan','Hazır karakterler':'Karakter Siap Pakai','Henüz kayıtlı karakter yok.':'Belum ada karakter tersimpan.','Hakkında':'Tentang','Menü':'Menu','Yaş':'Usia','Cinsiyet':'Jenis Kelamin','Kilo':'Berat','Kas':'Otot','Boy ayarı':'Tinggi','Ten':'Kulit','Vücut':'Tubuh','Yüzü sıfırla':'Atur Ulang Wajah','Yüze odaklan':'Fokus ke Wajah','Kamerayı sıfırla':'Atur Ulang Kamera','Karakteri kaydet':'Simpan Karakter','Karakter hazır':'Karakter siap','Yok':'Tidak ada','Standart':'Standar','Otomatik':'Otomatis','Orijinal':'Asli','Renk':'Warna','Siyah':'Hitam','Beyaz':'Putih','Gri':'Abu-abu','Kırmızı':'Merah','Pembe':'Merah muda','Mavi':'Biru','Yeşil':'Hijau','Sarı':'Kuning','Kahverengi':'Cokelat','Kadın':'Perempuan','Erkek':'Laki-laki','Genç':'Muda','Yaşlı':'Lansia','Çocuk':'Anak','Bebek':'Bayi','Kaydet':'Simpan','Önizleme:':'Pratinjau:','Yükleniyor…':'Memuat…','Önce istediğin karakteri yaz':'Jelaskan karakter terlebih dahulu','Sil?':'Hapus?'
    }
  };

  const escapeRx = s => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const phraseList = Object.entries(phrases).sort((a,b) => b[0].length-a[0].length);
  const wordList = Object.entries(words).sort((a,b) => b[0].length-a[0].length);
  function tr(s) {
    if (lang === 'tr') return s;
    let out = s;
    if (lang === 'en') {
      for (const [a,b] of phraseList) out = out.split(a).join(b);
      for (const [a,b] of wordList) {
        const re = new RegExp('(^|[^\\\\p{L}\\\\p{N}])'+escapeRx(a)+'(?=$|[^\\\\p{L}\\\\p{N}])','giu');
        out = out.replace(re, (_,p) => p+b);
      }
      return out;
    }
    const dict = localePhrases[lang] || {};
    for (const [a,b] of Object.entries(dict).sort((a,b)=>b[0].length-a[0].length)) out = out.split(a).join(b);
    return out;
  }
  const attrs = ['placeholder','title','aria-label','aria-description','alt'];
  function visit(node) {
    if (lang === 'tr' || !node) return;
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
    let select = document.getElementById('languageSelect');
    if (!select) {
      const host = document.getElementById('languageBox') || document.getElementById('menuBody') || document.body;
      const wrap = document.createElement('div');
      wrap.id = 'languageBox';
      wrap.style.cssText = 'padding:8px 0 12px';
      const label = document.createElement('label');
      label.htmlFor = 'languageSelect';
      label.textContent = 'Language / Dil';
      label.style.cssText = 'display:block;margin:0 0 6px;color:var(--mut,#8b95a3);font-size:13px';
      select = document.createElement('select');
      select.id = 'languageSelect';
      for (const id of supported) {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = localeNames[id];
        select.append(option);
      }
      wrap.append(label, select);
      host.prepend(wrap);
    }
    if (select) {
      select.value = lang;
      select.addEventListener('change', () => {
        try { localStorage.setItem(KEY, select.value); } catch (_) {}
        location.reload();
      });
    }
    document.documentElement.lang = lang;
    if (lang !== 'tr') visit(document.body);
    const observer = new MutationObserver(records => {
      if (lang === 'tr') return;
      for (const r of records) {
        if (r.type === 'characterData') visit(r.target);
        else for (const n of r.addedNodes) visit(n);
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  }
  window.MH_I18N = { language: lang, translate: tr };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();