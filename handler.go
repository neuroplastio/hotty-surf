package surf

import (
	"context"
	"slices"
	"strconv"
	"strings"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surfkey"
)

// On names an element id and registers its handlers for this render. It
// returns the attributes the element takes, spread in templ:
//
//	<li { surf.On(ctx, "row-"+t.ID, surf.Click(open), surf.Key(rowKey))... }>
//
// The id is the element's, unique on the page. On an element that isn't a
// button, a link, a summary or a field, a [Click] handler makes it report
// clicks (data-on).
//
// The id is sent to and from the host as a hotty value (SPEC §3.2): one
// with ':', ';', '=', a control character or a character outside ASCII
// comes back changed, and is a fault.
//
// A render registers each id once. A second On for an id in the same render
// fails a surftest test; elsewhere the first one's handlers stay and the
// second's are dropped. A list gives each item an id of its own
// ("row-"+item.ID).
func On(ctx context.Context, id string, hs ...Handler) templ.Attributes {
	f := rt.From(ctx)
	if id == "" && f != nil {
		id = f.AutoID()
	}
	a := templ.Attributes{}
	if id != "" {
		a["id"] = id
	}
	legacy := f != nil && f.Owner().(*Surface).legacy
	var on []string
	for _, h := range hs {
		switch h.kind {
		case kindClick, kindClicks, kindClickAt:
			on = append(on, "click")
		case kindInput:
			on = append(on, "input")
		case kindDrag:
			on = append(on, "drag")
		case kindDrop:
			on = append(on, "drop")
		case kindGesture:
			on = append(on, "gesture")
		case kindWheel:
			on = append(on, "wheel")
		case kindView:
			on = append(on, "view")
		case kindSecondary, kindContextMenu:
			if legacy {
				on = append(on, "secondary")
			} else {
				on = append(on, "contextmenu")
			}
		case kindAuxClick:
			if !legacy {
				on = append(on, "aux")
			}
		case kindRightButton:
			if !legacy {
				on = append(on, "rightbutton")
			}
		case kindPath:
			on = append(on, "path")
		case kindMove:
			on = append(on, "move")
		case kindAim:
			on = append(on, aimOn)
		}
	}
	if len(on) > 0 {
		a["data-on"] = strings.Join(on, " ")
	}
	if f == nil {
		// Rendered outside a surface (a static render, a test of a
		// component): the handlers go nowhere.
		return a
	}
	if f.Get(id) != nil {
		f.Faults = append(f.Faults, "surf.On: the id "+id+" is registered twice in one render")
		// What it registers depends on what came before it: a compiled
		// instance refused one isn't kept, so that it registers the id
		// once the other goes.
		f.Read("an id registered before it")
		return a
	}
	if clean := hotty.Sanitize(id); clean != id {
		// SPEC §3.2: a value can't carry ':', ';', '=', a control character
		// or anything outside ASCII, so the host names the element by the
		// cleaned id, and no handler is registered under that.
		f.Faults = append(f.Faults, "surf.On: the id "+strconv.Quote(id)+" has a character a hotty value can't carry (':', ';', '=', a control character or non-ASCII); a host sends it back as "+strconv.Quote(clean)+", and its handlers never hear it")
	}
	e := &rt.Handlers{Scope: rt.KeyScopeFrom(ctx)}
	clicks := 0
	var binds []rt.Bind
	for _, h := range hs {
		switch h.kind {
		case kindClick, kindClicks, kindClickAt:
			if clicks++; clicks > 1 {
				f.Faults = append(f.Faults, "surf.On: the id "+id+" has two click handlers (Click, Clicks or ClickAt): give it one")
				continue
			}
			if h.kind == kindClick {
				e.Click = h.fn.(func())
				break
			}
			if h.kind == kindClickAt {
				// The click is the one that runs it (Surface.pointed).
				fn, s := h.fn.(func(ClickEvent)), f.Owner().(*Surface)
				e.Click = func() { fn(clickEvent(id, s.pointed)) }
				break
			}
			// The count is the click's that runs it (Surface.count), not
			// this render's: a compiled instance's handler outlives it.
			fn, s := h.fn.(func(int)), f.Owner().(*Surface)
			e.Click = func() { fn(max(s.count, 1)) }
		case kindInput:
			e.Input = h.fn.(func(string))
		case kindCheck:
			e.Check = h.fn.(func(bool))
		case kindKey:
			e.Key = append(e.Key, h.fn.(func(string) bool))
			for _, k := range h.keys {
				c, ok := f.Platform.ReadKey(k)
				if !ok || c == "shift+tab" {
					f.Faults = append(f.Faults, "surf.Key: the id "+id+" declares the key "+strconv.Quote(k)+", which doesn't parse or isn't the program's to take")
					continue
				}
				if !slices.Contains(e.Keys, c) {
					e.Keys = append(e.Keys, c)
				}
			}
		case kindBind:
			binds = flatten(f, id, h.fn.([]surfkey.Option), binds)
		case kindFocus:
			e.Focus = h.fn.(func(bool))
		case kindOutside:
			e.Outside = h.fn.(func())
		case kindHover:
			e.Hover = h.fn.(func(bool))
		case kindView:
			e.View = h.fn.(func(bool))
		case kindSubmit:
			e.Submit = h.fn.(func())
		case kindDrag:
			e.Drag = h.fn
		case kindDrop:
			e.Drop = h.fn
		case kindGesture:
			e.Gesture = h.fn
		case kindWheel:
			e.Wheel = h.fn
		case kindMove:
			e.Move = h.fn
		case kindAim:
			e.Aim = h.fn
		case kindContextMenu:
			if e.Secondary != nil {
				f.Faults = append(f.Faults, "surf.On: the id "+id+" has two context-menu handlers (Secondary or ContextMenu): give it one")
				continue
			}
			fn, s := h.fn.(func(ContextEvent)), f.Owner().(*Surface)
			e.Secondary = func(at *hotty.Cell, area hotty.Area) {
				c := ContextEvent{ID: id, Area: area}
				if at != nil {
					c.At = *at
				}
				if p := s.pointed; p != nil {
					c.Mods, c.Pointer = p.Mods, p.Pointer
					if p.Step != nil {
						c.Step = *p.Step
					}
				}
				fn(c)
			}
		case kindSecondary:
			if e.Secondary != nil {
				f.Faults = append(f.Faults, "surf.On: the id "+id+" has two context-menu handlers (Secondary or ContextMenu): give it one")
				continue
			}
			fn := h.fn.(func(hotty.Cell, hotty.Area))
			e.Secondary = func(at *hotty.Cell, area hotty.Area) {
				var cell hotty.Cell
				if at != nil {
					cell = *at
				}
				fn(cell, area)
			}
		case kindAuxClick:
			e.Aux = h.fn
		}
	}
	e.Flat = binds
	f.Set(id, e)
	f.Order = append(f.Order, id)
	return a
}

