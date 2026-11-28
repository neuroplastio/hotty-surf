package surfui_test

import (
	"context"
	"html"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/a-h/templ"
	x "golang.org/x/net/html"

	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surfui"
)

// page is a <main> holding parts, for a test's view.
func page(parts ...templ.Component) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<main>`)
		for _, p := range parts {
			if err := p.Render(ctx, w); err != nil {
				return err
			}
		}
		_, err := io.WriteString(w, `</main>`)
		return err
	})
}

// button is a plain button with the id, its click fn: something to click
// outside a component, or that opens one.
func button(id, label string, fn func()) templ.Component {
	return element("button", `type="button"`, id, html.EscapeString(label), surf.Click(fn))
}

// element is a tag with the id and handlers hs, more attributes, and
// inner markup (none for an input).
func element(tag, more, id, inner string, hs ...surf.Handler) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		a := surf.On(ctx, id, hs...)
		var b strings.Builder
		b.WriteString("<" + tag + " " + more)
		keys := make([]string, 0, len(a))
		for k := range a {
			keys = append(keys, k)
		}
		slices.Sort(keys)
		for _, k := range keys {
			b.WriteString(" " + k + `="` + html.EscapeString(a[k].(string)) + `"`)
		}
		b.WriteString(">")
		if tag != "input" {
			b.WriteString(inner + "</" + tag + ">")
		}
		_, err := io.WriteString(w, b.String())
		return err
	})
}

// with is c holding children.
func with(c templ.Component, children templ.Component) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		return c.Render(templ.WithChildren(ctx, children), w)
	})
}

func start(t *testing.T, view templ.Component) *surftest.Rig {
	t.Helper()
	return surftest.Start(t, surf.New("t", view, surfui.Stylesheet()))
}

func attr(n *x.Node, k string) string {
	for _, a := range n.Attr {
		if a.Key == k {
			return a.Val
		}
	}
	return ""
}

func hasAttr(n *x.Node, k string) bool {
	for _, a := range n.Attr {
		if a.Key == k {
			return true
		}
	}
	return false
}
