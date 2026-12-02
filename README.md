# translater-go

Go ile çalışan, tamamen yerel iki dilli çeviri masası. **Mikrofonu** ve **bilgisayarın çaldığı sesi** aynı anda dinler; sen kendi dilinde konuşurken karşı tarafın sesini kendi diline çevirir, istersen çeviriyi sesli okur.

Tek komut:

```bash
go run .
```

Tarayıcı `http://127.0.0.1:4173` adresinde açılır. Node, npm, cgo, PortAudio veya ALSA paketi gerekmez; yalnızca Go 1.22+ ve Chrome/Edge.

![Translater Go arayüzü](docs/ekran.png)

<sub>Mobil düzen: [ekran-mobil.png](docs/ekran-mobil.png) · Ayarlar: [ayarlar.png](docs/ayarlar.png)</sub>

Cicada’nın fikrinden esinlenen bağımsız bir projedir; Cicada ile resmi bağlantısı yoktur.

## Nasıl çalışır

```text
Mikrofon ─┐
          ├─ AudioWorklet → VAD → WAV ─→ Go /api/transcribe ─→ /v1/audio/transcriptions
Bilgisayar┘                                                          │
                                                                     ▼
                                          Go /api/translate ←─ metin
                                                     │
                                                     ▼
                                       /v1/chat/completions → çeviri → tarayıcı
                                                                     │
                                                       speechSynthesis (sesli okuma)
```

- **Go sunucusu** arayüzü gömer, ayarları saklar ve AI çağrılarını yapar. API anahtarı tarayıcıya hiç gönderilmez.
- **Tarayıcı** ses aygıtlarını seçer, PCM toplar, sessizliği algılar ve konuşma parçalarını WAV olarak Go’ya gönderir.
- **Go**, sesi Whisper uyumlu `/v1/audio/transcriptions` ucuna, metni yalnızca `/v1/chat/completions` ucuna gönderir.
- **Çeviri**, tarayıcıda `speechSynthesis` ile okunur. Sesli okuma sırasında iki kaynak da geçici olarak yok sayılır; böylece çeviri kendi kendini tekrar çevirmez.

Go’nun çapraz platform ses yakalaması cgo + ALSA/CoreAudio/PortAudio sürücüleri ister; bu yüzden ses tarafı tarayıcıda. `go run .` bu sayede her makinede ek kurulum olmadan derlenir.

## İki ses kaynağı

### Mikrofon

1. **Mikrofon** kartından aygıtı seç.
2. **Başlat**’a bas.
3. İlk kullanımda tarayıcı mikrofon izni ister.

Konuşma sessizlikle bölünür: yaklaşık 0,7 saniyelik sessizlikten sonra parça yazıya dökülür. En uzun parça 12 saniyedir.

### Bilgisayar sesi

**Bilgisayar sesi** kartında iki yol var:

1. **Sekme / ekran sesi (paylaş)** — Chrome/Edge paylaşım penceresini açar. Toplantı sekmesini seçip **“Sesi paylaş”** kutusunu işaretle.
2. **Ses aygıtı** — Listeden bir loopback aygıtı seç.

| İşletim sistemi | En kolay yol | Uygulama sesi için |
| --- | --- | --- |
| macOS | Sekme sesi paylaşımı | **BlackHole 2ch** kur, ses aygıtı olarak seç |
| Windows | “Sistem sesini paylaş” | **VB-Cable** kur, `CABLE Output` seç |
| Linux | Sekme sesi paylaşımı | PulseAudio/PipeWire “Monitor of …” kaynağını seç |

İki kaynak aynı anda çalışabilir. Mikrofon senin sesini, bilgisayar sesi karşı tarafı temsil eder.

> macOS’ta Chrome sistemin tamamını doğrudan yakalayamaz; toplantı uygulaması sesi için BlackHole gerekir. Windows’ta Chrome’un “sistem sesini paylaş” seçeneği çoğu durumda yeterlidir.

## API ayarı

**Ayarlar → AI servisi**:

| Alan | Örnek |
| --- | --- |
| Base URL | `https://api.openai.com` |
| API anahtarı | `sk-…` |
| Çeviri modeli | `gpt-4o-mini`, `gpt-4.1-mini`, `llama-3.3-70b-versatile` |
| STT modeli | `whisper-1`, `gpt-4o-transcribe`, `whisper-large-v3` |
| STT base URL | Boşsa base URL kullanılır |

