package surfstage

import (
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
)

// A Frame is what a scene is laid out in.
type Frame struct {
	// Cols and Rows are the stage's size in cells, and W and H the same in
	// CSS pixels, which a scene's rectangles are in.
	Cols, Rows int
	W, H       float64
	// Cell is a cell's size in CSS pixels.
	Cell hotty.Size
	// Moves says the host moves the stage itself. Without it the scene is
	// an ordinary surface (Stage.Surface), and an action changes it at once.
	Moves bool
	// Live says a Grid shows the terminal's own cells. Without it a view
	// shows its Source in the Grid's place.
	Live bool
}

// Rect is the rectangle of cols by rows cells whose top left is the cell at
// col, row, counted from 0.
func (f Frame) Rect(col, row, cols, rows int) hotty.Rect {
	return hotty.Rect{X: float64(col) * f.Cell.W, Y: float64(row) * f.Cell.H, W: float64(cols) * f.Cell.W, H: float64(rows) * f.Cell.H}
}

// A Scene is what a stage shows at rest, and what its user can do there.
type Scene struct {
	Pose
	// Place names where the scene is, as a URL's path would ("" for a scene
	// that isn't a place): Stage.OnNavigate hears it change.
	Place string
	// Ease is how long the stage takes to move to a scene the program
	// changed, and to finish an action's move: 0 is 300ms, and a negative
	// one moves at once. The longest is 2 seconds.
	Ease time.Duration
	// Reveal is the action a pinch out takes, nil for none: an overview,
	// say.
	Reveal *Action
	// Keys are actions that only keys take (Action.Keys): those no view
	// has.
	Keys []*Action
}

// A Pose is an arrangement of views: a scene's own, or the one an action
// leads to.
type Pose struct {
	// Views are drawn in their order, the last on top.
	Views []View
	// Camera is how the views with World are seen, and makes a scene one
	// the user pans and zooms; nil for none. The stage writes where the
	// user took a scene's camera into it, so it is the app's own variable.
	// A K of 0 is 1.
	Camera *hotty.Camera
	// Shift is how far, in CSS pixels, the views that only one of two poses
	// has travel as the stage moves to this one; {0, 0} fades them.
	Shift hotty.Vec2
	// Distance is the travel, in CSS pixels, that takes a drag all the way
	// to this pose, and Threshold the travel past which letting go takes
	// the action; 0 is 140 and 42. A scene's own are not used.
	Distance, Threshold float64
}

// A View is a rectangle of a stage and what it shows.
type View struct {
	// ID names the view, once in a pose: the views of one ID in two poses
	// are one view, moving. It is 1 to 64 of A–Z, a–z, 0–9, '_', '-' and
	// '.', as every name here is.
	ID string
	// Source is what it shows, stretched over At; the zero Source is a view
	// that shows nothing and only takes the pointer.
	Source Source
	// Grid shows the terminal's own cells in the view, live: At is then
	// theirs, and World, Clip, Scroll and Fade are not used. One view of a
	// scene has one, and no action's pose: there, and where Frame.Live is
	// false, the view shows its Source.
	Grid *Grid
	// At is where it is, in CSS pixels from the stage's top left, or in the
	// world's with World.
	At hotty.Rect
	// Clip cuts it to a rectangle of the stage, which no camera moves; nil
	// for none.
	Clip *hotty.Rect
	// Fade is how far it is faded out, from 0 (opaque) to 1.
	Fade float64
	// World has the pose's Camera place it.
	World bool
	// Scroll names the group of views that a wheel or a drag over one of
	// them scrolls within their Clip; "" for none.
	Scroll string
	// Hit is what the user can do on it; nil lets the pointer through to
	// the view below.
	Hit *Hit
}

// A Source is a view's content: a document of its own, which the stage
// keeps current with deltas. The host draws it at any size without asking
// the program, so a pose and the one it leads to show the same Source at
// two. It is a picture of its document: nothing in it takes the pointer or
// the keyboard, and the view's Hit is what the user can do.
type Source struct {
	// Name names it on the stage, with the characters of a surface's name
	// (A–Z, a–z, 0–9, '_' and '-'); views that show one Source use one
	// Name.
	Name string
	// View is its content.
	View templ.Component
	// W and H are the size it is laid out at, in CSS pixels; 0 is the size
	// of the first view that shows it.
	W, H float64
}

// A Grid is a rectangle of the terminal's own cells that a view shows
// (View.Grid): a program draws there as it would with no stage, and the
// stage moves what it drew.
type Grid struct {
	// Name names it on the stage, as a Source's does.
	Name string
	// Col and Row are its top left cell on the stage, from 0, and Cols and
	// Rows its size.
	Col, Row, Cols, Rows int
	// Paint returns what draws its cells, as the terminal takes it: the
	// stage sends it with the scene that first has the Grid, or has it
	// elsewhere or at another size. Stage.Print sends what changes after.
	// The cells are the program's: the stage erases none, so the program
	// clears where the Grid was, here when it moved and with Stage.Print
	// when it is gone.
	Paint func() string
}

// A Hit is the action each gesture on a view takes; nil for one that takes
// none.
type Hit struct {
	// Tap is a click's or a tap's.
	Tap *Action
	// Left, Right, Up and Down are a drag's that way, or a scroll's that
	// moves the content that way. Each follows the hand to its action's To.
	Left, Right, Up, Down *Action
	// Reorder is a drag's that picks the view up and lets it go on another
	// view with a Reorder (Taken.Drop).
	Reorder *Action
	// Resize is a drag's across a divider.
	Resize *Resize
	// Tip are views shown over the scene while the pointer is on the view.
	Tip []View
}

// An Action is something the user does on a stage, and where it leads.
type Action struct {
	// Name names it, once in a scene: where two have one name, the first
	// is both.
	Name string
	// To is the pose it leads to, which the host moves to by itself,
	// following the hand, before Do has run; nil for an action that moves
	// nothing until Do has changed the scene. A drag needs one.
	To *Pose
	// Do changes the app's state, after which the stage asks for its scene
	// again. A scene that shows To's views where To has them ends the move
	// there, and the stage moves on to any other.
	Do func(Taken)
	// Keys are the keys that take it as well (as hotty names them:
	// "arrow_left"), so that the keyboard reaches what a gesture does.
	Keys []string
	// Label says what it does, for a host that shows the scene in character
	// cells, where a view that shows nothing is a button with it.
	Label string
}

// A Resize is a divider's action: the host follows the hand between the
// scene and the poses at its two ends.
type Resize struct {
	// Name names it, as an Action's does.
	Name string
	// Less is the pose at the end of a drag to the left or up, and More at
	// the end of one to the right or down; nil for a way it doesn't go.
	// Their Distance is how far the end is.
	Less, More *Pose
	// Do changes the app's state, by Taken.Travel.
	Do func(Taken)
}

// Taken is an action as the user took it.
type Taken struct {
	// Travel is how far the hand went, in CSS pixels; {0, 0} for a tap and
	// a key.
	Travel hotty.Vec2
	// Drop is, for a Reorder, the Name of the Reorder of the view it was
	// let go on.
	Drop string
	// Key is the key that took it, "" for a gesture.
	Key string
}
