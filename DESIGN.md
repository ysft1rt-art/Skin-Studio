# Skin Studio • Ajan tasarım rehberi

## En kısa yol

Yeni karakter için `generate_skin` kullan. Örneğin aşağıdaki çağrı katmanlı bir karakter oluşturur, tam önizleme ve 64×64 PNG yolunu birlikte döndürür.

```json
{"name":"Gece","model":"slim","style":"dark_streetwear","hair":"messy_black","eyes":"ice_blue","outfit":"oversized_hoodie","accessories":["chain","headphones"],"detail":"high","shading":"soft","export":true}
```

- Yalnızca `name` zorunlu. Varsayılan model Classic, stil `casual`. Diğer stiller `dark_streetwear`, `cyberpunk`, `gothic`, `minimal`, `formal`, `pastel` ve `forest`. Renkler #RRGGBB. `list_assets` saç, göz, kıyafet ve parça seçeneklerini verir.
- `generate_skin` varsayılan olarak iki açılı taslak döndürür. `render:false` görseli atlar. `preview:"full"` altı açı verir. `export:true` dosya yolunu döndürür ve açık bir önizleme tercihi yoksa tam önizlemeyi seçer. Aynı sürümü yeniden dışa aktarma.
- Örneğin `edit_character` için `{"id":12,"revision":1,"eyes":"#539863","hair":"long_wavy"}` kullan. Kimliği ve sürümü önceki yanıttan al. Yalnızca değişen ayarları gönder. `accessories:[]` aksesuarları kaldırır. Varsayılan önizleme değişen vücut parçalarını gösterir. Kilitler, elle düzenlenen pikseller ve bağımsız katmanlar korunur. Silinmiş bir karakter katmanına ihtiyaç duyulursa silmeyi geri al. İçe aktarılan veya eski projelerde `compose_skin` kullan.
- `preview_variants` kayıt yapmadan A–D taslaklarını ve ayarlarını verir. Ortak ayarları en üstte belirt. Kendi seçeneklerin için örneğin `{"skinTone":"#cd916a","options":[{"style":"forest"},{"style":"formal"}]}` gönder. B'nin tarifine A'nın saçını ekleyip `generate_skin` çağırabilirsin.
- `saved_asset` ile tek katmanı saklamak için `{"action":"save","id":12,"revision":1,"key":4,"name":"Dalga"}` gönder. Başka bir projeye eklemek için `{"action":"apply","id":21,"revision":2,"name":"Dalga"}` kullan. Adları `list_assets.saved` içinde bulabilirsin. `generate_skin` çağrısına `saved:["Dalga"]` ekleyerek yeni projede de aynı parçayı kullanabilirsin. Kol genişliği otomatik uyarlanır.
- Tek kişilik önden portrede `generate_skin` çağrısına yerel PNG veya JPEG dosyasının mutlak yolunu `reference` olarak ekle. Yan yana karşılaştırmayı incele. Renk ve kontrasttan tahmin edilen özellikler ışık, arka plan, kadraj ve ten tonuna duyarlıdır. `fallback` sabit kutu kullanıldığını belirtir. `regions` verirsen otomatik örnek listesi yerine bu kutular kullanılır. Etiketler `skin`, `hair`, `eyes`, `top`, `bottom`, `shoes`. Açıkça gönderilen ayarlar tahminlerden önceliklidir.

## Ajanın son teslimi

Tamamlanan skin için son `generate_skin`, `edit_character` veya `compose_skin` çağrısına `export:true` ekle. Başka bir işlemle bitirdiysen `export_skin` çağır. Taslak aşamasında dışa aktarma yapma. Kullanıcı yalnızca yerel kayıt isterse `localOnly:true` gönder.

Editörde otomatik yükleme açıksa son dışa aktarım MineSkin’e liste dışı yükleme yapar. Yanıtta `mineSkin.url` varsa bunu kullanıcıya tıklanabilir bağlantı olarak ilet. `mineSkin.error` varsa hatayı ve yerel PNG yolunu bildir. Aynı sürüm başarıyla yüklendiyse tekrar dışa aktarmak mevcut bağlantıyı döndürür.

## Piksel düzeyinde çalışırken

