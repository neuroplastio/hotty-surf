package surf

import (
	"context"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"golang.org/x/net/html"
	"neuroplast.io/hotty-go"
)

// A Resource is bytes a document refers to as cid:<ID> (SPEC §7.1): an
// image, a font, anything a URL-valued attribute or a CSS url() names.
type Resource struct {
	// ID is the name documents refer to it by, a hotty value (SPEC §3.2).
	// Give the bytes a new ID whenever they change (a content hash), so
	// that a host that kept the old ones never shows them for the new.
	ID string
	// Type is its MIME type, as a server's Content-Type: image/webp.
	Type string
	// Bytes are its contents.
	Bytes []byte
}

// Resources gives the surface the function that loads the resources its
// documents refer to. When a Document or a delta it sends names cid:<id>
// in a URL-valued attribute (src, srcset, poster, href) or a CSS url(),
// and the host hasn't been sent id since Attach, the surface calls load
// for it and sends the resource (a=res) once load returns: the document
// goes out first, and the host shows the resource when it arrives (SPEC
// §7.1, late arrival), so a page that gives an image its width and height
// keeps its layout meanwhile. A Sheet that Link gives is Link's, never
// load's.
//
// load runs on a goroutine of its own, never on the driver's: loads of
// different ids run at once, and an id has one load at a time however many
// sends name it while it runs. Its result is sent through Do, at the
// driver's next Update. ctx is cancelled when the surface is attached
// again (Attach, with a new writer or none, which is how a program closes
// it): what a load returns after that is dropped.
//
// The surface keeps the ids it sent, not their bytes. Each is sent once
// per Attach; after one, a document that names it has it sent again. A
// load that fails is a fault, and the resource is missing until a send
// names it again at least three seconds after the failure, or three
// seconds pass while the document the host has still names it: then it is
// loaded again. A resource past the host's limits.message or limits.resources is
// a fault and stays missing until the next Attach; so is one whose ID
// isn't id or whose Type is empty. Each fails alone: the document and
// every other resource go on.
//
// A nil load stops loading: the resources named after that are the
// program's to send. Nothing loads before Attach gives a writer.
func (s *Surface) Resources(load func(ctx context.Context, id string) (Resource, error)) {
	s.res.load = load
}

// retryAfter is the least time between a resource's failed load and the
// next load of it (Resources); tests shorten it.
var retryAfter = 3 * time.Second

// resources is what a surface keeps of the resources Resources loads.
type resources struct {
	load func(ctx context.Context, id string) (Resource, error)
	// ctx is the current Attach's, which cancel ends, and gen counts the
	// Attaches: a load of an older one is dropped.
	ctx    context.Context
	cancel context.CancelFunc
	gen    uint64
	// sent are the ids sent since Attach; loading those whose load runs;
	// failed when each failed load failed; over those that can't be sent
	// until the next Attach.
	sent    map[string]bool
	loading map[string]bool
	failed  map[string]time.Time
	over    map[string]bool
	// want are the ids an Attach cut short, loading or failed: the next
	// send loads them again if the document still names them.
	want []string
	// running counts the loads under way, for Peek.Loading.
	running atomic.Int32
}

// attach starts the resources anew for a new writer.
func (r *resources) attach() {
	if r.cancel != nil {
		r.cancel()
	}
	r.ctx, r.cancel = context.WithCancel(context.Background())
	r.gen++
	for id := range r.loading {
		r.want = append(r.want, id)
	}
	for id := range r.failed {
		r.want = append(r.want, id)
	}
	r.sent, r.loading, r.failed, r.over = nil, nil, nil, nil
}

// needIn loads each resource the markup names that the host lacks.
func (s *Surface) needIn(markup string) {
	if s.res.load == nil || !strings.Contains(markup, "cid:") {
		s.wanted()
		return
	}
	refs(markup, s.need)
	s.wanted()
}

