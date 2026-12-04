package repoinfo

import (
	"context"
	"os/exec"
	"testing"

	"github.com/MLLLLLLLL/git-graph/native/internal/testfixture"
)

func TestParseGitHubRemote(t *testing.T) {
	cases := []struct {
		url  string
		want *Parsed
	}{
		{"git@github.com:example/fixture.git", &Parsed{Owner: "example", Repo: "fixture"}},
		{"ssh://git@github.com/example/fixture.git", &Parsed{Owner: "example", Repo: "fixture"}},
		{"https://github.com/example/fixture.git", &Parsed{Owner: "example", Repo: "fixture"}},
		{"http://github.com/example/fixture", &Parsed{Owner: "example", Repo: "fixture"}},
		{"https://github.com/example/fixture/", &Parsed{Owner: "example", Repo: "fixture"}},
		{"git@github.com:example/fixture.git/", &Parsed{Owner: "example", Repo: "fixture"}},
		{"https://gitlab.com/example/fixture", nil},
		{"", nil},
	}

	for _, tc := range cases {
		got := ParseGitHubRemote(tc.url)
		switch {
		case tc.want == nil && got != nil:
			t.Errorf("ParseGitHubRemote(%q) = %#v, want nil", tc.url, got)
		case tc.want != nil && (got == nil || *got != *tc.want):
			t.Errorf("ParseGitHubRemote(%q) = %#v, want %#v", tc.url, got, tc.want)
		}
	}
}

func TestGetWithFixture(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git 未安装")
	}
	repo, err := testfixture.Create(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	info, err := Get(context.Background(), repo.Dir)
	if err != nil {
		t.Fatal(err)
	}
	if info.GithubOwner == nil || *info.GithubOwner != "example" {
		t.Errorf("githubOwner = %v, want example", info.GithubOwner)
	}
	if info.GithubRepo == nil || *info.GithubRepo != "fixture" {
		t.Errorf("githubRepo = %v, want fixture", info.GithubRepo)
	}
}
