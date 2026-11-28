// Command image shows Markdown whose images are the app's own: a
// destination app:<name> maps to the resource cid:<name>, which the
// surface loads, here a picture drawn in memory, and sends once.
package main

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"strings"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfapp"
	"neuroplast.io/hotty-surf/surfui"

	"neuroplast.io/hotty-surf/surfmd"
)

const note = "## A record with a picture\n\n" +
	"The screenshot below is a resource the surface loaded and sent once:\n\n" +
	"![a gradient](app:gradient)\n\n" +
	"An image the app doesn't know is its alt text: ![missing](app:none).\n"

func main() {
	hook := func(dest string) (surfmd.Image, bool) {
		if dest == "app:gradient" {
			return surfmd.Image{Src: "cid:gradient", Width: 240, Height: 120}, true
		}
		return surfmd.Image{}, false
	}
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		return surfmd.View(note, surfmd.Props{Class: "p-3", Image: hook}).Render(ctx, w)
	})
	s := surf.New("image", view, surfui.NewRegistry().Register(surfmd.Register).Stylesheet())
	s.Resources(func(ctx context.Context, id string) (surf.Resource, error) {
		if !strings.HasPrefix(id, "gradient") {
			return surf.Resource{}, fmt.Errorf("no resource %q", id)
		}
		time.Sleep(300 * time.Millisecond) // a database's round trip
		return surf.Resource{ID: id, Type: "image/png", Bytes: gradient(240, 120)}, nil
	})
	if err := surfapp.Run(context.Background(), s); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func gradient(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			img.Set(x, y, color.RGBA{uint8(255 * x / w), uint8(255 * y / h), 160, 255})
		}
	}
	var b bytes.Buffer
	png.Encode(&b, img)
	return b.Bytes()
}
