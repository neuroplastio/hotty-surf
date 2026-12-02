package surf

import (
	"fmt"
	"io"
	"os"
	"strconv"
	"time"

	"neuroplast.io/hotty-go"
)

// The measurements' stamps and knobs, for hotty-stress's I/O matrix (hotty
// 0.11's V11-01): each read's round, how long its handlers and its render
// took and what it sent, which with the host's and the pointer's stamps
// splits pointer to photon into link, program and paint.
//
//   - SURF_TRACE=1 writes a line a round on stderr.
//   - HOTTY_TRACE=<dir>, which the host's own trace sets, writes a JSON
//     line a round to <dir>/surf-<pid>.jsonl on the host's clock (Linux).
//   - SURF_SLOW=<ms> makes each round that much longer: a slow program.
//   - SURF_PACE=0 has surfapp place its surface unpaced, an event a
//     round, as 0.10 did: the control.

// slowRound is SURF_SLOW's milliseconds.
var slowRound = func() time.Duration {
	ms, _ := strconv.Atoi(os.Getenv("SURF_SLOW"))
	return time.Duration(ms) * time.Millisecond
}()

// trace is where each round's line goes: stderr with SURF_TRACE.
var trace io.Writer = func() io.Writer {
	if os.Getenv("SURF_TRACE") != "" {
		return os.Stderr
	}
	return nil
}()

func tracing() bool { return trace != nil || traceOn() }

// roundStats is what the stamps count: rounds, the bytes and the writes
// sent, and the time spent rendering.
type roundStats struct {
	n, bytes, writes int
	render           time.Duration
}

// traceRound stamps the round es, begun at t0 (m0 on the host's clock)
// with the counts at was.
func (s *Surface) traceRound(es []hotty.Event, t0 time.Time, m0 int64, was roundStats) {
	all, render := time.Since(t0), s.rounds.render-was.render
	bytes := s.rounds.bytes - was.bytes
	// a round that wrote nothing is answered by the driver's Ready
	ready := s.rounds.writes == was.writes
	paced, pts, span := false, 0, 0
	for _, e := range es {
		paced = paced || pacedKind(e.Kind)
		// a precise drag's moves: how many came, and the device time
		// they span
		if e.Drag != nil && len(e.Drag.Points) > 0 {
			p := e.Drag.Points
			pts += len(p)
			span += p[len(p)-1].MS - p[0].MS
		}
	}
	s.rounds.n++
	if trace != nil {
		fmt.Fprintf(trace, "surf round %d at %d: events %d paced %v handle %dus render %dus bytes %d ready %v\n",
			s.rounds.n, t0.UnixMicro(), len(es), paced, (all - render).Microseconds(), render.Microseconds(), bytes, ready)
	}
	traceRound(m0, int64(all), len(es), paced, int64(all-render), int64(render), bytes, ready, pts, span)
}
