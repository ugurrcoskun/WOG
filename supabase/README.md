# WOG veritabanı

## Yerel doğrulama

`bash scripts/test-db.sh` PostgreSQL 15+ ve pgcrypto kurulu, yönetici olmayan bir hesapla çalışır. PostgreSQL 16.12 üzerinde test edildi. Betik geçici bir veri dizini ve yalnız o dizinden erişilebilen Unix soketi oluşturur. Proje bağlantısını kullanmaz. Her çalıştırmada tüm migration dosyalarını sırasıyla yükler. Bitince kendi sunucusunu durdurup geçici dizinini kaldırır.

- `tests/bootstrap.sql` yalnızca bu betiğe ait rol, Auth ve Storage tablo iskeletidir. Supabase projesinde çalıştırmayın. Diğer `*_test.sql` dosyaları sentetik kimliklerle izinleri ve iş kurallarını sınar.
- Eşzamanlılık testi iki ayrı oturum açar. İlk işlem yazma kilidini tutarken diğerinin gerçekten beklediğini `pg_stat_activity` üzerinden doğrular. Yinelenen kayıt, eski sürüm ve üyelik iptali ayrı işlemlerde sınanır.
- Bu testler gerçek PostgreSQL RLS ve RPC kodunu çalıştırır. JWT doğrulama, OTP teslimatı, PostgREST ve Storage HTTP hizmeti için ayrıca izole bir Supabase ortamında uçtan uca doğrulama gerekir.

## Supabase

Yerel yapılandırma [Supabase CLI ayarlarına](https://supabase.com/docs/guides/local-development/cli/config) göre CLI 3.7.0, PostgreSQL 17 ve Docker için hazırlanmıştır. Proje kökünde `npx supabase@3.7.0 start` ile boş geliştirme ortamını açın. Yerel Studio 55323, test e-posta kutusu 55324 numaralı porttadır. Şema değişiklikleri için yalnız geliştirme ortamında `npx supabase@3.7.0 migration up --local` kullanın. Hazır kullanıcı, parola veya örnek veri yüklenmez.

1. Üretimde ayrıca kayıt olmayı ve anonim oturumları kapatın. E-posta sağlayıcısı ve doğrulama açık kalsın. Magic Link şablonuna `templates/otp.html` içeriğini aktarın, kodu altı hane ve on dakika olarak ayarlayın. Site adresini, izinli dönüş adreslerini ve SMTP'yi gerçek alan adına göre yapılandırın. Yerel TOML ayarları uzak projeye kendiliğinden taşınmaz.
2. Hesapları Supabase Auth yönetiminden davet edin. [Doğrulama tetikleyicisi](https://supabase.com/docs/guides/auth/managing-user-data) her doğrulanmış hesaba tek kişisel alan ve takvim açar. Önceden var olan hesaplar ilk girişte `ensure_personal_workspace` ile tamamlanır.
3. Ekip daveti ayrı bir işlemdir. Sadece yetkili kullanıcının oluşturduğu 72 saatlik tek kullanımlık kod, hedef hesabın doğrulanmış e-postasıyla kabul edilir. Kodun kendisini günlüklere veya sorgu dizgisine eklemeyin. Yeni davet önceki açık kodu iptal eder. Sahiplik devredilmeden ekip sahibi ayrılamaz.
4. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) üyeliği veritabanından denetler. Çekirdek tablolarda istemci yazmaları yalnızca açıkça izin verilen RPC'lerden geçer. `private` şemasını API'ye açmayın. Yönetici anahtarını yalnızca sunucudaki yetkili işlemlere verin. Teknik yöneticilerin ayrıcalıklı erişimi vardır.
5. [Özel Storage](https://supabase.com/docs/guides/storage/security/access-control) yolları `personal/<kullanıcı UUID>/...` ve `documents/<alan UUID>/<kayıt UUID>/...` biçimindedir. Dosya sınırı 50 MiB'dır. Yeni dosya anahtarı kullanın. Üzerine yazma ve yol değiştirme kapalıdır. Bağlı dosyaları Storage API ile kaldırmadan kayıt silinemez. Anında erişim iptali gereken içerik için oturumla indirme kullanın. İmzalı URL verilirse süresi bitene kadar kullanılabileceğini hesaba katın.

Dağıtımdan önce hedef proje kimliğini, PostgreSQL ana sürümünü, mevcut politikaları, yedek ve geri yükleme yöntemini kontrol edin. İlk uygulamayı boş bir test projesinde deneyin. Daha önce uygulanan migration dosyalarını değiştirmeden, geri alma gerektiğinde yedekten doğrulanmış geri yükleme veya yeni bir düzeltme migration'ı kullanın. Üretimde test betiği, reset veya örnek veri çalıştırmayın.
