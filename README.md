# Mr.Food Backend

Mr.Food uygulamasının FastAPI ile yazılmış API sunucusu. Kullanıcı hesapları, yapay zekâ ile tarif üretimi, kalori takibi, fotoğraftan kalori analizi, ChefBot sohbeti, yemek önerisi, liderlik tablosu, promosyon kodları ve yönetici paneli uç noktalarını sağlar.

## Teknolojiler

- **FastAPI** + **Uvicorn**
- **PostgreSQL** (SQLAlchemy 2, psycopg2)
- **Redis** (önbellek — isteğe bağlı)
- **Groq** (yapay zekâ modelleri)
- **Brevo** (e-posta / OTP gönderimi)
- **SlowAPI** (hız sınırlama)

## Proje yapısı

```
main.py            Uygulama girişi: middleware'ler, router'lar, şema kurulumu, temizlik görevi
database.py        SQLAlchemy bağlantısı
models.py          Veritabanı modelleri
schemas.py         Pydantic şemaları
auth.py            Oturum (cookie) yönetimi
ai.py              Groq çağrıları
mail.py            Brevo ile e-posta gönderimi
redis_client.py    Redis önbellek yardımcıları
usage_limits.py    Günlük kullanım limitleri
body_limit.py      İstek gövdesi boyut sınırı
routers/           API uç noktaları
foods.json         Yemek verisi
food_images/       Yemek görselleri
```

## Ortam değişkenleri

| Değişken | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL bağlantı adresi |
| `GROQ_API_KEY` | ✅ | — | Groq API anahtarı |
| `SECRET_KEY` | ✅ | — | Gizli anahtar (en az 32 karakter) |
| `ALLOWED_ORIGINS` | ⚠️ | boş | Frontend adresleri, virgülle ayrılmış (ör. `http://localhost:3000,https://mrfood.app`). Boş kalırsa tarayıcıdan gelen istekler CORS/Origin kontrolüne takılır |
| `GROQ_CHEFBOT_API_KEY` | | `GROQ_API_KEY` | ChefBot için ayrı Groq anahtarı |
| `BREVO_API_KEY` | | boş | E-posta (OTP) göndermek için Brevo anahtarı |
| `MAIL_FROM` | | `noreply@mrfood.app` | Gönderen e-posta adresi |
| `MAIL_FROM_NAME` | | `Mr.Food` | Gönderen adı |
| `REDIS_URL` | | `redis://localhost:6379` | Redis adresi. Bağlanamazsa önbellek devre dışı kalır, uygulama çalışmaya devam eder |
| `ENVIRONMENT` | | `production` | `production` iken HTTP istekleri HTTPS'e yönlendirilir. Yerelde `development` yapın |
| `SESSION_COOKIE_NAME` | | `mrfood_session` | Oturum cookie'sinin adı |
| `SESSION_EXPIRE_DAYS` | | `7` | Oturum süresi (gün) |
| `MAX_BODY_BYTES` | | `5242880` (5 MB) | En büyük istek gövdesi boyutu |

Örnek `.env`:

```env
DATABASE_URL=postgresql://kullanici:sifre@localhost:5432/mrfood
GROQ_API_KEY=gsk_...
SECRET_KEY=en-az-32-karakterlik-rastgele-bir-deger
ALLOWED_ORIGINS=http://localhost:3000
ENVIRONMENT=development
REDIS_URL=redis://localhost:6379
BREVO_API_KEY=
```

> **Not:** `main.py` zorunlu değişkenleri modüller yüklenmeden önce kontrol eder. Bu yüzden `.env` dosyasını aşağıdaki gibi `--env-file` ile verin; aksi halde uygulama "missing environment variables" hatasıyla kapanır.

## Yerelde çalıştırma

Gereksinimler: Python 3.11, çalışan bir PostgreSQL. Redis isteğe bağlıdır.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

uvicorn main:app --reload --port 8000 --env-file .env
```

- API: http://localhost:8000
- Swagger dokümantasyonu: http://localhost:8000/docs

Tablolar ilk açılışta otomatik oluşturulur (`init_database()`). Mevcut tablolardaki şema değişiklikleri otomatik uygulanmaz; bunları elle (SQL) ya da Alembic ile uygulayın.

## Docker ile çalıştırma

```bash
docker build -t mrfood-backend .
docker run -p 8000:8000 --env-file .env mrfood-backend
```

Konteyner `uvicorn`'u 2 worker ile 8000 portunda başlatır.

## API uç noktaları

Tüm uç noktalar `/api` ön ekiyle başlar. Ayrıntılar ve şemalar için `/docs` sayfasına bakın.

| Alan | Uç noktalar |
|---|---|
| Kayıt / giriş | `POST /register`, `POST /register/verify`, `POST /register/resend-otp`, `POST /login`, `POST /logout` |
| Şifre sıfırlama | `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Kullanıcı | `GET /user/me`, `PUT /user/profile`, `PUT /user/change-username`, `POST /user/change-email/request` · `/verify`, `POST /user/change-password/request` · `/verify`, `POST /user/delete-account/request`, `DELETE /user/me` |
| Tarif | `POST /recipe/generate`, `GET /recipe/history`, `GET /recipe/limit` |
| Kalori | `POST /calorie/log`, `GET /calorie/log` |
| Fotoğraftan kalori | `POST /calorie-photo/analyze`, `GET /calorie-photo/limit` |
| ChefBot | `POST /chefbot`, `GET /chefbot/limit` |
| Yemek önerisi | `GET /food-suggest`, `GET /food-suggest/limit` |
| Liderlik tablosu | `GET /leaderboard` |
| Promosyon | `POST /promo/redeem` |
| Yönetici | `/admin/users`, `/admin/users/{id}` (+ `role`, `ban`, `unban`), `/admin/stats`, `/admin/sessions`, `/admin/promo` |

## Güvenlik ve arka plan işleri

- Kimlik doğrulama HTTP-only oturum cookie'si ile yapılır; veritabanında token'ın SHA-256 özeti saklanır.
- POST/PUT/PATCH/DELETE isteklerinde `Origin` başlığı `ALLOWED_ORIGINS` ile karşılaştırılır (CSRF koruması).
- Güvenlik başlıkları (HSTS, CSP, X-Frame-Options vb.) her yanıta eklenir.
- Yapay zekâ uç noktalarında kullanıcı başına günlük limitler vardır (gün, Türkiye saatine göre döner).
- Arka plandaki bir görev 12 saatte bir eski limit kayıtlarını, süresi dolmuş oturumları ve OTP'leri, 24 saat içinde doğrulanmamış hesapları siler.
