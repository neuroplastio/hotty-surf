// Package host is what the kit's components share for a host that moves
// what is dragged, pinched or wheeled itself (SPEC §9.11).
package host

import (
	"context"
	_ "embed"

	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surfui"
)

//go:embed host.css
var css string

// CSS registers the properties a host writes on an element it moves
// (--hotty-translate-x/-y, --hotty-scale, --hotty-rotate,
// --hotty-origin-x/-y) not to inherit, so a frame restyles only the
// element they are set on and what pulls them. To move a child, read
// the properties on that element and pass ordinary custom properties to
// the child. Explicit inherit can leave the child's style stale in WebKit.
func CSS() string { return css }

// Register registers CSS with r, once however many components register
// it.
func Register(r *surfui.Registry) { r.CSS("hotty-host", css) }

// Feedback says the render's host moves what is dragged itself: it has
// the feature feedback and the surface is paced (rt.Frame.Feedback).
func Feedback(ctx context.Context) bool { return rt.Feedback(ctx) }
