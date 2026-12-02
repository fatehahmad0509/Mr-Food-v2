# Mr.Food Frontend

Mr.Food uygulamasının React + Vite ile yazılmış web arayüzü. Mobil öncelikli tasarlanmıştır ve [Mr.Food Backend](../Mr-Food-Backend-main) API'si ile çalışır.

## Özellikler

- E-posta + OTP doğrulamalı kayıt ve giriş
- Yapay zekâ ile tarif oluşturma ve tarif geçmişi
- Kalori günlüğü ve fotoğraftan kalori analizi
- ChefBot: yemek asistanı sohbeti
- Yemek önerisi
- Liderlik tablosu (XP / seri)
- Profil ayarları, açık/koyu tema
- 4 dil: Türkçe, İngilizce, Rusça, Azerbaycan Türkçesi (tarayıcı diline göre otomatik seçilir, varsayılan İngilizce)

## Teknolojiler

- **React 18**, **React Router 6**
- **Vite 6**
- **axios** (API istemcisi)
- **i18next / react-i18next** (çoklu dil)
- **framer-motion** (animasyonlar)
- **Phosphor Icons** ve **Inter** yazı tipi (CDN üzerinden)

## Proje yapısı

```
index.html
vite.config.js
public/
  foods.json         Yemek verisi
  food_images/       Yemek görselleri
  logo.png
src/
  main.jsx           Giriş noktası
  App.jsx            Rotalar
  api/client.js      axios istemcisi (backend adresi burada)
  components/        Ortak bileşenler (layout, kart, toast, splash…)
  context/           AuthContext, ThemeContext
  i18n/              Dil ayarları ve çeviri dosyaları (tr, en, ru, az)
  pages/             Sayfalar
  utils/             Yardımcı fonksiyonlar
```

## Sayfalar

| Yol | Sayfa |
|---|---|
| `/login` | Giriş |
| `/register` | Kayıt / onboarding |
| `/` | Ana sayfa |
| `/create` | Tarif oluştur |
| `/history` | Tarif geçmişi |
| `/calorie` | Kalori günlüğü |
| `/calorie-photo` | Fotoğraftan kalori |
| `/chefbot` | ChefBot |
| `/suggest` | Yemek önerisi |
| `/leaderboard` | Liderlik tablosu |
| `/profile` | Profil |

`/login` ve `/register` dışındaki tüm sayfalar giriş gerektirir. API 401 döndürdüğünde kullanıcı otomatik olarak çıkış yapar.

## Kurulum ve çalıştırma

Gereksinim: Node.js 18+

```bash
npm install
npm run dev
```

Geliştirme sunucusu http://localhost:3000 adresinde açılır.

| Komut | Açıklama |
|---|---|
| `npm run dev` | Geliştirme sunucusu (port 3000) |
| `npm run build` | Üretim derlemesi (`dist/` klasörüne) |
| `npm run preview` | Derlenmiş sürümü yerelde önizleme |

## Backend adresi

Backend adresi `VITE_BACKEND_URL` ortam değişkeniyle ayarlanır. Verilmezse `https://mr-food-v2.onrender.com` kullanılır.

Yerel backend ile çalışmak için proje kökünde bir `.env` dosyası oluşturun:

```env
VITE_BACKEND_URL=http://localhost:8000
```

Backend tarafında da `ALLOWED_ORIGINS` değişkenine frontend adresini (ör. `http://localhost:3000`) eklemeyi unutmayın. İstekler cookie ile (`withCredentials`) gönderildiği için bu adres tanımlı değilse CORS hatası alırsınız.

> `VITE_` ile başlayan değişkenler derleme sırasında koda gömülür. Değeri değiştirdikten sonra geliştirme sunucusunu yeniden başlatın ya da projeyi yeniden derleyin.

## Dağıtım

`npm run build` komutunun ürettiği `dist/` klasörü herhangi bir statik barındırma servisine (Vercel, Netlify, Render Static Site vb.) yüklenebilir. Uygulama istemci tarafı yönlendirme kullandığı için tüm yolların `index.html`'e yönlendirilmesi (SPA rewrite) gerekir.
