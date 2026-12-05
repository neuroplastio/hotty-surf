package surftest

import (
	"neuroplast.io/hotty-go"
)

// Feedback has the host move what is dragged, pinched or wheeled itself
// (SPEC §9.11): it reports the feature feedback, so components render
// their release policies (rt.Frame.Feedback). The test host moves
// nothing: Release, Aim, CoastCancel, WheelEnd and PinchRelease say what
// such a host would.
func Feedback() Option {
	return Option{set: func(c *config) { c.feedback = true }}
}

// Release drags the one element matching sel and lets it go as a host
// with the feature feedback reports it: a press, a move, and the release
// with the pointer's translation from the press and its velocity, in CSS
// pixels and pixels per millisecond, and to, where the element's
// data-release settled it ("" for none). Its surf.Drag hears Start, a
// move and the End with them. It fails the test if sel matches no
// element or more than one.
func (r *Rig) Release(sel string, translation, velocity hotty.Vec2, to string) {
	r.t.Helper()
	id := attr(r.One(sel), "id")
	r.event(hotty.Event{Kind: hotty.EventDragStart, Target: id, Pointer: hotty.PointerMouse, Drag: &hotty.Drag{}})
	r.event(hotty.Event{Kind: hotty.EventDrag, Target: id, Drag: &hotty.Drag{}})
	r.event(hotty.Event{Kind: hotty.EventDragEnd, Target: id, Drag: &hotty.Drag{}, Translation: &translation, Velocity: &velocity, To: to})
}

// Aim says where a release of the one element matching sel would settle
// now, as a host with the feature feedback says it while the element is
// dragged: its surf.Aim hears to.
func (r *Rig) Aim(sel, to string) {
	r.t.Helper()
	r.event(hotty.Event{Kind: hotty.EventAim, Target: attr(r.One(sel), "id"), To: to})
}

// CoastCancel cuts short the coast of the one element matching sel at
// at, its translation from where the drag began: its surf.Drag hears a
// CoastCancel there.
func (r *Rig) CoastCancel(sel string, at hotty.Vec2) {
	r.t.Helper()
	r.event(hotty.Event{Kind: hotty.EventCoastCancel, Target: attr(r.One(sel), "id"), Translation: &at})
}

// WheelMove is the wheel over the one element matching sel, dx and dy
// CSS pixels as Wheel's, with mods held and the pointer at offset in it,
// as a host with the feature feedback reports it over an element with
// data-wheel="move": its surf.Wheel hears it.
func (r *Rig) WheelMove(sel string, dx, dy float64, offset hotty.Vec2, mods int) {
	r.t.Helper()
	r.event(hotty.Event{Kind: hotty.EventWheel, Target: attr(r.One(sel), "id"), Mods: mods, Wheel: &hotty.Wheel{DX: dx, DY: dy}, Offset: &offset})
}

// WheelEnd is the wheels resting over the one element matching sel:
// translation is the sum the host showed, and to where its data-release
// settled it ("" for none). Its surf.Wheel hears the End.
func (r *Rig) WheelEnd(sel string, translation hotty.Vec2, to string) {
	r.t.Helper()
	r.event(hotty.Event{Kind: hotty.EventWheelEnd, Target: attr(r.One(sel), "id"), Translation: &translation, To: to})
}

// PinchRelease pinches two fingers over the one element matching sel to
// scale, their centre starting at origin and moving by translation, and
// lifts them, as a host with the feature feedback reports it: to is the
// zoom snap its data-zoom settled on ("" for none). Its surf.Gesture
// hears the Start, a change and the End.
func (r *Rig) PinchRelease(sel string, scale float64, origin, translation hotty.Vec2, to string) {
	r.t.Helper()
	id := attr(r.One(sel), "id")
	g := hotty.Gesture{Scale: 1, Fingers: 2}
	r.event(hotty.Event{Kind: hotty.EventGestureStart, Target: id, Pointer: hotty.PointerTouch, Gesture: &g})
	g.Scale = scale
	r.event(hotty.Event{Kind: hotty.EventGesture, Target: id, Gesture: &g})
	r.event(hotty.Event{Kind: hotty.EventGestureEnd, Target: id, Gesture: &g, Translation: &translation, Origin: &origin, To: to})
}

func (r *Rig) event(e hotty.Event) {
	r.t.Helper()
	if err := r.s.Event(e); err != nil {
		r.t.Fatalf("surftest: %s on %s: %v", e.Kind, e.Target, err)
	}
	r.settle()
}
