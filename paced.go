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
		hotty.EventInput, hotty.EventCaret, hotty.EventView, hotty.EventFit, hotty.EventAim:
		return true
	}
	return false
}

// Events gives the surface every event the driver read from the host in
// one go, oldest first. Every handler runs, one after another, and the
// surface renders once after them all: the driver stamps whatever the
// surface writes with the count of every event it read (hotty.Acks), so
// a send between two of them would answer the later ones with the
// earlier ones' document, and a host would end a release's hold on it
// (SPEC §9.11). Event is Events of one.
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
	if err := s.hold(es); err != nil {
		return err
	}
	return s.flushHeld()
}

// hold runs every event's handlers with the surface's sends held; a
// handler's panic leaves it sending again.
func (s *Surface) hold(es []hotty.Event) error {
	s.holding = true
	defer func() { s.holding = false }()
	for _, e := range es {
		if err := s.event(e); err != nil {
			return err
		}
	}
	return nil
}

// flushHeld sends what a run of paced events changed, once.
func (s *Surface) flushHeld() error {
	if !s.held {
		return nil
	}
	s.held = false
	return s.send()
}
