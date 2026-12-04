// Package gitgraph reads a repository's commit history.
//
// The git log format and record parsing are ported from server/gitGraph.ts,
// which in turn derives from zai-org/ZCode (Apache-2.0). See NOTICE.md.
package gitgraph

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/MLLLLLLLL/git-graph/native/internal/apierr"
	"github.com/MLLLLLLLL/git-graph/native/internal/execx"
)

const (
	DefaultMaxCount = 100
	MaxMaxCount     = 200
	recordSeparator = "\x1e"
	fieldSeparator  = "\x00"
)

type Ref struct {
	Name string `json:"name"`
	Kind string `json:"kind"`
}

type Commit struct {
	Hash         string   `json:"hash"`
	Parents      []string `json:"parents"`
	Refs         []Ref    `json:"refs"`
	Subject      string   `json:"subject"`
	AuthorName   *string  `json:"authorName"`
	AuthoredAtMs *int64   `json:"authoredAtMs"`
}

type Result struct {
	Commits  []Commit `json:"commits"`
	HasMore  bool     `json:"hasMore"`
	RepoRoot string   `json:"repoRoot"`
}

func runGit(ctx context.Context, repoPath string, args ...string) (execx.Result, error) {
	return execx.Run(ctx, "git", append([]string{"-C", repoPath}, args...)...)
}

// Get returns one page of the commit history for repoPath.
func Get(ctx context.Context, repoPath string, maxCount, skip *float64) (Result, error) {
	rootResult, err := runGit(ctx, repoPath, "rev-parse", "--show-toplevel")
	if err != nil {
		return Result{}, err
	}
	repoRoot := strings.TrimSpace(rootResult.Stdout)
	if repoRoot == "" {
		return Result{}, apierr.New(400, "无法定位仓库根目录："+repoPath)
	}

	normalizedMax := normalizeMaxCount(maxCount)
	normalizedSkip := normalizeSkip(skip)

	logResult, err := runGit(ctx, repoRoot,
		"log",
		"HEAD",
		"--branches",
		"--tags",
		"--remotes",
		"--date-order",
		"--topo-order",
		fmt.Sprintf("--skip=%d", normalizedSkip),
		fmt.Sprintf("--max-count=%d", normalizedMax+1),
		"--format=%H%x00%P%x00%an%x00%at%x00%s%x00%D%x1e",
	)
	if err != nil {
		if isEmptyRepository(err.Error()) {
			return Result{Commits: []Commit{}, HasMore: false, RepoRoot: repoRoot}, nil
		}
		return Result{}, err
	}

	commits := ParseRecords(logResult.Stdout)
	hasMore := len(commits) > normalizedMax
	if hasMore {
		commits = commits[:normalizedMax]
	}
	return Result{Commits: commits, HasMore: hasMore, RepoRoot: repoRoot}, nil
}

func normalizeMaxCount(value *float64) int {
	if value == nil || math.IsNaN(*value) || math.IsInf(*value, 0) {
		return DefaultMaxCount
	}
	count := int(math.Floor(*value))
	if count < 1 {
		count = 1
	}
	if count > MaxMaxCount {
		count = MaxMaxCount
	}
	return count
}

func normalizeSkip(value *float64) int {
	if value == nil || math.IsNaN(*value) || math.IsInf(*value, 0) {
		return 0
	}
	skip := math.Floor(*value)
	if skip < 0 {
		return 0
	}
	if skip > math.MaxInt32 {
		return math.MaxInt32
	}
	return int(skip)
}

func isEmptyRepository(message string) bool {
	lower := strings.ToLower(message)
	for _, marker := range []string{
		"does not have any commits yet",
		"your current branch",
		"bad default revision",
		"ambiguous argument 'head'",
	} {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

// ParseRecords turns the NUL/RS separated git log output into commits.
func ParseRecords(stdout string) []Commit {
	commits := []Commit{}
	for _, record := range strings.Split(stdout, recordSeparator) {
		record = strings.TrimSpace(record)
		if record == "" {
			continue
		}

		fields := strings.Split(record, fieldSeparator)
		hash := field(fields, 0)
		if hash == "" {
			continue
		}

		parents := []string{}
		for _, parent := range strings.Split(field(fields, 1), " ") {
			if parent != "" {
				parents = append(parents, parent)
			}
		}

		var authorName *string
		if name := field(fields, 2); name != "" {
			authorName = &name
		}

		var authoredAtMs *int64
		if raw := strings.TrimSpace(field(fields, 3)); raw != "" {
			if seconds, err := strconv.ParseInt(raw, 10, 64); err == nil {
				milliseconds := seconds * 1000
				authoredAtMs = &milliseconds
			}
		}

		commits = append(commits, Commit{
			Hash:         hash,
			Parents:      parents,
			Refs:         parseRefs(field(fields, 5)),
			Subject:      field(fields, 4),
			AuthorName:   authorName,
			AuthoredAtMs: authoredAtMs,
		})
	}
	return commits
}

func field(fields []string, index int) string {
	if index >= len(fields) {
		return ""
	}
	return fields[index]
}

func parseRefs(rawDecorations string) []Ref {
	refs := []Ref{}
	for _, part := range strings.Split(rawDecorations, ", ") {
		decoration := strings.TrimSpace(part)
		if decoration == "" {
			continue
		}

		const headPointer = "HEAD -> "
		if strings.HasPrefix(decoration, headPointer) {
			addRef(&refs, Ref{Name: "HEAD", Kind: "head"})
			if pointed := parseDecorationRef(strings.TrimPrefix(decoration, headPointer)); pointed != nil {
				addRef(&refs, *pointed)
			}
			continue
		}

		if parsed := parseDecorationRef(decoration); parsed != nil {
			addRef(&refs, *parsed)
		}
	}
	return refs
}

func parseDecorationRef(rawRef string) *Ref {
	ref := strings.TrimSpace(rawRef)
	if ref == "" {
		return nil
	}

	if ref == "HEAD" {
		return &Ref{Name: "HEAD", Kind: "head"}
	}

	const tagPrefix = "tag: "
	if strings.HasPrefix(ref, tagPrefix) {
		tagRef := strings.TrimSpace(strings.TrimPrefix(ref, tagPrefix))
		name := strings.TrimPrefix(tagRef, "refs/tags/")
		if name == "" {
			return nil
		}
		return &Ref{Name: name, Kind: "tag"}
	}

	for _, prefix := range []string{"refs/heads/", "refs/remotes/", "refs/tags/"} {
		if strings.HasPrefix(ref, prefix) {
			name := strings.TrimPrefix(ref, prefix)
			if name == "" {
				return nil
			}
			kind := "branch"
			if prefix == "refs/remotes/" {
				kind = "remote"
			}
			if prefix == "refs/tags/" {
				kind = "tag"
			}
			return &Ref{Name: name, Kind: kind}
		}
	}

	kind := "branch"
	if strings.Contains(ref, "/") {
		kind = "remote"
	}
	return &Ref{Name: ref, Kind: kind}
}

func addRef(refs *[]Ref, ref Ref) {
	for _, candidate := range *refs {
		if candidate.Kind == ref.Kind && candidate.Name == ref.Name {
			return
		}
	}
	*refs = append(*refs, ref)
}
