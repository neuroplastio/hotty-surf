package surfui

import _ "embed"

// Feedback is how a component shows a drag before the program has answered
// it.
type Feedback uint8

const (
	// FeedbackDeltas has the program follow the drag, each move a round
	// trip: the way for a host without the release feature. It is the
	// zero value.
	FeedbackDeltas Feedback = iota
	// FeedbackRelease has the host follow the drag, writing
	// --hotty-translate-x/-y and the rest, and settle the release by the
	// element's data-release at once; the program confirms where it
	// settled (a host with the release feature).
	FeedbackRelease
)

// String names f as "deltas" or "release", as a component writes it in
// data-feedback.
func (f Feedback) String() string {
	if f == FeedbackRelease {
		return "release"
	}
	return "deltas"
}

//go:embed host.css
var hostCSS string

// HostCSS registers the properties a host writes on an element it moves
// (--hotty-translate-x/-y, --hotty-scale, --hotty-rotate,
// --hotty-origin-x/-y) not to inherit, so a frame restyles only the
// element they are set on and what pulls them. Each component that moves
// on the host pulls them into a child with inherit, and puts what it
// holds in a static box under that child.
func HostCSS() string { return hostCSS }

// RegisterHost registers HostCSS with r, once however many components
// register it.
func RegisterHost(r *Registry) { r.CSS("hotty-host", hostCSS) }
