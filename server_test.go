package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func testServer(t *testing.T) (*httptest.Server, *App) {
	t.Helper()
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("HOME", t.TempDir())

	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/chat/completions":
			var request chatRequest
			_ = json.NewDecoder(r.Body).Decode(&request)
			content := "Hello"
			system := ""
			user := ""
			for _, message := range request.Messages {
				if message.Role == "system" {
					system = message.Content
				}
				if message.Role == "user" {
					user = message.Content
				}
			}
			if strings.Contains(system, "özetle") {
				content = "Özet"
			} else if user == "Yanıt olarak yalnızca OK yaz." {
				content = "OK"
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"choices": []map[string]any{
					{"message": map[string]string{"role": "assistant", "content": content}},
				},
			})
		case "/v1/audio/transcriptions":
			_ = r.ParseMultipartForm(10 << 20)
			text := "Merhaba"
			if r.FormValue("language") == "en" {
				text = "Hello"
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"text": text})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(mock.Close)

	settings := defaultSettings()
	settings.BaseURL = mock.URL
	settings.APIKey = "test-key"
	settings.ChatModel = "mock"
	settings.STTModel = "mock"
	app := newApp(settings)

	webFS := fstest.MapFS{
		"index.html": &fstest.MapFile{Data: []byte("<!doctype html><title>test</title>")},
	}
	server := httptest.NewServer(app.routes(webFS))
	t.Cleanup(server.Close)
	return server, app
}

func TestTranslateHandler(t *testing.T) {
	server, _ := testServer(t)
	body := `{"text":"Merhaba","from":"tr","to":"en"}`
	response, err := http.Post(server.URL+"/api/translate", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(response.Body)
		t.Fatalf("status = %d, body = %s", response.StatusCode, raw)
	}
	var parsed struct {
		Translation string `json:"translation"`
	}
	if err := json.NewDecoder(response.Body).Decode(&parsed); err != nil {
		t.Fatal(err)
	}
	if parsed.Translation != "Hello" {
		t.Fatalf("translation = %q", parsed.Translation)
	}
}

func TestTranscribeHandler(t *testing.T) {
	server, _ := testServer(t)
	wav := append([]byte("RIFF\x24\x00\x00\x00WAVEfmt "), make([]byte, 64)...)
	response, err := http.Post(server.URL+"/api/transcribe?lang=en", "audio/wav", bytes.NewReader(wav))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(response.Body)
		t.Fatalf("status = %d, body = %s", response.StatusCode, raw)
	}
	var parsed struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(response.Body).Decode(&parsed); err != nil {
		t.Fatal(err)
	}
	if parsed.Text != "Hello" {
		t.Fatalf("text = %q", parsed.Text)
	}
}

func TestSettingsHandlerNeverReturnsKey(t *testing.T) {
	server, _ := testServer(t)
	response, err := http.Get(server.URL + "/api/settings")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	raw, _ := io.ReadAll(response.Body)
	if strings.Contains(string(raw), `"apiKey"`) {
		t.Fatalf("settings leaked apiKey: %s", raw)
	}
	if !strings.Contains(string(raw), `"hasKey":true`) {
		t.Fatalf("settings missing hasKey: %s", raw)
	}
}

func TestSettingsClearKey(t *testing.T) {
	server, _ := testServer(t)
	response, err := http.Post(server.URL+"/api/settings", "application/json", strings.NewReader(`{"clearKey":true}`))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	raw, _ := io.ReadAll(response.Body)
	if !strings.Contains(string(raw), `"hasKey":false`) {
		t.Fatalf("key not cleared: %s", raw)
	}
}

func TestSummaryHandler(t *testing.T) {
	server, _ := testServer(t)
	body := `{"turns":[{"side":"a","text":"Merhaba","translation":"Hello"}],"langA":"tr","langB":"en"}`
	response, err := http.Post(server.URL+"/api/summary", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var parsed struct {
		Summary string `json:"summary"`
	}
	if err := json.NewDecoder(response.Body).Decode(&parsed); err != nil {
		t.Fatal(err)
	}
	if parsed.Summary != "Özet" {
		t.Fatalf("summary = %q", parsed.Summary)
	}
}

func TestSameOriginProtection(t *testing.T) {
	server, _ := testServer(t)

	request, _ := http.NewRequest(http.MethodPost, server.URL+"/api/translate", strings.NewReader(`{"text":"a","from":"tr","to":"en"}`))
	request.Header.Set("Origin", "http://evil.example")
	request.Header.Set("Content-Type", "application/json")
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("evil origin status = %d", response.StatusCode)
	}

	request, _ = http.NewRequest(http.MethodPost, server.URL+"/api/translate", strings.NewReader(`{"text":"a","from":"tr","to":"en"}`))
	request.Header.Set("Origin", "http://"+strings.TrimPrefix(server.URL, "http://"))
	request.Header.Set("Content-Type", "application/json")
	response, err = http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("same origin status = %d", response.StatusCode)
	}
}