// A Handler is one of an element's handlers, for [On]. Click, Clicks,
// Input, Check, Key, Focus, Outside, Hover, View, Submit, Drag, Drop,
// Gesture, Wheel, Move, ClickAt, ContextMenu and Secondary, AuxClick,
// RightButton, Path and Aim make them.
type Handler struct {
	kind kind
	fn   any      // the func the kind takes; nil is no handler
	keys []string // Key's keys, as the app wrote them
}

type kind uint8

const (
	kindNone kind = iota
	kindClick
	kindInput
	kindCheck
	kindKey
	kindFocus
	kindOutside
	kindHover
	kindSubmit
	kindDrag
	kindDrop
	kindSecondary
	kindClicks
	kindBind
	kindAuxClick
	kindRightButton
	kindView
	kindGesture
	kindWheel
	kindPath
	kindMove
	kindClickAt
	kindContextMenu
	kindAim
)

// handler is fn as a Handler of kind k, or no handler when absent (a nil
// callback, which a view may pass through), so that it adds nothing.
func handler(k kind, fn any, absent bool) Handler {
	if absent {
		return Handler{}
	}
	return Handler{kind: k, fn: fn}
}

// Click calls fn when the user activates the element: a click, or Enter or
// space while it has the keyboard.
func Click(fn func()) Handler {
	return handler(kindClick, fn, fn == nil)
}

