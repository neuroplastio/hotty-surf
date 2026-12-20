---
group: Guides
parent: hotty-surf
order: 63
nav: Fingers, gestures and the wheel
path: hotty-surf/pointers
description: a drag per finger, two fingers' gestures, the wheel in pixels, the canvas that pans and zooms with them, and the host's local feedback
---

# Fingers, gestures and the wheel

hotty 0.10 tells a program which kind of pointer the user points with, gives
each finger a drag of its own, reports two fingers on an element as one
gesture, and gives an element the wheel in pixels (SPEC §9, §9.1, §9.8,
§9.9). The handlers take them beside `surf.Click` and `surf.Drag`; the
`surfui/canvas` component puts them together as a whiteboard or a map does.

## Handlers

```templ
<div class="map" { surf.On(ctx, "map",
	surf.Drag(a.drag), surf.Gesture(a.pinch), surf.Wheel(a.wheel))... }>
```

`surf.On` writes the `data-on` words they need (`drag gesture wheel`); a
template never writes them.

- **`surf.Drag`** hears each finger's drag on its own: a `DragEvent`
  carries its `Finger` (-1 for the mouse's and a pen's), the kind of
  `Pointer` that began it, on every call, and `Cut` at an End the host cut
  short (a gesture took the fingers over, a new document). A whiteboard
  keys its strokes in progress by `Finger`, and throws away one a pinch cut
  short.
  A touch drags only where `touch-action` pans nothing (SPEC §9.1).
- **`surf.Gesture`** hears two fingers on the element, or a touchpad's
  pinch over it: a `GestureEvent` from its Start to its End, each with
  the whole transform since the start (`Scale`, `Rotation`), where the
  fingers' centre is (`Col`, `Row`, and `X`, `Y` on an element with
  `data-steps`), and its start's `Mods` and `Pointer`. Over it, two
  fingers are never the host's.
- **`surf.Wheel`** hears the wheel and a touchpad's scroll over the
  element, in CSS pixels summed over a frame (`DX`, `DY`), with `Precise`
  for a touchpad and `Mods` (Ctrl with a touchpad's scroll is a browser's
  pinch). Nothing scrolls there.

A 0.9 host reports neither gestures nor the wheel, and its drags carry no
finger and no kind: `Gesture` and `Wheel` are never called there, and two
fingers and the wheel are the host's.

## The canvas

`canvas.View` is a view over the app's own world, the elements the app
writes as its children, placed in the world's units. The canvas owns the
camera: it pans and zooms the world with one CSS transform, and the app's
tool hears its drags where they are in the world. An app that draws SVG
puts its own `<svg>` in the world.

```templ
<div class="h-64">
	@canvas.View(&a.view, canvas.Props{ID: "pad", OnDrag: a.draw}) {
		<svg class="absolute overflow-visible" width="1" height="1">
			for _, s := range a.strokes {
				<path d={ s.D } fill="none" stroke="currentColor" stroke-width="2"></path>
			}
		</svg>
	}
</div>
```

```go
func (a *App) draw(d canvas.Drag) {
	switch {
	case d.Start:
		a.live[d.Finger] = a.newStroke(d.X, d.Y)
	case d.Discard: // a pinch's first finger: no mark
		a.remove(a.live[d.Finger])
	default:
		a.live[d.Finger].add(d.X, d.Y)
	}
}
```

What it does by default:

| Input | Does |
| --- | --- |
| a wheel's notches | zoom about the pointer, about 15% a notch |
| a touchpad's two fingers | pan, times `Sensitivity` (2) |
| Ctrl (or Cmd) and the wheel | zoom about the pointer; a touchpad's, times `Sensitivity` |
| Shift and a wheel's notches | pan across |
| a pinch | zoom and pan with its centre: a touchpad's times `Sensitivity`, a touchscreen's under the fingers |
| the middle button | pan |
| the left button, a pen, one finger | the app's tool (`OnDrag`), each finger a drag of its own; with `Hand`, the left button and a finger pan, and a pen still draws |
| the right button | a context menu's; with `RightButton`, the tool's (`Drag.Button` 2) |
| back, forward | `OnAuxClick`, or, moved, the tool's |
| `0` | home: the drawing's origin at the top left, at 100% |
| `+` or `=`, `-` | zoom about the centre |
| the arrows | pan |

On a host that moves the view (Local feedback, below), the host moves it
as it moves any element with `data-wheel="move"`: a wheel's notches pan
the canvas rather than zoom it, Shift with them pans it as it pans
without, Ctrl with the wheel zooms about the pointer, and a touchpad
moves it 1:1 unless the app sets `Sensitivity`, which hotty 0.13's host
scrolls it by (`data-pan-gain`, 0.1 to 10); its pinch stays 1:1.

