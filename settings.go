package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// Settings are stored next to the user's config directory and never sent to
// the browser in raw form. The API key is write-only from the UI's point of view.
type Settings struct {
	BaseURL     string  `json:"baseUrl"`
	APIKey      string  `json:"apiKey"`
	ChatModel   string  `json:"chatModel"`
	STTModel    string  `json:"sttModel"`
	STTBaseURL  string  `json:"sttBaseUrl"`
	Temperature float64 `json:"temperature"`
	LangA       string  `json:"langA"`
	LangB       string  `json:"langB"`
	TTS         bool    `json:"tts"`
	TTSRate     float64 `json:"ttsRate"`
}

type publicSettings struct {
	BaseURL     string  `json:"baseUrl"`
	ChatModel   string  `json:"chatModel"`
	STTModel    string  `json:"sttModel"`
	STTBaseURL  string  `json:"sttBaseUrl"`
	Temperature float64 `json:"temperature"`
	LangA       string  `json:"langA"`
	LangB       string  `json:"langB"`
	TTS         bool    `json:"tts"`
	TTSRate     float64 `json:"ttsRate"`
	HasKey      bool    `json:"hasKey"`
	KeyHint     string  `json:"keyHint"`
	ConfigPath  string  `json:"configPath"`
}

func defaultSettings() Settings {
	return Settings{
		BaseURL:     "https://api.openai.com",
		ChatModel:   "gpt-4o-mini",
		STTModel:    "whisper-1",
		Temperature: 0.2,
		LangA:       "tr",
		LangB:       "en",
		TTS:         true,
		TTSRate:     1,
	}
}

func settingsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	dir = filepath.Join(dir, "translater-go")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	return filepath.Join(dir, "settings.json"), nil
}

func loadSettings() (Settings, error) {
	settings := defaultSettings()
	path, err := settingsPath()
	if err != nil {
		return settings, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return settings, nil
	}
	if err != nil {
		return settings, err
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		return defaultSettings(), fmt.Errorf("ayarlar okunamadı: %w", err)
	}
	if err := settings.normalize(); err != nil {
		return defaultSettings(), err
	}
	return settings, nil
}

func saveSettings(settings Settings) error {
	path, err := settingsPath()
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	_ = os.Remove(path)
	return os.Rename(tmp, path)
}

func (s *Settings) normalize() error {
	s.BaseURL = strings.TrimSpace(s.BaseURL)
	if s.BaseURL == "" {
		s.BaseURL = defaultSettings().BaseURL
	}
	if _, err := endpoint(s.BaseURL, "/chat/completions"); err != nil {
		return fmt.Errorf("base URL: %w", err)
	}
	s.APIKey = strings.TrimSpace(s.APIKey)
	s.ChatModel = strings.TrimSpace(s.ChatModel)
	if s.ChatModel == "" {
		s.ChatModel = defaultSettings().ChatModel
	}
	s.STTModel = strings.TrimSpace(s.STTModel)
	if s.STTModel == "" {
		s.STTModel = defaultSettings().STTModel
	}
	s.STTBaseURL = strings.TrimSpace(s.STTBaseURL)
	if s.STTBaseURL != "" {
		if _, err := endpoint(s.STTBaseURL, "/audio/transcriptions"); err != nil {
			return fmt.Errorf("STT base URL: %w", err)
		}
	}
	if s.Temperature < 0 {
		s.Temperature = 0
	}
	if s.Temperature > 1 {
		s.Temperature = 1
	}
	if s.TTSRate < 0.5 {
		s.TTSRate = 0.5
	}
	if s.TTSRate > 1.6 {
		s.TTSRate = 1.6
	}
	if !validLanguage(s.LangA) {
		s.LangA = defaultSettings().LangA
	}
	if !validLanguage(s.LangB) {
		s.LangB = defaultSettings().LangB
	}
	return nil
}

func (s Settings) public(path string) publicSettings {
	return publicSettings{
		BaseURL:     s.BaseURL,
		ChatModel:   s.ChatModel,
		STTModel:    s.STTModel,
		STTBaseURL:  s.STTBaseURL,
		Temperature: s.Temperature,
		LangA:       s.LangA,
		LangB:       s.LangB,
		TTS:         s.TTS,
		TTSRate:     s.TTSRate,
		HasKey:      s.APIKey != "",
		KeyHint:     keyHint(s.APIKey),
		ConfigPath:  path,
	}
}

func keyHint(key string) string {
	if key == "" {
		return ""
	}
	runes := []rune(key)
	if len(runes) <= 4 {
		return "••••"
	}
	return "••••" + string(runes[len(runes)-4:])
}

func (s Settings) sttBase() string {
	if s.STTBaseURL != "" {
		return s.STTBaseURL
	}
	return s.BaseURL
}

func endpoint(base, suffix string) (string, error) {
	raw := strings.TrimSpace(base)
	if raw == "" {
		return "", errors.New("adres boş olamaz")
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return "", errors.New("geçerli bir adres gir")
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return "", errors.New("adres http veya https ile başlamalı")
	}

	parsed.RawQuery = ""
	parsed.Fragment = ""
	parsed.User = nil

	path := strings.TrimRight(parsed.Path, "/")
	for _, known := range []string{"/chat/completions", "/audio/transcriptions", "/audio/translations"} {
		path = strings.TrimSuffix(path, known)
	}
	path = strings.TrimRight(path, "/")

	if strings.HasSuffix(strings.ToLower(path), "/v1") {
		path = path[:len(path)-3] + "/v1"
	} else {
		path += "/v1"
	}
	parsed.Path = path + suffix
	return parsed.String(), nil
}
