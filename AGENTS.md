# Skin Studio (MCP Skin Editor) — Beyin

Codex ve Antigravity için ortak kayıt düzeni

- Kullanıcı hafızayı kapattıysa Beyin'i kullanma. [kaydetme] veya [nosave] varsa yazma. Salt okunur inceleme ve soru-cevap için kayıt oluşturma.
- SessionStart içindeki Beyin CLI komutunu kullan. Kanca yoksa Windows'ta py -3.13 -X utf8 -B E:/Beyin/beyin.py ile çalış. Proje geçmişi gerektiğinde context "MCP Skin Editor" sorgusuna işin konusunu ekle. İlgili notları note-read ile oku ve güncel proje durumuyla doğrula.
- Tamamlanan anlamlı değişiklikleri ve kalıcı kararları Türkçe özetle. İlgili dosyaları, varsa yapı koordinatları ve yerleşimi, doğrulama sonuçlarını ve açık işleri belirt. Sırları ve konuşma dökümlerini kaydetme.
- Yeni konu için note-create --file - komutuna UTF-8 JSON ver. source alanı knowledge/concepts/ altında mcp-skin-editor- önekli benzersiz bir .md yolu, text alanı Markdown metni olsun. Aynı konuyu güncellerken note-read ile alınan sha256 değerini expected_sha256 olarak verip note-edit kullan. Çakışmada yeniden oku. knowledge/index.md içine eksik bağlantıyı aynı yöntemle bir kez ekle.
- Kaydı geri okuyup doğrula. Ardından receipt --harness ISTEMCI --session OTURUM --event-id BENZERSIZ_ID --summary "Özet" --ref NOT_YOLU çalıştır. İstemci codex veya antigravity, oturum kancadaki Receipt session değeridir. Kanca yoksa oturuma özgü tek bir UUID kullan. Tekrar denemede aynı olay kimliğini koru. Hataları bildir.

## Git

Her değişiklikten sonra `main` dalına commit atılmalıdır.
