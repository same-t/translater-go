package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"unicode/utf8"
)

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type APIError struct {
	Status  int
	Message string
	Hint    string
}

func (e *APIError) Error() string {
	if e.Hint != "" {
		return e.Message + " — " + e.Hint
	}
	return e.Message
}

type chatRequest struct {
	Model       string        `json:"model"`
	Messages    []ChatMessage `json:"messages"`
	Temperature float64       `json:"temperature"`
	Stream      bool          `json:"stream"`
}

type chatResponse struct {
	Choices []struct {
		Message ChatMessage `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

type transcriptionResponse struct {
	Text  string `json:"text"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (a *App) chat(ctx context.Context, settings Settings, messages []ChatMessage, temperature float64) (string, error) {
	url, err := endpoint(settings.BaseURL, "/chat/completions")
	if err != nil {
		return "", err
	}
	payload, err := json.Marshal(chatRequest{
		Model:       settings.ChatModel,
		Messages:    messages,
		Temperature: temperature,
		Stream:      false,
	})
	if err != nil {
		return "", err
	}

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	if settings.APIKey != "" {
		request.Header.Set("Authorization", "Bearer "+settings.APIKey)
	}

	response, err := a.client.Do(request)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", &APIError{
			Message: "Uç noktaya ulaşılamadı",
			Hint:    "Base URL'yi ve ağ bağlantısını kontrol et.",
		}
	}
	defer response.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", httpAPIError(response.StatusCode, raw)
	}

	var parsed chatResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", &APIError{
			Message: "Yanıt okunamadı",
			Hint:    truncate(string(raw), 140),
		}
	}
	if parsed.Error != nil && parsed.Error.Message != "" {
		return "", &APIError{Message: parsed.Error.Message}
	}
	if len(parsed.Choices) == 0 {
		return "", &APIError{Message: "Model boş yanıt döndürdü"}
	}
	content := strings.TrimSpace(parsed.Choices[0].Message.Content)
	if content == "" {
		return "", &APIError{Message: "Model boş yanıt döndürdü"}
	}
	return content, nil
}

func (a *App) transcribe(ctx context.Context, settings Settings, audio []byte, language string) (string, error) {
	if len(audio) == 0 {
		return "", &APIError{Message: "Ses verisi boş"}
	}
	if settings.STTModel == "" {
		return "", &APIError{Message: "STT modeli ayarlanmamış"}
	}

	url, err := endpoint(settings.sttBase(), "/audio/transcriptions")
	if err != nil {
		return "", err
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	file, err := writer.CreateFormFile("file", "audio.wav")
	if err != nil {
		return "", err
	}
	if _, err := file.Write(audio); err != nil {
		return "", err
	}
	_ = writer.WriteField("model", settings.STTModel)
	_ = writer.WriteField("response_format", "json")
	if language != "" {
		_ = writer.WriteField("language", strings.ToLower(language))
	}
	if err := writer.Close(); err != nil {
		return "", err
	}

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url, &body)
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	request.Header.Set("Accept", "application/json")
	if settings.APIKey != "" {
		request.Header.Set("Authorization", "Bearer "+settings.APIKey)
	}

	response, err := a.client.Do(request)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", &APIError{
			Message: "Konuşma tanıma uç noktasına ulaşılamadı",
			Hint:    "STT base URL'yi ve bağlantıyı kontrol et. Sağlayıcı /v1/audio/transcriptions desteklemeli.",
		}
	}
	defer response.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", httpAPIError(response.StatusCode, raw)
	}

	var parsed transcriptionResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", &APIError{
			Message: "Konuşma tanıma yanıtı okunamadı",
			Hint:    truncate(string(raw), 140),
		}
	}
	if parsed.Error != nil && parsed.Error.Message != "" {
		return "", &APIError{Message: parsed.Error.Message}
	}
	return strings.TrimSpace(parsed.Text), nil
}

func (a *App) translate(ctx context.Context, settings Settings, text, from, to string) (string, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return "", nil
	}
	temperature := settings.Temperature
	if temperature > 0.4 {
		temperature = 0.4
	}
	raw, err := a.chat(ctx, settings, translationMessages(from, to, text), temperature)
	if err != nil {
		return "", err
	}
	return cleanTranslation(raw), nil
}

func translationMessages(from, to, text string) []ChatMessage {
	return []ChatMessage{
		{
			Role: "system",
			Content: fmt.Sprintf(
				"Sen profesyonel bir simultane tercümansın. Metni %s dilinden %s diline çevir. "+
					"Yalnızca çeviriyi yaz. Açıklama, etiket, tırnak veya not ekleme. "+
					"Konuşma tonunu ve hitap biçimini koru. Özel adları, sayıları ve teknik terimleri olduğu gibi bırak. "+
					"Yarım bir cümleyi tamamlama.",
				languageName(from), languageName(to),
			),
		},
		{Role: "user", Content: text},
	}
}

