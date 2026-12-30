# Skin Studio teknik rehberi

[Başlangıç rehberine dön](README.md)

## Başlatma

Windows'ta `Skin Studio.cmd` dosyasına çift tıkla. Açılan terminali kapatınca o terminalde çalışan sunucu kapanır. Sunucu zaten açıksa başlatıcı editörü yeniden açar.

Kaynak koddan kurulum ve derleme için proje dizininde çalıştır.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

[Web arayüzü](http://127.0.0.1:37164) yalnızca bu bilgisayarda dinler. Masaüstü sürümü kendi boş portunu seçer. Pencereyi kapattığında sunucusu da kapanır. Ajanların başlattığı stdio MCP işlemleri bağımsız çalışır.

## Projeler ve yükseltme

EXE, kaynak kod ve tüm kullanıcı bağlantıları varsayılan olarak `%USERPROFILE%\AppData\Local\Skin Studio\studio-data` klasörünü kullanır. Özel test profili için `SKIN_STUDIO_DATA` değişkenine ayrı bir mutlak yol ver. Bu durumda otomatik eski veri aktarımı devre dışı kalır.

Güncellemeden önce çalışmanı kaydet ve Skin Studio penceresini kapat. Mevcut sürümü kaldırmadan yeni kurucuyu aynı klasörde çalıştır. 0.6.1 ve üzerindeki kurucular, SHA-256 değeri aynıysa açık MCP oturumlarının kullandığı `node.exe` dosyasını korur. Dosya değişmişse ve kullanımda ise ilgili ajanları kapatıp yeniden dene. Yeni MCP araçlarını kullanmak için güncellemeden sonra ajan bağlantısını yeniden başlat. Kurulum günlüğü `%TEMP%` klasöründe `Setup Log` adıyla bulunur.

Kurulu uygulama ilk çalıştırıldığında önceki kurulumun `studio-data` klasörünü yedekleyip içe aktarır. Kaynak sürüm ayrıca proje dizini ve `release/app` içindeki eski verileri ilk çalıştırmada bir defa taşır. Her kaynak için tüm projeler yeni kimliklerle eklenir. Aynı adlı kayıtlar, tasarım katmanları, geçmiş, kilitler ve orijinal dosyalar korunur. İçe ve dışa aktarılan dosyalar çakışırsa kopyaya yeni ad verilir. Aktarımdan sonra ajanları yeniden başlat ve proje kimliklerini `list_projects` ile yenile.

## Projeye özel MCP bağlantısı

`node setup-mcp.mjs` bu klasöre özel bağlantı dosyalarını üretir. Mevcut dosyalar korunur. Başka bir klasöre taşırsan çıktıdaki mutlak yolları kontrol et.

| İstemci | Yerel dosya | Kontrol |
|---|---|---|
| Codex | `.codex/config.toml` | `codex mcp get skin-studio` |
| Claude Code | `.mcp.json` | `claude mcp get skin-studio` |
| Antigravity | `.agents/mcp_config.json` | Proje içindeki `/mcp` görünümü |

İstemciyi bu proje klasöründe yeni oturumla aç. İlk kullanımda istemci güven veya sunucu onayı isteyebilir. MCP süreci doğrudan `node src/mcp.ts` üzerinden stdio ile başlatılır. Web editörünün açık olması gerekmez.

### Ajan için kullanım

Yeni karakterlerde `generate_skin`, kısmi değişikliklerde `edit_character` kullan. Katman ayarları sürüme bağlı `artwork` içinde tutulur. Kullanıcının kaydettiği parçalar yerel `settings` tablosundadır. Proje kopyalama ve yedekten proje geri yükleme, bu ortak parça arşivini taşımaz. [Tasarım rehberi](DESIGN.md) tüm hızlı çağrıları örnekler. Aşağıdaki yöntem düşük seviyeli düzenlemeler içindir.

1. `list_projects` ile projeyi bul. Alternatif olarak `create_skin` ile `blank` veya `violet` şablonundan başla. `import_skin` için `imports` içindeki dosya adını veya mutlak PNG yolunu ver.
2. `inspect_skin` için `geometry: true` ver. `read_face` ile ham pikselleri incele. Sağ ve sol karaktere göredir. Her yüzeyde (0,0) sol üst köşedir. `base` ile `outer` ayrı yüzeylerdir.
3. `apply_operations` ile 1–256 işlemi tek sürüm olarak gönder. `pattern` satırlarında nokta mevcut pikseli korur. Ayrıca `pixels`, `fill`, `flood`, `mirror`, `replace` desteklenir. Renkler #RRGGBB veya #RRGGBBAA. Silme için #00000000 kullan.
4. `set_locks` tüm kilit listesini değiştirir. Kilitli bölgeleri kullanıcı istemeden açma. `history` ile undo veya redo uygula. Sürüm çakışmasında projeyi yeniden incele.
5. `render_skin` ile ön, arka, yan ve çapraz görünüşleri kontrol et. `focus` tek parçayı gösterir. `inspect_skin` ile ana katmanı doğrula, `export_skin` ile PNG kaydet.

Örnek tek işlem paketi, gövdenin arkasına beş piksellik bir işaret ekler. Gerçek id ve revision değerlerini okuyarak kullan.

```json
{
  "id": 1, "revision": 1,
  "operations": [{
    "op": "pattern", "part": "body", "face": "back", "layer": "outer",
    "x": 2, "y": 3, "rows": [".A.", "ABA", ".A."],
    "palette": {"A": "#B99CFF", "B": "#FFFFFF"}
  }]
}
```

### Komut satırı

Yerleşik MCP bağlantısı olmayan oturumlarda aynı sunucuya yerel istemci ile erişilebilir.

```powershell
node cli.mjs tools
node cli.mjs list_projects
'{"id":1,"geometry":true}' | node cli.mjs inspect_skin -
'{"id":1,"views":["front","back","threeQuarter"]}' | node cli.mjs render_skin -
```

Veriler `studio-data/studio.sqlite` dosyasında, CLI önizlemeleri `previews` ve MCP çıktıları `exports` altındadır. Yedek almak için tüm stüdyo işlemlerini kapatıp studio-data klasörünün tamamını kopyala. Alternatif klasör için tüm süreçlerde aynı mutlak `SKIN_STUDIO_DATA` yolunu tanımla.

## Test

`npm.cmd run check`, `npm.cmd test`, `npm.cmd run build` ve ardından `npm.cmd run test:ui` çalıştır. Arayüz testi Edge kullanır ve ayrı bir test veritabanı açar.

Yerel hız ölçümü için `node tests/benchmark.ts` çalıştır. Ayrı bir geçici veritabanı ve açık bir MCP bağlantısıyla dört ısınma turunun ardından iki önizleme kipinde yirmişer kez katmanlı karakter oluşturur. Modelin yanıt üretme ve istemcinin açılma süresi ölçüme dahil değildir.

## Masaüstü paketi

[Ajana yönelik tasarım rehberi](DESIGN.md) koordinat, parça, efekt ve MCP örneklerini içerir.

Windows x64 masaüstü paketini üretmek için Rust MSVC, Windows SDK, Inno Setup 6 ve Node.js ile `npm.cmd run desktop` çalıştır. Uygulama Windows WebView2 Runtime kullanır. Sürüm kaynağı `package.json` içindeki version alanıdır. `npm.cmd run version:sync` yerel sürüm bilgilerini eşitler. Kurulum dosyası `release/Skin-Studio-<sürüm>-Setup.exe` altında üretilir. `npm.cmd run test:desktop` geçici kurulumda WebView2, yeniden kurulum, MCP ve çökme kurtarma kontrollerini çalıştırır. Windows'ta PowerShell 7 gerekir.

## Sınırlar

Özel ortografik yazılım çizicisi oyun içi ışığı ve yarı saydam yüzeyleri yaklaşık gösterir. 64×32 dönüştürme ve HD skin desteği yoktur.
