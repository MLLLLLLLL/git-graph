// Package httpapi serves the JSON API and the embedded frontend.
package httpapi

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io/fs"
	"math"
	"net"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"

	"github.com/MLLLLLLLL/git-graph/native/internal/apierr"
	"github.com/MLLLLLLLL/git-graph/native/internal/environments"
	"github.com/MLLLLLLLL/git-graph/native/internal/gitgraph"
	"github.com/MLLLLLLLL/git-graph/native/internal/repoinfo"
)

type Server struct {
	dist        fs.FS
	accessToken string
}

func New(dist fs.FS, accessToken ...string) http.Handler {
	token := ""
	if len(accessToken) > 0 {
		token = accessToken[0]
	}
	server := &Server{dist: dist, accessToken: token}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/git-graph", server.handleGitGraph)
	mux.HandleFunc("GET /api/environments", server.handleEnvironments)
	mux.HandleFunc("GET /api/repo-info", server.handleRepoInfo)
	mux.HandleFunc("/api/", handleUnimplemented)
	mux.Handle("/", server.staticHandler())
	return server.guard(mux)
}

func (s *Server) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.accessToken == "" {
			if !isLoopbackHost(r.Host) {
				writeError(w, http.StatusForbidden, "仅允许通过本机地址访问")
				return
			}
			if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
				writeError(w, http.StatusForbidden, "拒绝跨站请求")
				return
			}
		} else if strings.HasPrefix(r.URL.Path, "/api/") {
			provided := r.Header.Get("X-Git-Graph-Token")
			if subtle.ConstantTimeCompare([]byte(provided), []byte(s.accessToken)) != 1 {
				writeError(w, http.StatusUnauthorized, "访问令牌无效")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func isLoopbackHost(hostport string) bool {
	hostname := hostport
	if host, _, err := net.SplitHostPort(hostport); err == nil {
		hostname = host
	}
	hostname = strings.TrimSuffix(strings.ToLower(strings.Trim(hostname, "[]")), ".")
	return hostname == "localhost" || hostname == "127.0.0.1" || hostname == "::1"
}

type gitGraphResponse struct {
	Commits  []gitgraph.Commit `json:"commits"`
	HasMore  bool              `json:"hasMore"`
	RepoRoot string            `json:"repoRoot"`
	Env      string            `json:"env"`
}

func (s *Server) handleGitGraph(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	rawPath := strings.TrimSpace(query.Get("path"))

	env, err := environments.Get(resolveEnvParam(query.Get("env")))
	if err != nil {
		respondError(w, err)
		return
	}
	if rawPath == "" && env.Kind != "local" {
		writeError(w, http.StatusBadRequest, "远程环境需要提供仓库路径")
		return
	}

	repoPath := rawPath
	if repoPath == "" {
		workingDir, err := os.Getwd()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		repoPath = workingDir
	}

	result, err := gitgraph.Get(
		r.Context(),
		repoPath,
		parseNumberParam(query.Get("maxCount")),
		parseNumberParam(query.Get("skip")),
	)
	if err != nil {
		respondError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, gitGraphResponse{
		Commits:  result.Commits,
		HasMore:  result.HasMore,
		RepoRoot: result.RepoRoot,
		Env:      env.ID,
	})
}

func (s *Server) handleEnvironments(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, environments.List())
}

func (s *Server) handleRepoInfo(w http.ResponseWriter, r *http.Request) {
	rawPath := strings.TrimSpace(r.URL.Query().Get("path"))
	if rawPath == "" {
		writeError(w, http.StatusBadRequest, "请提供仓库路径")
		return
	}

	env, err := environments.Get(resolveEnvParam(r.URL.Query().Get("env")))
	if err != nil {
		respondError(w, err)
		return
	}
	if env.Kind != "local" {
		writeError(w, http.StatusBadRequest, "远程环境将在后续阶段实现")
		return
	}

	info, err := repoinfo.Get(r.Context(), rawPath)
	if err != nil {
		respondError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) staticHandler() http.Handler {
	fileServer := http.FileServerFS(s.dist)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.dist == nil {
			http.Error(w, "前端资源未构建，请运行 native/build.ps1", http.StatusInternalServerError)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}

		requestPath := path.Clean("/" + r.URL.Path)
		if requestPath != "/" {
			name := strings.TrimPrefix(requestPath, "/")
			if info, err := fs.Stat(s.dist, name); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(w, r)
				return
			}
		}
		s.serveIndex(w, r)
	})
}

func (s *Server) serveIndex(w http.ResponseWriter, r *http.Request) {
	index, err := fs.ReadFile(s.dist, "index.html")
	if err != nil {
		http.Error(w, "前端资源未构建，请运行 native/build.ps1", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Length", strconv.Itoa(len(index)))
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(index)
	}
}

func handleUnimplemented(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/github/") {
		writeError(w, http.StatusNotImplemented, "看板将在下一阶段实现")
		return
	}
	writeError(w, http.StatusNotImplemented, "该接口将在后续阶段实现")
}

func resolveEnvParam(value string) string {
	if env := strings.TrimSpace(value); env != "" {
		return env
	}
	return "local"
}

func parseNumberParam(value string) *float64 {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
		return nil
	}
	return &parsed
}

func respondError(w http.ResponseWriter, err error) {
	var apiErr *apierr.Error
	if errors.As(err, &apiErr) {
		writeError(w, apiErr.Status, apiErr.Message)
		return
	}
	writeError(w, http.StatusInternalServerError, err.Error())
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
