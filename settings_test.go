package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEndpoint(t *testing.T) {
	cases := []struct {
		base string
		want string
	}{
		{"https://api.openai.com", "https://api.openai.com/v1/chat/completions"},
		{"https://api.openai.com/", "https://api.openai.com/v1/chat/completions"},
		{"https://api.openai.com/v1", "https://api.openai.com/v1/chat/completions"},
		{"https://api.openai.com/v1/chat/completions", "https://api.openai.com/v1/chat/completions"},
		{"http://127.0.0.1:8899", "http://127.0.0.1:8899/v1/chat/completions"},
		{"https://openrouter.ai/api/v1", "https://openrouter.ai/api/v1/chat/completions"},
		{"api.example.com", "https://api.example.com/v1/chat/completions"},
	}
	for _, test := range cases {
		got, err := endpoint(test.base, "/chat/completions")
		if err != nil {
			t.Fatalf("endpoint(%q): %v", test.base, err)
		}
		if got != test.want {
			t.Fatalf("endpoint(%q) = %q, want %q", test.base, got, test.want)
		}
	}
}

func TestEndpointRejectsBadInput(t *testing.T) {
	for _, base := range []string{"", "ftp://example.com", "://bad"} {
		if _, err := endpoint(base, "/chat/completions"); err == nil {
			t.Fatalf("endpoint(%q) should fail", base)
		}
	}
}

func TestKeyHint(t *testing.T) {
	if got := keyHint(""); got != "" {
		t.Fatalf("empty hint = %q", got)
	}
	if got := keyHint("abc"); got != "••••" {
		t.Fatalf("short hint = %q", got)
	}
	if got := keyHint("sk-1234567890"); got != "••••7890" {
		t.Fatalf("long hint = %q", got)
	}
}

func TestCleanTranslation(t *testing.T) {
	cases := map[string]string{
		"```\nMerhaba\n```": "Merhaba",
		`"Merhaba dünya"`:   "Merhaba dünya",
		"“Merhaba”":         "Merhaba",
		"  Merhaba  ":       "Merhaba",
	}
	for input, want := range cases {
		if got := cleanTranslation(input); got != want {
			t.Fatalf("cleanTranslation(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestTranslationPromptUsesLanguageNames(t *testing.T) {
	messages := translationMessages("tr", "en", "Merhaba")
	if len(messages) != 2 {
		t.Fatalf("messages = %d", len(messages))
	}
	if !strings.Contains(messages[0].Content, "Türkçe") || !strings.Contains(messages[0].Content, "English") {
		t.Fatalf("prompt missing language names: %q", messages[0].Content)
	}
}

func TestSettingsRoundTrip(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("HOME", dir)

	settings := defaultSettings()
	settings.APIKey = "sk-test-1234"
	settings.BaseURL = "http://127.0.0.1:8899"
	if err := saveSettings(settings); err != nil {
		t.Fatal(err)
	}
	path, err := settingsPath()
	if err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("settings mode = %o, want 600", info.Mode().Perm())
	}
	if filepath.Base(path) != "settings.json" {
		t.Fatalf("path = %s", path)
	}

	loaded, err := loadSettings()
	if err != nil {
		t.Fatal(err)
	}
	if loaded.APIKey != settings.APIKey || loaded.BaseURL != settings.BaseURL {
		t.Fatalf("loaded = %+v", loaded)
	}
}

func TestNormalizeFillsDefaults(t *testing.T) {
	settings := Settings{}
	if err := settings.normalize(); err != nil {
		t.Fatal(err)
	}
	if settings.BaseURL != "https://api.openai.com" || settings.ChatModel != "gpt-4o-mini" {
		t.Fatalf("settings = %+v", settings)
	}
	if settings.LangA != "tr" || settings.LangB != "en" {
		t.Fatalf("languages = %s/%s", settings.LangA, settings.LangB)
	}
}
