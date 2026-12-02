//go:build linux && !tinygo

package surf

import (
	"os"
	"strconv"
	"sync"

	"golang.org/x/sys/unix"
)

// The rounds on the host's trace clock (hotty-stress's I/O matrix): with
// HOTTY_TRACE=<dir>,
// each round is a line of <dir>/surf-<pid>.jsonl, stamped on
// CLOCK_MONOTONIC as hotty-blitz and vpointer stamp theirs, so that a
// pointer's motion, its event, the round and the frame line up.

var roundTrace = struct {
	sync.Mutex
	f   *os.File
	buf []byte
}{f: openRoundTrace()}

func openRoundTrace() *os.File {
	dir := os.Getenv("HOTTY_TRACE")
	if dir == "" {
		return nil
	}
	f, err := os.OpenFile(dir+"/surf-"+strconv.Itoa(os.Getpid())+".jsonl", os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return nil
	}
	return f
}

func monoNow() int64 {
	var ts unix.Timespec
	if unix.ClockGettime(unix.CLOCK_MONOTONIC, &ts) != nil {
		return 0
	}
	return ts.Nano()
}

func traceOn() bool { return roundTrace.f != nil }

// traceRound writes a round's line: when it began, how long it took, and
// what it did, in ns.
func traceRound(t0, dur int64, events int, paced bool, handle, render int64, bytes int, ready bool, pts, span int) {
	r := &roundTrace
	r.Lock()
	defer r.Unlock()
	b := r.buf[:0]
	b = append(b, `{"t":`...)
	b = strconv.AppendInt(b, t0, 10)
	b = append(b, `,"n":"surf.round","dur":`...)
	b = strconv.AppendInt(b, dur, 10)
	b = append(b, `,"a":{"events":`...)
	b = strconv.AppendInt(b, int64(events), 10)
	b = append(b, `,"paced":`...)
	b = strconv.AppendBool(b, paced)
	b = append(b, `,"handle":`...)
	b = strconv.AppendInt(b, handle, 10)
	b = append(b, `,"render":`...)
	b = strconv.AppendInt(b, render, 10)
	b = append(b, `,"bytes":`...)
	b = strconv.AppendInt(b, int64(bytes), 10)
	b = append(b, `,"ready":`...)
	if ready {
		b = append(b, '1')
	} else {
		b = append(b, '0')
	}
	b = append(b, `,"pts":`...)
	b = strconv.AppendInt(b, int64(pts), 10)
	b = append(b, `,"tspan":`...)
	b = strconv.AppendInt(b, int64(span), 10)
	b = append(b, "}}\n"...)
	r.buf = b
	_, _ = r.f.Write(b)
}