- **Overriding:** `Props` sets the sensitivity, the zoom's bounds
  (`MinZoom`, `MaxZoom`), `Hand`, `RightButton`, and `DiscardCut`, how
  long a stroke a gesture cut short may have lasted and still end with
  `Discard` (400ms). The keys are the canvas's
  kit defaults: a `surfui.KeyScope` around it takes any of them first, and
  binds others (`{Key: "h", Name: "home", Run: a.view.Home}`).
- **Ink:** `Ink` is the stroke the host draws under the tool until the app's
  answer. With `InkVaries` a 0.13 host draws it as wide as a pen presses, or
  as slow as a pointer without pressure moves; draw each of the drag's
  `Points` its `Ink` times as wide (0.25 to 1) and the stroke stays as it
  looked.
- **The keyboard:** a press on the canvas gives it the keyboard
  (`tabindex="0"`), and from then on its keys are the surface's. An app
  whose keys come from the terminal binds them in a `surfui.KeyScope`
  around the canvas, or the canvas has them while it has the focus.
- **Its stylesheet alone:** `canvas.CSS()` is the canvas's own rules,
  without the kit's, for an app with its own CSS and no Basecoat sheet:
  `surf.New("board", page, appCSS+canvas.CSS())`.
- **The camera** is `State.Camera()`: the drawing's origin at `X`, `Y` in
  the canvas, drawn `Zoom` times its size. `State.Home`, `State.ZoomBy`
  (about the centre, as `+` and `-`) and `State.SetCamera` move it from the
  app's own controls, within `MinZoom` and `MaxZoom`.
- **Its size** is the host's: the canvas hears its area in cells (SPEC
  §9.5) and sizes its steps in pixels by the host's cell (`cellcss`),
  following each `caps` that changes it. A canvas sized in whole cells,
  such as one that fills its surface, is exact to the pixel.
- **A 0.9 host** sends no wheel and no gesture: the canvas draws and pans
  with drags (the middle button, or the hand), and zooms with its keys.
- **Every move renders the view** where the program moves it. A drawing
  of many strokes is a compiled component (`surf.Compile`, [compiled
  components](compiled.md)), so a pan sends only the transform. On a host
  that moves it (below), a pan or a pinch renders it once, at the release.
- **The camera's changes** come to `Props.OnCamera`, once per event that
  moved it, for a zoom label.
- **Tiles:** `Props.Draw` draws the world in tiles (`canvas.Tile`, a level
  and its place), coarser as the view zooms out: a map, a grid's
  background. The canvas sends tiles past the view by `Overscan` and
  sentinels at their edge, so that a host that moves the view shows what
  is past it before the program answers. `State.Region` is the world sent
  and its level, for an app that culls its own children by it.

## Local feedback

hotty 0.12's host with the feature `feedback` (SPEC §9.11) moves what is
dragged itself, at once, and holds it until the program answers: no round
trip under a finger. It settles a release by the element's
`data-release`, and tells the program where the element went
(`DragEvent.Translation`, `Velocity`, `To`; `GestureEvent.Translation`,
`Origin`, `To`; a `WheelEvent` with `End`).

The kit's components choose by themselves: a component moves on the host
where the host has the feature and the surface is paced, and is the
program's otherwise, as on 0.11. An app writes nothing for it.

| Component | On the host |
| --- | --- |
| `toast` | a toast swiped sideways, or scrolled across, past 40% of its width is dismissed (`dismiss(x 40%)`) |
| `bottomsheet` | the sheet follows the pull and settles on a detent (`snap(y …)`); `OnAim` hears the detent while it is pulled |
| `board` | a shape follows the drag by whole steps of the grid (`grid(n)`) |
| `canvas` | a drag pans and coasts (`coast`), a pinch and Ctrl with the wheel zoom within `MinZoom` and `MaxZoom` (with `Bounce`) and settle on `Snaps`, the wheel pans (`data-wheel="move"`), its notches too; the tool draws on a layer of its own, with the host's `Ink` under it, and the right button's drags (`RightButton`) on a layer around it, with none; with `Hand`, every pointer pans, a pen's too |

- **The app's own children of a canvas** that take their own drag ask
  `State.HostMoves()`: where it is true, they have `data-release` (`stay`,
  `grid(n)`) and commit at the drag's End, dividing the host's
  translation by the zoom, and pull `--hotty-translate-x` and `-y`
  divided by `--canvas-zoom` into their `translate`. The middle button, the
  context menu and the wheel over them are still the canvas's.
- **Tests:** `surftest.Feedback()` starts a rig on such a host, and
  `Rig.Release`, `PinchRelease`, `WheelMove`, `WheelEnd`, `CoastCancel`
  and `Aim` play its events.
- **An unpaced surface** (`SURF_PACE=0`) has the program follow every
  move, the host's feature or not.
