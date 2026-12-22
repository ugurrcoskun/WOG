# WOG için Glasscn kaynakları

[Glasscn kurulum kılavuzundaki](https://glasscn.app/docs/installation) [resmî bileşen dizini](https://glasscn.app/r/registry.json) 22 Aralık 2026 tarihinde kullanıldı. Kaynaklar [Tim Mikeladze’nin glasscn projesinden](https://github.com/TimMikeladze/glasscn) alınmıştır. [MIT lisansının](https://github.com/TimMikeladze/glasscn/blob/main/LICENSE) tam metni ve telif bildirimi [components/glass/LICENSE](../components/glass/LICENSE) dosyasındadır. Dağıtımlarda bu bildirimi koruyun.

## Kaynaklar ve yerleşim

Kaynak kodu [components/glass](../components/glass) içinde yereldir. Uygulama çalışırken Glasscn sitesine veya harici bir stil sunucusuna istek göndermez. Bileşenlerin dizindeki adlarıyla yerel dosya adları eşleşir. Örneğin [dock.json](https://glasscn.app/r/dock.json) içindeki `files[].content`, `dock.tsx` dosyasının kaynağıdır.

| Alan | Dizindeki kayıtlar |
| --- | --- |
| Stil ve renkler | [glass-style](https://glasscn.app/r/glass-style.json), [theme-system](https://glasscn.app/r/theme-system.json) |
| Optik katman | [glass-effects](https://glasscn.app/r/glass-effects.json), [glass-optics](https://glasscn.app/r/glass-optics.json), [glass](https://glasscn.app/r/glass.json), [liquid-glass](https://glasscn.app/r/liquid-glass.json) |
| Gezinme | [dock](https://glasscn.app/r/dock.json), [sidebar](https://glasscn.app/r/sidebar.json), [navigation-bar](https://glasscn.app/r/navigation-bar.json) |
| Paneller ve içerik | [sheet](https://glasscn.app/r/sheet.json), [dialog](https://glasscn.app/r/dialog.json), [card](https://glasscn.app/r/card.json), [item](https://glasscn.app/r/item.json) |
| Kontroller | [calendar](https://glasscn.app/r/calendar.json), [button](https://glasscn.app/r/button.json), [segmented-control](https://glasscn.app/r/segmented-control.json), [tabs](https://glasscn.app/r/tabs.json) |
| Yardımcılar | [use-sliding-indicator](https://glasscn.app/r/use-sliding-indicator.json), [use-glass-pointer](https://glasscn.app/r/use-glass-pointer.json), [scroll-edge](https://glasscn.app/r/scroll-edge.json), [search-field](https://glasscn.app/r/search-field.json), [glass-portal](https://glasscn.app/r/glass-portal.json), [background-extension](https://glasscn.app/r/background-extension.json), [glass-transitions](https://glasscn.app/r/glass-transitions.json), [spinner](https://glasscn.app/r/spinner.json), [separator](https://glasscn.app/r/separator.json) |

## Yerel uyarlamalar

- Yardımcı modüller de bileşenlerle aynı klasördedir. Dizin içindeki bağımlılıklar göreli yollar kullanır. `glass-style` kaydından `glass-variants.ts` ile `glass-cn.ts` gelir. İkincisi, özel boyut ve köşe sınıflarını birleştirmek için `cn/config` kullanır.
- `glass-style.css`, kayıtlardaki `cssVars` ve `css` alanlarından oluşturuldu. Tailwind 4 için `@theme inline`, açık ve koyu tema değişkenleri, malzeme sınıfları, hareket ve erişilebilirlik kurallarını içerir. WOG’un mevcut `--muted` metin rengiyle çakışmaması için dolgu rengi `--glass-muted-surface` adını alır. Standart shadcn renklerinin eksik olduğu yerlerde Glasscn etiket ve dolgu renkleri kullanılır.
- Varsayılan erişilebilirlik etiketleri ve kapatma metinleri Türkçeye çevrildi. Birleşik düğmelerin arasındaki dikey kenarlık kaldırıldı. Örnek yorumlarda görsel açıklaması belirtildi.
- `GlassEffects` belge başına tek bir çalışma örneği paylaşır. Destekleyen Chromium sürümlerinde yerel Canvas ve SVG kırılma filtresi kullanılır. Diğer tarayıcılarda CSS malzemesi korunur. WOG’daki açık önizleme tercihi yalnızca azaltılmış saydamlık ayarını geçersiz kılabilir. Yüksek karşıtlık ve zorunlu renkler ayrı kalır.

Güncelleme sırasında dizindeki `registryDependencies` zincirini izleyin. Dizin bağlantıları zaman içinde değişebilir. Yerel uyarlamaları, lisansı ve sürüm kilidini koruyun. Yeniden derleyip klavye odağı, panel kapatma, koyu görünüm, azaltılmış saydamlık ve dar ekran akışlarını doğrulayın.


## WOG arka planı

[Optik cam dokusu](../public/materials/wog-optical-glass.webp), konuşmadaki mobil tasarım referansından esinlenilerek yerleşik ImageGen aracıyla üretildi ve WebP olarak sıkıştırıldı. WOG bu görseli dekoratif arka plan olarak uygular. Gezinme, kartlar ve formlar etkileşimli Glasscn bileşenleridir.

[Yatay cam dokusu](../public/materials/wog-application-glass.webp), Başvurular ve Sohbet arşivi için aynı araçla üretildi. Gümüş ve buz mavisi kırılmalar ekranın üst ve alt kenarında toplanır. Arka plan, metin ve kontrolleri HTML olarak sunan bu iki rotada geniş ekranlara uygulanır.

Üretim istemi

> Create an original texture asset to sit behind live WOG web app glass controls. Abstract optical glass wallpaper only, portrait 2:3. Use the attached image strictly as inspiration for the translucent icy blue and faint periwinkle glass refraction. A single broad clear curved meniscus sweeps from the upper left to upper right, a second softly crops into the lower left, with believable thick curved edges, silver-white specular caustics and faint blue-purple dispersion at the edges. Muted blue-white clouded sky light across the mostly quiet, even central field for dark text readability. Photoreal refracted material with smooth gradients, never chrome-heavy, bright and airy. Full bleed continuous texture. No phone, mockup, frames, interface, components, lettering, icons, buttons, people, borders or watermarks.
