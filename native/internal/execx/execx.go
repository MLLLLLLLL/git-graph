// Package execx runs external commands and maps their failures to the
// user-facing messages returned by the API.
package execx

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"

	"github.com/MLLLLLLLL/git-graph/native/internal/apierr"
)

const (
	DefaultTimeout = 30 * time.Second
	maxOutputBytes = 16 << 20
)

type Result struct {
	Stdout string
	Stderr string
}

// Run executes command with the default timeout.
func Run(ctx context.Context, command string, args ...string) (Result, error) {
	return RunTimeout(ctx, DefaultTimeout, command, args...)
}

func RunTimeout(ctx context.Context, timeout time.Duration, command string, args ...string) (Result, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(ctx, command, args...)
	hideWindow(cmd)

	var stdout, stderr limitedBuffer
	stdout.limit = maxOutputBytes
	stderr.limit = maxOutputBytes
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err := cmd.Run()
	if err == nil {
		return Result{Stdout: stdout.String(), Stderr: stderr.String()}, nil
	}

	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return Result{}, apierr.New(504, "命令执行超时，请检查网络或目标机器状态")
	}
	if errors.Is(err, exec.ErrNotFound) || errors.Is(err, exec.ErrDot) {
		return Result{}, apierr.Errorf(500, "未找到 %s 命令", command)
	}
	if stdout.overflow || stderr.overflow {
		return Result{}, apierr.New(502, "命令输出过大")
	}

	return Result{}, classify(command, stderr.String())
}

func classify(command, stderr string) *apierr.Error {
	lower := strings.ToLower(stderr)
	switch {
	case containsAny(lower, "command not found", "execvpe", "failed to exec"):
		return apierr.Errorf(500, "目标环境里未找到 %s 命令", command)
	case containsAny(lower, "no such file or directory", "cannot change to"):
		return apierr.New(400, "目录不存在，请检查路径")
	case strings.Contains(lower, "not a git repository"):
		return apierr.New(400, "该路径不是 Git 仓库")
	case strings.Contains(lower, "permission denied"):
		return apierr.New(403, "没有访问该路径的权限")
	}
	if message := strings.TrimSpace(stderr); message != "" {
		return apierr.New(502, message)
	}
	return apierr.New(502, "执行命令失败")
}

func containsAny(value string, needles ...string) bool {
	for _, needle := range needles {
		if strings.Contains(value, needle) {
			return true
		}
	}
	return false
}

type limitedBuffer struct {
	buf      bytes.Buffer
	limit    int
	overflow bool
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if b.buf.Len()+len(p) > b.limit {
		b.overflow = true
		return 0, fmt.Errorf("output exceeds %d bytes", b.limit)
	}
	return b.buf.Write(p)
}

func (b *limitedBuffer) String() string { return b.buf.String() }
