# Skin Studio

Minecraft için 64×64 Classic ve Slim skinler tasarla, modeli 3B olarak incele ve PNG olarak indir. Projelerin bilgisayarında saklanır. İstersen bir yapay zekâ ajanı bağlayıp yaptığı değişiklikleri editörde canlı izleyebilirsin.

[Windows sürümleri](https://github.com/ysft1rt-art/Skin-Studio/releases) · [Ajan bağlantısı](CONNECT.md) · [Tasarım rehberi](DESIGN.md) · [Teknik rehber](TEKNIK.md)

![Skin Studio’da Mor Gece projesinin 3B önizlemesi, yüzeyleri ve renk paleti](docs/skin-studio.png)

## İlk kullanım

1. [GitHub sürümlerinden](https://github.com/ysft1rt-art/Skin-Studio/releases) Windows x64 kurulum dosyasını indir ve çalıştır.
2. Skin Studio’yu aç. Ajan seçim ekranında kullanacağın ajanları seç veya **Şimdilik atla** ile devam et.
3. Örnek projede modeli sürükleyerek döndür. Fare tekerleğiyle yakınlaştır, **Shift** tuşunu basılı tutup sürükleyerek kaydır.
4. Soldan bir vücut parçası seç. **Ana** ve **Dış** katmanları incele, yürüyüşü görmek için oynat düğmesine bas.
5. **PNG indir** ile dosyayı bilgisayarına kaydet. Paylaşmak istersen **MineSkin** üzerinden yükleyebilirsin. Varsayılan **Liste dışı** seçeneğinde bağlantıyı bilenler skini görebilir.

## Hızlı karakter oluştur

Üst çubuktaki **+** düğmesine, ardından **Karakter oluştur** seçeneğine bas. Projeyi adlandır, Classic veya Slim seç. Sekiz stilden biriyle başla. Renkleri ve parçaları değiştirirken kaydırıcıyla modeli döndürebilirsin. **Rastgele** yeni bir görünüm önerir. **Varyasyonlar** dört taslağı yan yana gösterir. Yalnızca **Oluştur** ile seçtiğin karakter kaydedilir.

Bu şekilde veya `generate_skin` ile oluşturduğun karakteri klasör simgesinden **Proje → Karakteri düzenle** ile tekrar açabilirsin. Elle boyadığın pikseller ve kendi eklediğin katmanlar korunur. Stil düğmeleri yeni bir kombinasyon seçer. Tek parçayı değiştirmek için ilgili açılır menüyü kullan.

Seçili tasarım katmanını **Proje → Parça kütüphanesi** üzerinden adlandırıp kaydet. Başka bir projede aynı menüden parçayı seçip **Parçayı ekle** düğmesine bas. Classic ve Slim arasında geçişte kol genişliği uyarlanır. Bir piksel inceliğindeki desenleri dönüşümden sonra kontrol et.

## Elle düzenle

**Kalem** aracını ve rengini seç. 3B modelde, 2B haritada veya soldaki yüzey ızgarasında tıkla ya da sürükle. **Damlalık** renk alır ve kaleme döner. **Silgi** seçili tasarım katmanındaki pikselleri şeffaflaştırır. Alttaki renkler görünebilir.

**Katmanlar** listesinden üzerinde çalışacağın tasarımı seç. 3B modelde **Yüzey → Ana / Dış** seçimi hangi yüzeye çizileceğini belirler. 2B haritada doğrudan tıkladığın alan düzenlenir. Modeli döndürmek için **Gezin** aracına geç.

**Kova** seçili katmandaki aynı renkte bitişik pikselleri tek yüzey içinde doldurur. **Gölgele** görünür rengi konumuna göre açar veya koyulaştırır. **Simetri** kolları ve bacakları karşı uzva aynalar. **Seç ve kopyala** ile tek yüzeyde bir dikdörtgen sürükle, ardından hedefin sol üst pikseline tıkla. Seçim şeffaf pikselleri de kopyalar.

Kalem için B, kova için G, silgi için E, damlalık için I, gölgeleme için S ve gezinme için V tuşunu kullan. Ctrl+C seçim aracını, Ctrl+V yapıştırma aracını açar.

Her çizgi otomatik kaydedilir. **Ctrl+Z** ve **Ctrl+Y** ortak proje geçmişinde geri ve ileri gider. Ajanın yaptığı değişiklikler de bu geçmişe dahildir.

## Bir ajanla tasarla

**Ajanlar** menüsünde Codex, Claude Code, Antigravity, Cursor, Pi, Kimi Code, DeepSeek Harness, Gemini CLI, OpenCode veya Hermes Agent için **Bağla** ve ardından **Test et** düğmesine bas. Ajanı yeniden başlatıp yeni bir sohbette şu örneği dene.

> Skin Studio’da “Yıldız” adında yeni bir Classic proje oluştur. Mor bir ceket tasarla ve ceketin arkasına küçük, beyaz bir yıldız ekle. Ön ve arka görünüşü göster.

Tek çağrıda karakter ve PNG için şu isteği deneyebilirsin.

> generate_skin ile Gece adında Slim bir karakter yap. Koyu sokak stili, buz mavisi gözler, bol kapüşonlu ve kulaklık kullan. PNG'yi de kaydet.

Ajan, editörle aynı proje dosyalarına yerel MCP sunucusu üzerinden erişir. Editör kapalıyken de çalışabilir. Bağlantı için [kurulum rehberine](CONNECT.md), daha ayrıntılı tasarım örnekleri için [tasarım rehberine](DESIGN.md) bakabilirsin.

## Ajanın MineSkin bağlantısını al

Üst çubuktaki **MineSkin** düğmesine bas ve **Ajan skini tamamlayınca MineSkin’e yükle** seçeneğini işaretle. Varsayılan olarak kapalıdır. Tercih aynı veri klasöründeki tüm projeler için kaydedilir. Editör kapalıyken de geçerlidir.

Ajan son PNG’yi dışa aktardığında Skin Studio dosyayı yerel olarak kaydeder ve proje adıyla MineSkin’e **liste dışı** yükler. Bağlantıyı bilenler skini görebilir. Ajan bağlantıyı sohbet yanıtında paylaşır. Güncel sürümün bağlantısını MineSkin penceresinden de açabilir veya kopyalayabilirsin.

Taslaklar, önizlemeler ve editördeki **PNG indir** düğmesi otomatik yüklemeyi başlatmaz. Elle yükleme için seçtiğin görünürlük otomatik yüklemeyi değiştirmez. Yükleme başarısız olursa yerel PNG korunur. Özelliği kapatmak önceki paylaşımları silmez.

## Projeler ve yedekler

Üst çubuktaki **klasör simgesi** proje yönetimini açar.
Üst çubuktaki **proje menüsünde** her projenin yanındaki arşiv simgesiyle
projeyi listeden kaldırabilirsin. Arşivlenen projeler tüm geçmişiyle birlikte
veri klasöründe saklanır, ajan listesinden çıkar ve istediğin zaman geri
alınabilir. Çöp kutusu simgesiyle onay vererek de silebilirsin; silmeden önce
otomatik yedek alınır.

| Yapmak istediğin işlem | Nereden yapılır? |
| --- | --- |
| Projeyi yeniden adlandır veya çoğalt | **Proje** |
| Projeyi arşivle (listeden kaldır, sonra geri al) | Proje menüsündeki **arşiv simgesi** veya **Proje** |
| Projeyi doğrudan sil (önce yedek alınır) | Üst çubuktaki **proje menüsü** |
| Önceki bir sürümü ayrı bir projeye kopyala | **Geçmiş** |
| Arşivlenen projeyi geri al veya kalıcı olarak sil | Proje menüsünün altındaki **Arşiv** satırı veya **Arşiv** sekmesi |
| Yedek oluştur veya yedekteki projeleri kopya olarak geri yükle | **Yedekler** |
| Sürümü ve veri klasörünü gör, güncellemeleri denetle | **Hakkında** veya sol üstteki **Skin Studio** logosu |

**Hakkında** sayfasında güncelleme kipini seçebilirsin. Varsayılan olarak masaüstü uygulaması açılışta ve altı saatte bir yeni sürümü denetler, indirir ve kapanışta sessizce kurar. Yalnızca bildirim almak için **Otomatik denetle**, kendin kontrol etmek için **Elle denetle** seçeneğini kullan. Tarayıcıda kurulumu kendin başlatman gerekir. Özel veri klasöründe otomatik kurulum kapalıdır.

Uygulama veya MCP sunucusu çalışırken günlük yedek alınır. Son 14 otomatik yedek saklanır. Başka bir diske tam yedek almak için uygulamayı ve bağlı ajanları kapatıp **Hakkında** sayfasındaki veri klasörünü kopyala.

## Kaynak koddan çalıştırma

Windows’ta Node.js 24.12 veya üzeriyle proje klasöründeki `Skin Studio.cmd` dosyasına çift tıkla. Komut satırını tercih edersen PowerShell’de şu komutları çalıştır.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

[Editörü tarayıcıda aç](http://127.0.0.1:37164). Terminal açık kaldığı sürece yerel sunucu çalışır.

Veri taşıma, projeye özel MCP ayarları, testler ve Windows paketi oluşturma adımları [teknik rehberde](TEKNIK.md) yer alıyor. Ajan logoları [Lobe Icons](https://github.com/lobehub/lobe-icons) paketinden gelir.
