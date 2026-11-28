package surfmd_test

import (
	"context"
	"fmt"
	"io"
	"strings"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfui"

	"neuroplast.io/hotty-surf/surfmd"
)

// message is one reply of a chat, its text growing as the agent streams it.
type message struct{ text strings.Builder }

// A view that renders each message as Markdown, on every chunk that comes
// in: the stylesheet registered with the kit's, the text as it is so far.
func ExampleView() {
	var m message
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		return surfmd.View(m.text.String(), surfmd.Props{Class: "p-3"}).Render(ctx, w)
	})
	s := surf.New("chat", view, surfui.NewRegistry().Register(surfmd.Register).Stylesheet())

	for _, chunk := range []string{"Here is `main.go`:\n\n```go\nfunc main() {", "\n\tprintln(\"hi\")\n}\n```\n"} {
		s.Do(func() { m.text.WriteString(chunk) })
	}
	_ = s.Update()

	var b strings.Builder
	_ = surfmd.View("**Done**: [docs](https://hotty.neuroplast.io/docs/)", surfmd.Props{}).Render(context.Background(), &b)
	fmt.Println(b.String())
	// Output:
	// <div data-slot="markdown" class="surfmd"><p><strong>Done</strong>: <a href="https://hotty.neuroplast.io/docs/">docs</a></p></div>
}
