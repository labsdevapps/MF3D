# Make Human 3D
Android uygulaması: bebekten yaşlıya, kız/erkek 3D insan karakteri (tek gövde + MakeHuman hedefleri).

- Paket: `com.labsdevapps.makehuman3d`
- Lisans: AGPL-3.0 (kod). MakeHuman hedef/ağ verisi CC0 — bkz. NOTICE.md
- Veri üretimi: `tools/convert_makehuman.py` (MakeHuman deposundan)
- Derleme: GitHub Actions > Build APK > Artifacts

- Hareketler (kodla üretilir, APK'ya gömülü): Temel — bekleme, yürüme, koşma, zıplama, emekleme. GLB'ye yalnızca işaretlenenler yazılır.
- GLB: metre cinsinden, ayaklar y=0, iskelet+deri dahil; İndirilenler klasörüne kaydedilir.

Not: Gövdede yer tutucu giysi kaplaması vardır ve kapatılamaz (çocuk güvenliği). Gerçek giysiler sonraki aşamada.
- Yüz özellikleri (Görünüm tipi altında): göz rengi (7 renk), göz boyutu/açıklığı/aralığı/eğimi, kaş, burun, ağız, dudak, çene, yanak, kulak, alın, kafa genişliği. Göz küresi kodla üretilir ve GLB'ye yazılır.
- Ağız: diş (üst/alt), dil ve ağız boşluğu (tools/mouth, CC0) yüz özelliklerinde 'Ağız açıklığı' kaydırıcısıyla çene kemiğini açar; GLB'ye çene dönüşü ve ağız ağı yazılır.
- Kaş (12 biçim, 5 renk) ve kirpik (4 biçim): tools/hair (CC0), yüz özelliklerinde seçilir; GLB'ye yazılır.
- Saç (10 biçim, 6 renk): tools/hair/hair (CC0); kafa kemiğine bağlı, GLB'ye yazılır.