// Clicks is Click with the click's count: fn hears 1 for a click, 2 for the
// second click of a double click, 3 for a triple click's third (SPEC §9,
// count), as the host or a cells.Screen counts them, and 1 for Enter or
// space. A double click is a click then a click with count 2, each with
// its own press and release, so a Drag on the same element hears them as
// it hears any click, and fn hears both: a row that selects on a click
// and opens on a double click does each in turn. An element takes Click
// or Clicks, not both: two are a fault.
func Clicks(fn func(count int)) Handler {
	return handler(kindClicks, fn, fn == nil)
}

// ClickEvent is a click (SPEC §9), with where it was on an element with
// data-steps.
type ClickEvent struct {
	// ID is the element whose On has ClickAt.
	ID string
	// Count is the click's place in a run of clicks, as Clicks hears it:
	// 1, 2 for a double click's second.
	Count int
	// Mods is the modifier keys held (hotty.ModShift, etc.).
	Mods int
	// Pointer is the kind of pointer that clicked, "" from the keyboard.
	Pointer string
	// Step is where the pointer was in the element that was clicked, on
	// one with data-steps: at the release, a tap's at its lift. HasX and
	// HasY say whether the host said; never from the keyboard.
	hotty.Step
}

// clickEvent is the click e, on the element id, as ClickAt hears it.
func clickEvent(id string, e *hotty.Event) ClickEvent {
	c := ClickEvent{ID: id, Count: 1}
	if e == nil {
		return c
	}
	c.Count, c.Mods, c.Pointer = max(e.Count, 1), e.Mods, e.Pointer
	if e.Step != nil {
		c.Step = *e.Step
	}
	return c
}

// ClickAt is Click with the click itself: its count, the modifiers, the
// kind of pointer and, on an element with data-steps, where in it the
// pointer was (SPEC §9, Steps). A canvas that takes drags hears a tap
// here: a touch that lifts before it drags is a click, with its step. An
// element takes one of Click, Clicks and ClickAt.
func ClickAt(fn func(ClickEvent)) Handler {
	return handler(kindClickAt, fn, fn == nil)
}

// Refocus asks for the keyboard to go to the element id in this frame, as
// Autofocus does, but whether or not the frame before asked for it: what
// a view uses to take the keyboard back after the user moved it, as a
// palette's query does when Tab leaves it for a stop of its own. A render
// that asks for the element that already has the keyboard sends nothing.
// A handler decides it and the next render asks once: the handler sets a
// flag, and the view asks Refocus and clears the flag (see the example).
// Asked on every render, it would take the keyboard back from wherever
// the user moves it, within the surface or by a click away. id "" is a
// fault.
func Refocus(ctx context.Context, id string) {
	if id == "" {
		rt.Fault(ctx, `surf.Refocus: id "" (ask for an element; nothing focused is not the program's to ask for)`)
		return
	}
	if f := rt.From(ctx); f != nil {
		f.Focus, f.Refocus = id, true
	}
}

// Input calls fn with all a text field holds after each edit, and with the
// value of a select's chosen option.
func Input(fn func(value string)) Handler {
	return handler(kindInput, fn, fn == nil)
}

// Check calls fn with a check box's or a radio button's state when the user
// changes it.
func Check(fn func(checked bool)) Handler {
	return handler(kindCheck, fn, fn == nil)
}

