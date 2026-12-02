//go:build !linux || tinygo

package surf

func monoNow() int64 { return 0 }

func traceOn() bool { return false }

func traceRound(t0, dur int64, events int, paced bool, handle, render int64, bytes int, ready bool, pts, span int) {
}
