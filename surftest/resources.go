package surftest

import (
	"io"
	"strings"

	"neuroplast.io/hotty-go"
)

// A Resource is one the surface sent (a=res, SPEC §7.1), as Rig.Resources
// lists it.
type Resource struct {
	// ID and Type are the resource's; Size is its bytes' length as last
	// sent.
	ID, Type string
	Size     int
	// Sent is how many times the surface sent it.
	Sent int
}

// Resources are the resources the surface sent since Start, the
// stylesheets Link gives among them, in the order each was first sent.
func (r *Rig) Resources() []Resource {
	return append([]Resource(nil), r.res...)
}

// resLog is the writer the rig attaches: the host's, noting each resource
// the surface sends on the way.
type resLog struct {
	w   io.Writer
	r   *Rig
	dec hotty.Decoder
}

func (l *resLog) Write(p []byte) (int, error) {
	if s := string(p); strings.Contains(s, "a=res") {
		for _, seq := range strings.SplitAfter(s, "\x1b\\") {
			if seq == "" {
				continue
			}
			m, res := l.dec.Feed(seq)
			if res != hotty.Complete || hotty.Get(m.Control, "a") != "res" {
				continue
			}
			l.note(hotty.Get(m.Control, "id"), hotty.Get(m.Control, "type"), len(m.Payload))
		}
	}
	return l.w.Write(p)
}

func (l *resLog) note(id, typ string, size int) {
	for i := range l.r.res {
		if x := &l.r.res[i]; x.ID == id {
			x.Type, x.Size = typ, size
			x.Sent++
			return
		}
	}
	l.r.res = append(l.r.res, Resource{ID: id, Type: typ, Size: size, Sent: 1})
}