// Key offers fn the keys the surface hears while the keyboard is on the
// element or inside it; fn says whether it took the key. An element's
// handler is asked before its ancestors', so an open menu hears the arrows
// before the page does. Key is for a control's own keyboard (a list's
// arrows, a grid, a field's completion); a shortcut for the whole page,
// which a menu and a palette list, is a ui.KeyScope's binding.
//
// keys are the keys fn takes ahead of the element: while the keyboard is
// on the element or inside it, the host gives each to the program rather
// than using it itself (a field's edit, a button's Space, the surface's
// scroll), so fn hears it. Without keys, fn hears only the keys that
// reach the program anyway: those the element doesn't use. The keys of
// every Key handler on one element are its declaration together. A view
// whose handler takes keys on a condition (a menu open or closed) passes
// that condition's keys, render by render.
//   - They are in fn's notation ("arrow_down", "mod+s"), read for the
//     host's platform, and arrive as fn hears every key: a declared
//     "ctrl+n" arrives as "mod+n" where ctrl is the mod.
//   - A key fn declines goes to the enclosing handlers, those that
//     declared it among them, then to the element's own use, which the
//     surface does as the host would have: a button's activation, a
//     field's edit, a check box's toggle, a select's pick. A use it can't
//     do (the host's scrolling, a date field's) is lost; so is a declined
//     tab on a field, which doesn't move focus.
//   - A printable key ("j", "shift+g") is never taken from an element
//     inside that types: it types there, as under a ui.KeyScope.
//   - escape reaches the program anyway, so a host ignores it in the
//     declaration; it is declared for Surface.OwnKeys, which lists it.
//   - tab is only a text field's own to declare (a completion): on any
//     other element, it would take Tab from every field inside, and it
//     is a fault. shift+tab, and a key that doesn't parse, are faults.
//
// The surface writes the declaration as key=program in the focused
// control's data-keys or a container's data-keys-inner (SPEC §10.2).
// Either attribute in a template is a fault and is dropped. A declared key wins over the
// element's Bind bindings of it, and over a yielding binding (a group's,
// an Unbind) on the elements inside. The keys that aren't the program's
// (a field's edit actions, a prefix, the scroll actions) are [Bind]'s.
//
// A ui.KeyScope naming a key is offered it before the focused kit
// control's default and ordinary Key handlers. A declined key then goes
// to the kit default before it reaches enclosing Key handlers.
//
// Without a scoped override or a declaration, a text field keeps the keys
// it edits with, Enter among them: Enter
// commits the field and submits its form, which the form's [Submit] hears,
// so no Key handler hears it.
//
// fn sees hotty's names ("enter", "arrow_down", "shift+tab"), with one
// change: a key whose modifier is the host's mod (SPEC §10.4: ctrl, or super
// on macOS) arrives as "mod+…". So an app matches "mod+s", and is the same
// on every platform; one that compares "ctrl+s" misses it where ctrl is the
// mod. It is the notation ui.Kbd and ui.MenuItem.Keys show.
func Key(fn func(key string) bool, keys ...string) Handler {
	h := handler(kindKey, fn, fn == nil)
	if fn != nil {
		h.keys = keys
	}
	return h
}

// Focus calls fn with true when the user moves the keyboard onto the
// element or into it, and false when it leaves (SPEC §10.1). It hears the
// user's moves, the program's Surface.Focus among them (the user's Tab
// between panes, which the program carries), but not the focus a view
// asks for with Autofocus, which the host doesn't report: an element
// Autofocus put the keyboard on hears false when it leaves without having
// heard true.
func Focus(fn func(in bool)) Handler {
	return handler(kindFocus, fn, fn == nil)
}

// Submit calls fn when the user submits the element, a form: Enter in one
// of its text fields, after that field's commit (its Input, when the value
// changed), or a click of its submit button (a button with no type or
// type="submit"; ui.Button is a submit button with
// Attrs: templ.Attributes{"type": "submit"}). It is how an app acts on
// Enter in a field: a field outside a form only commits on Enter, and no
// Key handler hears it. A submit button's own Click runs first, so the
// action goes on the form alone, and Enter and the button do the same. The
// form's values are the app's already, through its fields' Input and
// Check, so fn takes none. On an element that isn't a form it is a fault.
func Submit(fn func()) Handler {
	return handler(kindSubmit, fn, fn == nil)
}

// Outside calls fn when the user clicks anywhere on the surface outside the
// element, and when the surface loses the keyboard (a blur: a click on the
// program's own cells or on another surface): what closes a popover or a
// menu. It needs the surface placed with Press on (see Surface.Attach).
func Outside(fn func()) Handler {
	return handler(kindOutside, fn, fn == nil)
}

// Hover calls fn with true when the pointer comes onto the element, and
// false when it leaves (SPEC §9.4; it needs the surface placed with Hover
// on, see Surface.Attach): what moves a menu's highlighted item with
// the pointer. A style that only changes on hover is CSS's :hover, which
// needs no handler.
func Hover(fn func(over bool)) Handler {
	return handler(kindHover, fn, fn == nil)
}

// View calls fn with true when the element comes into view and false when
// it leaves (SPEC §9.5): some of its border box shown, neither scrolled
// away nor clipped by a box that holds it, nor hidden. It hears a scroll
// once it comes to rest, the user's and Reveal's alike. An element starts
// out of view: fn first hears true, once the host reports it in view, so
// an element that a Reveal of the same frame brings into view hears no
// false before it. A list that follows its newest line needs it: the end
// of the list leaving view is the user scrolling back, and the list stops
// following.
func View(fn func(in bool)) Handler {
	return handler(kindView, fn, fn == nil)
}