// needOps loads each resource a delta's ops name that the host lacks.
func (s *Surface) needOps(ops []hotty.Op) {
	if s.res.load == nil {
		return
	}
	for _, o := range ops {
		if o.Value == nil || !strings.Contains(*o.Value, "cid:") {
			continue
		}
		switch o.Op {
		case "attr":
			attrRefs(o.Key, *o.Value, s.need)
		case "text", "var":
			cssRefs(*o.Value, s.need)
		default:
			refs(*o.Value, s.need)
		}
	}
	s.wanted()
}

// wanted loads again what an Attach cut short, if the host's document
// still names it.
func (s *Surface) wanted() {
	r := &s.res
	if len(r.want) == 0 || r.load == nil {
		return
	}
	want := r.want
	r.want = nil
	for _, id := range want {
		if s.names(id) {
			s.need(id)
		}
	}
}

// need loads the resource id unless the host has it, its load runs, it
// failed less than retryAfter ago, or it can't be sent.
func (s *Surface) need(id string) {
	r := &s.res
	// Before Attach there is nowhere to send a resource, and no ctx.
	if r.load == nil || r.ctx == nil || s.out == nil || r.sent[id] || r.loading[id] || r.over[id] || s.sheetID(id) {
		return
	}
	if at, ok := r.failed[id]; ok && time.Since(at) < retryAfter {
		return
	}
	delete(r.failed, id)
	if r.loading == nil {
		r.loading = map[string]bool{}
	}
	r.loading[id] = true
	r.running.Add(1)
	ctx, gen, load := r.ctx, r.gen, r.load
	go func() {
		res, err := load(ctx, id)
		s.Do(func() {
			r.running.Add(-1)
			if gen != r.gen {
				return
			}
			delete(r.loading, id)
			s.loaded(id, res, err)
		})
	}()
}

// loaded sends what a load of id returned, or records why it can't.
func (s *Surface) loaded(id string, res Resource, err error) {
	r := &s.res
	switch {
	case err != nil:
		s.fault(fmt.Sprintf("surf: loading the resource %q failed, loaded again after %v while a document names it: %v", id, retryAfter, err))
		if r.failed == nil {
			r.failed = map[string]time.Time{}
		}
		r.failed[id] = time.Now()
		gen := r.gen
		time.AfterFunc(retryAfter, func() {
			s.Do(func() {
				if gen == r.gen && !r.sent[id] && !r.loading[id] && s.names(id) {
					s.need(id)
				}
			})
		})
		return
	case res.ID != id || res.Type == "":
		s.fault(fmt.Sprintf("surf: the load of the resource %q gave ID %q and type %q: a resource has the id asked for and a type", id, res.ID, res.Type))
		r.over = setOf(r.over, id)
		return
	}
	if limit, n := s.overLimit(len(res.Bytes)); limit != "" {
		s.fault(fmt.Sprintf("surf: the resource %q (%d bytes) is past the host's limits.%s (%d): not sent", id, len(res.Bytes), limit, n))
		r.over = setOf(r.over, id)
		return
	}
	if s.out == nil {
		return
	}
	if err := s.write([]string{hotty.Res(id, res.Type, res.Bytes)}); err != nil {
		s.fault(fmt.Sprintf("surf: sending the resource %q: %v", id, err))
		return
	}
	r.sent = setOf(r.sent, id)
}

func setOf(m map[string]bool, id string) map[string]bool {
	if m == nil {
		m = map[string]bool{}
	}
	m[id] = true
	return m
}

// sheetID says whether id is a sheet's that Link gave.
func (s *Surface) sheetID(id string) bool {
	for _, sh := range s.sheets {
		if sh.ID == id {
			return true
		}
	}
	return false
}

