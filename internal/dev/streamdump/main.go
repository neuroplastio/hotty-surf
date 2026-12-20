// Command streamdump prints a hotty output stream one message per line: the
// control keys, then the payload decoded. Sync markers are dropped. Two
// runtimes' streams of the same acts (TASKS_STREAM in examples/tasks,
// NAV_STREAM in examples/nav) compare with diff.
//
//	go run ./internal/streamdump a.stream > a.txt
package main

import (
	"bufio"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"

	"neuroplast.io/hotty-go"
)

func main() {
	b, err := os.ReadFile(os.Args[1])
	if err != nil {
		panic(err)
	}
	s := strings.ReplaceAll(strings.ReplaceAll(string(b), "\x1b[?2026h", ""), "\x1b[?2026l", "")
	var sc hotty.Scanner
	var dec hotty.Decoder
	w := bufio.NewWriter(os.Stdout)
	defer w.Flush()
	for _, seg := range sc.Feed([]byte(s)) {
		if seg.Kind != hotty.SegmentOSC {
			fmt.Fprintf(w, "PASS %q\n", seg.Data)
			continue
		}
		m, r := dec.Feed(string(seg.Data))
		if r != hotty.Complete {
			continue
		}
		var kv []string
		for _, c := range m.Control {
			kv = append(kv, c.K+"="+c.V)
		}
		body := strings.ReplaceAll(string(m.Payload), "\n", "\\n")
		if hotty.Get(m.Control, "motion") == "1" {
			body = plan(m)
		}
		fmt.Fprintf(w, "%s\t%s\n", strings.Join(kv, ","), body)
	}
}

// plan is a stage's plan (SPEC §5.6), a line for each view and, under its
// action, each of a route's.
func plan(m hotty.Message) string {
	p, err := hotty.MotionOf(m)
	if err != nil {
		return err.Error()
	}
	var b strings.Builder
	fmt.Fprintf(&b, "rev=%d ack=%q reveal=%q", p.Rev, p.Ack, p.Reveal)
	views := func(camera *hotty.Camera, vs []hotty.MotionView) {
		if camera != nil {
			fmt.Fprintf(&b, " camera=%v", *camera)
		}
		for _, v := range vs {
			fmt.Fprintf(&b, "\n\t\t%s src=%q", v.ID, v.Src)
			if v.Cells != "" {
				fmt.Fprintf(&b, " cells=%q", v.Cells)
			}
			if v.R != nil {
				fmt.Fprintf(&b, " r=%v", *v.R)
			}
			if v.Hit != nil {
				fmt.Fprintf(&b, " hit=%+v", *v.Hit)
			}
		}
	}
	views(p.Camera, p.Views)
	for _, name := range slices.Sorted(maps.Keys(p.Routes)) {
		r := p.Routes[name]
		fmt.Fprintf(&b, "\n\t%s: shift=%v", name, r.Shift)
		views(r.Camera, r.Views)
	}
	return b.String()
}