// Align is where Reveal puts the element in each box that scrolls.
type Align uint8

const (
	// AlignNearest scrolls as little as brings the element into view, as
	// a browser's scrollIntoView does with block "nearest".
	AlignNearest Align = iota
	// AlignStart puts the element's top at the top of each box.
	AlignStart
	// AlignEnd puts the element's bottom at the bottom of each box: how a
	// list that follows its newest line shows that line.
	AlignEnd
)

// Reveal asks the host to scroll the element id into view once this frame
// is shown (SPEC §6.1, reveal): each box that holds it and scrolls, the
// innermost first, as at says. It moves neither the keyboard nor anything
// in the document. Unlike Autofocus it is sent with every frame that asks:
// a list asks while it follows its newest line, and stops asking when the
// user scrolls back (View). The last ask of a render is the one sent. id
// "" is a fault, and so is an id no element of the frame has, and an at
// that isn't one of the three.
func Reveal(ctx context.Context, id string, at Align) {
	if id == "" {
		rt.Fault(ctx, `surf.Reveal: id "" (ask for an element to bring into view)`)
		return
	}
	where, ok := alignWhere(at)
	if !ok {
		rt.Fault(ctx, "surf.Reveal: the id "+id+" asks for an Align that is none of AlignNearest, AlignStart and AlignEnd")
		return
	}
	if f := rt.From(ctx); f != nil {
		f.Reveal, f.RevealAt = id, where
	}
}

func alignWhere(at Align) (string, bool) {
	switch at {
	case AlignNearest:
		return hotty.RevealNearest, true
	case AlignStart:
		return hotty.RevealStart, true
	case AlignEnd:
		return hotty.RevealEnd, true
	}
	return "", false
}

// A DragEvent is where a drag is (SPEC §9.1), as Drag's and Drop's
// handlers hear it.
type DragEvent struct {
	// Start is true for the press that starts the drag, and End for its
	// release, or for the host cutting it short (the surface hidden, a new
	// document); both are false for each move between them.
	Start, End bool
	// ID is the element dragged: the one whose On has Drag.
	ID string
	// Over is the element under the pointer: the nearest one, from it
	// outward, whose On has Drag or Drop. It is ID itself at the Start,
	// and "" over nothing that takes a drag (a gap, outside the surface)
	// and at an End the host cut short.
	Over string
	// Mods is the modifier keys held during the drag (hotty.ModShift, etc.).
	Mods int
	// Button is the DOM button that began the drag, 0 for primary.
	Button int
	// Pointer is the kind of pointer that began the drag (hotty.PointerMouse,
	// PointerPen, PointerTouch, or a later kind: hotty.PointerKind), as its
	// start said, on each of its calls; "" from a host that doesn't say
	// (a 0.9 session).
	Pointer string
	// Finger is a touch's drag's finger (SPEC §9.1): the host's number for
	// it, 0 for the first finger down, on each of its calls; -1 for the
	// mouse's and a pen's drag, and in a 0.9 session. Each finger that
	// drags is a drag of its own, so an element that several fingers drag
	// at once (a whiteboard, a mixer's faders) tells their calls apart by
	// it.
	Finger int
	// Cut is true at an End the host cut short (SPEC §9.1): a gesture took
	// the fingers over, the surface was hidden or given a new document, or
	// the host lost the pointer. A whiteboard drops the stroke a pinch cut
	// short, and keeps one the user let go of.
	Cut bool
	// CoastCancel is true, with Start and End false, for a coast after
	// the release that a press, the wheel, a key or a new document cut
	// short (data-release="coast"): Translation is where it stopped,
	// counted as the End's was, and the app moves the view there.
	CoastCancel bool
	// Translation is, at the End, how far the pointer moved from where
	// the drag began, and at a CoastCancel where the coast stopped, in
	// CSS pixels; nil where the host didn't say.
	Translation *hotty.Vec2
	// Velocity is, at the End, how fast the pointer was let go, in CSS
	// pixels per millisecond; nil where the host didn't say.
	Velocity *hotty.Vec2
	// To is, at the End, where an element's data-release settled it:
	// "left", "right", "up", "down" or "back" for dismiss, the value as
	// written for snap; "" for the other policies.
	To string
	// Drag is where the pointer is, as hotty-go reads the host's detail:
	// its cell (Col, Row, counted from the surface's top left and going
	// on past its edges), its step in ID's box (X, Y) and its step in
	// Over's (TX, TY), each with whether the host said it (HasX, …). Steps
	// are counted only for an element with data-steps (below, Drag). On
	// an element with Path, Points are every move since the event before,
	// the last at X, Y, and Pressure a pen's at each.
	hotty.Drag
}

