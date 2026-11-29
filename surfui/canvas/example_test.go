package canvas_test

import (
	"context"
	"io"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfui"
	"neuroplast.io/hotty-surf/surfui/canvas"
)

// A whiteboard keeps its strokes in the drawing's units, each in progress
// by its finger, and throws away one a pinch cut short; the canvas pans and
// zooms them. In a .templ file the drawing is the canvas's children:
// @canvas.View(&a.view, canvas.Props{…}) { <path …></path> }.
func ExampleView() {
	var view canvas.State
	strokes := map[int][]float64{}
	draw := func(d canvas.Drag) {
		switch {
		case d.Discard:
			delete(strokes, d.Finger)
		default:
			strokes[d.Finger] = append(strokes[d.Finger], d.X, d.Y)
		}
	}
	page := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		drawing := templ.Raw(`<path d="M0 0 L100 100" fill="none" stroke="currentColor"></path>`)
		return canvas.View(&view, canvas.Props{ID: "board", OnDrag: draw}).Render(templ.WithChildren(ctx, drawing), w)
	})
	_ = surf.New("board", page, surfui.Stylesheet())
}
