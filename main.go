package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"time"
)

//go:embed web
var embeddedWeb embed.FS

func main() {
	port := flag.Int("port", 4173, "yerel sunucu portu")
	noOpen := flag.Bool("no-open", false, "tarayıcıyı otomatik açma")
	flag.Parse()

	webFS, err := fs.Sub(embeddedWeb, "web")
	if err != nil {
		log.Fatal(err)
	}

	settings, err := loadSettings()
	if err != nil {
		log.Printf("Ayarlar yüklenemedi, varsayılanlar kullanılacak: %v", err)
		settings = defaultSettings()
	}

	app := newApp(settings)
	listener, actualPort, err := listen(*port)
	if err != nil {
		log.Fatal(err)
	}

	url := fmt.Sprintf("http://127.0.0.1:%d", actualPort)
	if path, err := settingsPath(); err == nil {
		log.Printf("Ayarlar: %s", path)
	}
	log.Printf("Translater Go hazır: %s", url)
	if !*noOpen {
		go openBrowser(url)
	}

	server := &http.Server{
		Handler:           app.routes(webFS),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       120 * time.Second,
		WriteTimeout:      180 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownCtx)
	}()

	if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}

func listen(start int) (net.Listener, int, error) {
	var lastErr error
	for port := start; port < start+20; port++ {
		listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
		if err == nil {
			return listener, port, nil
		}
		lastErr = err
	}
	return nil, 0, fmt.Errorf("uygun port bulunamadı: %w", lastErr)
}

func openBrowser(url string) {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		command = exec.Command("open", url)
	case "windows":
		command = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		command = exec.Command("xdg-open", url)
	}
	_ = command.Start()
}