// Drag makes the element draggable (data-on drag) and calls fn as the
// user drags it, with the mouse's or a pen's primary button, or a touch
// on an element whose touch-action allows no pan (SPEC §9.1): once at the
// press (Start), each time the pointer comes onto another element that
// takes a drag, or another step (below), and once at the release (End).
// A drag costs a few calls for each element crossed, not one for every
// move. fn decides what the drag means: a list reorders on End by Over
// and TY, a slider sets its value from X on every call.
//
// Steps: an element that writes data-steps="<x>" or data-steps="<x> <y>"
// beside the attributes On gives it divides its box into that many steps
// across and down, and each call carries the pointer's step in it (X, Y),
// wherever the pointer is; "0" counts none along that axis. So a slider
// from 0 to 20 has data-steps="20", and a row that a drop lands before or
// after has data-steps="0 1" (with Drop, which is what carries TX, TY).
//
// While the pointer is moving the element, from the first move after the
// press to the release, the surface adds the class dragging to it in
// what it sends (the view doesn't write it), so a stylesheet shows it
// lifted (.dragging { opacity: .5 }); a press and release with no move
// in between leaves it off. A release on the element the drag began on is
// also its click, after End, which Click hears. A press with Alt held is
// the program's and starts no drag (SPEC §9.2).
// Escape is not the host's: an app that cancels a drag by key does so
// in a Key handler, then ignores that drag's remaining calls, its End
// and the Drop's, while the element keeps the class dragging until the
// release.
//
// A drag needs a pointer: in cells it is the terminal's mouse, which the
// program hands the Screen (cells.Screen.Press, Move, Release), and from
// the keyboard there is none, so an app that reorders by drag also gives
// the keyboard a way (a Key handler that moves the item).
func Drag(fn func(d DragEvent)) Handler {
	return handler(kindDrag, fn, fn == nil)
}

// Drop makes the element a place to drop on (data-on drop): the host names
// it as a drag's Over while the pointer is over it, though a press on it
// drags nothing, and with data-steps it says where in it the pointer is
// (TX, TY).
//
// fn is called once, at the End of a drag released while the element
// is the drag's Over, after the dragged element's Drag has heard that
// End, with the same DragEvent (ID is what was dragged, Over this
// element). Over is the nearest element that takes a drag, so a Drop
// on a list whose rows have Drag or Drop hears only releases outside
// them; and a release on the dragged element itself calls its own
// Drop, if it has one, with Over == ID. What the drag was over before
// the End, the dragged element's Drag handler hears. An element may
// have both Drag and Drop: the rows of a list that reorders are dragged
// and dropped on.
func Drop(fn func(d DragEvent)) Handler {
	return handler(kindDrop, fn, fn == nil)
}

// A GestureEvent is a gesture's transform (SPEC §9.8), as Gesture's
// handler hears it.
type GestureEvent struct {
	// Start is true for the gesture's first call, and End for its last:
	// fewer than two fingers left, the touchpad's pinch over, or the host
	// cutting it short; both are false for each change between them.
	Start, End bool
	// Mods is the modifier keys held when it started (hotty.ModShift, etc.).
	Mods int
	// Pointer is the kind of pointer that makes it, as its start said, on
	// each call: hotty.PointerTouch for fingers on the screen,
	// hotty.PointerMouse for a touchpad's pinch.
	Pointer string
	// Col and Row are the surface's cell under the fingers' centre, and X
	// and Y its step in the element, for an element with data-steps; HasX
	// and HasY say whether the host gave them.
	Col, Row   int
	X, Y       int
	HasX, HasY bool
	// Scale is the fingers' spread over their spread at the Start, and
	// Rotation how far they have turned since, in degrees, clockwise: 1
	// and 0 at the Start. Each call carries the whole transform, never a
	// change, so a view applies it to the view it had at the Start.
	Scale, Rotation float64
	// Fingers is how many fingers are down; the End counts the one that
	// lifted. A touchpad's pinch has 2.
	Fingers int
	// Translation is, at the End, how far the fingers' centre moved since
	// the Start, and Origin where it was then, in CSS pixels from the
	// element's border box's top left as the document lays it out; nil
	// where the host didn't say.
	Translation, Origin *hotty.Vec2
	// To is, at the End, the zoom snap the host settled on, as data-zoom
	// writes it; "" without one.
	To string
}

