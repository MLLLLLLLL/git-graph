// Package testfixture builds a deterministic Git repository for tests and
// for recording golden API responses.
package testfixture

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

type Repo struct {
	Dir        string
	Initial    string
	Feature    string
	MainSecond string
	Merge      string
	MainThird  string
	MainFourth string
}

// Create builds the fixture repository inside dir, which must not already be
// a Git repository.
func Create(dir string) (Repo, error) {
	absolute, err := filepath.Abs(dir)
	if err != nil {
		return Repo{}, err
	}
	if _, err := os.Stat(filepath.Join(absolute, ".git")); err == nil {
		return Repo{}, fmt.Errorf("%s 已经是一个 Git 仓库", absolute)
	}
	if err := os.MkdirAll(absolute, 0o755); err != nil {
		return Repo{}, err
	}

	for _, args := range [][]string{
		{"init", "-b", "main"},
		{"config", "user.name", "Fixture User"},
		{"config", "user.email", "fixture@example.com"},
		{"config", "core.autocrlf", "false"},
		{"config", "commit.gpgsign", "false"},
		{"config", "tag.gpgsign", "false"},
	} {
		if _, err := run(absolute, nil, args...); err != nil {
			return Repo{}, err
		}
	}

	repo := Repo{Dir: absolute}
	if repo.Initial, err = commit(absolute, "2020-01-01T00:00:00+0000", "初始提交\n\n包含中文说明", map[string]string{
		"README.md": "# Fixture\n",
	}); err != nil {
		return Repo{}, err
	}
	if _, err := run(absolute, nil, "checkout", "-b", "feature"); err != nil {
		return Repo{}, err
	}
	if repo.Feature, err = commit(absolute, "2020-01-02T00:00:00+0000", "feature: 添加功能", map[string]string{
		"feature.txt": "feature\n",
	}); err != nil {
		return Repo{}, err
	}
	if _, err := run(absolute, nil, "checkout", "main"); err != nil {
		return Repo{}, err
	}
	if repo.MainSecond, err = commit(absolute, "2020-01-03T00:00:00+0000", "main: 第二个提交", map[string]string{
		"main.txt": "main\n",
	}); err != nil {
		return Repo{}, err
	}
	if _, err := run(absolute, dateEnv("2020-01-04T00:00:00+0000"), "merge", "--no-ff", "-m", "合并 feature", "feature"); err != nil {
		return Repo{}, err
	}
	if repo.Merge, err = head(absolute); err != nil {
		return Repo{}, err
	}
	if _, err := run(absolute, nil, "tag", "v1.0", repo.MainSecond); err != nil {
		return Repo{}, err
	}
	if repo.MainThird, err = commit(absolute, "2020-01-06T00:00:00+0000", "main: 第三个提交", map[string]string{
		"main.txt": "main\nthird\n",
	}); err != nil {
		return Repo{}, err
	}
	if repo.MainFourth, err = commit(absolute, "2020-01-07T00:00:00+0000", "main: 第四个提交", map[string]string{
		"main.txt": "main\nthird\nfourth\n",
	}); err != nil {
		return Repo{}, err
	}

	for _, args := range [][]string{
		{"update-ref", "refs/remotes/origin/main", repo.MainFourth},
		{"update-ref", "refs/remotes/origin/feature", repo.Feature},
		{"symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"},
		{"remote", "add", "origin", "https://github.com/example/fixture.git"},
	} {
		if _, err := run(absolute, nil, args...); err != nil {
			return Repo{}, err
		}
	}

	return repo, nil
}

func commit(dir, date, message string, files map[string]string) (string, error) {
	for name, content := range files {
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return "", err
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			return "", err
		}
	}
	if _, err := run(dir, nil, "add", "-A"); err != nil {
		return "", err
	}
	if _, err := run(dir, dateEnv(date), "commit", "-m", message); err != nil {
		return "", err
	}
	return head(dir)
}

func head(dir string) (string, error) {
	output, err := run(dir, nil, "rev-parse", "HEAD")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(output), nil
}

func dateEnv(date string) []string {
	return []string{"GIT_AUTHOR_DATE=" + date, "GIT_COMMITTER_DATE=" + date}
}

func run(dir string, extraEnv []string, args ...string) (string, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if len(extraEnv) > 0 {
		cmd.Env = append(os.Environ(), extraEnv...)
	}
	output, err := cmd.CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("git %s 失败：%v\n%s", strings.Join(args, " "), err, output)
	}
	return string(output), nil
}
