package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type App struct {
	mu       sync.RWMutex
	settings Settings
	client   *http.Client
	started  time.Time
}

func newApp(settings Settings) *App {
	return &App{
		settings: settings,
		client:   &http.Client{Timeout: 90 * time.Second},
		started:  time.Now(),
	}
}

func (a *App) routes(webFS fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/settings", a.handleSettingsGet)
	mux.HandleFunc("POST /api/settings", a.handleSettingsSave)
	mux.HandleFunc("POST /api/test", a.handleTest)
	mux.HandleFunc("POST /api/transcribe", a.handleTranscribe)
	mux.HandleFunc("POST /api/translate", a.handleTranslate)
	mux.HandleFunc("POST /api/summary", a.handleSummary)
	mux.HandleFunc("GET /api/health", a.handleHealth)
	mux.Handle("GET /", http.FileServer(http.FS(webFS)))

	return withSecurity(withSameOrigin(mux))
}

func (a *App) settingsSnapshot() Settings {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.settings
}

func (a *App) setSettings(settings Settings) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.settings = settings
}

type settingsPayload struct {
	BaseURL     *string  `json:"baseUrl"`
	APIKey      *string  `json:"apiKey"`
	ClearKey    bool     `json:"clearKey"`
	ChatModel   *string  `json:"chatModel"`
	STTModel    *string  `json:"sttModel"`
	STTBaseURL  *string  `json:"sttBaseUrl"`
	Temperature *float64 `json:"temperature"`
	LangA       *string  `json:"langA"`
	LangB       *string  `json:"langB"`
	TTS         *bool    `json:"tts"`
	TTSRate     *float64 `json:"ttsRate"`
}

func (p settingsPayload) apply(current Settings) Settings {
	next := current
	if p.BaseURL != nil {
		next.BaseURL = *p.BaseURL
	}
	if p.ClearKey {
		next.APIKey = ""
	} else if p.APIKey != nil && strings.TrimSpace(*p.APIKey) != "" {
		next.APIKey = strings.TrimSpace(*p.APIKey)
	}
	if p.ChatModel != nil {
		next.ChatModel = *p.ChatModel
	}
	if p.STTModel != nil {
		next.STTModel = *p.STTModel
	}
	if p.STTBaseURL != nil {
		next.STTBaseURL = *p.STTBaseURL
	}
	if p.Temperature != nil {
		next.Temperature = *p.Temperature
	}
	if p.LangA != nil {
		next.LangA = *p.LangA
	}
	if p.LangB != nil {
		next.LangB = *p.LangB
	}
	if p.TTS != nil {
		next.TTS = *p.TTS
	}
	if p.TTSRate != nil {
		next.TTSRate = *p.TTSRate
	}
	return next
}

func (a *App) handleSettingsGet(w http.ResponseWriter, _ *http.Request) {
	path, _ := settingsPath()
	writeJSON(w, http.StatusOK, a.settingsSnapshot().public(path))
}

func (a *App) handleSettingsSave(w http.ResponseWriter, r *http.Request) {
	var payload settingsPayload
	if err := decodeJSON(w, r, &payload, 1<<20); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	next := payload.apply(a.settingsSnapshot())
	if err := next.normalize(); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if err := saveSettings(next); err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Errorf("ayarlar kaydedilemedi: %w", err))
		return
	}
	a.setSettings(next)
	path, _ := settingsPath()
	writeJSON(w, http.StatusOK, next.public(path))
}

func (a *App) handleTest(w http.ResponseWriter, r *http.Request) {
	var payload settingsPayload
	if err := decodeJSON(w, r, &payload, 1<<20); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	next := payload.apply(a.settingsSnapshot())
	if err := next.normalize(); err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	ms, err := a.test(ctx, next)
	if err != nil {
		message, hint := errorParts(err)
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": message, "hint": hint})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ms": ms})
}

func (a *App) handleTranscribe(w http.ResponseWriter, r *http.Request) {
	settings := a.settingsSnapshot()
	language := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("lang")))
	if language == "" {
		language = settings.LangA
	}
	if !validLanguage(language) {
		writeError(w, http.StatusBadRequest, errors.New("geçersiz dil kodu"))
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 24<<20)
	audio, err := io.ReadAll(r.Body)
	if err != nil {
		writeError(w, http.StatusBadRequest, errors.New("ses verisi okunamadı (en fazla 24 MB)"))
		return
	}
	if len(audio) < 44 {
		writeError(w, http.StatusBadRequest, errors.New("geçersiz WAV verisi"))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	start := time.Now()
	text, err := a.transcribe(ctx, settings, audio, language)
	if err != nil {
		writeError(w, http.StatusBadGateway, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"text": text,
		"ms":   time.Since(start).Milliseconds(),
	})
}

type translatePayload struct {
	Text string `json:"text"`
	From string `json:"from"`
	To   string `json:"to"`
}

func (a *App) handleTranslate(w http.ResponseWriter, r *http.Request) {
	var payload translatePayload
	if err := decodeJSON(w, r, &payload, 1<<20); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if !validLanguage(payload.From) || !validLanguage(payload.To) {
		writeError(w, http.StatusBadRequest, errors.New("geçersiz dil kodu"))
		return
	}
	if strings.TrimSpace(payload.Text) == "" {
		writeJSON(w, http.StatusOK, map[string]any{"translation": "", "ms": 0})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	start := time.Now()
	translation, err := a.translate(ctx, a.settingsSnapshot(), payload.Text, payload.From, payload.To)
	if err != nil {
		writeError(w, http.StatusBadGateway, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"translation": translation,
		"ms":          time.Since(start).Milliseconds(),
	})
}

func (a *App) handleSummary(w http.ResponseWriter, r *http.Request) {
	var payload summaryRequest
	if err := decodeJSON(w, r, &payload, 2<<20); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if len(payload.Turns) > 500 {
		writeError(w, http.StatusBadRequest, errors.New("çok fazla cümle"))
		return
	}
	if !validLanguage(payload.LangA) || !validLanguage(payload.LangB) {
		writeError(w, http.StatusBadRequest, errors.New("geçersiz dil kodu"))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	summary, err := a.summarize(ctx, a.settingsSnapshot(), payload.Turns, payload.LangA, payload.LangB)
	if err != nil {
		writeError(w, http.StatusBadGateway, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"summary": summary})
}

func (a *App) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"version": "1.0.0",
		"uptime":  time.Since(a.started).String(),
	})
}

func withSameOrigin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if name, _, err := net.SplitHostPort(host); err == nil {
			host = name
		}
		host = strings.Trim(host, "[]")
		if host != "127.0.0.1" && host != "localhost" && host != "::1" {
			http.Error(w, "izin verilmeyen host", http.StatusForbidden)
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" {
			parsed, err := url.Parse(origin)
			if err != nil || !strings.EqualFold(parsed.Host, r.Host) {
				http.Error(w, "izin verilmeyen origin", http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func withSecurity(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Permissions-Policy", "microphone=(self), display-capture=(self)")
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; "+
				"img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; "+
				"media-src 'self' blob:; worker-src 'self'")
		next.ServeHTTP(w, r)
	})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any, maxBytes int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(destination); err != nil {
		return fmt.Errorf("geçersiz istek gövdesi: %w", err)
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeError(w http.ResponseWriter, status int, err error) {
	message, hint := errorParts(err)
	writeJSON(w, status, map[string]string{"error": message, "hint": hint})
}

func errorParts(err error) (string, string) {
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return apiErr.Message, apiErr.Hint
	}
	return err.Error(), ""
}

func nowMillis() int64 {
	return time.Now().UnixMilli()
}
