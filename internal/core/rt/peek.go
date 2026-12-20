package rt

import (
	"time"

	"github.com/tinylib/msgp/msgp"
	"golang.org/x/net/html"
)

// Peek is what a test rig, the reload child and ui's Bindings read of a
// surface that no exported method gives: package surf fills it in its
// init, so that the packages that read it need not import surf's insides
// (and surf need not export them). Production code reads Frame and Scopes
// (ui.Bindings, ui.HostMenu, ui.Pick). Snapshot, Adopt, Restyle, Document,
// Frame and Scopes run on the surface's driver goroutine: reload calls
// them through the surface's Do, or before its driver starts.
var Peek struct {
	// Tree is the tree the host was last sent, under its #root; nil before
	// the first Document.
	Tree func(s any) *html.Node
	// Focused is the id of the element the surface holds to have the
	// keyboard, "" for none: ui's differential tests compare it with a
	// browser's document.activeElement.
	Focused func(s any) string
	// Frame is the last frame rendered, nil before the first.
	Frame func(s any) *Frame
	// Scopes are the KeyScopes a key is offered to now, in the order it is
	// offered: those around the keyboard, nearest first, or with nothing
	// focused the outermost ones in render order.
	Scopes func(s any) []*KeyScope
	// FieldTakes says whether the focused element is a text field that
	// isn't a kit control under a KeyScope and whose keymap, as the host
	// resolves it from the data-keys the surface wrote, binds key to an
	// edit action (surf.ReadlineKeys' ctrl+k): the key never reaches a
	// KeyScope's binding there (ui.Bindings).
	FieldTakes func(s any, key string) bool
	// Faults are the faults of the renders since the last call, which it
	// forgets: those KeepFaults asked the surface to keep, at most 64.
	Faults func(s any) []string
	// KeepFaults makes the surface keep its faults for Faults, as a rig
	// does (surftest's Start). A surface keeps none otherwise.
	KeepFaults func(s any)
	// Woken has fn hear each time Pending is woken, from whatever goroutine
	// wakes it: a stage (surfstage) updates the surfaces it shows itself.
	// It is set before the surface first renders.
	Woken func(s any, fn func())
	// Unpaced says the surface is placed without pace=1, so the host
	// moves nothing itself (Frame.Feedback is false): surfapp's
	// SURF_PACE=0. A surface is taken as paced otherwise.
	Unpaced func(s any, unpaced bool)

	// Snapshot writes the surface as the host has it, for a dev reload's
	// handover; an error before its first Document.
	Snapshot func(s any, w *msgp.Writer) error
	// Pause detaches a surface on its driver and returns a function that
	// restores its writer and platform; that function also runs on the driver.
	Pause func(s any) func()
	// Adopt takes a snapshot of the surface of the same name, from the
	// build before, as what the host has: the next Update sends a delta
	// from it, where Document would send it all again. Call it before the
	// surface's first Document; it wakes Pending.
	Adopt func(s any, r *msgp.Reader) error
	// Restyle swaps the surface's stylesheet; the next Update sends it (a
	// dev reload's css tier). It wakes Pending.
	Restyle func(s any, css string) error
	// Document is the whole document the host was last sent (the old
	// build's, read directly at a handover); "" before the first.
	Document func(s any) (string, error)
	// CSS is the surface's stylesheet, as New or the last Restyle gave it
	// (a dev reload's css tier replaces the app's part of it). It runs on
	// the driver goroutine, as Restyle does.
	CSS func(s any) string
	// Rendered is when the surface's view last rendered, the zero Time
	// before it first did. It may be called from any goroutine: the
	// reload child waits out templ's dev-mode recheck from it.
	Rendered func(s any) time.Time
	// Forget drops the surface's compiled instances (surf.Compile): a
	// dev reload's text tier, whose strings their kept markup still
	// holds. The next render renders each again.
	Forget func(s any)
	// CheckDefault sets the check of compiled instances
	// (surf.Surface.CheckCompiled) as a surfdev build's default: it does
	// nothing once the app called CheckCompiled, before or after.
	CheckDefault func(s any, on bool)
	// Checking says whether the check of compiled instances is on.
	Checking func(s any) bool
	// Instances are the surface's compiled instances after its last
	// render, each as "name key: why", why "kept", "rendered", or what
	// made it render every time.
	Instances func(s any) []string
	// Fills are how many compiled instances the surface has filled alone
	// into its last document (its props changed, the markup around it
	// the same), and how many of them under surf.CUAKeys or
	// surf.CocoaKeys around them, whose bindings the fill resolves again.
	Fills func(s any) (filled, keyed int)
	// Loading is how many of the surface's resource loads (surf's
	// Surface.Resources) are under way, their results not yet taken by an
	// Update. It may be called from any goroutine.
	Loading func(s any) int
}