- Düzenleme isteğinde önce `list_projects` çağır, projenin `id` değerini bul ve `inspect_skin` ile `valid`, `warnings`, `locks` ve katmanları incele. Classic kolda ön yüz 4×12, Slim kolda 3×12'dir. Karakterin sağı ön görünümde ekranın soludur.
- Sıfırdan yeni tasarım için **`compose_skin` içinde `create: { name, model }`** kullanarak oluşturma + tasarım + 3×2 önizlemeyi **tek çağrıda** yapabilirsin.
- Bir parçanın tüm 6 yüzünü okumak için 6 ayrı `read_face` yerine **`read_part`** kullan (ASCII desen + ortak paletle çok daha az token harcar).
- Her değişiklikte kilitli (`locks`) parçalara dokunma. Kullanıcı izin vermeden kilit açma.

## Özel desen ve efektleri birleştirme

Birden fazla adımı tek atomik ve geri alınabilir sürümde uygulamak için `compose_skin` kullan:
- `create: { name, model, template? }` vererek `id` olmadan tek turda yeni proje açıp tasarlayabilirsin.
- `revision` opsiyoneldir (verilmezse son sürüm kullanılır); `key` verilmezse veya `"last"` verilirse en üstteki katman hedeflenir.
- `action: "human"` ile tek adımda ten, gerçekçi göz/kaş/ağız, saç, sakal, gözlük, günlük kıyafet ve ayakkabıyı tüm 6 yüze boşluksuz ve hue-shifted gölgelemeyle kurabilirsin.
- `action: "asset"` için `color`, `secondaryColor` ve `accentColor` desteklenir.
- `action: "paint"` içinde:
  - `band`: yatay şeritleri (`y`, `h`) tek seferde `sides` (ön/sağ/sol/arka) veya `all` yüzlere sarar (yaka, kemer, kol ağzı, ayakkabı, saç çizgisi için ideal).
  - `rect`, `fill`, `replace`: `part` için grup (`all`, `arms`, `legs`, `limbs`, `clothing`, `torso`) ve `face` için `"all" | "sides" | Face[]` kabul eder.
  - `copy_face`: bir yüzü diğerine (opsiyonel `mirror: true`) kopyalar.
  - `symmetry: true`: kol/bacak boyamalarını karşı uzva otomatik aynalar.
- `quantizeOuterAlpha: true`: Minecraft Java uyumu için dış katmandaki yarı saydam pikselleri temiz 0/255 alpha'ya yuvarlar.
- `preset`: `"overview"` (varsayılan 3×2: front, 3/4, back, rear, 0..7 cetvelli kafa ön, kafa 3/4), `"likeness"` (kafa odaklı 3×2: front/3/4/left/right/back + 0..7 cetvel + tam boy) veya `"sides"` (2×2: left/right/top/bottom). `background`: `"neutral"` (varsayılan — siyah saç ve beyaz kıyafet için en yüksek kontrast), `"dark"` veya `"light"`.

```json
{
  "create": { "name": "Portre", "model": "slim" },
  "preset": "likeness",
  "quantizeOuterAlpha": true,
  "steps": [
    {
      "action": "human",
      "spec": {
        "skinTone": "#d9a484",
        "hair": { "style": "side_part_right", "color": "#2f221b", "foreheadRows": 2 },
        "face": {
          "eyeStyle": "realistic_1px",
          "eyeColor": "#4c3628",
          "eyebrowStyle": "medium",
          "mouthStyle": "subtle",
          "facialHair": "stubble",
          "glasses": "round",
          "glassesColor": "#282830"
        },
        "top": { "style": "jacket_over_tee", "color": "#3a4d39", "secondaryColor": "#ebe7df", "sleeves": "long" },
        "bottom": { "style": "jeans", "color": "#2a3b55" },
        "footwear": { "style": "sneakers", "color": "#26282e", "soleColor": "#eceae4" }
      }
    },
    {
      "action": "effect",
      "key": "last",
      "effect": { "part": "clothing", "layer": "base", "style": "fabric", "strength": 24, "seed": 19 }
    }
  ]
}
```

## Gerçek Hayattaki Birinin Skinini Yapma (Likeness-First Protokolü)

