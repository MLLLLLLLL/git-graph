// Package repoinfo locates a repository and infers its GitHub owner/repo.
package repoinfo

import (
	"context"
	"regexp"
	"strings"

	"github.com/MLLLLLLLL/git-graph/native/internal/apierr"
	"github.com/MLLLLLLLL/git-graph/native/internal/execx"
)

type Parsed struct {
	Owner string
	Repo  string
}

type Info struct {
	RepoRoot    string  `json:"repoRoot"`
	GithubOwner *string `json:"githubOwner"`
	GithubRepo  *string `json:"githubRepo"`
}

var (
	sshShortPattern = regexp.MustCompile(`^git@github\.com:([^/]+)/(.+)$`)
	sshURLPattern   = regexp.MustCompile(`^ssh://git@github\.com/([^/]+)/(.+)$`)
	httpsPattern    = regexp.MustCompile(`^https?://github\.com/([^/]+)/(.+)$`)
)

// ParseGitHubRemote extracts owner/repo from the remote URL forms the
// original implementation accepts.
func ParseGitHubRemote(url string) *Parsed {
	trimmed := strings.TrimSpace(url)
	if trimmed == "" {
		return nil
	}

	for _, pattern := range []*regexp.Regexp{sshShortPattern, sshURLPattern, httpsPattern} {
		if match := pattern.FindStringSubmatch(trimmed); match != nil {
			return &Parsed{Owner: match[1], Repo: stripRepo(match[2])}
		}
	}
	return nil
}

func stripRepo(value string) string {
	return strings.TrimSuffix(strings.TrimRight(value, "/"), ".git")
}

// Get returns the repository root and, when origin points at GitHub, its owner/repo.
func Get(ctx context.Context, repoPath string) (Info, error) {
	result, err := execx.Run(ctx, "git", "-C", repoPath, "rev-parse", "--show-toplevel")
	if err != nil {
		return Info{}, err
	}
	repoRoot := strings.TrimSpace(result.Stdout)
	if repoRoot == "" {
		return Info{}, apierr.New(400, "无法定位仓库根目录："+repoPath)
	}

	var owner, repo *string
	if origin, err := execx.Run(ctx, "git", "-C", repoRoot, "remote", "get-url", "origin"); err == nil {
		if parsed := ParseGitHubRemote(strings.TrimSpace(origin.Stdout)); parsed != nil {
			owner = &parsed.Owner
			repo = &parsed.Repo
		}
	}

	return Info{RepoRoot: repoRoot, GithubOwner: owner, GithubRepo: repo}, nil
}
