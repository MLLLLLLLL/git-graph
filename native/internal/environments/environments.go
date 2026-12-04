// Package environments lists the places a repository can be read from.
//
// M1 only exposes the local machine. WSL and SSH arrive in later milestones.
package environments

import (
	"strings"

	"github.com/MLLLLLLLL/git-graph/native/internal/apierr"
)

type Environment struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Label string `json:"label"`
}

var Local = Environment{ID: "local", Kind: "local", Label: "本机"}

type ListResult struct {
	Environments []Environment `json:"environments"`
	WSLSupported bool          `json:"wslSupported"`
	WSLAvailable bool          `json:"wslAvailable"`
}

func List() ListResult {
	return ListResult{
		Environments: []Environment{Local},
		WSLSupported: false,
		WSLAvailable: false,
	}
}

// Get resolves an environment id. Only the local machine exists in M1.
func Get(id string) (Environment, error) {
	if id == "" || id == Local.ID {
		return Local, nil
	}
	if strings.HasPrefix(id, "wsl:") {
		return Environment{}, apierr.New(400, "未找到该 WSL 发行版")
	}
	return Environment{}, apierr.New(400, "未知的环境，请先在连接列表中添加")
}
