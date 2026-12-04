package gitgraph

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/MLLLLLLLL/git-graph/native/internal/testfixture"
)

func TestParseRecords(t *testing.T) {
	stdout := "abc\x00p1 p2\x00Alice\x001600000000\x00subject\x00HEAD -> main, tag: v1.0, origin/main, refs/heads/release\x1e" +
		"def\x00\x00\x00not-a-number\x00second\x00\x1e"

	commits := ParseRecords(stdout)
	if len(commits) != 2 {
		t.Fatalf("ParseRecords returned %d commits, want 2", len(commits))
	}

	first := commits[0]
	if first.Hash != "abc" {
		t.Errorf("hash = %q, want abc", first.Hash)
	}
	if !reflect.DeepEqual(first.Parents, []string{"p1", "p2"}) {
		t.Errorf("parents = %#v, want [p1 p2]", first.Parents)
	}
	if first.AuthorName == nil || *first.AuthorName != "Alice" {
		t.Errorf("authorName = %v, want Alice", first.AuthorName)
	}
	if first.AuthoredAtMs == nil || *first.AuthoredAtMs != 1600000000000 {
		t.Errorf("authoredAtMs = %v, want 1600000000000", first.AuthoredAtMs)
	}
	wantRefs := []Ref{
		{Name: "HEAD", Kind: "head"},
		{Name: "main", Kind: "branch"},
		{Name: "v1.0", Kind: "tag"},
		{Name: "origin/main", Kind: "remote"},
		{Name: "release", Kind: "branch"},
	}
	if !reflect.DeepEqual(first.Refs, wantRefs) {
		t.Errorf("refs = %#v, want %#v", first.Refs, wantRefs)
	}

	second := commits[1]
	if second.AuthorName != nil {
		t.Errorf("empty authorName decoded as %q, want nil", *second.AuthorName)
	}
	if second.AuthoredAtMs != nil {
		t.Errorf("invalid timestamp decoded as %d, want nil", *second.AuthoredAtMs)
	}
	if len(second.Parents) != 0 || second.Parents == nil {
		t.Errorf("parents = %#v, want empty non-nil slice", second.Parents)
	}
	if len(second.Refs) != 0 || second.Refs == nil {
		t.Errorf("refs = %#v, want empty non-nil slice", second.Refs)
	}
}

func TestParseRefsKeepsCommaInBranchName(t *testing.T) {
	got := parseRefs("HEAD -> main, refs/heads/topic,review")
	want := []Ref{
		{Name: "HEAD", Kind: "head"},
		{Name: "main", Kind: "branch"},
		{Name: "topic,review", Kind: "branch"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("parseRefs() = %#v, want %#v", got, want)
	}
}

func TestNormalize(t *testing.T) {
	number := func(value float64) *float64 { return &value }

	maxCases := []struct {
		name  string
		input *float64
		want  int
	}{
		{"unset", nil, DefaultMaxCount},
		{"zero", number(0), 1},
		{"fraction", number(50.9), 50},
		{"too large", number(999), MaxMaxCount},
		{"negative", number(-5), 1},
	}
	for _, tc := range maxCases {
		t.Run("max/"+tc.name, func(t *testing.T) {
			if got := normalizeMaxCount(tc.input); got != tc.want {
				t.Errorf("normalizeMaxCount(%v) = %d, want %d", tc.input, got, tc.want)
			}
		})
	}

	skipCases := []struct {
		name  string
		input *float64
		want  int
	}{
		{"unset", nil, 0},
		{"fraction", number(2.9), 2},
		{"negative", number(-3), 0},
	}
	for _, tc := range skipCases {
		t.Run("skip/"+tc.name, func(t *testing.T) {
			if got := normalizeSkip(tc.input); got != tc.want {
				t.Errorf("normalizeSkip(%v) = %d, want %d", tc.input, got, tc.want)
			}
		})
	}
}

func TestGetWithFixture(t *testing.T) {
	requireGit(t)
	repo, err := testfixture.Create(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	maxCount := 4.0
	first, err := Get(context.Background(), repo.Dir, &maxCount, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Commits) != 4 {
		t.Fatalf("first page has %d commits, want 4", len(first.Commits))
	}
	if !first.HasMore {
		t.Error("first page should report hasMore")
	}
	if !samePath(first.RepoRoot, repo.Dir) {
		t.Errorf("repoRoot = %q, want %q", first.RepoRoot, repo.Dir)
	}
	newest := first.Commits[0]
	if newest.Hash != repo.MainFourth {
		t.Errorf("newest hash = %q, want %q", newest.Hash, repo.MainFourth)
	}
	if !hasRef(newest.Refs, "HEAD", "head") {
		t.Errorf("newest refs = %#v, want HEAD", newest.Refs)
	}
	if !hasRef(newest.Refs, "origin/main", "remote") {
		t.Errorf("newest refs = %#v, want origin/main", newest.Refs)
	}

	skip := 4.0
	pageSize := 10.0
	second, err := Get(context.Background(), repo.Dir, &pageSize, &skip)
	if err != nil {
		t.Fatal(err)
	}
	if len(second.Commits) != 2 {
		t.Fatalf("second page has %d commits, want 2", len(second.Commits))
	}
	if second.HasMore {
		t.Error("second page should not report hasMore")
	}
}

func TestGetEmptyRepository(t *testing.T) {
	requireGit(t)
	dir := t.TempDir()
	command := exec.Command("git", "init", "-b", "main")
	command.Dir = dir
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("git init 失败：%v\n%s", err, output)
	}

	result, err := Get(context.Background(), dir, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Commits) != 0 || result.HasMore {
		t.Errorf("empty repository returned %d commits, hasMore=%v", len(result.Commits), result.HasMore)
	}
}

func TestMatchesGolden(t *testing.T) {
	requireGit(t)
	repo, err := testfixture.Create(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	golden, err := os.ReadFile(filepath.Join("testdata", "golden.json"))
	if err != nil {
		t.Fatalf("读取黄金样本失败：%v", err)
	}
	var want Result
	if err := json.Unmarshal(golden, &want); err != nil {
		t.Fatalf("黄金样本不是合法 JSON：%v", err)
	}

	maxCount := 4.0
	got, err := Get(context.Background(), repo.Dir, &maxCount, nil)
	if err != nil {
		t.Fatal(err)
	}
	got.RepoRoot = ""
	want.RepoRoot = ""
	if !reflect.DeepEqual(got, want) {
		gotJSON, _ := json.MarshalIndent(got, "", "  ")
		wantJSON, _ := json.MarshalIndent(want, "", "  ")
		t.Errorf("与黄金样本不一致\ngot:\n%s\nwant:\n%s", gotJSON, wantJSON)
	}
}

func requireGit(t *testing.T) {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git 未安装")
	}
}

func samePath(a, b string) bool {
	left := filepath.ToSlash(filepath.Clean(a))
	right := filepath.ToSlash(filepath.Clean(b))
	return strings.EqualFold(left, right)
}

func hasRef(refs []Ref, name, kind string) bool {
	for _, ref := range refs {
		if ref.Name == name && ref.Kind == kind {
			return true
		}
	}
	return false
}
