# Skin Studio ile bir ajanı bağlama

Windows'ta Ajanlar ekranından bir istemci seçip Bağla düğmesine bas. Bu işlem yalnızca seçilen istemcinin kullanıcı ayarlarını günceller. Projeye özel ayarlar öncelikli olabilir. İstemci yerel MCP araçlarını kullanmak için senden ayrıca izin isteyebilir.

Test et komutu kaydı doğrular, stüdyonun MCP sunucusunu başlatır ve araç listesini ve proje okuma işlemini kontrol eder. Son adımda ilgili ajanda yeni sohbet açıp “skin-studio üzerinden list_projects çağır” de. Stüdyo penceresi kapalıyken de çalışır. Çöp kutusu yalnızca eşleşen kaydı kaldırır. Başka bir kurulumun kaydıyla çakışma varsa o kurulumun Ajanlar ekranından kaydı kaldır.

## Ajana söylenecek örnek

> Windows bilgisayarımdaki Skin Studio'yu kullandığım bu ajana bağla. Kurulum yolunu HKCU\Software\Skin Studio altındaki InstallDir değerinden öğren. CONNECT.md rehberini oku, sadece bu istemci için kullanıcı bağlantısını kur ve test et. Çakışan bir kayıt varsa üzerine yazma.

Taşınabilir sürümde veya kayıt defterine erişim yoksa Ajanlar → Talimatı kopyala ile geçerli yolları içeren komutu al. İstemcinin bilgisayarda komut çalıştırma yetkisi gerekir.

## Yerel ajan için kurulum

Yalnızca kullanıcının seçtiği istemciyi yapılandır. Adlar codex, claude, antigravity, cursor, pi, kimi, deepseek, gemini, opencode ve hermes. Aşağıdaki PowerShell örneği Antigravity içindir. Önce dizini doğrula. Kullanıcının onaylamadığı izin veya güven ayarlarını değiştirme.

```powershell
$dir = Get-ItemPropertyValue -LiteralPath 'HKCU:\Software\Skin Studio' -Name InstallDir
$node = Join-Path $dir 'node.exe'
$helper = Join-Path $dir 'src\connect.mjs'
& $node $helper status antigravity
& $node $helper connect antigravity
& $node $helper test antigravity
```

Komut JSON satırı ve işlem çıkış kodu döndürür. Başarılı bağlantı için ok=true ve state=configured beklenir. Hata halinde diğer ayarları değiştirme. Aynı komutu tekrar çalıştırmak kayıt çoğaltmaz. Bağlantıyı kaldırmak için kullanıcı isteğiyle remove çalıştır. Kurulum klasöründe node.exe setup-mcp.mjs connect codex da aynı işlemi yapar. Kaynak projede node src/connect.ts kullan.

Stüdyo, istemcinin açıldığını ya da yetki verdiğini uzaktan tespit etmez. Bağlantıdan sonra yeni oturum başlat veya istemcinin MCP listesini yenile. Codex, Cursor ve OpenCode MCP ayarlarında; Claude Code, Kimi Code, Gemini CLI ve Pi komut satırında /mcp ile; Hermes Agent için `hermes mcp list`; DeepSeek Harness için `dsh --profile web --dump-config` çıktısıyla kaydı doğrula. Yerleşik araç görünüyorsa list_projects çağır. Tasarım için get_design_guide kullan. Özel istemciler için Ajanlar ekranındaki JSON'u mevcut mcpServers nesnesine birleştir.

## Kullanıcı ayarları

- Codex için CODEX_HOME veya ~/.codex/config.toml
- Claude Code için ~/.claude.json içindeki kullanıcı kapsamı
- Antigravity için ~/.gemini/config/mcp_config.json
- Cursor için ~/.cursor/mcp.json
- Pi için ~/.pi/agent/mcp.json (PI_CODING_AGENT_DIR)
- Kimi Code için ~/.kimi-code/mcp.json (KIMI_CODE_HOME)
- DeepSeek Harness için ~/.dsh/cordis.patch.yml (DSH_HOME)
- Gemini CLI için ~/.gemini/settings.json
- OpenCode için ~/.config/opencode/opencode.json (OPENCODE_CONFIG)
- Hermes Agent için ~/.hermes/config.yaml (HERMES_HOME)

Yardımcı yalnızca kendi skin-studio kaydını yazar. Bağlantı kaldırıldığında boş yapılandırma dosyası kalabilir. Projeler varsayılan olarak tüm bağlantılar için `%USERPROFILE%\AppData\Local\Skin Studio\studio-data` içinde saklanır. Kullanıcı kaydıyla aynı adlı proje yapılandırması da varsa `list_projects` çıktısındaki imports klasörünü doğrula. Özel `SKIN_STUDIO_DATA` yolu testler içindir. Güncellemeden sonra yeni süreçler aynı kurulum yolundaki MCP sürümünü kullanır. Açık ajan oturumlarını yenile. İstemciye göre bu araçlar yerel tasarımları okuyabilir ve değiştirebilir. Yalnızca güvendiğin ajanları bağla.
