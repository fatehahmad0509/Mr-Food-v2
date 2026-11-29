import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'

const LEGAL_TEXTS = {
  privacy: {
    title: 'Gizlilik Politikası',
    content: `Mr.Food Gizlilik Politikası

Son güncelleme: Kasım 2024

1. TOPLANAN VERİLER
Mr.Food uygulaması, hizmet sunabilmek amacıyla aşağıdaki verileri toplar:
• Kullanıcı adı, ad soyad ve e-posta adresi
• Beslenme hedefleri ve günlük kalori hedefi
• Oluşturulan tarifler ve kalori logları
• Oturum bilgileri (IP adresi, kullanıcı aracısı)

2. VERİLERİN KULLANIMI
Toplanan veriler şu amaçlarla kullanılır:
• Hesap yönetimi ve kimlik doğrulama
• Kişiselleştirilmiş tarif önerileri
• Kalori takibi ve beslenme analizi
• Güvenlik bildirimleri (giriş bildirimleri)

3. VERİLERİN PAYLAŞIMI
Kişisel verileriniz üçüncü taraflarla satılmaz, kiralanmaz veya ticari amaçla paylaşılmaz. Veriler yalnızca:
• Hizmet altyapı sağlayıcıları (Render, NeonDB, Brevo)
• Yasal zorunluluklar kapsamında ilgili makamlarla paylaşılabilir.

4. VERİ GÜVENLİĞİ
• Şifreler bcrypt ile hash'lenerek saklanır
• Oturumlar HttpOnly cookie ile korunur
• HTTPS şifrelemesi kullanılır
• Güvenlik başlıkları (HSTS, CSP) uygulanır

5. VERİ SAKLAMA SÜRESİ
Hesabınız aktif olduğu sürece verileriniz saklanır. Hesabınızı sildiğinizde tüm verileriniz kalıcı olarak silinir.

6. HAKLARINIZ
KVKK kapsamında aşağıdaki haklara sahipsiniz:
• Verilerinize erişim hakkı
• Düzeltme ve silme hakkı
• Veri taşınabilirliği hakkı
• İşlemeye itiraz hakkı

İletişim: privacy@mrfood.app`
  },
  terms: {
    title: 'Kullanım Koşulları',
    content: `Mr.Food Kullanım Koşulları

Son güncelleme: Kasım 2024

1. KABUL
Mr.Food uygulamasını kullanarak bu koşulları kabul etmiş sayılırsınız.

2. HİZMET KAPSAMI
Mr.Food; yapay zeka destekli tarif oluşturma, kalori takibi ve beslenme danışmanlığı hizmetleri sunar. Uygulama tıbbi tavsiye vermez.

3. KULLANICI YÜKÜMLÜLÜKLERİ
• Hesap bilgilerinizi gizli tutmak
• Platformu yasal amaçlarla kullanmak
• Başkalarının haklarına saygı göstermek
• Sistemi kötüye kullanmamak

4. FİKRİ MÜLKİYET
Mr.Food markası, logosu ve tüm içeriklerin telif hakları saklıdır.

5. SORUMLULUK SINIRI
Yapay zeka tarafından oluşturulan tarifler ve kalori tahminleri yaklaşık değerlerdir. Sağlık kararlarınız için doktorunuza danışın.

6. HİZMET DEĞİŞİKLİKLERİ
Mr.Food, hizmetlerini önceden bildirimde bulunmaksızın değiştirme veya sonlandırma hakkını saklı tutar.

7. UYGULANACAK HUKUK
Bu koşullar Türk hukukuna tabidir. Anlaşmazlıklarda İstanbul mahkemeleri yetkilidir.

İletişim: legal@mrfood.app`
  },
  kvkk: {
    title: 'KVKK Aydınlatma Metni',
    content: `6698 Sayılı Kişisel Verilerin Korunması Kanunu Kapsamında Aydınlatma Metni

VERİ SORUMLUSU
Mr.Food Uygulaması

KİŞİSEL VERİLERİN İŞLENME AMACI
Kişisel verileriniz; hizmet sunumu, güvenlik, kullanıcı deneyiminin iyileştirilmesi ve yasal yükümlülüklerin yerine getirilmesi amacıyla işlenmektedir.

İŞLENEN KİŞİSEL VERİLER
• Kimlik: Ad soyad, kullanıcı adı
• İletişim: E-posta adresi
• Kullanım verileri: Tarif geçmişi, kalori logları
• Teknik: IP adresi, cihaz bilgisi

KİŞİSEL VERİLERİN AKTARILMASI
Kişisel verileriniz; altyapı hizmet sağlayıcılarına ve yasal zorunluluk halinde yetkili makamlara aktarılabilir.

KİŞİSEL VERİ SAHİBİNİN HAKLARI
KVKK'nın 11. maddesi kapsamında:
• Kişisel veri işlenip işlenmediğini öğrenme
• İşlenmişse bilgi talep etme
• Amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme
• Yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme
• Eksik veya yanlış işlenmişse düzeltilmesini isteme
• Silinmesini veya yok edilmesini isteme
• Otomatik sistemler vasıtasıyla analiz edilmesi sonucu aleyhinize olan sonuca itiraz etme
• Kanuna aykırı işlenmesi sebebiyle zarara uğramanız halinde zararın giderilmesini talep etme

Başvuru: kvkk@mrfood.app`
  },
  cookies: {
    title: 'Çerez Politikası',
    content: `Mr.Food Çerez Politikası

KULLANILAN ÇEREZLER

1. Oturum Çerezi (mrfood_session)
• Türü: HttpOnly, Secure
• Amacı: Kullanıcı kimlik doğrulaması
• Süresi: 7 gün
• Zorunlu: Evet

2. Tema Tercihi (mrfood_theme)
• Türü: LocalStorage
• Amacı: Koyu/açık tema tercihi
• Süresi: Kalıcı
• Zorunlu: Hayır

3. Dil Tercihi (mrfood_lang)
• Türü: LocalStorage
• Amacı: Dil tercihi
• Süresi: Kalıcı
• Zorunlu: Hayır

ÇEREZ YÖNETİMİ
Tarayıcı ayarlarınızdan çerezleri yönetebilirsiniz. Oturum çerezini devre dışı bırakmanız durumunda uygulamaya giriş yapamazsınız.

Üçüncü taraf analitik veya reklam çerezi kullanılmamaktadır.`
  }
}

function LegalItem({ item, text }) {
  const [open, setOpen] = useState(false)

  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <div onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 16px', cursor: 'pointer', background: 'var(--surface)' }}>
        <span style={{ fontSize: 14, fontWeight: 500 }}>{text.title}</span>
        <i className={`ph ${open ? 'ph-caret-up' : 'ph-caret-down'}`} style={{ fontSize: 16, color: 'var(--text3)' }} />
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '16px', background: 'var(--bg)', fontSize: 13, color: 'var(--text2)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
              {text.content}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function LegalPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', overflowY: 'auto' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '20px 20px 40px', paddingTop: 'calc(env(safe-area-inset-top,0px) + 20px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 4 }}>
            <i className="ph ph-arrow-left" style={{ fontSize: 22 }} />
          </button>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>{t('legal.title')}</h1>
        </div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
            {Object.entries(LEGAL_TEXTS).map(([key, text]) => (
              <LegalItem key={key} item={key} text={text} />
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  )
}
