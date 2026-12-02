// Package modtest helps tests that build an app against this hotty-surf.
package modtest

import (
	"encoding/json"
	"os/exec"
	"path/filepath"
	"testing"
)

// Replaces is the replaces of the module at root, as go.mod or go.work
// lines with absolute paths. A replace holds only in its own module, so an
// app built against a hotty-surf that replaces a module (a local hotty-go,
// while one is pinned so) takes them on; with none it is "".
func Replaces(t testing.TB, root string) string {
	t.Helper()
	cmd := exec.Command("go", "mod", "edit", "-json")
	cmd.Dir = root
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var mod struct {
		Replace []struct {
			Old, New struct{ Path, Version string }
		}
	}
	if err := json.Unmarshal(out, &mod); err != nil {
		t.Fatal(err)
	}
	s := ""
	for _, r := range mod.Replace {
		to := r.New.Path
		if r.New.Version != "" {
			to += " " + r.New.Version
		} else if !filepath.IsAbs(to) {
			to = filepath.Join(root, to)
		}
		s += "replace " + r.Old.Path + " => " + to + "\n"
	}
	return s
}
