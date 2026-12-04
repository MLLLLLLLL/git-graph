package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os/exec"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/MLLLLLLLL/git-graph/native/internal/testfixture"
)

func newTestHandler() http.Handler {
	return New(fstest.MapFS{
		"index.html":    &fstest.MapFile{Data: []byte("<html>ok</html>")},
		"assets/app.js": &fstest.MapFile{Data: []byte("console.log('ok')")},
	})
}

func performRequest(handler http.Handler, method, target string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, nil)
	request.Host = "127.0.0.1"
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func decodeError(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	var payload struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatalf("响应不是 JSON：%v（%q）", err, recorder.Body.String())
	}
	return payload.Error
}

func TestEnvironments(t *testing.T) {
	recorder := performRequest(newTestHandler(), http.MethodGet, "/api/environments")
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}

	var payload struct {
		Environments []struct {
			ID    string `json:"id"`
			Kind  string `json:"kind"`
			Label string `json:"label"`
		} `json:"environments"`
		WSLSupported bool `json:"wslSupported"`
		WSLAvailable bool `json:"wslAvailable"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Environments) != 1 || payload.Environments[0].ID != "local" {
		t.Errorf("environments = %#v, want only local", payload.Environments)
	}
	if payload.WSLSupported || payload.WSLAvailable {
		t.Errorf("WSL should be disabled in M1, got supported=%v available=%v", payload.WSLSupported, payload.WSLAvailable)
	}
}

func TestBoardRoutesNotImplemented(t *testing.T) {
	recorder := performRequest(newTestHandler(), http.MethodGet, "/api/github/status?repo=example/fixture")
	if recorder.Code != http.StatusNotImplemented {
		t.Fatalf("status = %d, want 501", recorder.Code)
	}
	if message := decodeError(t, recorder); message != "看板将在下一阶段实现" {
		t.Errorf("error = %q", message)
	}
}

func TestRejectsNonLoopbackHost(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/api/environments", nil)
	request.Host = "attacker.example"
	recorder := httptest.NewRecorder()
	newTestHandler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", recorder.Code)
	}
}

func TestAccessTokenProtectsAPI(t *testing.T) {
	handler := New(fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("ok")}}, "secret")
	request := httptest.NewRequest(http.MethodGet, "/api/environments", nil)
	request.Host = "192.168.1.20:3001"
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("missing token status = %d, want 401", recorder.Code)
	}

	request = httptest.NewRequest(http.MethodGet, "/api/environments", nil)
	request.Host = "192.168.1.20:3001"
	request.Header.Set("X-Git-Graph-Token", "secret")
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("valid token status = %d, want 200", recorder.Code)
	}
}

func TestRepoInfoRequiresPath(t *testing.T) {
	recorder := performRequest(newTestHandler(), http.MethodGet, "/api/repo-info")
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", recorder.Code)
	}
	if message := decodeError(t, recorder); message != "请提供仓库路径" {
		t.Errorf("error = %q", message)
	}
}

func TestGitGraphMissingDirectory(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git 未安装")
	}
	missing := filepath.Join(t.TempDir(), "missing")
	query := url.Values{"path": {missing}, "env": {"local"}}.Encode()
	recorder := performRequest(newTestHandler(), http.MethodGet, "/api/git-graph?"+query)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400（body=%q）", recorder.Code, recorder.Body.String())
	}
	if message := decodeError(t, recorder); message != "目录不存在，请检查路径" {
		t.Errorf("error = %q", message)
	}
}

func TestGitGraphFixture(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git 未安装")
	}
	repo, err := testfixture.Create(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	query := url.Values{"path": {repo.Dir}, "env": {"local"}, "maxCount": {"3"}}.Encode()
	recorder := performRequest(newTestHandler(), http.MethodGet, "/api/git-graph?"+query)
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, body=%q", recorder.Code, recorder.Body.String())
	}

	var payload struct {
		Commits []struct {
			Hash string `json:"hash"`
		} `json:"commits"`
		HasMore  bool   `json:"hasMore"`
		RepoRoot string `json:"repoRoot"`
		Env      string `json:"env"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Commits) != 3 {
		t.Errorf("commits = %d, want 3", len(payload.Commits))
	}
	if !payload.HasMore {
		t.Error("hasMore = false, want true")
	}
	if payload.Env != "local" {
		t.Errorf("env = %q, want local", payload.Env)
	}
	if payload.RepoRoot == "" {
		t.Error("repoRoot is empty")
	}
}

func TestStaticAndSPAFallback(t *testing.T) {
	handler := newTestHandler()

	for _, target := range []string{"/", "/board/42"} {
		recorder := performRequest(handler, http.MethodGet, target)
		if recorder.Code != http.StatusOK {
			t.Fatalf("%s status = %d, want 200", target, recorder.Code)
		}
		if body := recorder.Body.String(); body != "<html>ok</html>" {
			t.Errorf("%s body = %q", target, body)
		}
	}

	recorder := performRequest(handler, http.MethodGet, "/assets/app.js")
	if recorder.Code != http.StatusOK {
		t.Fatalf("asset status = %d, want 200", recorder.Code)
	}
	if body := recorder.Body.String(); body != "console.log('ok')" {
		t.Errorf("asset body = %q", body)
	}
}

func TestUnknownAPIPost(t *testing.T) {
	recorder := performRequest(newTestHandler(), http.MethodPost, "/api/git-graph")
	if recorder.Code != http.StatusNotImplemented {
		t.Fatalf("status = %d, want 501", recorder.Code)
	}
	if message := decodeError(t, recorder); message != "该接口将在后续阶段实现" {
		t.Errorf("error = %q", message)
	}
}