// names says whether the document the host has names cid:<id>.
func (s *Surface) names(id string) bool {
	if s.prev == nil {
		return false
	}
	found := false
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		for c := n.FirstChild; c != nil && !found; c = c.NextSibling {
			switch c.Type {
			case html.ElementNode:
				for _, a := range c.Attr {
					if strings.Contains(a.Val, "cid:") {
						attrRefs(a.Key, a.Val, func(got string) { found = found || got == id })
					}
				}
				walk(c)
			case html.TextNode:
				if c.Parent != nil && c.Parent.Data == "style" && strings.Contains(c.Data, "cid:") {
					cssRefs(c.Data, func(got string) { found = found || got == id })
				}
			}
		}
	}
	walk(s.prev)
	return found
}

// refs calls fn with each id that HTML markup refers to as cid:<id> where
// SPEC §7.1 resolves it: a URL-valued attribute, or url() and @import in
// CSS (a style attribute, a <style> element). The markup is a surface's
// own rendering: attributes quoted with ", their values escaped.
func refs(markup string, fn func(id string)) {
	for i := 0; ; {
		j := strings.Index(markup[i:], "cid:")
		if j < 0 {
			return
		}
		at := i + j
		i = at + len("cid:")
		if cssBefore(markup[:at]) || urlAttrBefore(markup[:at]) {
			if id := idAt(markup[i:]); id != "" {
				fn(id)
			}
		}
	}
}

// attrRefs calls fn with each id the attribute name's value refers to.
func attrRefs(name, value string, fn func(id string)) {
	switch strings.ToLower(name) {
	case "style":
		cssRefs(value, fn)
	case "src", "poster", "href", "xlink:href":
		if v, ok := strings.CutPrefix(strings.TrimSpace(value), "cid:"); ok {
			if id := idAt(v); id != "" {
				fn(id)
			}
		}
	case "srcset":
		for _, c := range strings.Split(value, ",") {
			if v, ok := strings.CutPrefix(strings.TrimSpace(c), "cid:"); ok {
				if id := idAt(v); id != "" {
					fn(id)
				}
			}
		}
	}
}

// cssRefs calls fn with each id CSS refers to in url() or @import.
func cssRefs(css string, fn func(id string)) {
	for i := 0; ; {
		j := strings.Index(css[i:], "cid:")
		if j < 0 {
			return
		}
		at := i + j
		i = at + len("cid:")
		if cssBefore(css[:at]) {
			if id := idAt(css[i:]); id != "" {
				fn(id)
			}
		}
	}
}

// cssBefore says whether what comes before a cid: ends in url( or
// @import, past spaces and a quote, raw or escaped.
func cssBefore(s string) bool {
	for {
		t := strings.TrimRight(s, " \t\n\r\f\"'")
		for _, q := range []string{"&#34;", "&#39;", "&quot;"} {
			t = strings.TrimSuffix(t, q)
		}
		if t == s {
			break
		}
		s = t
	}
	l := strings.ToLower(s[max(0, len(s)-len("@import")):])
	return strings.HasSuffix(l, "url(") || strings.HasSuffix(l, "@import")
}

// urlAttrBefore says whether a cid: that follows s is in the value of a
// URL-valued attribute: src="cid:…", srcset="… cid:…", and the rest.
func urlAttrBefore(s string) bool {
	q := strings.LastIndexByte(s, '"')
	if q < 1 || strings.ContainsAny(s[q+1:], "<>") || s[q-1] != '=' {
		return false
	}
	name := s[:q-1]
	k := strings.LastIndexAny(name, " \t\n\r\f<")
	name = strings.ToLower(name[k+1:])
	val := s[q+1:]
	switch name {
	case "src", "poster", "href", "xlink:href":
		return strings.TrimSpace(val) == ""
	case "srcset":
		val = strings.TrimSpace(val)
		return val == "" || strings.HasSuffix(val, ",")
	}
	return false
}

// idAt is the id at the start of s, up to what ends a URL.
func idAt(s string) string {
	end := strings.IndexAny(s, "\"')&, \t\n\r\f<>#?")
	if end < 0 {
		end = len(s)
	}
	return s[:end]
}