// Gesture makes the element take two fingers (data-on gesture) and calls
// fn with their transform, from the start to the end (SPEC §9.8): a map or
// a canvas pinches to zoom and pans with the fingers' centre. A touchpad's
// pinch over the element is a gesture too. Two fingers over it are never
// the host's: a pinch there doesn't zoom the terminal, nor does a
// two-finger pan scroll. One finger is still a drag, where the element has
// Drag and its touch-action pans nothing, and the gesture cuts that drag
// short (DragEvent.Cut) when the second finger lands.
//
// A host of 0.9 reports no gesture: fn is never called, and two fingers
// are the host's.
func Gesture(fn func(g GestureEvent)) Handler {
	return handler(kindGesture, fn, fn == nil)
}

// A WheelEvent is a wheel's or a touchpad's scroll over an element that
// takes it (SPEC §9.9), as Wheel's handler hears it.
type WheelEvent struct {
	// Mods is the modifier keys held (hotty.ModShift, etc.): hotty.ModCtrl
	// with a touchpad's scroll is how a browser reports a pinch.
	Mods int
	// Wheel is how far it would have scrolled, in CSS pixels (DX, DY),
	// summed over a frame, where the pointer is (its cell, and its step
	// on an element with data-steps), and whether the device scrolls by
	// pixels (Precise: a touchpad) or by a wheel's notches.
	hotty.Wheel
	// Offset is the pointer in the element, in CSS pixels from its
	// border box's top left as the document lays it out, before any
	// transform, for an element with data-wheel="move"; nil where the
	// host didn't say.
	Offset *hotty.Vec2
	// End is true, and Wheel zero, once the wheels stop on an element
	// with data-wheel="move" or "move hold" (wheelend): Translation is how far the host
	// showed them move it, in CSS pixels, and To where its data-release
	// settled it, as a DragEvent's End says them.
	End         bool
	Translation *hotty.Vec2
	To          string
}

// Wheel makes the element take the wheel (data-on wheel) and calls fn
// for each frame's scroll over it, in pixels (SPEC §9.9): nothing scrolls
// there, the document around it included, and the terminal hears none of
// it, Ctrl held or not. A canvas zooms on a wheel's notches and on Ctrl,
// and pans on a touchpad's scroll.
//
// A host of 0.9 reports no wheel: fn is never called, and the wheel does
// what it does over any element.
func Wheel(fn func(w WheelEvent)) Handler {
	return handler(kindWheel, fn, fn == nil)
}

// Secondary calls fn for a context-menu gesture on or inside the element
// (SPEC §9). At is the pointer's cell and Area is the element's cells.
// Either is zero if the host omits it. Outside handlers run first. An
// 0.8 session uses the secondary press subscription for the same handler.
func Secondary(fn func(at hotty.Cell, area hotty.Area)) Handler {
	return handler(kindSecondary, fn, fn == nil)
}

// ContextEvent is a gesture for a context menu (SPEC §9): a right click, a
// pen's barrel button, a touch's long press, or the menu key.
type ContextEvent struct {
	// ID is the element whose On has ContextMenu.
	ID string
	// At is the pointer's cell, from the surface's top left; zero from
	// the menu key.
	At hotty.Cell
	// Area is the element's cells, or zero if the host omitted it.
	Area hotty.Area
	// Mods is the modifier keys held (hotty.ModShift, etc.).
	Mods int
	// Pointer is the kind of pointer, "" from the menu key.
	Pointer string
	// Step is where the pointer was in the element, on one with
	// data-steps, with HasX and HasY: where a whiteboard opens its menu,
	// over what lies there.
	hotty.Step
}

