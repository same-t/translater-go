package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
)

var targetPattern = regexp.MustCompile(`dilinden\s+(.+?)\s+diline`)

var translations = map[string]string{
	"Merhaba, bu bir test.":  "Hello, this is a test.",
	"Hello, this is a test.": "Merhaba, bu bir test.",
	"Merhaba, toplantıya katıldığın için teşekkürler. Yeni entegrasyonu konuşalım mı?": "Hi, thanks for joining. Shall we talk about the new integration?",
}

const summary = `Görüşmede yeni entegrasyonun zaman çizelgesi ve test planı ele alındı. API'nin cuma günü hazır olması, testlerin pazartesiye kadar bitmesi kararlaştırıldı.

**Ana noktalar**
- Hata yönetimi ve hız limiti testleri pazartesiye kadar tamamlanacak.
- Yeniden deneme mantığı riskli; sonsuz döngü yerine kontrollü vazgeçme önerildi.

**Yapılacaklar**
- Hata yönetimi testlerini yaz.
- Zaman aşımı sınırını belirle.`

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatRequest struct {
	Messages []message `json:"messages"`
}

func main() {
	port := flag.Int("port", 8899, "mock OpenAI portu")
	flag.Parse()

	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/chat/completions", handleChat)
	mux.HandleFunc("POST /v1/audio/transcriptions", handleTranscription)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"ok": true})
	})

	address := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("Mock OpenAI: http://%s", address)
	log.Fatal(http.ListenAndServe(address, mux))
}

func handleChat(w http.ResponseWriter, r *http.Request) {
	var request chatRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]string{"error": "geçersiz JSON"})
		return
	}

	system := ""
	user := ""
	for _, item := range request.Messages {
		if item.Role == "system" {
			system = item.Content
		}
		if item.Role == "user" {
			user = item.Content
		}
	}

	content := ""
	switch {
	case strings.Contains(system, "özetle"):
		content = summary
	case strings.TrimSpace(user) == "Yanıt olarak yalnızca OK yaz.":
		content = "OK"
	default:
		target := "English"
		if match := targetPattern.FindStringSubmatch(system); len(match) == 2 {
			target = match[1]
		}
		if translated, ok := translations[strings.TrimSpace(user)]; ok {
			content = translated
		} else {
			content = fmt.Sprintf("[%s] %s", target, user)
		}
	}

	writeJSON(w, map[string]any{
		"choices": []any{
			map[string]any{"message": map[string]string{"role": "assistant", "content": content}},
		},
	})
}

func handleTranscription(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(24 << 20); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]string{"error": "geçersiz form"})
		return
	}
	language := r.FormValue("language")
	text := "Test cümlesi."
	switch language {
	case "tr":
		text = "Merhaba, bu bir test."
	case "en":
		text = "Hello, this is a test."
	case "de":
		text = "Hallo, das ist ein Test."
	}
	writeJSON(w, map[string]string{"text": text})
}

func writeJSON(w http.ResponseWriter, value any) {
	writeJSONStatus(w, http.StatusOK, value)
}

func writeJSONStatus(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
