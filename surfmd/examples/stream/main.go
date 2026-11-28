// Command stream shows a Markdown reply as a chat client receives one: a
// few characters at a time, each chunk re-rendering the whole message, the
// open fence and the half-sent table included.
package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfapp"
	"neuroplast.io/hotty-surf/surfui"

	"neuroplast.io/hotty-surf/surfmd"
)

const reply = "## Done\n\n" +
	"I changed **two files** and ran the tests:\n\n" +
	"- `loop.go`: the frame keeps its *reveal*\n" +
	"- `rt.go`: a new field, see [the spec](https://hotty.neuroplast.io/docs/)\n\n" +
	"| File | Lines |\n|:--|--:|\n| loop.go | +12 |\n| rt.go | +3 |\n\n" +
	"```go\nfunc (f *Frame) Reveal(id string) {\n\tf.reveal = id\n}\n```\n\n" +
	"> Run `make check` before you land it.\n"

func main() {
	var shown string
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		return surfmd.View(shown, surfmd.Props{Class: "p-3"}).Render(ctx, w)
	})
	s := surf.New("stream", view, surfui.NewRegistry().Register(surfmd.Register).Stylesheet())
	ctx := context.Background()
	go func() {
		for i := 0; i < len(reply); {
			i = min(i+5, len(reply))
			n := i
			s.Do(func() { shown = reply[:n] })
			time.Sleep(40 * time.Millisecond)
		}
	}()
	if err := surfapp.Run(ctx, s); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