Uç noktalar:

| İş | Uç nokta |
| --- | --- |
| Çeviri ve özet | `/v1/chat/completions` |
| Konuşma tanıma | `/v1/audio/transcriptions` |

**Neden STT ayrı?** Go’nun ve tarayıcının yerleşik konuşma tanıması yok. Transkripsiyon için OpenAI uyumlu Whisper uç noktası kullanılıyor. Çeviri ve özet yalnızca chat completions üzerinden gider.

Sağlayıcı STT desteklemiyorsa:

- **Groq:** base `https://api.groq.com/openai/v1`, STT `whisper-large-v3`.
- **Yerel Whisper:** `faster-whisper-server` gibi OpenAI uyumlu bir sunucuyu çalıştır, STT base URL’sini ona ver. Ses buluta gitmez.
- **OpenAI:** varsayılan base ve `whisper-1`.

`Bağlantıyı test et` küçük bir chat isteği atar; STT modelini ses göndermeden doğrulamaz.

## Yerel deneme (anahtarsız)

İki terminal:

```bash
go run ./tools/mockopenai
go run .
```

Ayarlar’da:

```text
Base URL:  http://127.0.0.1:8899
Model:     mock
STT model: mock
API key:   boş
```

Mock sunucu sahte çeviri ve sahte transkript döndürür; arayüzü ve ses hattını anahtarsız denemek için kullanılır.

## Gizlilik ve dosyalar

- API anahtarı Go tarafında, kullanıcıya özel `settings.json` dosyasında `0600` izinle saklanır ve tarayıcıya geri gönderilmez.
- Ayar dosyası: `os.UserConfigDir()/translater-go/settings.json` (Linux’ta genelde `~/.config/translater-go/settings.json`).
- Görüşme dökümü tarayıcının `localStorage`’ında tutulur; “Görüşmeyi bu tarayıcıda sakla” kapatılabilir.
- Telemetri, analitik, CDN veya üçüncü parti script yok.
- Ses, yalnızca seçtiğin STT uç noktasına gider; metin, seçtiğin chat uç noktasına gider.
- Sunucu yalnızca `127.0.0.1` dinler ve API isteklerinde aynı-origin kontrolü uygular.

## Sınırlar

- Konuşma tanıma parça bazlı; çeviri genelde 1–3 saniye gecikir.
- Sanal mikrofonla toplantıya ses basma yok. Çeviri hoparlörden okunur; kulaklık takılıysa karşı taraf duymaz.
- Konuşmacı ayrımı (diarization) ve ses kaydı yok.
- macOS’ta uygulama sesi için BlackHole gibi bir loopback sürücüsü gerekir.
- Chrome/Edge önerilir; Safari’de `getDisplayMedia` sesi ve AudioWorklet desteği sınırlı olabilir.
- Uzun süren kesintisiz konuşmalar 12 saniyelik parçalara bölünür.
- Gürültülü ortamda VAD yanlış parçalar üretebilir; Ayarlar’daki “Algılama hassasiyeti” ile ayarla.

## Geliştirme

```text
main.go                 gömülü web sunucusu, port ve tarayıcı açma
settings.go             ayar modeli, config yolu, URL normalizasyonu
ai.go                   chat completions, audio transcriptions, özet
server.go               HTTP API, güvenlik başlıkları, aynı-origin
languages.go            dil kodları ve prompt adları
web/                    index.html, app.css, app.js, AudioWorklet
tools/mockopenai/       anahtarsız deneme için sahte OpenAI sunucusu
*_test.go               birim ve HTTP testleri
```

```bash
go test ./...     # testler
go vet ./...      # statik kontrol
go build .        # ikili üret
go run . -port 4180 -no-open
```

Tasarım: sıcak kâğıt (`#F6F3EC`), mürekkep (`#1B1916`), tek vurgu (`#C43F27`); sistem fontları ve elle gömülü SVG ikonlar. Harici CSS/JS/font bağımlılığı yok.

## Lisans

MIT. Ayrıntılar için [LICENSE](LICENSE).
