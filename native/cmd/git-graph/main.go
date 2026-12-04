package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/MLLLLLLLL/git-graph/native/internal/httpapi"
	"github.com/MLLLLLLLL/git-graph/native/internal/web"
)

var (
	version = "dev"
	commit  = "unknown"
)

func main() {
	port := flag.Int("port", 0, "监听端口")
	host := flag.String("host", "127.0.0.1", "监听地址")
	noOpen := flag.Bool("no-open", false, "启动后不自动打开浏览器")
	showVersion := flag.Bool("version", false, "打印版本后退出")
	flag.Usage = printUsage
	flag.Parse()

	if *showVersion {
		fmt.Printf("git-graph %s (%s)\n", version, commit)
		return
	}

	startPort, err := resolvePort(*port)
	if err != nil {
		fatal(err)
	}

	if err := run(*host, startPort, !*noOpen); err != nil {
		fatal(err)
	}
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "启动失败："+err.Error())
	os.Exit(1)
}

func resolvePort(flagValue int) (int, error) {
	if flagValue != 0 {
		if flagValue < 1 || flagValue > 65535 {
			return 0, fmt.Errorf("端口 %d 不合法", flagValue)
		}
		return flagValue, nil
	}
	if raw := strings.TrimSpace(os.Getenv("GIT_GRAPH_API_PORT")); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > 65535 {
			return 0, fmt.Errorf("GIT_GRAPH_API_PORT=%s 不合法", raw)
		}
		return value, nil
	}
	return 3001, nil
}

func accessTokenForHost(host string) (string, error) {
	hostname := strings.Trim(host, "[]")
	if strings.EqualFold(hostname, "localhost") {
		return "", nil
	}
	if ip := net.ParseIP(hostname); ip != nil && ip.IsLoopback() {
		return "", nil
	}
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return "", fmt.Errorf("生成访问令牌失败：%w", err)
	}
	return hex.EncodeToString(bytes), nil
}

func run(host string, startPort int, openBrowser bool) error {
	listener, port, err := listen(host, startPort)
	if err != nil {
		return err
	}
	defer listener.Close()

	accessToken, err := accessTokenForHost(host)
	if err != nil {
		return err
	}
	address := net.JoinHostPort(displayHost(host), strconv.Itoa(port))
	baseURL := "http://" + address
	browserURL := baseURL
	if accessToken != "" {
		browserURL += "/?gitGraphToken=" + url.QueryEscape(accessToken)
	}
	fmt.Printf("Git 图谱已启动：%s\n", browserURL)
	fmt.Printf("API: %s/api/git-graph\n", baseURL)

	if openBrowser {
		if err := launchBrowser(browserURL); err != nil {
			fmt.Fprintln(os.Stderr, "打开浏览器失败："+err.Error())
		}
	}

	server := &http.Server{
		Handler:           httpapi.New(web.Dist(), accessToken),
		ReadHeaderTimeout: 10 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownCtx)
	}()

	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func listen(host string, startPort int) (net.Listener, int, error) {
	const maxAttempts = 100
	var lastErr error
	for offset := 0; offset < maxAttempts; offset++ {
		port := startPort + offset
		if port > 65535 {
			break
		}
		listener, err := net.Listen("tcp", net.JoinHostPort(host, strconv.Itoa(port)))
		if err == nil {
			return listener, port, nil
		}
		if !isAddrInUse(err) {
			return nil, 0, err
		}
		lastErr = err
	}
	return nil, 0, fmt.Errorf("端口 %d–%d 都被占用：%v", startPort, startPort+maxAttempts-1, lastErr)
}

func isAddrInUse(err error) bool {
	if errors.Is(err, syscall.EADDRINUSE) {
		return true
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "address already in use") ||
		strings.Contains(lower, "only one usage of each socket address")
}

func displayHost(host string) string {
	switch host {
	case "", "0.0.0.0":
		return "127.0.0.1"
	case "::", "[::]":
		return "::1"
	}
	return host
}

func launchBrowser(url string) error {
	var command string
	var args []string
	switch runtime.GOOS {
	case "windows":
		command = "rundll32"
		args = []string{"url.dll,FileProtocolHandler", url}
	case "darwin":
		command = "open"
		args = []string{url}
	default:
		command = "xdg-open"
		args = []string{url}
	}
	return exec.Command(command, args...).Start()
}

func printUsage() {
	fmt.Fprintf(flag.CommandLine.Output(), `用法：git-graph [选项]

选项：
  --port <n>      监听端口（默认 3001，环境变量 GIT_GRAPH_API_PORT 可覆盖）
  --host <addr>   监听地址（默认 127.0.0.1；局域网访问用 0.0.0.0，启动 URL 会带访问令牌）
  --no-open       启动后不自动打开浏览器
  --version       打印版本
  --help          显示本帮助
`)
}
