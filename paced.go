package surf

import (
	"time"

	"neuroplast.io/hotty-go"
)

// Paced events (SPEC §9.10): on a surface placed with pace=1 the host
// holds the next frequent event while the program hasn't answered the
// round before, and merges what it held. The driver gives the surface
// every event it read in one go with Events, which renders once for them
// all. The answer is the SDK's: each command the surface writes carries
// the count of events read (hotty.Acks), and a driver whose surface wrote
// nothing after a read sends hottyterm.Term.Ready.

// pacedKind is a kind the host holds and merges while the program hasn't
// answered: the moves of a drag, a move, a wheel, a gesture, and the
// reports a frame already paces.
func pacedKind(k string) bool {
	switch k {
	case hotty.EventDrag, hotty.EventMove, hotty.EventWheel, hotty.EventGesture, hotty.EventHover,
		hotty.EventInput, hotty.EventCaret, hotty.EventView, hotty.EventFit, hotty.EventHeading:
		return true
	}
	return false
}

// Events gives the surface every event the driver read from the host in
// one go, oldest first. The handlers of a run of held kinds (a drag's
// moves, a wheel, a move, an input) run one after another and the surface
// renders once after them; any other event first sends what the run
// changed, then runs as Event runs it. Event is Events of one.
func (s *Surface) Events(es []hotty.Event) error {
	err := s.events(es)
	s.leave()
	return err
}

func (s *Surface) events(es []hotty.Event) error {
	if slowRound > 0 {
		time.Sleep(slowRound)
	}
	if tracing() {
		defer s.traceRound(es, time.Now(), monoNow(), s.rounds)
	}
	for _, e := range es {
		if pacedKind(e.Kind) {
			s.holding = true
			err := s.event(e)
			s.holding = false
			if err != nil {
				return err
			}
			continue
		}
		if err := s.flushHeld(); err != nil {
			return err
		}
		if err := s.event(e); err != nil {
			return err
		}
	}
	return s.flushHeld()
}

// flushHeld sends what a run of paced events changed, once.
func (s *Surface) flushHeld() error {
	if !s.held {
		return nil
	}
	s.held = false
	return s.send()
}