// ContextMenu is Secondary with the gesture itself: the modifiers, the
// kind of pointer and, on an element with data-steps, where in it the
// pointer was (SPEC §9, Steps). An element takes Secondary or
// ContextMenu.
func ContextMenu(fn func(ContextEvent)) Handler {
	return handler(kindContextMenu, fn, fn == nil)
}

// AuxEvent is an auxiliary button click (SPEC §9).
type AuxEvent struct {
	// Button is the DOM button number, such as 1 for middle.
	Button int
	// At is the pointer's cell at release, from the surface's top left.
	At hotty.Cell
	// Area is the element's cells, or zero if the host omitted it.
	Area hotty.Area
	// Mods is the modifier key bit mask at release (hotty.ModShift, etc.).
	Mods int
	// Step is where the pointer was at the release in the element, on one
	// with data-steps, with HasX and HasY (SPEC §9, Steps).
	hotty.Step
}

// AuxClick calls fn when another button is pressed and released on the
// element without dragging. Add [RightButton] to take the secondary button.
func AuxClick(fn func(AuxEvent)) Handler {
	return handler(kindAuxClick, fn, fn == nil)
}

// RightButton takes the mouse's secondary button for an auxiliary click,
// or a drag when the element also has [Drag]. Other context-menu gestures
// can still reach [Secondary] (SPEC §9).
func RightButton() Handler {
	return handler(kindRightButton, nil, false)
}

// Path makes the element's drags precise (SPEC §9.1): each drag and dragend
// carries in DragEvent.Points every move the pointer made since the event
// before, with its time and a pen's Pressure, where without it a paced
// surface's merged drag says only where the pointer is now. For a brush,
// a pen or a lasso; a box moved or resized wants the last step alone. It
// needs Drag, and data-steps on the element: a host measures the points
// in its steps.
func Path() Handler {
	return handler(kindPath, nil, false)
}

// MoveEvent is where the pointer is over an element with Move, while no
// button is held (SPEC §9.4).
type MoveEvent struct {
	// ID is the element: the one whose On has Move, the nearest from the
	// one under the pointer outward.
	ID string
	// Mods is the modifier keys held (hotty.ModShift, etc.): a key that
	// changes them while the pointer is over the element is a move too.
	Mods int
	// Pointer is the kind of pointer: a mouse, or a pen that hovers.
	Pointer string
	// Move is where the pointer is: its cell (Col, Row, counted from the
	// surface's top left) and, on an element with data-steps, its step
	// (X, Y, with HasX and HasY), as a drag's are; or Out, when it left
	// the element or a button was pressed, before the press's events.
	hotty.Move
}

// Move calls fn as the pointer moves over the element, or an element
// inside it, while no button is held, and once when it leaves (SPEC
// §9.4): a whiteboard's arrow follows the pointer between clicks, the
// shape it would bind to lights up. It needs no Hover. A host sends at
// most one a frame, and on a paced surface merges them into the last.
func Move(fn func(MoveEvent)) Handler {
	return handler(kindMove, fn, fn == nil)
}

// Autofocus asks for the keyboard to go to the element id once this frame
// is shown. It moves the keyboard only when this frame asks for an element
// the frame before did not, so a view may ask on every render without
// taking the keyboard back from where the user moved it. id "" is a
// fault: a program asks for an element, never for nothing focused (which
// is SPEC's to define, not the program's to ask for).
func Autofocus(ctx context.Context, id string) {
	if id == "" {
		rt.Fault(ctx, `surf.Autofocus: id "" (ask for an element; nothing focused is not the program's to ask for)`)
		return
	}
	if f := rt.From(ctx); f != nil {
		f.Focus = id
	}
}

// aimOn is the aim report's name in data-on.
const aimOn = "aim"

// An AimEvent is where an element with data-release being dragged would
// settle if it were let go now, as Aim's handler hears it.
type AimEvent struct {
	// ID is the element whose On has the handler, the one dragged.
	ID string
	// To is where a release would settle now, as a DragEvent's To says
	// it at the End.
	To string
}

// Aim calls fn while an element with an axis policy in its data-release
// (dismiss or snap) is dragged, each time where a release would settle
// changes: a bottom sheet pulled past a detent loads its list while the
// finger is still down. It is sent only while the element is dragged. A
// paced surface hears the last of a run.
func Aim(fn func(AimEvent)) Handler {
	return handler(kindAim, fn, fn == nil)
}