8×8 Minecraft yüzünde fotoğrafı piksele küçültmek çamurlu sonuç verir; gerçek benzerlik **yapısal işaretlerden** gelir:

1. **Renkleri tahmin etme — `analyze_reference` kullan:**
   - Fotoğrafın mutlak `.png` / `.jpg` / `.jpeg` yolunu `analyze_reference` aracına ver.
   - Araç beyaz dengesi kalibreli `calibratedHex` ve her bölge için hue-shifted 5 tonlu piksel paleti (`highlight`, `light`, `base`, `shadow`, `deep`) + `.2/.4/.6/.8` ızgaralı önizleme döndürür.
   - Gerekirse ızgaraya bakıp `regions` ile kesin `skin`, `hair`, `eyes`, `top`, `bottom`, `shoes` kutularını tekrar örnekle.
2. **Çizmeden önce 2–3 imza özelliği belirle:**
   - Kol modeli (`classic` 4px vs `slim` 3px), alın yüksekliği (`foreheadRows: 1 | 2 | 3`), saç ayrım yönü/dokusu, kaş kalınlığı, göz stili (gerçekçi yüz için `realistic_1px` veya `realistic_2px`, anime yerine), sakal/bıyık, gözlük çerçeve biçimi ve kıyafet katmanları.
3. **`human` tabanıyla tek seferde kur, `preset: "likeness"` ile denetle:**
   - Yakın kafa önizlemesindeki **`0..7` piksel cetveline** bakarak saç perçeminin gözleri kapatıp kapatmadığını, favori/sakal/gözlük sapının yan yüzlere (`left`/`right`) düzgün sarılıp sarılmadığını kontrol et.
   - Gerekiyorsa cetvelden tam `(x, y)` okuyup tek rötuş turu yap.

## Katmanlar, Malzemeler ve Gölgelendirme

- Tasarım sayfası `key` ile, Minecraft yüzeyi `layer` (`base` / `outer`) ile belirtilir. `key=0` orijinal pikselleri taşır. Yeni giysi, saç ve aksesuarı ayrı katmanda tutmak geri almayı kolaylaştırır. Tekil katman yönetimi için `design_layer`, çoklu adımlar için `compose_skin` kullan.
- Tüm efektler hue-shifted tonlama ve 3D sürekli koordinat kullanır:
  - `autoShade`: slim-kol uyumlu ve çene altı/iç kol/iç bacak anatomik AO içerir (%35–55 iyi başlangıçtır).
  - `skinShade`: ten rengini grileştirmeden sıcak alt tonda gölgeler (%20–35).
  - `fabric` / `denim` (%20–35), `leather` (%25–35), `metal` (%50–70), `hair` (%25–40), `recolor` (gölgeyi koruyarak renk değiştirme).
- Aynı alana onayladığın bir efekti yanlışlıkla iki kez uygulama.
- `list_assets` ile tüm hazır saç, göz, günlük giysi, sakal/gözlük/şapka parçalarını ve `humanOptions` listesini görebilirsin.

## Teslim Kontrolü

1. `valid:true` ve `errors:[]` değerlerini doğrula. `warnings` görsel kontrol gerektirir. `suggestions` isteğe bağlı stil önerileridir. `repair_skin` kilitsiz bölgelerde kayıp ana pikselleri önceki sürümde opaksa geri yükler ve dış katmanda ara saydamlıkları yuvarlar. Düzeltme ayrı bir katmana kaydedilir.
   - Ana katmanda saydam piksel (`nonOpaqueBase`) olmamalı.
   - Dış katmanda yarı saydam piksel varsa `quantizeOuterAlpha: true` uygula.
   - Boş şablon rengi (`#dad6f6`) kalmış iç yüz, gölgesiz tek renk ana yüz veya gözü kapatan dış saç kalmamalı.
2. `render_skin` ile `preset: "overview"` (ve portrelerde `preset: "likeness"`) görsel olarak kontrol et; gerekirse `preset: "sides"` ile alt/üst/yan yüzlere bak.
3. Henüz PNG yolu almadıysan `export_skin` ile son sürümü kaydet ve dosya yolunu, kol modelini, öne çıkan detayları kullanıcıya bildir.