func cleanTranslation(raw string) string {
	text := strings.TrimSpace(raw)
	if strings.HasPrefix(text, "```") {
		text = strings.TrimPrefix(text, "```")
		if index := strings.IndexByte(text, '\n'); index >= 0 {
			text = text[index+1:]
		}
		text = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(text), "```"))
	}
	for _, pair := range [][2]string{{`"`, `"`}, {"“", "”"}, {"'", "'"}} {
		if strings.HasPrefix(text, pair[0]) && strings.HasSuffix(text, pair[1]) && len(text) > len(pair[0])+len(pair[1]) {
			text = strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(text, pair[0]), pair[1]))
			break
		}
	}
	return strings.TrimSpace(text)
}

type summaryTurn struct {
	Side        string `json:"side"`
	Text        string `json:"text"`
	Translation string `json:"translation"`
}

type summaryRequest struct {
	Turns []summaryTurn `json:"turns"`
	LangA string        `json:"langA"`
	LangB string        `json:"langB"`
}

func (a *App) summarize(ctx context.Context, settings Settings, turns []summaryTurn, langA, langB string) (string, error) {
	if len(turns) == 0 {
		return "", &APIError{Message: "Özetlenecek konuşma yok"}
	}
	var lines []string
	for _, turn := range turns {
		from := langA
		to := langB
		if turn.Side == "b" {
			from, to = langB, langA
		}
		lines = append(lines, fmt.Sprintf(
			"%s (%s): %s\nÇeviri (%s): %s",
			map[bool]string{true: "Sen", false: "Karşı taraf"}[turn.Side == "a"],
			languageName(from), turn.Text, languageName(to), turn.Translation,
		))
	}
	transcript := strings.Join(lines, "\n\n")
	transcript = tailRunes(transcript, 24000)

	messages := []ChatMessage{
		{
			Role: "system",
			Content: "Aşağıdaki iki dilli konuşma dökümünü Türkçe özetle. " +
				"Kısa bir özet yaz; ardından \"Ana noktalar\" ve varsa \"Yapılacaklar\" başlıkları altında madde işaretleri kullan. " +
				"Dökümde olmayan bilgi ekleme. En fazla 180 kelime kullan.",
		},
		{Role: "user", Content: transcript},
	}
	return a.chat(ctx, settings, messages, 0.2)
}

func (a *App) test(ctx context.Context, settings Settings) (int64, error) {
	start := nowMillis()
	_, err := a.chat(ctx, settings, []ChatMessage{
		{Role: "user", Content: "Yanıt olarak yalnızca OK yaz."},
	}, 0)
	if err != nil {
		return 0, err
	}
	return nowMillis() - start, nil
}

func httpAPIError(status int, raw []byte) *APIError {
	detail := providerMessage(raw)
	suffix := ""
	if detail != "" {
		suffix = " · " + detail
	}
	switch {
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return &APIError{Status: status, Message: "API anahtarı reddedildi" + suffix, Hint: "Anahtarı ve sağlayıcı yetkisini kontrol et."}
	case status == http.StatusNotFound:
		return &APIError{Status: status, Message: "Uç nokta veya model bulunamadı" + suffix, Hint: "Base URL'yi ve model adını kontrol et."}
	case status == http.StatusTooManyRequests:
		return &APIError{Status: status, Message: "Hız limiti veya kota doldu" + suffix, Hint: "Kısa bir süre sonra yeniden dene."}
	case status >= 500:
		return &APIError{Status: status, Message: "Sağlayıcı tarafında hata" + suffix}
	default:
		return &APIError{Status: status, Message: fmt.Sprintf("İstek başarısız (%d)%s", status, suffix)}
	}
}

func providerMessage(raw []byte) string {
	var parsed struct {
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal(raw, &parsed); err == nil {
		if parsed.Error != nil && parsed.Error.Message != "" {
			return truncate(parsed.Error.Message, 180)
		}
		if parsed.Message != "" {
			return truncate(parsed.Message, 180)
		}
	}
	return truncate(strings.TrimSpace(string(raw)), 180)
}

func truncate(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}
	return string(runes[:limit]) + "…"
}

func tailRunes(value string, limit int) string {
	if utf8.RuneCountInString(value) <= limit {
		return value
	}
	runes := []rune(value)
	return string(runes[len(runes)-limit:])
}
