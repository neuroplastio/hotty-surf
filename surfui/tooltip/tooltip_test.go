package tooltip

import (
	"strings"
	"testing"
)

// On a touch screen a tap is a :hover, which must not show the tip.
func TestNoTipOnTouch(t *testing.T) {
	i := strings.Index(css, "@media (hover: none)")
	if i < 0 || !strings.Contains(css[i:], "[data-tooltip]:hover:not(:focus-visible)::before") {
		t.Fatal("tooltip.css doesn't hide a hovered tip on a screen without hover")
	}
}
