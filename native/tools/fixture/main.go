package main

import (
	"fmt"
	"os"

	"github.com/MLLLLLLLL/git-graph/native/internal/testfixture"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "用法：go run ./tools/fixture <目录>")
		os.Exit(2)
	}
	repo, err := testfixture.Create(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(repo.Dir)
}
