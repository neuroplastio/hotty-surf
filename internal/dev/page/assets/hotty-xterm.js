// src/hostcss.ts
var FONT_FAMILY = "AdwaitaMono Nerd Font Propo";
var SANS_FAMILY = "IBM Plex Sans";
var SANS_FACES = [
  ["IBMPlexSans-Regular.woff2", 400, "normal"],
  ["IBMPlexSans-Medium.woff2", 500, "normal"],
  ["IBMPlexSans-SemiBold.woff2", 600, "normal"]
];
var FONT_FACES = [
  ["AdwaitaMonoNerdFontPropo-Regular.woff2", 400, "normal"],
  ["AdwaitaMonoNerdFontPropo-Bold.woff2", 700, "normal"],
  ["AdwaitaMonoNerdFontPropo-Italic.woff2", 400, "italic"],
  ["AdwaitaMonoNerdFontPropo-BoldItalic.woff2", 700, "italic"]
];
function fontFaces(fonts) {
  if (!fonts) return [];
  const faces = [
    ...FONT_FACES.map(([file, weight, style2]) => [FONT_FAMILY, file, weight, style2]),
    ...SANS_FACES.map(([file, weight, style2]) => [SANS_FAMILY, file, weight, style2])
  ];
  return faces.map(
    ([family, file, weight, style2]) => `@font-face { font-family: "${family}"; src: url("${fonts}${file}") format("woff2"); font-weight: ${weight}; font-style: ${style2}; font-display: swap; }`
  );
}
var DEFAULT_FG = "#ffffff";
var DEFAULT_BG = "#000000";
var ANSI_KEYS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"];
var DEFAULT_ANSI = ["#2e3436", "#cc0000", "#4e9a06", "#c4a000", "#3465a4", "#75507b", "#06989a", "#d3d7cf", "#555753", "#ef2929", "#8ae234", "#fce94f", "#729fcf", "#ad7fa8", "#34e2e2", "#eeeeec"];
function palette(theme) {
  const fg = theme?.foreground ?? DEFAULT_FG;
  const bg = theme?.background ?? DEFAULT_BG;
  const ansi = ANSI_KEYS.map((k, i) => theme?.[k] ?? DEFAULT_ANSI[i]);
  return { fg, bg, ansi, dark: luminance(bg) < 0.5 };
}
function boxBackground(p) {
  return `color-mix(in srgb, color-mix(in srgb, ${p.fg} 10%, ${p.bg}) 99.5%, transparent)`;
}
function hostCss(theme, m) {
  const p = palette(theme);
  const lines = [
    ...fontFaces(m.fonts ?? ""),
    "@layer hotty-host {",
    ":root {",
    `  color-scheme: ${p.dark ? "dark" : "light"};`,
    `  --hotty-fg: ${p.fg};`,
    `  --hotty-bg: ${p.bg};`,
    ...p.ansi.map((c, i) => `  --hotty-ansi-${i}: ${c};`),
    // The terminal's blue: plain blue is hard to read on a dark background.
    `  --hotty-accent: var(--hotty-ansi-${p.dark ? 12 : 4});`,
    `  --hotty-cell-w: ${m.cellW}px;`,
    `  --hotty-cell-h: ${m.cellH}px;`,
    `  --hotty-px: ${m.px}px;`,
    `  --hotty-font: ${fontStack(m.fontFamily, !!m.fonts)};`,
    "  font-family: var(--hotty-font);",
    `  font-size: ${m.fontSize}px;`,
    // An explicit line-height, so that `1rlh` is one terminal row.
    `  line-height: ${m.cellH}px;`,
    "  color: var(--hotty-fg);",
    "  background: var(--hotty-bg);",
    "  accent-color: var(--hotty-accent);",
    "}",
    "body { margin: 0; }",
    // Controls in the terminal's colours (SPEC §8), not the browser's: ansi-8
    // is the dim grey of borders, buttons, placeholders and what is disabled.
    // :where() keeps the base rule below the state rules after it, such as
    // :disabled.
    ":where(input:not([type=checkbox], [type=radio], [type=range]), textarea,",
    "       select, button) {",
    "  color: var(--hotty-fg);",
    "  background: var(--hotty-bg);",
    "  border: 1px solid var(--hotty-ansi-8);",
    "}",
    "button:enabled, input:is([type=button], [type=submit], [type=reset]):enabled {",
    "  background: var(--hotty-ansi-8);",
    "}",
    "::placeholder, :disabled { color: var(--hotty-ansi-8); }",
    // The ring is the controls' (SPEC §8): links, buttons, fields, selects,
    // a details element's summary, and an editing host, which is a text
    // field (§10.2). A focused container (an element with tabindex, a
    // scrolling region, a list) has none, not even the browser's own, which
    // its user-agent sheet gives every :focus-visible element.
    ":focus-visible { outline: none; }",
    ":is(a[href], button, input, select, textarea, summary, [contenteditable]):focus-visible {",
    "  outline: 1px solid var(--hotty-accent);",
    "}",
    ":any-link { color: var(--hotty-accent); }",
    "::selection { color: var(--hotty-bg); background: var(--hotty-accent); }",
    // An element that opts in to drags selects no text, whatever the
    // document's CSS (SPEC §9.1, §11): important in the host's layer, the
    // first, wins over every rule of the document's.
    "[data-on~=drag], [data-on~=drag] * { -webkit-user-select: none !important; user-select: none !important; }",
    // Mobile Safari only dispatches delegated `click` events on non-button
    // elements (divs, spans) that look clickable (`cursor: pointer`).
    "@media (pointer: coarse) { :where([data-on~=click]) { cursor: pointer; } }",
    // The rows a document needs are measured with no scrollbar of the root's
    // in the way (`r=auto`, `fit`, SPEC §5.2).
    `:root[${MEASURE}] { overflow: hidden !important; }`,
    "}"
  ];
  return lines.join("\n");
}
var MEASURE = "data-xterm-hotty-measure";
var CLIP = "data-xterm-hotty-clip";
var UNCLIPPED = "data-xterm-hotty-unclipped";
function scrollCss(axes, pageScrolls) {
  if (!axes) {
    return [
      "@layer hotty-host {",
      `:root { overflow: hidden; touch-action: ${rootTouchAction(axes, pageScrolls)}; }`,
      "* { scrollbar-width: none !important; }",
      "::-webkit-scrollbar { display: none !important; }",
      "}"
    ].join("\n");
  }
  const lines = ["@layer hotty-host {", `:root { touch-action: ${rootTouchAction(axes, pageScrolls)}; }`];
  if (axes !== 3) {
    const clipped = axes === 1 ? "overflow-x" : "overflow-y";
    lines.push(`:root, :root:not([${UNCLIPPED}]) [${CLIP}] { ${clipped}: hidden !important; }`);
  }
  lines.push("}");
  return lines.join("\n");
}
function rootTouchAction(axes, pageScrolls) {
  if (pageScrolls) return "manipulation";
  return axes === 3 ? "pan-x pan-y" : axes === 1 ? "pan-y" : axes === 2 ? "pan-x" : "none";
}
function fontStack(family, ours = false) {
  const f = family.trim().replace(/(^|,)\s*monospace\s*$/, "");
  return [f, ours ? `"${FONT_FAMILY}"` : "", "monospace"].filter(Boolean).join(", ");
}
function luminance(color) {
  let hex = color.trim().replace(/^#/, "");
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  if (!/^[0-9a-f]{6}/i.test(hex)) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// src/msgpack.ts
var Float = class {
  value;
  constructor(value) {
    this.value = value;
  }
};
var float = (value) => new Float(value);
var utf8 = new TextEncoder();
var Writer = class {
  buf = new Uint8Array(256);
  view = new DataView(this.buf.buffer);
  n = 0;
  /** `b` as msgpack: a view of the buffer, good until the next call. */
  body(b) {
    this.n = 0;
    this.value(b);
    return this.buf.subarray(0, this.n);
  }
  value(v) {
    if (typeof v === "string") this.str(v);
    else if (typeof v === "number") this.int(v);
    else if (typeof v === "boolean") this.byte(v ? 195 : 194);
    else if (v instanceof Float) this.float(v.value);
    else if (Array.isArray(v)) {
      this.head(144, 0, 220, 221, v.length);
      for (const x of v) {
        if (x == null) throw new TypeError("an array holds no nil");
        this.value(x);
      }
    } else {
      const proto = v === null || typeof v !== "object" ? void 0 : Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new TypeError(`${String(v)} is no value a body holds`);
      const fields2 = Object.entries(v).filter((f) => f[1] != null);
      this.head(128, 0, 222, 223, fields2.length);
      for (const [k, x] of fields2) {
        if (!k.isWellFormed()) throw new TypeError(`the key ${JSON.stringify(k)} holds a lone surrogate`);
        this.str(k);
        this.value(x);
      }
    }
  }
  /** An int in its smallest form. Only whole numbers within 2^53 − 1 of
   * zero are ints (SPEC §3.3): anything else is a bug where it was made. */
  int(x) {
    if (!Number.isSafeInteger(x)) throw new RangeError(`${x} is not an int (a float goes in a Float)`);
    this.room(9);
    const d = this.view;
    if (x >= -32 && x < 128) this.buf[this.n++] = x & 255;
    else if (x >= 0) {
      if (x < 256) d.setUint8(this.tag(204, 1), x);
      else if (x < 65536) d.setUint16(this.tag(205, 2), x);
      else if (x < 4294967296) d.setUint32(this.tag(206, 4), x);
      else d.setBigUint64(this.tag(207, 8), BigInt(x));
    } else if (x >= -128) d.setInt8(this.tag(208, 1), x);
    else if (x >= -32768) d.setInt16(this.tag(209, 2), x);
    else if (x >= -2147483648) d.setInt32(this.tag(210, 4), x);
    else d.setBigInt64(this.tag(211, 8), BigInt(x));
  }
  float(x) {
    this.room(9);
    this.view.setFloat64(this.tag(203, 8), x);
  }
  str(s) {
    this.room(5 + 3 * s.length);
    const at2 = this.n + 5;
    const { written } = utf8.encodeInto(s, this.buf.subarray(at2));
    this.head(160, 217, 218, 219, written, 31);
    this.buf.copyWithin(this.n, at2, at2 + written);
    this.n += written;
  }
  /** A string's, an array's or a map's header: its fix form up to `fixMax`,
   * then 8 bits (strings only), 16 and 32. */
  head(fix, c8, c16, c32, len, fixMax = 15) {
    this.room(5);
    if (len <= fixMax) this.buf[this.n++] = fix | len;
    else if (c8 && len < 256) this.view.setUint8(this.tag(c8, 1), len);
    else if (len < 65536) this.view.setUint16(this.tag(c16, 2), len);
    else this.view.setUint32(this.tag(c32, 4), len);
  }
  byte(x) {
    this.room(1);
    this.buf[this.n++] = x;
  }
  /** A form's first byte, `code`, and `size` bytes after it, where the
   * caller writes them: it has made room for both. */
  tag(code, size) {
    this.buf[this.n] = code;
    const at2 = this.n + 1;
    this.n = at2 + size;
    return at2;
  }
  room(k) {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
    this.view = new DataView(b.buffer);
  }
};
var MAX_DEPTH = 32;
var MAX_INT = BigInt(Number.MAX_SAFE_INTEGER);
var strict = new TextDecoder("utf-8", { fatal: true });
var Timestamp = class {
  seconds;
  nanoseconds;
  constructor(seconds, nanoseconds) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
};
function read(bytes) {
  const b = bytes;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at2 = 0;
  const take = (n) => {
    if (n > b.length - at2) throw new RangeError("msgpack: cut short");
    const i = at2;
    at2 += n;
    return i;
  };
  const big = (x) => {
    if (x > MAX_INT || x < -MAX_INT) throw new RangeError(`msgpack: ${x} is beyond 2^53 - 1`);
    return Number(x);
  };
  const str2 = (n) => {
    const i = take(n);
    try {
      return strict.decode(b.subarray(i, i + n));
    } catch {
      throw new TypeError("msgpack: a str that is not UTF-8");
    }
  };
  const bin = (n) => {
    const i = take(n);
    return b.slice(i, i + n);
  };
  const ext = (n) => {
    const type = d.getInt8(take(1));
    const i = take(n);
    if (type !== -1) throw new TypeError(`msgpack: the extension ${type}`);
    let seconds;
    let nanoseconds;
    if (n === 4) [seconds, nanoseconds] = [BigInt(d.getUint32(i)), 0];
    else if (n === 8) {
      const x = d.getBigUint64(i);
      [seconds, nanoseconds] = [x & 0x3ffffffffn, Number(x >> 34n)];
    } else if (n === 12) [seconds, nanoseconds] = [d.getBigInt64(i + 4), d.getUint32(i)];
    else throw new RangeError(`msgpack: a timestamp of ${n} bytes`);
    if (nanoseconds >= 1e9) throw new RangeError(`msgpack: a timestamp's ${nanoseconds} nanoseconds`);
    return new Timestamp(big(seconds), nanoseconds);
  };
  const array = (n, depth) => {
    if (depth === MAX_DEPTH) throw new RangeError("msgpack: nested too deep");
    if (n > b.length - at2) throw new RangeError("msgpack: cut short");
    const out = [];
    for (let i = 0; i < n; i++) out.push(value(depth + 1));
    return out;
  };
  const map = (n, depth) => {
    if (depth === MAX_DEPTH) throw new RangeError("msgpack: nested too deep");
    if (2 * n > b.length - at2) throw new RangeError("msgpack: cut short");
    const out = /* @__PURE__ */ Object.create(null);
    for (let i = 0; i < n; i++) {
      const k = value(depth + 1);
      if (typeof k !== "string") throw new TypeError("msgpack: a map key that is not a str");
      if (k in out) throw new TypeError(`msgpack: the key ${JSON.stringify(k)} is given twice`);
      out[k] = value(depth + 1);
    }
    return out;
  };
  const value = (depth) => {
    const c = d.getUint8(take(1));
    if (c <= 127) return c;
    if (c >= 224) return c - 256;
    if (c <= 143) return map(c & 15, depth);
    if (c <= 159) return array(c & 15, depth);
    if (c <= 191) return str2(c & 31);
    switch (c) {
      case 192:
        throw new TypeError("msgpack: a nil");
      case 194:
        return false;
      case 195:
        return true;
      case 196:
        return bin(d.getUint8(take(1)));
      case 197:
        return bin(d.getUint16(take(2)));
      case 198:
        return bin(d.getUint32(take(4)));
      case 199:
        return ext(d.getUint8(take(1)));
      case 200:
        return ext(d.getUint16(take(2)));
      case 201:
        return ext(d.getUint32(take(4)));
      case 202:
        return new Float(d.getFloat32(take(4)));
      case 203:
        return new Float(d.getFloat64(take(8)));
      case 204:
        return d.getUint8(take(1));
      case 205:
        return d.getUint16(take(2));
      case 206:
        return d.getUint32(take(4));
      case 207:
        return big(d.getBigUint64(take(8)));
      case 208:
        return d.getInt8(take(1));
      case 209:
        return d.getInt16(take(2));
      case 210:
        return d.getInt32(take(4));
      case 211:
        return big(d.getBigInt64(take(8)));
      case 212:
        return ext(1);
      case 213:
        return ext(2);
      case 214:
        return ext(4);
      case 215:
        return ext(8);
      case 216:
        return ext(16);
      case 217:
        return str2(d.getUint8(take(1)));
      case 218:
        return str2(d.getUint16(take(2)));
      case 219:
        return str2(d.getUint32(take(4)));
      case 220:
        return array(d.getUint16(take(2)), depth);
      case 221:
        return array(d.getUint32(take(4)), depth);
      case 222:
        return map(d.getUint16(take(2)), depth);
      case 223:
        return map(d.getUint32(take(4)), depth);
    }
    throw new RangeError(`msgpack: 0x${c.toString(16)} is no msgpack form`);
  };
  const v = value(0);
  if (at2 !== b.length) throw new RangeError("msgpack: bytes after the value");
  return v;
}

// src/keys.ts
var ACTIONS = /* @__PURE__ */ new Set([
  "char-backward",
  "char-forward",
  "word-backward",
  "word-forward",
  "line-start",
  "line-end",
  "delete-char-backward",
  "delete-char-forward",
  "delete-word-backward",
  "delete-word-forward",
  "delete-to-line-start",
  "delete-to-line-end",
  "line-previous",
  "line-next",
  "page-up",
  "page-down",
  "input-start",
  "input-end",
  "select-all",
  "newline",
  "submit",
  "program",
  "prefix",
  "default",
  "copy",
  "cut",
  "paste",
  "undo",
  "redo",
  "scroll-up",
  "scroll-down",
  "scroll-left",
  "scroll-right",
  "scroll-page-up",
  "scroll-page-down",
  "scroll-half-page-up",
  "scroll-half-page-down",
  "scroll-start",
  "scroll-end"
]);
var SCROLL_ACTIONS = new Set([...ACTIONS].filter((a) => a.startsWith("scroll-")));
var MULTILINE_ACTIONS = /* @__PURE__ */ new Set(["line-previous", "line-next", "page-up", "page-down", "newline"]);
var MOVES = /* @__PURE__ */ new Set([
  "char-backward",
  "char-forward",
  "word-backward",
  "word-forward",
  "line-start",
  "line-end",
  "line-previous",
  "line-next",
  "page-up",
  "page-down",
  "input-start",
  "input-end"
]);
var ROW_ACTIONS = /* @__PURE__ */ new Set(["line-previous", "line-next", "page-up", "page-down"]);
var BACKWARD = /* @__PURE__ */ new Set(["char-backward", "word-backward", "line-start", "line-previous", "page-up", "input-start"]);
var INSERT = "insert";
var TERMINAL_KEYS = [
  "arrow_left=char-backward ctrl+b=char-backward arrow_right=char-forward ctrl+f=char-forward",
  "alt+arrow_left=word-backward ctrl+arrow_left=word-backward alt+b=word-backward",
  "alt+arrow_right=word-forward ctrl+arrow_right=word-forward alt+f=word-forward",
  "home=line-start end=line-end ctrl+e=line-end",
  "backspace=delete-char-backward ctrl+h=delete-char-backward",
  "delete=delete-char-forward ctrl+d=delete-char-forward",
  "alt+backspace=delete-word-backward ctrl+w=delete-word-backward ctrl+backspace=delete-word-backward",
  "alt+delete=delete-word-forward alt+d=delete-word-forward ctrl+delete=delete-word-forward",
  "ctrl+u=delete-to-line-start ctrl+k=delete-to-line-end",
  "arrow_up=line-previous ctrl+p=line-previous arrow_down=line-next ctrl+n=line-next",
  "page_up=page-up page_down=page-down",
  "alt+<=input-start ctrl+home=input-start alt+>=input-end ctrl+end=input-end",
  "mod+a=select-all",
  "ctrl+m=newline"
].join(" ");
var segmenter = new Intl.Segmenter(void 0, { granularity: "grapheme" });
function chars(s) {
  return Array.from(segmenter.segment(s), (g) => g.segment);
}
var WHITE_SPACE = /* @__PURE__ */ new Set([9, 10, 11, 12, 13, 32, 133, 160, 5760, 8232, 8233, 8239, 8287, 12288]);
function isSpace(c) {
  const cp = c.codePointAt(0) ?? 0;
  return WHITE_SPACE.has(cp) || cp >= 8192 && cp <= 8202;
}
function isBreak(c) {
  return c === "\n" || c === "\r" || c === "\r\n";
}
var MODIFIERS = ["super", "ctrl", "alt", "shift"];
var MODIFIER_NAMES = {
  super: "super",
  cmd: "super",
  command: "super",
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  opt: "alt",
  option: "alt",
  shift: "shift"
};
var PHYSICAL = new Set(
  "backquote backslash bracket_left bracket_right comma digit_0 digit_1 digit_2 digit_3 digit_4 digit_5 digit_6 digit_7 digit_8 digit_9 equal intl_backslash intl_ro intl_yen key_a key_b key_c key_d key_e key_f key_g key_h key_i key_j key_k key_l key_m key_n key_o key_p key_q key_r key_s key_t key_u key_v key_w key_x key_y key_z minus period quote semicolon slash alt_left alt_right backspace caps_lock context_menu control_left control_right enter meta_left meta_right shift_left shift_right space tab convert kana_mode non_convert delete end help home insert page_down page_up arrow_down arrow_left arrow_right arrow_up num_lock numpad_0 numpad_1 numpad_2 numpad_3 numpad_4 numpad_5 numpad_6 numpad_7 numpad_8 numpad_9 numpad_add numpad_backspace numpad_clear numpad_clear_entry numpad_comma numpad_decimal numpad_divide numpad_enter numpad_equal numpad_memory_add numpad_memory_clear numpad_memory_recall numpad_memory_store numpad_memory_subtract numpad_multiply numpad_paren_left numpad_paren_right numpad_subtract numpad_separator numpad_up numpad_down numpad_right numpad_left numpad_begin numpad_home numpad_end numpad_insert numpad_delete numpad_page_up numpad_page_down escape f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 f13 f14 f15 f16 f17 f18 f19 f20 f21 f22 f23 f24 f25 fn fn_lock print_screen scroll_lock pause browser_back browser_favorites browser_forward browser_home browser_refresh browser_search browser_stop eject launch_app_1 launch_app_2 launch_mail media_play_pause media_select media_stop media_track_next media_track_previous power sleep audio_volume_down audio_volume_mute audio_volume_up wake_up copy cut paste".split(" ")
);
var OTHER = {
  up: "arrow_up",
  down: "arrow_down",
  left: "arrow_left",
  right: "arrow_right",
  pageup: "page_up",
  pagedown: "page_down",
  pgup: "page_up",
  pgdn: "page_down",
  esc: "escape"
};
var ALIAS = /^<[A-Za-z0-9_-]+>$/;
function lower(c) {
  return Array.from(c, (x) => {
    const l = x.toLowerCase();
    return Array.from(l).length === 1 ? l : x;
  }).join("");
}
function upper(c) {
  return Array.from(c, (x) => {
    const u = x.toUpperCase();
    return Array.from(u).length === 1 ? u : x;
  }).join("");
}
function isCapital(c) {
  return Array.from(c).length === 1 && lower(c) !== c && upper(lower(c)) === c;
}
function isLetter(c) {
  return upper(c) !== c || isCapital(c);
}
function isChar(v) {
  if (v === "") return false;
  const cp = v.codePointAt(0);
  return chars(v).length === 1 && cp > 32 && cp !== 127 && !(cp >= 128 && cp < 160);
}
function physical(part) {
  const low = part.toLowerCase();
  if (PHYSICAL.has(low)) return low;
  if (OTHER[low] !== void 0) return OTHER[low];
  let out = "";
  for (let i = 0; i < part.length; i++) {
    const c = part[i];
    if (!/[A-Za-z0-9]/.test(c)) return null;
    if (i > 0 && (/[A-Z]/.test(c) || /[0-9]/.test(c))) out += "_";
    out += c.toLowerCase();
  }
  return PHYSICAL.has(out) ? out : null;
}
function join(mods, value) {
  const m = new Set(mods);
  return [...["mod", ...MODIFIERS].filter((x) => m.has(x)), value].join("+");
}
function read2(text, mod, keep) {
  if (text === "" || ALIAS.test(text)) return null;
  const parts = [];
  let i = 0;
  for (; ; ) {
    const j = text.indexOf("+", i);
    if (j < 0) {
      parts.push(text.slice(i));
      break;
    }
    parts.push(text.slice(i, j));
    i = j + 1;
    if (i === text.length) {
      if (parts[parts.length - 1] !== "") return null;
      break;
    }
  }
  const mods = /* @__PURE__ */ new Set();
  const order = [];
  const written = /* @__PURE__ */ new Set();
  const named = /* @__PURE__ */ new Set();
  let value = null;
  for (const p of parts) {
    const low = p.toLowerCase();
    let m = MODIFIER_NAMES[low];
    if (low === "meta") return null;
    if (low === "mod") {
      if (mod === null) return null;
      if (named.has("mod") || named.has("super") || named.has("ctrl")) return null;
      named.add("mod");
      m = mod;
      written.add(m);
    } else if (m !== void 0) {
      if ((m === "super" || m === "ctrl") && named.has("mod")) return null;
      named.add(m);
    }
    if (m !== void 0) {
      if (mods.has(m)) return null;
      mods.add(m);
      order.push(m);
      continue;
    }
    if (value !== null) return null;
    if (p === "") value = "+";
    else if (isChar(p)) value = lower(p);
    else {
      value = physical(p);
      if (value === null) return null;
    }
  }
  if (value === null) {
    if (order.length === 0) return null;
    value = order[order.length - 1];
    mods.delete(value);
    written.delete(value);
  }
  if (keep && written.size) return join([...[...mods].filter((m) => !written.has(m)), "mod"], value);
  return join(mods, value);
}
function parseKey(name) {
  return read2(name, null, false);
}
function splitKey(k) {
  const parts = k.split("+");
  const mods = [];
  while (parts.length > 1 && MODIFIERS.includes(parts[0])) mods.push(parts.shift());
  const value = parts.join("+");
  const kind = PHYSICAL.has(value) ? "physical" : MODIFIERS.includes(value) ? "modifier" : "character";
  return { mods, value, kind };
}
function keyText(key) {
  const k = parseKey(key);
  if (k === null) return null;
  const { mods, value, kind } = splitKey(k);
  if (mods.some((m) => m !== "shift")) return null;
  if (value === "space") return " ";
  if (kind !== "character") return null;
  return mods.includes("shift") && isLetter(value) ? upper(value) : value;
}
var ARROWS = { arrow_left: "\u2190", arrow_right: "\u2192", arrow_up: "\u2191", arrow_down: "\u2193" };
function displayKey(name) {
  const k = parseKey(name);
  if (k === null) return name;
  const { mods, value } = splitKey(k);
  if (ARROWS[value] !== void 0) return [...mods, ARROWS[value]].join("+");
  if (value === "tab") {
    const shifted = mods[mods.length - 1] === "shift";
    return [...shifted ? mods.slice(0, -1) : mods, shifted ? "\u21E7\u21E5" : "\u21E5"].join("+");
  }
  return k;
}
var EDIT_ACTIONS = ["select-all", "copy", "cut", "paste", "undo", "redo"];
function readKey(p, name) {
  return read2(name, p.mod ?? "ctrl", false);
}
function defaultEdit(mod = "ctrl") {
  const e = {};
  EDIT_ACTIONS.slice(0, 5).forEach((a, i) => e[a] = [`mod+${"acxvz"[i]}`]);
  e.redo = ["mod+shift+z"];
  if (mod === "ctrl") e.redo.push("ctrl+y");
  for (const a of EDIT_ACTIONS) e[a] = e[a].map((k) => read2(k, mod, false));
  return e;
}
function editOf(p) {
  return p.edit ?? defaultEdit(p.mod);
}
function editAction(p, name) {
  const m = new Keymap(false, p.mod);
  const edit = editOf(p);
  for (const a of EDIT_ACTIONS) for (const k of edit[a] ?? []) m.bind(k, a);
  return m.bindings.get(name) ?? null;
}
var NOT_KEYS = /* @__PURE__ */ new Set(["Unidentified", "Dead", "Process", "Compose", "Shift", "Control", "Alt", "AltGraph", "Meta", "OS", "Super", "Hyper", "Fn", "FnLock", "CapsLock", "NumLock", "ScrollLock", "Symbol", "SymbolLock"]);
function held(e) {
  return [e.metaKey && "super", e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift"].filter(Boolean);
}
function pressNames(e) {
  if (NOT_KEYS.has(e.key)) return [];
  const mods = held(e);
  const out = [];
  const code = e.code ? physical(e.code) : null;
  if (code !== null) out.push(join(mods, code));
  if (e.key === " ") out.push(join(mods, "space"));
  else if (isChar(e.key)) {
    const c = lower(e.key);
    out.push(join(mods.filter((m) => m !== "shift" || isLetter(e.key)), c));
  }
  return [...new Set(out)];
}
var C0 = {
  0: "ctrl+space",
  8: "ctrl+h",
  9: "tab",
  13: "enter",
  27: "escape",
  127: "backspace",
  28: "ctrl+\\",
  29: "ctrl+]",
  30: "ctrl+^",
  31: "ctrl+_"
};
var FINAL = { A: "arrow_up", B: "arrow_down", C: "arrow_right", D: "arrow_left", H: "home", F: "end", P: "f1", Q: "f2", R: "f3", S: "f4" };
var TILDE = {
  1: "home",
  7: "home",
  4: "end",
  8: "end",
  2: "insert",
  3: "delete",
  5: "page_up",
  6: "page_down",
  15: "f5",
  17: "f6",
  18: "f7",
  19: "f8",
  20: "f9",
  21: "f10",
  23: "f11",
  24: "f12",
  29: "context_menu"
};
var CODES = { 9: "tab", 13: "enter", 27: "escape", 8: "backspace", 127: "backspace", 32: "space" };
var KITTY = {
  57363: "context_menu",
  57409: ".",
  57410: "/",
  57411: "*",
  57412: "-",
  57413: "+",
  57414: "enter",
  57415: "=",
  57417: "arrow_left",
  57418: "arrow_right",
  57419: "arrow_up",
  57420: "arrow_down",
  57421: "page_up",
  57422: "page_down",
  57423: "home",
  57424: "end",
  57425: "insert",
  57426: "delete"
};
for (let i = 0; i < 12; i++) KITTY[57364 + i] = `f${i + 1}`;
for (let i = 0; i < 10; i++) KITTY[57399 + i] = String(i);
function charKey(c, mods) {
  const m = new Set(mods);
  if (c === " ") return join(m, "space");
  if (isCapital(c)) {
    m.add("shift");
    c = lower(c);
  }
  return join(m, c);
}
function withMods(name, add) {
  if (name === null) return null;
  const { mods, value } = splitKey(name);
  return join([...mods, ...add], value);
}
function modsOf(field) {
  const [ms = "", es = ""] = (field ?? "").split(":");
  const m = ms === "" ? 1 : Number(ms);
  const e = es === "" ? 1 : Number(es);
  if (!Number.isInteger(m) || !Number.isInteger(e) || e === 3) return null;
  const bits = m < 2 ? 0 : m - 1;
  const out = /* @__PURE__ */ new Set();
  if (bits & 1) out.add("shift");
  if (bits & 2) out.add("alt");
  if (bits & 4) out.add("ctrl");
  if (bits & (8 | 32)) out.add("super");
  return out;
}
function codeKey(code, mods, shifted, text) {
  if (CODES[code]) return join(mods, CODES[code]);
  if (code >= 57344) return KITTY[code] ? join(mods, KITTY[code]) : null;
  if (code < 32 || code === 127 || code > 1114111) return null;
  const c = String.fromCodePoint(code);
  if (isLetter(c)) return join(mods, lower(c));
  if (mods.has("shift")) {
    const rest2 = new Set(mods);
    rest2.delete("shift");
    if (shifted) return charKey(String.fromCodePoint(shifted), rest2);
    if (text) return charKey(text, rest2);
  }
  return join(mods, c);
}
function csi(params, final) {
  if (/^[<=>?]/.test(params)) return null;
  const fields2 = params.split(";");
  const num = (s) => s === void 0 || s === "" ? 0 : Number(s);
  if (final === "u") {
    const codes = fields2[0].split(":").map(num);
    const mods = modsOf(fields2[1]);
    if (mods === null || codes.some((c) => !Number.isInteger(c))) return null;
    const text = fields2[2]?.split(":").filter(Boolean).map((x) => String.fromCodePoint(Number(x))).join("");
    return codeKey(codes[0], mods, codes[1] || void 0, text || void 0);
  }
  if (final === "~") {
    const n = num(fields2[0]);
    if (n === 27 && fields2.length >= 3) {
      const mods2 = modsOf(fields2[1]);
      const c = num(fields2[2]);
      return mods2 === null || !Number.isInteger(c) ? null : codeKey(c, mods2);
    }
    const mods = modsOf(fields2[1]);
    return TILDE[n] && mods !== null ? join(mods, TILDE[n]) : null;
  }
  if (FINAL[final]) {
    const mods = modsOf(fields2[1]);
    return mods === null ? null : join(mods, FINAL[final]);
  }
  if (final === "Z") return "shift+tab";
  return null;
}
function one(s, i) {
  const c = s.charCodeAt(i);
  if (c < 32 || c === 127) return [C0[c] ?? `ctrl+${String.fromCharCode(c + 96)}`, 1];
  const cl = segmenter.segment(s.slice(i)).containing(0).segment;
  return [cl === " " ? "space" : isChar(cl) ? charKey(cl, []) : null, cl.length];
}
function inputKeys(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const start = i;
    let key;
    if (s.charCodeAt(i) !== 27) {
      let n;
      [key, n] = one(s, i);
      i += n;
    } else if (i + 1 === s.length) {
      key = "escape";
      i += 1;
    } else if ((s[i + 1] === "[" || s[i + 1] === "O") && i + 2 < s.length) {
      if (s[i + 1] === "O") {
        key = FINAL[s[i + 2]] ?? null;
        i += 3;
      } else {
        let j = i + 2;
        while (j < s.length && s.charCodeAt(j) >= 48 && s.charCodeAt(j) <= 63) j++;
        const params = s.slice(i + 2, j);
        while (j < s.length && s.charCodeAt(j) >= 32 && s.charCodeAt(j) <= 47) j++;
        if (j === s.length) {
          key = null;
          i = j;
        } else {
          key = s.charCodeAt(j) >= 64 && s.charCodeAt(j) <= 126 ? csi(params, s[j]) : null;
          i = j + 1;
        }
      }
    } else {
      const [k, n] = one(s, i + 1);
      key = withMods(k, ["alt"]);
      i += 1 + n;
    }
    out.push({ key, data: s.slice(start, i) });
  }
  return out;
}
var UNBOUND = /* @__PURE__ */ new Set(["tab", "shift+tab", "escape"]);
var Keymap = class {
  /** By key, canonical with `mod` read. */
  bindings = /* @__PURE__ */ new Map();
  /** Each key's last binding as written, `mod` kept. */
  written = /* @__PURE__ */ new Map();
  multiline;
  mod;
  /** A resolved field keeps the host's keymap for `default`. */
  defaults = null;
  selection;
  constructor(multiline = false, mod = "ctrl", selection = false) {
    this.selection = selection;
    this.multiline = multiline;
    this.mod = mod;
  }
  /** Binds a key, which may name `mod`, to an action. */
  bind(key, action) {
    const k = read2(key, this.mod, false);
    if (k === null) return;
    this.bindings.set(k, action);
    this.written.set(k, read2(key, this.mod, true));
  }
  /** Each key once, where it was first bound, as its last binding wrote
   * it, with its last action. */
  format() {
    return Array.from(this.bindings, ([k, a]) => `${this.written.get(k) ?? k}=${a}`).join(" ");
  }
  /** The action a key is bound to: its own binding, or for a key with
   * `shift` that is not a character and has none, the binding of the key
   * without it (SPEC §10.2). */
  action(name) {
    const k = parseKey(name);
    if (k === null || UNBOUND.has(k) && !(k === "tab" && this.defaults)) return void 0;
    const a = this.bindings.get(k);
    if (a !== void 0) return a;
    const { mods, value, kind } = splitKey(k);
    if (!mods.includes("shift") || kind === "character") return void 0;
    return this.bindings.get(join(mods.filter((m) => m !== "shift"), value));
  }
  /** Whether the keymap binds the key, with the fallback of `action`. A
   * press with two names (SPEC §10.4) is asked of its physical key first:
   * what follows is of the first name that is bound. */
  binds(name) {
    return this.action(name) !== void 0;
  }
  /** Whether the key is the program's (SPEC §10.2, *Keys for the
   * program*): bound to `program`, or to `prefix`, which is `program` and
   * more. It reaches the program before the focused element uses it and
   * before the surface scrolls with it. */
  program(name) {
    const a = this.action(name);
    return a === "program" || a === "prefix";
  }
  /** Whether the key begins a prefix (SPEC §10.2, §10.5): bound to
   * `prefix`. Every key after it reaches the program too. */
  prefix(name) {
    return this.action(name) === "prefix";
  }
  /** The scroll action the key is bound to, or null (SPEC §10.2,
   * *Scrolling keys*): outside a text field, a key the element does not
   * use scrolls with it. */
  scroll(name) {
    const a = this.action(name);
    return a !== void 0 && SCROLL_ACTIONS.has(a) ? a : null;
  }
  /** What the field does with a key: an action, `INSERT` for a key it types
   * (`keyText`), or null when the key is not the field's. */
  lookup(name) {
    const k = parseKey(name);
    if (k === null || UNBOUND.has(k)) return null;
    let a = this.action(k);
    if (a === "default") a = this.defaults?.action(k);
    if (this.selection) return a === "copy" ? a : null;
    if (a !== void 0) return a === "program" || a === "prefix" || MULTILINE_ACTIONS.has(a) && !this.multiline ? null : a;
    return keyText(k) !== null ? INSERT : null;
  }
  /** Whether the field selects with a key (SPEC §10.2, *Shift selects*):
   * it looks up a move, and the key's name has `shift`. The field then
   * moves its caret and keeps the selection's anchor. */
  selects(name) {
    const k = parseKey(name);
    if (k === null) return false;
    const a = this.lookup(k);
    return a !== null && MOVES.has(a) && splitKey(k).mods.includes("shift");
  }
};
function* bindingsOf(mod, value) {
  for (const b of value.split(/[ \t\n\f\r]+/)) {
    const i = b.lastIndexOf("=");
    if (i < 0) continue;
    const key = b.slice(0, i);
    const k = read2(key, mod, false);
    const a = b.slice(i + 1);
    if (k === null || !ACTIONS.has(a) || UNBOUND.has(k) && !(k === "tab" && (a === "program" || a === "default"))) continue;
    yield [key, a];
  }
}
var DEFAULT_KEYS = [
  ["arrow_left", "char-backward"],
  ["arrow_right", "char-forward"],
  ["alt+arrow_left", "word-backward"],
  ["alt+arrow_right", "word-forward"],
  ["home", "line-start"],
  ["end", "line-end"],
  ["backspace", "delete-char-backward"],
  ["delete", "delete-char-forward"],
  ["alt+backspace", "delete-word-backward"],
  ["alt+delete", "delete-word-forward"],
  ["arrow_up", "line-previous"],
  ["arrow_down", "line-next"],
  ["page_up", "page-up"],
  ["page_down", "page-down"]
];
var CTRL_KEYS = [
  ["ctrl+arrow_left", "word-backward"],
  ["ctrl+arrow_right", "word-forward"],
  ["ctrl+home", "input-start"],
  ["ctrl+end", "input-end"],
  ["ctrl+backspace", "delete-word-backward"],
  ["ctrl+delete", "delete-word-forward"]
];
var SUPER_KEYS = [
  ["super+arrow_left", "line-start"],
  ["super+arrow_right", "line-end"],
  ["super+arrow_up", "input-start"],
  ["super+arrow_down", "input-end"],
  ["super+backspace", "delete-to-line-start"],
  ["ctrl+a", "line-start"],
  ["ctrl+e", "line-end"],
  ["ctrl+b", "char-backward"],
  ["ctrl+f", "char-forward"],
  ["ctrl+p", "line-previous"],
  ["ctrl+n", "line-next"],
  ["ctrl+h", "delete-char-backward"],
  ["ctrl+d", "delete-char-forward"],
  ["ctrl+k", "delete-to-line-end"]
];
var BUTTON_KEYS = /* @__PURE__ */ new Set(["space", "enter"]);
var SELECT_KEYS = /* @__PURE__ */ new Set([...BUTTON_KEYS, "arrow_up", "arrow_down", "home", "end", "page_up", "page_down"]);
var DATE_KEYS = /* @__PURE__ */ new Set([...SELECT_KEYS, "arrow_left", "arrow_right", "backspace", "delete"]);
function usesKey(reader, key) {
  if (reader === "input" || reader === "multiline") return keyText(key) !== null;
  const { kind, value, mods } = splitKey(key);
  if (mods.some((mod) => mod !== "shift")) return false;
  if (reader === "button") return BUTTON_KEYS.has(value);
  if (reader === "select") return kind === "character" || SELECT_KEYS.has(value);
  if (reader === "date") return kind === "character" || DATE_KEYS.has(value);
  return false;
}
function defaultKeymap(p, multiline) {
  const m = new Keymap(multiline, p.mod);
  for (const [k, a] of DEFAULT_KEYS) m.bind(k, a);
  m.bind("enter", multiline ? "newline" : "submit");
  for (const [k, a] of m.mod === "super" ? SUPER_KEYS : CTRL_KEYS) m.bind(k, a);
  const edit = editOf(p);
  for (const a of EDIT_ACTIONS) for (const k of edit[a] ?? []) m.bind(k, a);
  return m;
}
function resolve(p, reader, own = "", ...inner) {
  const field = reader === "input" || reader === "multiline";
  const selection = reader === "selection";
  const m = field ? defaultKeymap(p, reader === "multiline") : new Keymap(false, p.mod, selection);
  if (selection) {
    for (const key of editOf(p).copy ?? []) m.bind(key, "copy");
  }
  if (field || selection) {
    m.defaults = new Keymap(m.multiline, m.mod, selection);
    for (const [k, a] of m.bindings) m.defaults.bind(k, a);
  }
  const apply = (value, inherited) => {
    for (const [key, action] of bindingsOf(m.mod, value)) {
      const canonical = read2(key, m.mod, false);
      if (canonical === "tab" && !field) continue;
      if (action === "default") {
        if (inherited) continue;
      } else if (action === "program" || action === "prefix") {
        if (inherited && usesKey(reader, canonical)) continue;
      } else if (selection ? inherited || action !== "copy" : SCROLL_ACTIONS.has(action) === field) {
        continue;
      }
      m.bind(key, action);
    }
  };
  for (const value of inner) apply(value, true);
  apply(own, false);
  return m;
}
function lineOf(t, p) {
  if (!t.multiline) return [0, t.chars.length];
  let s = p;
  while (s > 0 && !isBreak(t.chars[s - 1])) s--;
  let e = p;
  while (e < t.chars.length && !isBreak(t.chars[e])) e++;
  return [s, e];
}
function wordBack(t, p) {
  if (t.password) return 0;
  while (p > 0 && isSpace(t.chars[p - 1])) p--;
  while (p > 0 && !isSpace(t.chars[p - 1])) p--;
  return p;
}
function wordForward(t, p) {
  if (t.password) return t.chars.length;
  while (p < t.chars.length && isSpace(t.chars[p])) p++;
  while (p < t.chars.length && !isSpace(t.chars[p])) p++;
  return p;
}
function plan(t, action, rows, goal = null, extend = false) {
  if (MULTILINE_ACTIONS.has(action) && !t.multiline) return { kind: "none" };
  const n = t.chars.length;
  const selected = t.start < t.end;
  if (action === "select-all") return { kind: "move", anchor: 0, to: n };
  if (extend && MOVES.has(action)) {
    const anchor = t.caret === t.start ? t.end : t.start;
    const moved = plan({ ...t, start: t.caret, end: t.caret }, action, rows, goal);
    return moved.kind === "move" ? { ...moved, anchor } : moved;
  }
  if (action.startsWith("delete-")) {
    if (selected) return { kind: "replace", from: t.start, to: t.end, text: "" };
    const p2 = t.start;
    const [s2, e2] = lineOf(t, p2);
    const [from, to] = {
      "delete-char-backward": [Math.max(p2 - 1, 0), p2],
      "delete-char-forward": [p2, Math.min(p2 + 1, n)],
      "delete-word-backward": [wordBack(t, p2), p2],
      "delete-word-forward": [p2, wordForward(t, p2)],
      "delete-to-line-start": [s2, p2],
      "delete-to-line-end": [p2, e2]
    }[action] ?? [p2, p2];
    return from < to ? { kind: "replace", from, to, text: "" } : { kind: "none" };
  }
  if (action === "newline") return { kind: "replace", from: t.start, to: t.end, text: "\n" };
  const p = BACKWARD.has(action) ? t.start : t.end;
  if (selected && (action === "char-backward" || action === "char-forward")) return { kind: "move", to: p };
  const [s, e] = lineOf(t, p);
  switch (action) {
    case "char-backward":
      return { kind: "move", to: Math.max(p - 1, 0) };
    case "char-forward":
      return { kind: "move", to: Math.min(p + 1, n) };
    case "word-backward":
      return { kind: "move", to: wordBack(t, p) };
    case "word-forward":
      return { kind: "move", to: wordForward(t, p) };
    case "line-start":
      return { kind: "move", to: s };
    case "line-end":
      return { kind: "move", to: e };
    case "input-start":
      return { kind: "move", to: 0 };
    case "input-end":
      return { kind: "move", to: n };
    case "line-previous":
    case "line-next":
    case "page-up":
    case "page-down": {
      if (!rows) return { kind: "none" };
      const by = { "line-previous": -1, "line-next": 1, "page-up": -rows.page, "page-down": rows.page }[action];
      const r = rows.move(p, by, goal);
      return { kind: "move", to: r.to, goal: r.goal };
    }
  }
  return { kind: "none" };
}

// src/delta.ts
var DeltaError = class extends Error {
  code;
  i;
  constructor(code, detail, i) {
    super(detail);
    this.code = code;
    this.i = i;
  }
};
var OPS = /* @__PURE__ */ new Set(["morph", "inner", "replace", "append", "prepend", "before", "after", "remove", "attr", "unattr", "text", "var", "reveal", "scroll"]);
var KEYED = /* @__PURE__ */ new Set(["attr", "unattr", "var"]);
function readDelta(bytes) {
  let body;
  try {
    body = read(bytes);
  } catch (e) {
    throw new DeltaError("EINVAL", `the delta does not decode: ${e.message}`);
  }
  const list = isMap(body) ? body.ops : void 0;
  if (!Array.isArray(list)) throw new DeltaError("EINVAL", "a delta is a map with a list of ops");
  if (list.length === 0) throw new DeltaError("EINVAL", "a delta has no ops");
  return list.map((o, i) => {
    const bad = (why) => new DeltaError("EINVAL", `op ${i}: ${why}`, i);
    if (!isMap(o)) throw bad("not a map");
    const op = o.op;
    if (typeof op !== "string" || !OPS.has(op)) throw bad(`unknown op ${JSON.stringify(op)}`);
    const field = (name, need) => {
      const x = o[name];
      if (x !== void 0 && typeof x !== "string") throw bad(`${name} is not a str`);
      if (need && !x) throw bad(`op=${op} needs ${name}`);
      return x;
    };
    const t = field("t", op !== "morph" && op !== "scroll") || void 0;
    const k = field("k", KEYED.has(op));
    const v = field("v", false);
    if (op === "reveal" && v !== void 0 && v !== "start" && v !== "end") throw bad(`op=reveal takes start, end or nothing, not ${JSON.stringify(v)}`);
    if (op === "scroll" && (v === void 0 || !SCROLL_ACTIONS.has(v))) throw bad(`op=scroll needs a scroll action, not ${JSON.stringify(v)}`);
    return { op, t, k: KEYED.has(op) ? k : void 0, v: op === "remove" || op === "unattr" ? void 0 : v };
  });
}
var isMap = (x) => typeof x === "object" && x !== null && !Array.isArray(x) && !(x instanceof Uint8Array) && Object.getPrototypeOf(x) === null;
var Deltas = class {
  doc;
  resolver;
  /** Scrolls an element into view: the surface's to do (`reveal`). */
  revealer;
  /** Hears that the delta set a control's value: the surface puts a text
   * field's caret at the end (SPEC §6.2). */
  valued;
  scroller;
  constructor(doc, resolver, revealer, valued = () => {
  }, scroller = () => {
  }) {
    this.doc = doc;
    this.resolver = resolver;
    this.revealer = revealer;
    this.valued = valued;
    this.scroller = scroller;
  }
  /** A changed attribute's property, as `syncProperty`, told to `valued`
   * when it set the value. */
  sync(el, name, value, focused) {
    if (syncProperty(el, name, value, focused)) this.valued(el);
  }
  /** Parses a fragment inert, cleaned and resolved, in the context of
   * the element it will become a child of (SPEC §6.1): inside SVG or
   * MathML, as foreign content, so a `path` added to a `g` is SVG's. */
  parse(html, context = null) {
    const t = this.doc.createElement("template");
    const wrap = context && foreignRoot(context);
    t.innerHTML = wrap ? `<${wrap}>${html}</${wrap}>` : html;
    this.resolver.adopt(t.content);
    const from = wrap ? t.content.firstElementChild : t.content;
    return from ? Array.from(from.childNodes) : [];
  }
  /**
   * Applies the ops in order, as one unit (SPEC §6.1). An op whose target
   * is missing changes nothing and the ops after it still apply; the first
   * op that failed is returned, named by its index.
   */
  apply(ops) {
    let failed = null;
    ops.forEach((o, i) => {
      try {
        this.applyOp(o.op, o.t, o.k, o.v ?? "");
      } catch (e) {
        failed ??= e instanceof DeltaError ? new DeltaError(e.code, e.message, i) : new DeltaError("EINVAL", e instanceof Error ? e.message : String(e), i);
      }
    });
    return failed;
  }
  applyOp(op, target, key, payload) {
    const find2 = () => {
      const el = target ? this.doc.getElementById(target) : null;
      if (!el) throw new DeltaError("ENOTARGET", target ?? "");
      return el;
    };
    switch (op) {
      case "morph": {
        if (target === void 0) {
          const missing = [];
          for (const k of this.parse(payload)) {
            if (k.nodeType !== 1) continue;
            const id = k.getAttribute("id");
            const old = id ? this.doc.getElementById(id) : null;
            if (old) this.morphNode(old, k);
            else missing.push(id ?? "(element without id)");
          }
          if (missing.length) throw new DeltaError("ENOTARGET", missing.join(","));
          return;
        }
        const t = find2();
        const frag = this.parse(payload, t.parentElement);
        const elements = frag.filter((n) => n.nodeType === 1);
        if (elements.length === 1) {
          this.morphNode(t, elements[0]);
        } else {
          t.before(...frag);
          t.remove();
        }
        return;
      }
      case "inner": {
        const t = find2();
        this.morphChildren(t, this.parse(payload, t));
        return;
      }
      case "replace": {
        const t = find2();
        t.before(...this.parse(payload, t.parentElement));
        t.remove();
        return;
      }
      case "append":
      case "prepend": {
        const t = find2();
        const fresh = [];
        for (const k of this.parse(payload, t)) {
          const id = k.nodeType === 1 ? k.getAttribute("id") : null;
          const old = id ? this.doc.getElementById(id) : null;
          if (old && old.parentNode === t) this.morphNode(old, k);
          else fresh.push(k);
        }
        if (op === "append") t.append(...fresh);
        else t.prepend(...fresh);
        return;
      }
      case "before": {
        const t = find2();
        t.before(...this.parse(payload, t.parentElement));
        return;
      }
      case "after": {
        const t = find2();
        t.after(...this.parse(payload, t.parentElement));
        return;
      }
      case "remove":
        find2().remove();
        return;
      case "attr": {
        const t = find2();
        const name = key;
        this.resolver.set(t, name, payload);
        this.sync(t, name, payload, this.doc.activeElement === t);
        return;
      }
      case "unattr": {
        const t = find2();
        const name = key;
        this.resolver.remove(t, name);
        this.sync(t, name, null, this.doc.activeElement === t);
        return;
      }
      case "text": {
        const t = find2();
        if (t.localName === "style") this.resolver.setCss(t, payload);
        else if (t.childNodes.length === 1 && t.firstChild.nodeType === 3) t.firstChild.data = payload;
        else t.textContent = payload;
        return;
      }
      case "var": {
        const t = find2();
        const k = key;
        const name = k.startsWith("--") ? k : `--${k}`;
        t.style?.setProperty(name, payload);
        return;
      }
      case "scroll":
        this.scroller(target ? find2() : this.doc.documentElement, payload);
        return;
      case "reveal": {
        this.revealer(find2(), payload);
        return;
      }
      default:
        throw new DeltaError("EINVAL", `unknown op=${op}`);
    }
  }
  /** Makes `old` (live) look like `neu` (parsed), keeping `old` where possible. Returns the node now in place. */
  morphNode(old, neu) {
    if (old.nodeType === 3 && neu.nodeType === 3) {
      if (old.data !== neu.data) old.data = neu.data;
      return old;
    }
    if (old.nodeType === 8 && neu.nodeType === 8) return old;
    if (old.nodeType === 1 && neu.nodeType === 1) {
      const a = old;
      const b = neu;
      const ia = a.getAttribute("id");
      const ib = b.getAttribute("id");
      if (a.localName === b.localName && a.namespaceURI === b.namespaceURI && (ia === ib || ia === null || ib === null)) {
        this.syncAttributes(a, b);
        if (a.localName === "style") {
          const css = this.resolver.cssOf(b);
          if (this.resolver.cssOf(a) !== css) this.resolver.setCss(a, css);
        } else {
          const kids = a.localName === "template" ? b.content.childNodes : b.childNodes;
          this.morphChildren(a.localName === "template" ? a.content : a, Array.from(kids));
        }
        return a;
      }
    }
    old.replaceWith(neu);
    return neu;
  }
  syncAttributes(old, neu) {
    const oldAttrs = this.resolver.attributes(old);
    const newAttrs = this.resolver.attributes(neu);
    const focused = this.doc.activeElement === old;
    for (const [name, value] of newAttrs) {
      if (focused && name === "value") continue;
      const had = oldAttrs.find(([n]) => n === name);
      if (!had || had[1] !== value) {
        this.resolver.set(old, name, value);
        this.sync(old, name, value, focused);
      }
    }
    for (const [name] of oldAttrs) {
      if (!newAttrs.some(([n]) => n === name)) {
        this.resolver.remove(old, name);
        this.sync(old, name, null, focused);
      }
    }
  }
  /** Morphs the children of `parent` (live) into `kids` (parsed). */
  morphChildren(parent, kids) {
    const oldKids = Array.from(parent.childNodes);
    const idOf = (n) => n.nodeType === 1 ? n.getAttribute("id") : null;
    const newIds = new Set(kids.map(idOf).filter((x) => x !== null));
    const used = /* @__PURE__ */ new Set();
    const plan2 = [];
    let cursor = 0;
    for (const nk of kids) {
      const id = idOf(nk);
      let match = null;
      if (id !== null) {
        match = oldKids.find((ok) => !used.has(ok) && idOf(ok) === id) ?? null;
      } else {
        for (let i = cursor; i < oldKids.length; i++) {
          const ok = oldKids[i];
          if (used.has(ok)) continue;
          const okId = idOf(ok);
          let same2 = false;
          if (okId !== null && newIds.has(okId)) same2 = false;
          else if (ok.nodeType === 1 && nk.nodeType === 1)
            same2 = okId === null && ok.localName === nk.localName && ok.namespaceURI === nk.namespaceURI;
          else same2 = ok.nodeType === nk.nodeType && (ok.nodeType === 3 || ok.nodeType === 8);
          if (same2) {
            match = ok;
            cursor = i + 1;
            break;
          }
        }
      }
      if (match) used.add(match);
      plan2.push([match, nk]);
    }
    for (const ok of oldKids) if (!used.has(ok)) ok.remove();
    plan2.forEach(([keep, nk], i) => {
      const want = keep ? this.morphNode(keep, nk) : nk;
      const current = parent.childNodes[i] ?? null;
      if (current !== want) move(parent, want, current);
    });
  }
};
function move(parent, node, before) {
  const p = parent;
  if (node.parentNode === parent && typeof p.moveBefore === "function") {
    try {
      p.moveBefore(node, before);
      return;
    } catch {
    }
  }
  parent.insertBefore(node, before);
}
function syncProperty(el, name, value, focused) {
  if (focused) return false;
  const n = name.toLowerCase();
  if (n === "value" && "value" in el && (el.localName === "input" || el.localName === "textarea" || el.localName === "select")) {
    el.value = value ?? "";
    return true;
  } else if (n === "checked" && el.localName === "input") {
    el.checked = value !== null;
  } else if (n === "selected" && el.localName === "option") {
    el.selected = value !== null;
  }
  return false;
}
var SVG_NS = "http://www.w3.org/2000/svg";
var MATHML_NS = "http://www.w3.org/1998/Math/MathML";
function foreignRoot(el) {
  if (el.namespaceURI === SVG_NS) return ["foreignObject", "desc", "title"].includes(el.localName) ? null : "svg";
  if (el.namespaceURI === MATHML_NS) return ["mi", "mo", "mn", "ms", "mtext", "annotation-xml"].includes(el.localName) ? null : "math";
  return null;
}

// src/field.ts
var FieldError = class extends Error {
  code;
  constructor(code, detail) {
    super(detail);
    this.code = code;
  }
};
var invalid = (why) => new FieldError("EINVAL", why);
var isMap2 = (x) => typeof x === "object" && x !== null && !Array.isArray(x) && !(x instanceof Uint8Array) && Object.getPrototypeOf(x) === null;
var isInt = (x) => typeof x === "number" && Number.isSafeInteger(x);
function readField(bytes) {
  let body;
  try {
    body = read(bytes);
  } catch (e) {
    throw invalid(`the body does not decode: ${e.message}`);
  }
  if (!isMap2(body)) throw invalid("the body is a map");
  const { rev, value, text, from, to, sel, checked } = body;
  if (rev === void 0) throw invalid("rev is missing");
  if (!isInt(rev)) throw invalid("rev is not an int");
  if (value !== void 0 && typeof value !== "string") throw invalid("value is not a str");
  if (text !== void 0 && typeof text !== "string") throw invalid("text is not a str");
  for (const [name, x] of [["from", from], ["to", to]]) {
    if (x !== void 0 && !isInt(x)) throw invalid(`${name} is not an int`);
  }
  if (sel !== void 0 && !(Array.isArray(sel) && sel.length === 2 && sel.every(isInt))) throw invalid("sel is not two ints");
  if (checked !== void 0 && typeof checked !== "boolean") throw invalid("checked is not a bool");
  if ([value, text, from, to, sel, checked].every((x) => x === void 0)) throw invalid("no field but rev");
  if (value !== void 0 && (text !== void 0 || from !== void 0 || to !== void 0)) throw invalid("value comes with text, from or to");
  if (from === void 0 !== (to === void 0)) throw invalid("from and to come together");
  if (from !== void 0 && text === void 0) throw invalid("from and to come with text");
  if (from !== void 0 && from > to) throw invalid("from is past to");
  const change = { rev };
  if (value !== void 0) change.value = value;
  if (text !== void 0) change.text = text;
  if (from !== void 0) [change.from, change.to] = [from, to];
  if (sel !== void 0) change.sel = [sel[0], sel[1]];
  if (checked !== void 0) change.checked = checked;
  return change;
}
var utf8Length = (c) => c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4;
function unitAt(s, b) {
  if (b < 0) return null;
  let bytes = 0;
  let i = 0;
  while (bytes < b) {
    if (i >= s.length) return null;
    const c = s.codePointAt(i);
    bytes += utf8Length(c);
    i += c > 65535 ? 2 : 1;
  }
  return bytes === b ? i : null;
}
function byteAt(s, u) {
  let bytes = 0;
  for (let i = 0; i < u && i < s.length; ) {
    const c = s.codePointAt(i);
    bytes += utf8Length(c);
    i += c > 65535 ? 2 : 1;
  }
  return bytes;
}
var segmenter2 = new Intl.Segmenter(void 0, { granularity: "grapheme" });
function clusterStart(s, u) {
  const g = u < s.length ? segmenter2.segment(s).containing(u) : void 0;
  return g ? g.index : u;
}
function wireSel(value, s) {
  const [anchor, caret] = s.backward ? [s.end, s.start] : [s.start, s.end];
  return [byteAt(value, anchor), byteAt(value, caret)];
}

// src/network.ts
var DIRECTIVES = ["img-src", "media-src", "font-src", "style-src"];
function source(s) {
  const v = s.trim().toLowerCase();
  if (v === "https:") return v;
  let u;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.pathname !== "/" && u.pathname !== "" || u.search || u.hash || u.username || u.password) return null;
  if (!/^https?:\/\/[^/]+\/?$/.test(v)) return null;
  return u.origin;
}
function clean(p) {
  const out = {};
  for (const d of DIRECTIVES) {
    const srcs = (p?.[d] ?? []).map(source).filter((s) => s !== null);
    if (srcs.length) out[d] = [...new Set(srcs)];
  }
  return out;
}
function parse(content) {
  const p = {};
  for (const part of content.split(";")) {
    const [name, ...srcs] = part.trim().split(/\s+/);
    const d = (name ?? "").toLowerCase();
    if (DIRECTIVES.includes(d)) p[d] = [...p[d] ?? [], ...srcs];
  }
  return clean(p);
}
function matches(src, url) {
  if (src === "https:") return url.protocol === "https:";
  return url.origin === src;
}
function intersect(host, doc) {
  const out = {};
  for (const d of DIRECTIVES) {
    const h = host[d] ?? [];
    const res = /* @__PURE__ */ new Set();
    for (const s of doc[d] ?? []) {
      if (s === "https:") {
        for (const hs of h) if (hs === "https:" || hs.startsWith("https://")) res.add(hs);
      } else if (h.some((hs) => matches(hs, new URL(s)))) {
        res.add(s);
      }
    }
    if (res.size) out[d] = [...res];
  }
  return out;
}
function allows(p, d, url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (p[d] ?? []).some((s) => matches(s, u));
}
function cspSources(p, d) {
  return (p[d] ?? []).join(" ");
}
function directiveFor(tag, attr, rel = "") {
  if (attr === "srcset") return "img-src";
  if (attr === "poster") return "img-src";
  if (attr === "src") {
    if (tag === "img" || tag === "input" || tag === "image") return "img-src";
    if (tag === "video" || tag === "audio" || tag === "source" || tag === "track") return "media-src";
  }
  if ((attr === "href" || attr === "xlink:href") && (tag === "image" || tag === "use" || tag === "feimage")) return "img-src";
  if (attr === "href" && tag === "link" && rel.split(/\s+/).includes("stylesheet")) return "style-src";
  return null;
}

// src/resources.ts
var INVALID = "about:invalid";
var NO_BASE = "https://hotty.invalid/";
function network(value, ctx, d) {
  if (!ctx) return INVALID;
  let abs;
  try {
    abs = new URL(value, ctx.base).href;
  } catch {
    return INVALID;
  }
  return !abs.startsWith(NO_BASE) && allows(ctx.policy, d, abs) ? abs : INVALID;
}
var URL_ATTRS = /* @__PURE__ */ new Set(["src", "href", "poster", "background", "data", "action", "formaction", "xlink:href", "srcset", "cite", "longdesc", "lowsrc", "manifest", "codebase", "usemap", "ping"]);
function isUrlAttr(name) {
  return URL_ATTRS.has(name.toLowerCase());
}
function normalizeUrlForScheme(value) {
  return value.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, "").replace(/[\t\n\r]+/g, "");
}
function isScriptUrl(value) {
  return /^(?:javascript|vbscript):/i.test(normalizeUrlForScheme(value));
}
function isCss(mime) {
  return mime.split(";", 1)[0].trim().toLowerCase() === "text/css";
}
var Store = class {
  entries = /* @__PURE__ */ new Map();
  used = 0;
  quota;
  /** Called with the names whose URL changed, so surfaces can re-resolve. */
  onChange = () => {
  };
  constructor(quota = 64 << 20) {
    this.quota = quota;
  }
  /** End the session: no bytes, URLs or quota usage carry into the next. */
  clear() {
    for (const e of this.entries.values()) if (e.url) URL.revokeObjectURL(e.url);
    this.entries.clear();
    this.used = 0;
  }
  put(name, mime, bytes) {
    const old = this.entries.get(name);
    if (old?.mime === mime && bytes.length === old.bytes.length && bytes.every((byte, i) => byte === old.bytes[i])) return;
    const next = this.used - (old?.bytes.length ?? 0) + bytes.length;
    if (next > this.quota) throw new Error(`resource store over quota (${next} > ${this.quota} bytes)`);
    this.used = next;
    this.entries.set(name, { mime, bytes, url: null, deps: /* @__PURE__ */ new Set() });
    this.changed(name, old);
  }
  remove(name) {
    const old = this.entries.get(name);
    if (!old) return false;
    this.used -= old.bytes.length;
    this.entries.delete(name);
    this.changed(name, old);
    return true;
  }
  /** The `blob:` URL for a resource, or `null` if there is none (yet). */
  url(name, stylesheet = false) {
    const e = this.entries.get(name);
    if (!e || stylesheet && !isCss(e.mime)) return null;
    if (e.url === null) {
      let bytes = e.bytes;
      const cssResource = isCss(e.mime);
      if (cssResource) {
        e.deps.clear();
        const css = new TextDecoder().decode(e.bytes);
        bytes = new TextEncoder().encode(this.rewriteCss(css, e.deps));
      }
      e.url = URL.createObjectURL(new Blob([bytes], { type: cssResource ? "text/css" : e.mime }));
    }
    return e.url;
  }
  /** CSS text with every reference resolved; `names` collects the resources.
   * Without a context (a stylesheet resource, shared by surfaces with
   * different policies) nothing from the network is allowed. */
  rewriteCss(css, names, ctx) {
    const one2 = (raw, d) => {
      const v = normalizeUrlForScheme(raw);
      if (/^cid:/i.test(v)) {
        names.add(v.slice(4));
        return this.url(v.slice(4), d.includes("style-src")) ?? INVALID;
      }
      if (/^data:/i.test(v) || /^blob:/i.test(v) || v.startsWith("#")) return raw;
      for (const dir of d) {
        const r = network(v, ctx, dir);
        if (r !== INVALID) return r;
      }
      return INVALID;
    };
    return css.replace(/@import\s+(?:url\(\s*)?(['"])([^'"]*)\1\s*\)?/gi, (_m, _q, u) => `@import "${one2(u, ["style-src"])}"`).replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (_m, _q, u) => `url("${one2(u, ["img-src", "font-src"])}")`);
  }
  /** Resolves one attribute value; `names` collects the resources it names.
   * `d` is the directive that covers the attribute, if it fetches. */
  resolveUrl(value, names, ctx, d) {
    const v = normalizeUrlForScheme(value);
    if (/^cid:/i.test(v)) {
      const name = v.slice(4);
      names.add(name);
      return this.url(name, d === "style-src") ?? INVALID;
    }
    if (/^data:/i.test(v) || /^blob:/i.test(v) || v === "" || v.startsWith("#")) return value;
    if (d) return network(v, ctx, d);
    return /^[a-z][a-z0-9+.-]*:/i.test(v) ? INVALID : value;
  }
  changed(name, old) {
    const names = /* @__PURE__ */ new Set([name]);
    for (const [other, e] of this.entries) {
      if (e.deps.has(name)) {
        if (e.url) URL.revokeObjectURL(e.url);
        e.url = null;
        names.add(other);
      }
    }
    this.onChange(names);
    if (old?.url) URL.revokeObjectURL(old.url);
  }
};

// src/menu.ts
var MENU_DEPTH = 8;
function readMenu(bytes) {
  const v = read(bytes);
  if (!isMap3(v)) throw new Error("a menu is a map");
  const label = str(v.label, "a menu's label");
  return { label, items: items(v.items, 1) };
}
function items(v, depth) {
  if (v === void 0) return [];
  if (!Array.isArray(v)) throw new Error("items are an array");
  if (depth > MENU_DEPTH && v.length) throw new Error(`a menu nests at most ${MENU_DEPTH} deep`);
  return v.map((i) => {
    if (!isMap3(i)) throw new Error("a menu item is a map");
    if (i.enabled !== void 0 && typeof i.enabled !== "boolean") throw new Error("an item's enabled is a bool");
    return {
      key: str(i.key, "an item's key"),
      label: str(i.label, "an item's label"),
      name: str(i.name, "an item's name"),
      enabled: i.enabled === true,
      items: i.items === void 0 ? void 0 : items(i.items, depth + 1)
    };
  });
}
function readSeq(bytes) {
  if (!bytes.length) return [];
  const v = read(bytes);
  if (!isMap3(v)) throw new Error("a show is a map");
  const seq = v.seq === void 0 ? [] : v.seq;
  if (!Array.isArray(seq) || !seq.every((k) => typeof k === "string")) throw new Error("a show's seq is an array of str");
  return seq;
}
function reach(menu, seq, readKey2) {
  let label = menu.label;
  let level = menu.items;
  for (const typed of seq) {
    const k = readKey2(typed);
    const next = k === null ? void 0 : level.find((i) => isGroup(i) && i.key !== "" && readKey2(i.key) === k);
    if (!next) return null;
    label = next.label;
    level = next.items;
  }
  return { label, items: level };
}
function shownLevel(menu, seq, readKey2) {
  const level = reach(menu, seq, readKey2);
  const keyed = level?.items.filter((i) => i.key !== "");
  return level && keyed.length ? { label: level.label, items: keyed } : null;
}
function hides(items2, typed, readKey2) {
  const ks = [typed].flat().map(readKey2).filter((k) => k !== null);
  return ks.length === 0 || ks.includes("escape") || !items2.some((i) => i.key !== "" && ks.some((k) => k === readKey2(i.key)));
}
var isGroup = (i) => i.items !== void 0 && i.items.length > 0;
function find(menu, name) {
  if (name === "") return null;
  const walk = (level) => {
    for (const i of level) {
      if (i.name === name) return i;
      const inner = i.items && walk(i.items);
      if (inner) return inner;
    }
    return null;
  };
  return walk(menu.items);
}
function entries(menu, shown) {
  const out = [];
  const walk = (level, path, keys) => {
    for (const i of level) {
      const here = [...path, i.label || i.name || i.key];
      const reached = keys && i.key !== "" ? [...keys, shown(i.key)] : null;
      if (i.name !== "") out.push({ name: i.name, label: here.join(" \u203A "), keys: reached ? reached.join(" ") : "", enabled: i.enabled });
      if (i.items) walk(i.items, here, reached);
    }
  };
  walk(menu.items, [], []);
  return out;
}
var Menus = class {
  normal = null;
  alternate = null;
  get(screen) {
    return this[screen];
  }
  set(screen, menu) {
    this[screen] = menu;
  }
  /** The screen changed to `screen`. */
  change(screen) {
    if (screen === "normal") this.alternate = null;
  }
  /** A full reset. */
  clear() {
    this.normal = this.alternate = null;
  }
};
var str = (v, what) => {
  if (v !== void 0 && typeof v !== "string") throw new Error(`${what} is a str`);
  return v ?? "";
};
var isMap3 = (x) => typeof x === "object" && x !== null && !Array.isArray(x) && Object.getPrototypeOf(x) === null;

// src/plan.ts
var ACTIONS2 = ["tap", "left", "right", "up", "down", "reorder", "resize", "tip"];
var PlanError = class extends Error {
};
var ZOOM_MIN = 0.035;
var ZOOM_MAX = 1.5;
var FAR = 1e6;
var MAX_BYTES = 1 << 20;
var MAX_VIEWS = 512;
var MAX_ROUTES = 128;
var MAX_MS = 2e3;
var MAX_REV = Number.MAX_SAFE_INTEGER;
var NAME = /^[A-Za-z0-9._-]{1,64}$/;
function readPlan(bytes, names) {
  if (bytes.length > MAX_BYTES) throw new PlanError("the plan is over 1 MiB");
  let body;
  try {
    body = read(bytes);
  } catch (e) {
    throw new PlanError(e.message);
  }
  const p = fields(body, "the plan");
  const rev = p.rev;
  if (typeof rev !== "number" || rev < 1 || rev > MAX_REV) throw new PlanError("rev is a positive whole number");
  const ms = p.ms ?? 300;
  if (typeof ms !== "number" || ms < 0 || ms > MAX_MS) throw new PlanError(`ms is a whole number from 0 to ${MAX_MS}`);
  const routes = /* @__PURE__ */ new Map();
  const given = Object.entries(p.routes === void 0 ? {} : fields(p.routes, "routes"));
  if (given.length > MAX_ROUTES) throw new PlanError(`more than ${MAX_ROUTES} routes`);
  for (const [name, value] of given) {
    if (!NAME.test(name)) throw new PlanError("a route's name is 1 to 64 of A-Z a-z 0-9 . _ -");
    const r = fields(value, `the route ${name}`);
    routes.set(name, {
      ...pose(r, names, true),
      shift: r.shift === void 0 ? [0, 0] : point(r.shift, "shift"),
      distance: r.distance === void 0 ? 140 : length(r.distance, "distance"),
      threshold: r.threshold === void 0 ? 42 : length(r.threshold, "threshold")
    });
  }
  return {
    ...pose(p, names, false),
    rev,
    ms,
    ack: word(p.ack, "ack"),
    reveal: word(p.reveal, "reveal"),
    shift: p.shift === void 0 ? [0, 0] : point(p.shift, "shift"),
    routes
  };
}
function pose(p, names, route) {
  if (!Array.isArray(p.views) || p.views.length > MAX_VIEWS) throw new PlanError(`views is an array of at most ${MAX_VIEWS}`);
  let camera;
  if (p.camera !== void 0) {
    camera = numbers(p.camera, 3, "camera");
    if (camera[2] < ZOOM_MIN || camera[2] > ZOOM_MAX) throw new PlanError(`a camera's scale is from ${ZOOM_MIN} to ${ZOOM_MAX}`);
  }
  const ids = /* @__PURE__ */ new Set();
  let live = false;
  const views = p.views.map((value) => {
    const v = view(fields(value, "a view"), names);
    if (ids.has(v.id)) throw new PlanError(`the view ${v.id} is given twice`);
    ids.add(v.id);
    if (v.world && !camera) throw new PlanError(`the view ${v.id} is in the world, and there is no camera`);
    if (v.cells !== void 0) {
      if (route) throw new PlanError("a route shows no cells");
      if (live) throw new PlanError("one view at most shows cells");
      live = true;
    }
    return v;
  });
  return { views, camera };
}
function view(v, names) {
  const id = word(v.id, "a view's id");
  if (!id) throw new PlanError("a view has an id");
  const src = word(v.src, "src");
  if (src && !names.source(src)) throw new PlanError(`${src} is no source of the stage`);
  const alpha = v.alpha === void 0 ? 1 : number(v.alpha, "alpha");
  if (alpha < 0 || alpha > 1) throw new PlanError("alpha is from 0 to 1");
  if (v.world !== void 0 && typeof v.world !== "boolean") throw new PlanError("world is a bool");
  const out = {
    id,
    src,
    alpha,
    world: v.world ?? false,
    scroll: word(v.scroll, "scroll"),
    r: [0, 0, 0, 0],
    clip: v.clip === void 0 ? void 0 : rect(v.clip, "clip"),
    hit: v.hit === void 0 ? void 0 : hit(fields(v.hit, "hit"))
  };
  if (v.cells === void 0) {
    out.r = rect(v.r, "r");
    return out;
  }
  out.cells = word(v.cells, "cells");
  const at2 = out.cells ? names.cells(out.cells) : null;
  if (!at2) throw new PlanError("cells names a cells surface placed on the stage");
  if (out.world || out.scroll || out.clip || alpha !== 1) throw new PlanError("a view of cells has no world, scroll, clip or alpha");
  if (v.r !== void 0 && rect(v.r, "r").some((n, i) => Math.abs(n - at2[i]) > 0.5)) throw new PlanError("r is not where the cells are placed");
  out.r = at2;
  return out;
}
function hit(h) {
  const out = {};
  for (const k of ACTIONS2) {
    const action = word(h[k], k);
    if (action) out[k] = action;
  }
  return out;
}
function fields(v, what) {
  if (typeof v !== "object" || v === null || Object.getPrototypeOf(v) !== null) throw new PlanError(`${what} is a map`);
  return v;
}
function word(v, what) {
  if (v === void 0 || v === "") return "";
  if (typeof v !== "string" || !NAME.test(v)) throw new PlanError(`${what} is at most 64 of A-Z a-z 0-9 . _ -`);
  return v;
}
function number(v, what) {
  const n = v instanceof Float ? v.value : v;
  if (typeof n !== "number" || !(Math.abs(n) <= FAR)) throw new PlanError(`${what} is a number within ${FAR} of 0`);
  return n;
}
function numbers(v, n, what) {
  if (!Array.isArray(v) || v.length !== n) throw new PlanError(`${what} is ${n} numbers`);
  return v.map((x) => number(x, what));
}
function point(v, what) {
  return numbers(v, 2, what);
}
function length(v, what) {
  const n = number(v, what);
  if (n < 0) throw new PlanError(`${what} is not negative`);
  return n;
}
function rect(v, what) {
  const r = numbers(v, 4, what);
  if (r[2] <= 0 || r[3] <= 0) throw new PlanError(`${what} has a width and a height`);
  return r;
}
var MAX_PIECES = 1024;
function uncovered(r, covers) {
  let left = [r];
  for (const [a, b, c, d] of covers) {
    if (left.length > MAX_PIECES) return [];
    left = left.flatMap(([x, y, w, h]) => {
      const x0 = Math.max(x, a);
      const y0 = Math.max(y, b);
      const x1 = Math.min(x + w, a + c);
      const y1 = Math.min(y + h, b + d);
      if (x0 >= x1 || y0 >= y1) return [[x, y, w, h]];
      const parts = [
        [x, y, w, y0 - y],
        [x, y1, w, y + h - y1],
        [x, y0, x0 - x, y1 - y0],
        [x1, y0, x + w - x1, y1 - y0]
      ];
      return parts.filter((p) => p[2] > 0 && p[3] > 0);
    });
  }
  return left;
}
function overlap([x, y, w, h], [a, b, c, d]) {
  const x0 = Math.max(x, a);
  const y0 = Math.max(y, b);
  const x1 = Math.min(x + w, a + c);
  const y1 = Math.min(y + h, b + d);
  return x0 < x1 && y0 < y1 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

// src/motion.ts
var VELOCITY_MS = 100;
var Motion = class {
  start;
  samples;
  constructor(x, y, t) {
    this.start = { x, y, t };
    this.samples = [this.start];
  }
  add(x, y, t) {
    const last = this.samples[this.samples.length - 1];
    if (x === last.x && y === last.y) return;
    this.samples.push({ x, y, t: Math.max(t, last.t) });
    while (this.samples.length > 2 && this.samples[1].t <= t - VELOCITY_MS) this.samples.shift();
  }
  /** From where the drag began to the last position. */
  translation() {
    const last = this.samples[this.samples.length - 1];
    return [last.x - this.start.x, last.y - this.start.y];
  }
  /** In pixels per ms at time `now`, from the last sample at or before
   * `now` − VELOCITY_MS, or the first: [0, 0] once held still that long. */
  velocity(now) {
    const last = this.samples[this.samples.length - 1];
    let from = this.samples[0];
    for (const s of this.samples) {
      if (s.t > now - VELOCITY_MS) break;
      from = s;
    }
    const dt = Math.max(now - from.t, 1);
    return [(last.x - from.x) / dt, (last.y - from.y) / dt];
  }
};

// src/stage.ts
var SLOP = 8;
var HOLD_MS = 380;
var REST_MS = 90;
var QUIET_MS = 150;
var CAMERA_MS = 120;
var ROLLBACK_MS = 200;
var COMMIT_MS = 300;
var SWITCH = 0.65;
var COAST_MS = 275;
var COAST_MAX = 2.8;
var COAST_MIN = 0.025;
var clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
var contains = ([x, y, w, h], [u, v]) => u >= x && u < x + w && v >= y && v < y + h;
var mix = (a, b, p) => a.map((n, i) => n + p * (b[i] - n));
var MotionStage = class {
  host;
  root;
  /** What takes the pointer over the cells, where a view above them does. */
  shield;
  sources = /* @__PURE__ */ new Map();
  abort = new AbortController();
  copies = 0;
  placed = null;
  size = [0, 0];
  plan = null;
  /** The confirmed plan, until the flight to it is over. */
  queued = null;
  /** The plan a flight that no gesture began is to. */
  coming = null;
  /** The action the program has yet to answer. */
  pending = "";
  offsets = /* @__PURE__ */ new Map();
  pose = [];
  shown = /* @__PURE__ */ new Set();
  frozen = null;
  tip = "";
  frame = 0;
  coast = 0;
  hold = 0;
  cameraTimer = 0;
  wheelTimer = 0;
  quietUntil = 0;
  burst = null;
  drag = null;
  pointers = /* @__PURE__ */ new Map();
  constructor(host) {
    this.host = host;
    const make = (name) => {
      const el = document.createElement("div");
      el.className = name;
      Object.assign(el.style, { position: "absolute", left: "0", top: "0", overflow: "hidden", touchAction: "none", userSelect: "none", visibility: "hidden" });
      host.layer.append(el);
      return el;
    };
    this.root = make("hotty-motion");
    this.shield = make("hotty-motion-shield");
    this.shield.style.pointerEvents = "none";
    const signal = this.abort.signal;
    for (const el of [this.root, this.shield]) {
      const on = (type, f) => el.addEventListener(type, f, { passive: false, signal });
      on("pointerdown", (e) => this.down(e));
      on("pointermove", (e) => this.move(e));
      on("pointerup", (e) => this.up(e));
      on("pointerleave", () => this.tooltip(""));
      on("pointercancel", (e) => this.lost(e));
      on("lostpointercapture", (e) => this.lost(e));
      on("wheel", (e) => this.wheel(e));
      on("contextmenu", (e) => e.preventDefault());
      for (const type of ["pointerdown", "wheel", "contextmenu", "mousedown", "click", "dblclick", "auxclick", "touchstart", "touchmove", "touchend", "touchcancel"]) {
        on(type, (e) => e.stopPropagation());
      }
      for (const type of ["mousemove", "mouseup"]) {
        on(type, (e) => {
          if (!host.cellsHeld()) e.stopPropagation();
        });
      }
    }
    host.layer.parentElement?.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey && !this.contains(e.target) && (this.plan?.camera || this.plan?.reveal) && contains([0, 0, ...this.size], this.point(e))) this.wheel(e);
      },
      { capture: true, passive: false, signal }
    );
    window.addEventListener("blur", () => {
      if (this.drag) this.rollback();
      this.tooltip("");
    }, { signal });
  }
  dispose() {
    this.end();
    this.abort.abort();
    for (const name of [...this.sources.keys()]) this.forget(name);
    this.root.remove();
    this.shield.remove();
  }
  // --- Sources --------------------------------------------------------------
  /** What a source's surface is made in. */
  get layer() {
    return this.root;
  }
  /** `name` is a source of the document `generation` of `stage`, whose
   * surface `make` gives. */
  bind(name, stage, generation, make) {
    const old = this.sources.get(name);
    this.sources.set(name, { surface: old?.surface ?? null, make, stage, generation, copies: old?.copies ?? [] });
    for (const copy of old?.copies ?? []) this.match(copy, old.surface);
    this.redraw();
  }
  /** The surface of a source was made. */
  made(surface) {
    this.inert(surface);
    const src = this.sources.get(surface.name);
    if (src) src.surface = surface;
  }
  isSource(name) {
    return this.sources.has(name);
  }
  boundTo(name, stage, generation) {
    const s = this.sources.get(name);
    return s !== void 0 && s.stage === stage && s.generation === generation;
  }
  forget(name) {
    for (const copy of this.sources.get(name)?.copies ?? []) this.drop(copy);
    this.sources.delete(name);
  }
  /** The source's document took `ops`. */
  delta(name, ops) {
    for (const copy of this.sources.get(name)?.copies ?? []) copy.delta(ops);
  }
  *allCopies() {
    for (const s of this.sources.values()) yield* s.copies;
  }
  /** A surface that nobody reaches: it is drawn, and no more. */
  inert(s) {
    s.box.inert = true;
    Object.assign(s.box.style, { pointerEvents: "none", transformOrigin: "0 0", visibility: "inherit", display: "none" });
  }
  match(copy, from) {
    copy.copy(from);
    copy.setSize(from.cols, from.rows, from.cellW, from.cellH);
  }
  drop(copy) {
    this.shown.delete(copy.box);
    copy.destroy();
    this.copies--;
  }
  /** The copy number `n` of a source, 0 its own surface; null past what the
   * stage may hold. */
  instance(src, n, used) {
    const surface = src.surface ??= src.make();
    if (n === 0) return surface.box;
    const old = src.copies[n - 1];
    if (old) return old.box;
    if (this.copies >= this.host.copies && !this.evict(used)) return null;
    const copy = this.host.copy(surface, this.root);
    this.inert(copy);
    this.match(copy, surface);
    copy.box.dataset.copy = String(n);
    src.copies.push(copy);
    this.copies++;
    return copy.box;
  }
  /** Lets go of a copy this frame has no use for. */
  evict(used) {
    for (const s of this.sources.values()) {
      const last = s.copies[s.copies.length - 1];
      if (!last || used.has(last.box) || this.shown.has(last.box)) continue;
      s.copies.pop();
      this.drop(last);
      return true;
    }
    return false;
  }
  // --- The placement ----------------------------------------------------------
  /** The surface that is the stage, null while none is. */
  get name() {
    return this.placed;
  }
  /** The plan's revision; 0 before the first. */
  get rev() {
    return (this.queued ?? this.plan)?.rev ?? 0;
  }
  /** The camera where the user has it. */
  get camera() {
    return this.plan?.camera?.slice();
  }
  contains(target) {
    return target instanceof Node && (this.root.contains(target) || this.shield.contains(target));
  }
  /** Whether the stage covers a surface in the same layer at (x, y) of the
   * page. */
  over(box, x, y) {
    if (this.placed === null) return false;
    const r = this.root.getBoundingClientRect();
    if (!contains([r.left, r.top, r.width, r.height], [x, y])) return false;
    const [mine, its] = [Number(this.root.style.zIndex) || 0, Number(box.style.zIndex) || 0];
    return its < mine || its === mine && !(this.root.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  /** Where the stage is: from the screen's origin, `width` by `height`. */
  place(name, width, height, z) {
    this.placed = name;
    this.size = [width, height];
    for (const el of [this.root, this.shield]) {
      Object.assign(el.style, { width: `${width}px`, height: `${height}px`, zIndex: String(z), visibility: "visible" });
    }
    this.root.style.pointerEvents = "auto";
  }
  /** The cell's size or the theme changed: `cells` is where the live ones
   * are now. */
  relayout(width, height, cells) {
    this.size = [width, height];
    for (const el of [this.root, this.shield]) Object.assign(el.style, { width: `${width}px`, height: `${height}px` });
    for (const plan2 of this.plans()) {
      for (const v of plan2.views) {
        const at2 = v.cells === void 0 ? null : cells(v.cells);
        if (at2) v.r = at2;
      }
    }
    this.redraw();
  }
  /** A new plan, read already, whose revision is past the last one's. */
  install(next) {
    const confirmed = this.pending !== "" && next.ack === this.pending;
    if (this.frame && (confirmed || this.queued)) {
      this.queued = next;
      return;
    }
    const from = this.pose;
    if (this.plan && !confirmed && next.ms && !reduced()) {
      this.freeze();
      this.stop();
      this.coming = next;
      this.animate(from, this.project(next), next.shift, 0, 1, next.ms, () => this.settle(next));
      return;
    }
    this.stop();
    this.settle(next);
  }
  /** The cells surface `name` is not on the screen any more. */
  release(name) {
    for (const plan2 of this.plans()) for (const v of plan2.views) if (v.cells === name) v.cells = void 0;
    this.redraw();
  }
  /** The motion is over: the sources stay. */
  end() {
    if (this.placed === null) return;
    this.stop();
    this.thaw();
    this.placed = null;
    this.plan = null;
    this.pose = [];
    this.tip = "";
    this.offsets.clear();
    this.quietUntil = 0;
    for (const el of this.shown) el.style.display = "none";
    this.shown.clear();
    this.guard([]);
    delete this.root.dataset.rev;
    for (const el of [this.root, this.shield]) el.style.visibility = "hidden";
  }
  /** Cuts a gesture or a flight short, back to the plan's own pose. */
  cancel() {
    if (!this.plan) return;
    this.stop();
    this.idle();
  }
  plans() {
    return [this.plan, this.queued, this.coming].filter((p) => p !== null);
  }
  settle(p) {
    this.plan = p;
    this.queued = null;
    this.coming = null;
    this.pending = "";
    this.root.dataset.rev = String(p.rev);
    this.idle();
  }
  /** Where the cells show through, everything else of the stage hides them. */
  ground() {
    const opaque = this.frozen !== null || this.plans().some((p) => p.views.some((v) => v.cells !== void 0));
    this.root.style.background = opaque ? this.host.background() : "transparent";
  }
  // --- Drawing ----------------------------------------------------------------
  route(action) {
    return this.plan?.routes.get(action);
  }
  project(p) {
    const [cx, cy, k] = p.camera ?? [0, 0, 1];
    return p.views.map((v) => {
      const [x, y, w, h] = v.r;
      return { ...v, frozen: false, r: v.world ? [cx + x * k, cy + y * k, w * k, h * k] : [x, y - (this.offsets.get(v.scroll) ?? 0), w, h] };
    });
  }
  /** Copies the cells the plan shows live, as they are painted now. */
  freeze() {
    const live = this.plan?.views.find((v) => v.cells !== void 0);
    if (this.frozen || !live) return;
    const cells = this.host.snapshot();
    if (!cells) return;
    const [x, y, w, h] = live.r;
    const box = document.createElement("div");
    box.className = "hotty-frozen";
    box.inert = true;
    Object.assign(box.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: `${w}px`,
      height: `${h}px`,
      overflow: "hidden",
      pointerEvents: "none",
      transformOrigin: "0 0",
      background: this.host.background()
    });
    Object.assign(cells.style, { position: "absolute", left: `${-x}px`, top: `${-y}px` });
    box.append(cells);
    this.root.append(box);
    this.frozen = box;
  }
  thaw() {
    if (this.frozen) this.shown.delete(this.frozen);
    this.frozen?.remove();
    this.frozen = null;
  }
  /** At rest: the plan's own pose, the cells live. */
  idle() {
    this.thaw();
    this.tip = "";
    if (this.plan) this.draw(this.project(this.plan), true);
  }
  /** Draws again what changed under a stage at rest; a flight's next frame
   * does. */
  redraw() {
    if (this.placed === null || !this.plan || this.frame || this.drag || this.burst || this.pending) return;
    this.idle();
  }
  draw(views, rest2 = false) {
    this.pose = views;
    this.ground();
    const [width, height] = this.size;
    const visible = /* @__PURE__ */ new Set();
    const counts = /* @__PURE__ */ new Map();
    const live = rest2 ? views.findIndex((v) => v.cells !== void 0) : -1;
    for (const [i, v] of views.entries()) {
      if (i === live || v.alpha === 0 || !overlap(v.r, [0, 0, width, height]) || v.clip && !overlap(v.r, v.clip)) continue;
      let box = v.frozen ? this.frozen : null;
      if (!box) {
        const src = this.sources.get(v.src);
        if (!src) continue;
        const n = counts.get(v.src) ?? 0;
        counts.set(v.src, n + 1);
        box = this.instance(src, n, visible);
        if (!box) continue;
      }
      const [x, y, w, h] = v.r;
      const sx = w / parseFloat(box.style.width);
      const sy = h / parseFloat(box.style.height);
      Object.assign(box.style, {
        display: "block",
        transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`,
        opacity: String(v.alpha),
        zIndex: String(i),
        clipPath: v.clip ? clipTo(v.clip, v.r, sx, sy) : ""
      });
      visible.add(box);
    }
    for (const el of this.shown) if (!visible.has(el)) el.style.display = "none";
    this.shown = visible;
    this.open(views, live);
  }
  /** Opens the stage over the live cells, but where a later view covers
   * them, and takes the pointer for the views above them that want it. */
  open(views, live) {
    const at2 = live < 0 ? null : overlap(views[live].r, [0, 0, ...this.size]);
    if (!at2) {
      this.root.style.clipPath = "";
      this.guard([]);
      return;
    }
    const covers = [];
    const takes = [];
    for (const v of views.slice(live + 1)) {
      const r = v.alpha > 0 ? overlap(at2, v.clip ? overlap(v.r, v.clip) ?? [0, 0, 0, 0] : v.r) : null;
      if (r && v.src) covers.push(r);
      if (r && v.hit) takes.push(r);
    }
    const box = ([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}Z`;
    this.root.style.clipPath = `path(evenodd, "${[[0, 0, ...this.size], ...uncovered(at2, covers)].map(box).join("")}")`;
    this.guard(takes);
  }
  /** The same boxes stay the same elements: one made anew under the pointer
   * would be a leave and an enter. */
  guard(takes) {
    const key = JSON.stringify(takes);
    if (this.shield.dataset.at === key) return;
    this.shield.dataset.at = key;
    this.shield.replaceChildren(...takes.map(([x, y, w, h]) => {
      const el = document.createElement("div");
      Object.assign(el.style, { position: "absolute", pointerEvents: "auto", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      return el;
    }));
  }
  /** The views a part `p` of the way from one pose to another. One that is
   * in both goes from its box to the other; the rest slide in and out by
   * `shift`, or fade without one. */
  between(from, to, [dx, dy], p) {
    const slide = (v, d, fade) => {
      const by = ([x, y, w, h]) => [x + dx * d, y + dy * d, w, h];
      return { ...v, r: by(v.r), clip: v.clip && by(v.clip), alpha: v.alpha * (dx || dy ? 1 : fade) };
    };
    const start = (v) => ({ ...v, frozen: v.frozen || v.cells !== void 0 && this.frozen !== null, cells: void 0 });
    const left = new Map(from.map((v) => [v.id, start(v)]));
    const coming = to.map((v) => {
      const old = left.get(v.id);
      left.delete(v.id);
      if (!old) return slide({ ...v, cells: void 0 }, p - 1, p);
      const keep = p < SWITCH || !v.src;
      return {
        ...v,
        cells: void 0,
        src: keep ? old.src : v.src,
        frozen: keep && old.frozen,
        r: mix(old.r, v.r, p),
        clip: old.clip || v.clip ? mix(old.clip ?? old.r, v.clip ?? v.r, p) : void 0,
        alpha: old.alpha + (v.alpha - old.alpha) * p
      };
    });
    return [...Array.from(left.values(), (v) => slide(v, p, 1 - p)), ...coming];
  }
  /** A gesture holds the stage a part `p` of the way to `to`. */
  scrub(to, p) {
    if (!this.plan || reduced()) return;
    this.freeze();
    this.draw(this.between(this.project(this.plan), this.project(to), to.shift, p));
  }
  animate(from, to, shift, a, b, ms, done2) {
    const start = performance.now();
    const duration = reduced() ? 0 : ms * Math.abs(b - a);
    const tick = (now) => {
      const t = duration ? clamp((now - start) / duration) : 1;
      this.draw(this.between(from, to, shift, b + (a - b) * (1 - t) ** 3));
      this.frame = t < 1 ? requestAnimationFrame(tick) : 0;
      if (t >= 1) done2();
    };
    tick(start);
  }
  // --- Gestures ---------------------------------------------------------------
  /** A gesture may begin. */
  ready() {
    return this.plan !== null && this.placed !== null && !this.frame && !this.pending;
  }
  clearGesture() {
    clearTimeout(this.hold);
    clearTimeout(this.wheelTimer);
    this.burst = null;
    this.drag = null;
    const pointers = [...this.pointers.keys()];
    this.pointers.clear();
    for (const id of pointers) if (this.root.hasPointerCapture(id)) this.root.releasePointerCapture(id);
  }
  stop() {
    this.clearGesture();
    this.stopCoast();
    this.stopCamera();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pending = "";
    this.queued = null;
    this.coming = null;
  }
  /** Back along `action`'s route, with nothing told. */
  back(action, progress) {
    const to = action ? this.route(action) : void 0;
    this.clearGesture();
    if (!to || !this.plan || progress === 0) return this.idle();
    this.freeze();
    this.animate(this.project(this.plan), this.project(to), to.shift, progress, 0, ROLLBACK_MS, () => this.idle());
  }
  rollback() {
    this.back(this.drag?.action, this.drag?.progress ?? 0);
  }
  activate(action, travel = [0, 0], progress = 0, drop = "") {
    const from = this.plan;
    this.stopCoast();
    this.stopCamera();
    this.clearGesture();
    this.tooltip("");
    const to = this.route(action);
    if (to) {
      this.freeze();
      this.animate(this.project(from), this.project(to), to.shift, progress, 1, from.ms || COMMIT_MS, () => {
        if (this.queued) this.settle(this.queued);
      });
    }
    this.pending = action;
    this.host.emit("motion", action, { rev: from.rev, travel: travel.map(float), drop, camera: (from.camera ?? [0, 0, 1]).map(float) });
  }
  /** Lays the route `action` over the stage, while the pointer is on what
   * names it. */
  tooltip(action) {
    if (this.tip === action || !this.ready() || this.drag || this.burst) return;
    this.tip = action;
    const over = action ? this.route(action) : void 0;
    if (over) this.draw([...this.project(this.plan), ...this.project(over).map((v) => ({ ...v, hit: void 0 }))], true);
    else this.idle();
  }
  pick(at2) {
    return this.plan ? this.project(this.plan).findLast((v) => v.hit && v.alpha > 0 && contains(v.r, at2) && (!v.clip || contains(v.clip, at2))) : void 0;
  }
  look(to) {
    const p = this.plan;
    p.camera = [clamp(to[0], -FAR, FAR), clamp(to[1], -FAR, FAR), to[2]];
    this.draw(this.project(p), true);
    this.cameraTimer ||= window.setTimeout(() => {
      this.cameraTimer = 0;
      this.host.emit("camera", "", { rev: p.rev, camera: p.camera.map(float) });
    }, CAMERA_MS);
  }
  stopCamera() {
    clearTimeout(this.cameraTimer);
    this.cameraTimer = 0;
  }
  stopCoast() {
    cancelAnimationFrame(this.coast);
    this.coast = 0;
  }
  glide(velocity) {
    if (reduced()) return;
    let [vx, vy] = velocity.map((n) => clamp(n, -COAST_MAX, COAST_MAX));
    let last = performance.now();
    const tick = (now) => {
      const [x, y, k] = this.plan.camera;
      const decay = Math.exp(-Math.max(0, now - last) / COAST_MS);
      last = now;
      this.look([x + vx * COAST_MS * (1 - decay), y + vy * COAST_MS * (1 - decay), k]);
      vx *= decay;
      vy *= decay;
      this.coast = Math.hypot(vx, vy) > COAST_MIN ? requestAnimationFrame(tick) : 0;
    };
    if (Math.hypot(vx, vy) > COAST_MIN) this.coast = requestAnimationFrame(tick);
  }
  /** What was at `from` under the camera `c` is at `at`, `ratio` times as
   * large. All the way in on a view of the world, that view is tapped. */
  zoom([x, y, s], from, at2, ratio) {
    const k = clamp(s * ratio, ZOOM_MIN, ZOOM_MAX);
    this.look([at2[0] + (x - from[0]) * k / s, at2[1] + (y - from[1]) * k / s, k]);
    if (k < ZOOM_MAX || ratio <= 1) return;
    const v = this.pick(at2);
    if (v?.world && v.hit?.tap) this.activate(v.hit.tap);
  }
  /** Scrolls the views of the group `name`, each within its clip. */
  scroll(name, offset) {
    let max = 0;
    for (const { scroll, r, clip } of this.plan.views) if (scroll === name && clip) max = Math.max(max, r[1] + r[3] - clip[1] - clip[3]);
    this.offsets.set(name, clamp(offset, 0, max));
    this.idle();
  }
  point(e) {
    const r = this.root.getBoundingClientRect();
    return [(e.clientX - r.left) * this.size[0] / (r.width || 1), (e.clientY - r.top) * this.size[1] / (r.height || 1)];
  }
  fingers() {
    const [[x, y], [a, b]] = [...this.pointers.values()];
    return [[(x + a) / 2, (y + b) / 2], Math.max(1, Math.hypot(x - a, y - b))];
  }
  down(e) {
    e.preventDefault();
    this.host.pressed();
    if (!this.ready() || this.pointers.size >= 2 || e.button !== 0 && !(e.button === 1 && this.plan.camera)) return;
    if (this.burst) this.back(this.burst.action, 0);
    this.tooltip("");
    const caught = this.coast !== 0;
    this.stopCoast();
    const at2 = this.point(e);
    const view2 = this.pick(at2);
    this.root.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, at2);
    const d = this.drag = {
      view: view2,
      origin: at2,
      samples: new Motion(at2[0], at2[1], e.timeStamp),
      button: e.button,
      sort: false,
      resizes: false,
      moved: caught,
      camera: this.plan.camera,
      offset: this.offsets.get(view2?.scroll ?? "") ?? 0,
      distance: 0,
      progress: 0
    };
    clearTimeout(this.hold);
    if (this.pointers.size === 2) {
      this.idle();
      [d.origin, d.pinch] = this.fingers();
      d.moved = true;
    } else if (view2?.hit?.reorder && !d.camera) {
      this.hold = window.setTimeout(() => {
        d.sort = true;
        this.lift(d, 0, 0);
      }, HOLD_MS);
    }
  }
  /** Draws the view under the pointer as carried by it. */
  lift(d, x, y) {
    const base = this.project(this.plan);
    const v = base.find((b) => b.id === d.view.id);
    if (!v) return;
    this.draw([...base, { ...v, hit: void 0, cells: void 0, clip: void 0, r: [v.r[0] + x, v.r[1] + y, v.r[2], v.r[3]], alpha: 0.86 }], true);
  }
  move(e) {
    const at2 = this.point(e);
    const d = this.drag;
    if (!d) {
      if (!e.buttons && e.pointerType !== "touch") this.tooltip(this.pick(at2)?.hit?.tip ?? "");
      return;
    }
    if (!this.ready() || !this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, at2);
    if (d.pinch !== void 0) return this.pinched(d, d.pinch);
    const [dx, dy] = [at2[0] - d.origin[0], at2[1] - d.origin[1]];
    d.samples.add(at2[0], at2[1], e.timeStamp);
    if (!d.moved && !d.sort && Math.hypot(dx, dy) < SLOP) return;
    clearTimeout(this.hold);
    d.moved = true;
    if (d.camera) return this.look([d.camera[0] + dx, d.camera[1] + dy, this.plan.camera[2]]);
    const hit2 = d.view?.hit;
    if (!hit2) return;
    if (!d.dir && hit2.reorder && e.pointerType === "mouse" && Math.abs(dy) > Math.abs(dx)) d.sort = true;
    if (d.sort) return this.lift(d, dx, dy);
    d.dir ??= Math.abs(dx) > Math.abs(dy) ? dx < 0 ? "left" : "right" : dy < 0 ? "up" : "down";
    const vertical = d.dir === "up" || d.dir === "down";
    const by = vertical ? dy : dx;
    d.resizes = hit2.resize !== void 0 && vertical === d.view.r[2] > d.view.r[3];
    d.action = d.resizes ? hit2.resize + (by < 0 ? "L" : "R") : hit2[d.dir];
    const to = d.action ? this.route(d.action) : void 0;
    if (to) {
      d.distance = Math.max(0, d.resizes ? Math.abs(by) : d.dir === "up" || d.dir === "left" ? -by : by);
      d.progress = clamp(d.distance / Math.max(1, to.distance));
      this.scrub(to, d.progress);
    } else if (vertical && d.view?.scroll) this.scroll(d.view.scroll, d.offset - dy);
  }
  pinched(d, span0) {
    const [middle, span] = this.fingers();
    if (d.camera) return this.zoom(d.camera, d.origin, middle, span / span0);
    const to = this.route(this.plan.reveal);
    if (!to) return;
    d.action = this.plan.reveal;
    d.resizes = false;
    d.progress = clamp((1 - span / span0) * 2);
    this.scrub(to, d.progress);
  }
  up(e) {
    const d = this.drag;
    if (!d || !this.pointers.has(e.pointerId)) return;
    const at2 = this.point(e);
    const hit2 = d.view?.hit;
    const travel = [at2[0] - d.origin[0], at2[1] - d.origin[1]];
    if (!this.ready()) return this.clearGesture();
    if (d.sort && hit2?.reorder) {
      const drop = this.pick(at2)?.hit?.reorder;
      if (drop && drop !== hit2.reorder) return this.activate(hit2.reorder, travel, 0, drop);
    } else if (!d.moved && d.button === 0 && hit2?.tap) {
      return this.activate(hit2.tap);
    } else if (d.action) {
      const to = this.route(d.action);
      if (to && (d.pinch !== void 0 ? d.progress > 0.25 : d.distance >= (d.resizes ? 1 : to.threshold) && d.distance > 0)) {
        return this.activate(d.resizes ? hit2.resize : d.action, travel, d.progress);
      }
    }
    const coasts = d.camera && d.moved && d.pinch === void 0;
    const velocity = d.samples.velocity(e.timeStamp);
    if (!coasts) return this.rollback();
    this.clearGesture();
    this.glide(velocity);
  }
  lost(e) {
    if (this.pointers.has(e.pointerId)) this.rollback();
  }
  wheel(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!this.ready() || this.drag) return;
    const p = this.plan;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? this.size[1] : 1;
    const across = e.shiftKey && !e.deltaX;
    const dx = (across ? e.deltaY : e.deltaX) * unit;
    const dy = across ? 0 : e.deltaY * unit;
    const precise2 = unit === 1 && (dx !== 0 || Math.abs(dy) < 50 || !Number.isInteger(dy));
    const now = performance.now();
    if (now < this.quietUntil) {
      if (precise2) this.quietUntil = now + QUIET_MS;
      return;
    }
    this.stopCoast();
    this.tooltip("");
    const at2 = this.point(e);
    if (p.camera) {
      if (e.ctrlKey || !precise2 && !dx) this.zoom(p.camera, at2, at2, Math.exp(-dy * 9e-3));
      else this.look([p.camera[0] - dx, p.camera[1] - dy, p.camera[2]]);
      return;
    }
    const b = this.burst ??= this.begin(e, at2, dx, dy, precise2);
    if (!b) return;
    b.travel = [b.travel[0] - dx, b.travel[1] - dy];
    const to = this.route(b.action);
    b.distance = Math.max(0, b.sign * b.travel[b.axis]);
    b.progress = clamp(b.distance / Math.max(1, to.distance));
    this.scrub(to, b.progress);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      if (b.distance < b.threshold || b.distance === 0) return this.back(b.action, b.progress);
      this.quietUntil = performance.now() + QUIET_MS;
      this.activate(b.action, b.travel, b.progress);
    }, REST_MS);
  }
  /** The gesture a wheel begins, or null where it does all it does now. */
  begin(e, at2, dx, dy, precise2) {
    const axis = Math.abs(dx) > Math.abs(dy) ? 0 : 1;
    const view2 = this.pick(at2);
    const action = e.ctrlKey ? dy > 0 ? this.plan.reveal : "" : view2?.hit?.[axis ? dy > 0 ? "up" : "down" : dx > 0 ? "left" : "right"];
    if (!action) {
      if (view2?.scroll && !e.ctrlKey) this.scroll(view2.scroll, (this.offsets.get(view2.scroll) ?? 0) + dy);
      return null;
    }
    const to = this.route(action);
    if (!precise2 || !to) {
      this.quietUntil = performance.now() + QUIET_MS;
      this.activate(action, [-dx, -dy]);
      return null;
    }
    return { action, axis, sign: -Math.sign(axis ? dy : dx), travel: [0, 0], threshold: e.ctrlKey ? 15 : to.threshold, distance: 0, progress: 0 };
  }
};
function reduced() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function clipTo([l, t, w, h], [x, y, c, d], sx, sy) {
  return `inset(${(t - y) / sy}px ${(x + c - l - w) / sx}px ${(y + d - t - h) / sy}px ${(l - x) / sx}px)`;
}

// src/touch.ts
var DRAG_SLOP = 8;
var LONG_PRESS_MS = 500;
var FLING_DECAY = 0.996;
var REST_MS2 = 80;
function reducedMotion(win) {
  return !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
function touchPans(value) {
  const v = value.trim();
  if (!v || v === "auto" || v === "manipulation") return [true, true];
  const words = v.split(/\s+/);
  return [words.some((w) => /^pan-(x|left|right)$/.test(w)), words.some((w) => /^pan-(y|up|down)$/.test(w))];
}
function panBlocked(pans, dx, dy) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  return ax > ay ? !pans.x : ay > ax ? !pans.y : false;
}
var MAX_TOUCH_AREAS = 256;
function readTouchAreas(bytes) {
  if (!bytes.length) return [];
  const v = read(bytes);
  if (!isMap4(v)) throw new Error("a=touch's body is a map");
  const areas = v.areas;
  if (!Array.isArray(areas)) throw new Error("areas are an array");
  if (areas.length > MAX_TOUCH_AREAS) throw new Error(`at most ${MAX_TOUCH_AREAS} areas`);
  return areas.map((a) => {
    if (!isMap4(a)) throw new Error("an area is a map");
    const int = (k, least) => {
      const n = a[k];
      if (typeof n !== "number" || !Number.isInteger(n)) throw new Error(`an area's ${k} is an int`);
      if (n < least) throw new Error(`an area's ${k} is at least ${least}`);
      return n;
    };
    const drag = a.drag;
    if (drag !== "x" && drag !== "y" && drag !== "xy") throw new Error("an area's drag is x, y or xy");
    return { c: int("c", 0), r: int("r", 0), w: int("w", 1), h: int("h", 1), x: drag !== "y", y: drag !== "x" };
  });
}
function areaAt(areas, col, row) {
  for (let i = areas.length - 1; i >= 0; i--) {
    const a = areas[i];
    if (col >= a.c && col - a.c < a.w && row >= a.r && row - a.r < a.h) return a;
  }
  return null;
}
function areaDrags(area, dx, dy) {
  return panBlocked({ x: !area.x, y: !area.y }, dx, dy);
}
var isMap4 = (x) => typeof x === "object" && x !== null && !Array.isArray(x) && Object.getPrototypeOf(x) === null;
var Touch = class {
  touch = null;
  fling = 0;
  off = [];
  win;
  host;
  exclusive;
  engage;
  /**
   * `exclusive`: every touch here is this Touch's (the cells: xterm.js's own
   * touch handling, which listens on the document, never sees it). Otherwise
   * (a surface) a touch is left alone until it moves. `engage`, if given,
   * says on a touch's start whether it is this Touch's at all: one it
   * declines is the browser's, from start to end.
   */
  constructor(target, win, host, exclusive = false, engage) {
    this.win = win;
    this.host = host;
    this.exclusive = exclusive;
    this.engage = engage;
    const on = (type, f, passive) => {
      const l = (e) => f(e);
      target.addEventListener(type, l, { capture: true, passive });
      this.off.push(() => target.removeEventListener(type, l, { capture: true }));
    };
    on("touchstart", (e) => this.start(e), true);
    on("touchmove", (e) => this.move(e), false);
    on("touchend", (e) => this.end(e), false);
    on("touchcancel", (e) => {
      this.keep(e);
      this.drop();
    }, true);
  }
  dispose() {
    this.stopFling();
    for (const f of this.off) f();
  }
  /** The touch under way is the host's from now to its lift (a long press
   * it took, SPEC §9.1): it scrolls nothing, and its lift is cancelled, so
   * the browser makes no click of it. */
  take() {
    if (this.touch) this.touch.held = true;
  }
  keep(e) {
    if (this.exclusive) e.stopPropagation();
  }
  /** The touch under way ends without its lift: a drag the host holds
   * hears it. */
  drop() {
    const s = this.touch;
    this.touch = null;
    if (s?.held) this.host.dragCancel?.();
  }
  start(e) {
    this.keep(e);
    this.stopFling();
    const t = e.touches.length === 1 ? e.touches[0] : void 0;
    if (!t || this.engage && !this.engage(e)) {
      this.drop();
      return;
    }
    const [x, y] = this.host.toPage(t.clientX, t.clientY);
    const begin = {
      target: e.target,
      x: t.clientX,
      y: t.clientY,
      time: e.timeStamp,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey
    };
    this.touch = { id: t.identifier, x0: x, y0: y, x, y, t: e.timeStamp, t0: e.timeStamp, vx: 0, vy: 0, dragging: false, held: false, begin };
  }
  move(e) {
    this.keep(e);
    const s = this.touch;
    if (!s) return;
    if (e.touches.length !== 1) {
      this.drop();
      return;
    }
    const t = [...e.changedTouches].find((c) => c.identifier === s.id);
    if (!t) return;
    if (s.held) {
      e.preventDefault();
      this.host.dragMove?.(t.clientX, t.clientY, e);
      return;
    }
    const [x, y] = this.host.toPage(t.clientX, t.clientY);
    if (!s.dragging && Math.hypot(x - s.x0, y - s.y0) < DRAG_SLOP) return;
    if (!s.dragging && this.host.claim) {
      const claimed = this.host.claim(s.x0 - x, s.y0 - y, e, s.begin);
      if (!claimed) {
        this.touch = null;
        return;
      }
      if (claimed === "drag") {
        s.held = true;
        e.preventDefault();
        return;
      }
    }
    s.dragging = true;
    e.preventDefault();
    const dx = x - s.x;
    const dy = y - s.y;
    const dt = Math.max(1, e.timeStamp - s.t);
    s.vx = 0.7 * (dx / dt) + 0.3 * s.vx;
    s.vy = 0.7 * (dy / dt) + 0.3 * s.vy;
    s.x = x;
    s.y = y;
    s.t = e.timeStamp;
    this.host.scroll(-dx, -dy, x, y);
  }
  end(e) {
    this.keep(e);
    const s = this.touch;
    const t = s && [...e.changedTouches].find((c) => c.identifier === s.id);
    if (!s || !t) return;
    this.touch = null;
    if (s.held) {
      e.preventDefault();
      this.host.dragEnd?.(t.clientX, t.clientY, e);
      return;
    }
    if (s.dragging) {
      if (e.timeStamp - s.t < REST_MS2 && !reducedMotion(this.win)) this.startFling(-s.vx, -s.vy, s.x, s.y);
      return;
    }
    if (this.host.tap && e.timeStamp - s.t0 < LONG_PRESS_MS) {
      e.preventDefault();
      this.host.tap(s.x, s.y);
    }
  }
  startFling(vx, vy, x, y) {
    let last = this.win.performance.now();
    const step2 = (now) => {
      const dt = now - last;
      last = now;
      const decay = Math.pow(FLING_DECAY, dt);
      vx *= decay;
      vy *= decay;
      if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) {
        this.fling = 0;
        return;
      }
      this.host.scroll(vx * dt, vy * dt, x, y);
      this.fling = this.win.requestAnimationFrame(step2);
    };
    this.fling = this.win.requestAnimationFrame(step2);
  }
  /** A key or a program's scroll op takes over from this momentum. */
  stopFling() {
    if (this.fling) this.win.cancelAnimationFrame(this.fling);
    this.fling = 0;
  }
};

// src/fingers.ts
var FLING_DECAY2 = 0.996;
var REST_MS3 = 80;
var Fingers = class {
  fingers = /* @__PURE__ */ new Map();
  gesture = null;
  /** The host's (or the browser's) until every finger lifts. */
  over = false;
  /** A gesture ended with fingers left: they, and any that touch, do
   * nothing until every finger lifts. */
  spent = false;
  fling = 0;
  off = [];
  /** The nodes touches began on, listened to for once they are taken out of
   * the document. */
  touched = /* @__PURE__ */ new WeakSet();
  relay = () => {
  };
  win;
  host;
  engage;
  constructor(target, win, host, engage) {
    this.win = win;
    this.host = host;
    this.engage = engage;
    const on = (type, f, passive) => {
      const l = (e) => f(e);
      target.addEventListener(type, l, { capture: true, passive });
      this.off.push(() => target.removeEventListener(type, l, { capture: true }));
    };
    on("touchstart", (e) => this.start(e), true);
    on("touchmove", (e) => this.move(e), false);
    on("touchend", (e) => this.end(e), false);
    on("touchcancel", () => this.cancel(), true);
    if (typeof win.TouchEvent === "undefined") this.fromPointers(target, on);
    this.relay = (node) => {
      if (this.touched.has(node)) return;
      this.touched.add(node);
      const gone = (type, f) => {
        const l = (e) => {
          if (!node.isConnected) f(e);
        };
        node.addEventListener(type, l, { passive: false });
        this.off.push(() => node.removeEventListener(type, l));
      };
      gone("touchmove", (e) => this.move(e));
      gone("touchend", (e) => this.end(e));
      gone("touchcancel", () => this.cancel());
    };
  }
  /** Touch pointers, taken as the touch events they stand for. The root
   * captures each, so one whose node goes is still heard. */
  fromPointers(target, on) {
    const down = /* @__PURE__ */ new Map();
    const as = (e) => {
      const path = down.get(e.pointerId);
      const touch = { identifier: e.pointerId, clientX: e.clientX, clientY: e.clientY, target: path[0] };
      const lifted = e.type === "pointerup" || e.type === "pointercancel";
      return {
        type: e.type.replace("pointer", "touch").replace("down", "start").replace("up", "end"),
        changedTouches: [touch],
        touches: { length: down.size - (lifted ? 1 : 0) },
        composedPath: () => path,
        timeStamp: e.timeStamp,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        cancelable: e.cancelable,
        preventDefault: () => e.preventDefault()
      };
    };
    const pointer = (type, f) => on(type, (event) => {
      const e = event;
      if (e.pointerType !== "touch") return;
      if (type === "pointerdown") {
        down.set(e.pointerId, e.composedPath());
        try {
          target.documentElement.setPointerCapture(e.pointerId);
        } catch {
        }
      }
      if (!down.has(e.pointerId)) return;
      f(as(e));
      if (type === "pointerup" || type === "pointercancel") down.delete(e.pointerId);
    }, false);
    pointer("pointerdown", (e) => this.start(e));
    pointer("pointermove", (e) => this.move(e));
    pointer("pointerup", (e) => this.end(e));
    pointer("pointercancel", () => this.cancel());
  }
  dispose() {
    this.stopFling();
    for (const f of this.off) f();
  }
  /** The touch under way is the host's to its lift (a long press it took):
   * it scrolls nothing, and its lift is cancelled. */
  take() {
    for (const f of this.fingers.values()) if (f.mode === "wait") f.mode = "taken";
  }
  /** Finger `id`, alone and still undecided, is held as a long press that
   * drags (SPEC §9.1): `start` begins its drag, and says whether it did.
   * It is a drag to its lift then. */
  hold(id, start) {
    const f = this.fingers.get(id);
    if (!f || f.mode !== "wait" || this.gesture || this.over || !start(f.slot, f.begin, f.at)) return false;
    f.mode = "drag";
    return true;
  }
  slot() {
    const used = new Set([...this.fingers.values()].map((f) => f.slot));
    let n = 0;
    while (used.has(n)) n++;
    return n;
  }
  start(e) {
    this.stopFling();
    if (this.over) return;
    if (!this.fingers.size && this.engage && !this.engage(e)) {
      this.over = true;
      return;
    }
    for (const t of Array.from(e.changedTouches)) {
      if (this.fingers.has(t.identifier)) continue;
      this.relay(t.target);
      const [x, y] = this.host.toPage(t.clientX, t.clientY);
      const at2 = { x: t.clientX, y: t.clientY };
      const begin = {
        target: t.target,
        x: t.clientX,
        y: t.clientY,
        time: e.timeStamp,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey
      };
      const others = [...this.fingers.values()];
      const f = { id: t.identifier, slot: this.slot(), alone: !others.length, mode: "wait", begin, x0: x, y0: y, x, y, at: at2, g0: at2, t: e.timeStamp, t0: e.timeStamp, vx: 0, vy: 0 };
      this.fingers.set(f.id, f);
      if (this.spent) {
        f.mode = "idle";
        continue;
      }
      if (f.alone) continue;
      const g = this.gesture;
      if (g && !g.pending) {
        f.mode = "idle";
        if (t.target instanceof Node && g.el.contains(t.target)) {
          g.ids.push(f.id);
          this.host.gestureMove(this.points(), e);
        }
        continue;
      }
      const first = others[0];
      const el = !g && others.length === 1 && first.mode !== "taken" ? this.host.gestureFor(first.begin, begin) : null;
      if (el) {
        first.g0 = first.at;
        this.gesture = { el, ids: [first.id, f.id], pending: true };
        continue;
      }
      if (others.some((o) => o.mode === "pan" || o.mode === "taken")) {
        this.host.dragCancel();
        this.fingers.clear();
        this.gesture = null;
        this.over = true;
        return;
      }
    }
  }
  points() {
    return (this.gesture?.ids ?? []).map((id) => this.fingers.get(id).at);
  }
  move(e) {
    if (this.over) return;
    let moved = false;
    for (const t of Array.from(e.changedTouches)) {
      const f = this.fingers.get(t.identifier);
      if (!f) continue;
      f.at = { x: t.clientX, y: t.clientY };
      const g = this.gesture;
      if (g?.ids.includes(f.id)) {
        if (e.cancelable) e.preventDefault();
        if (!g.pending) {
          moved = true;
          continue;
        }
        if (Math.hypot(f.at.x - f.g0.x, f.at.y - f.g0.y) >= DRAG_SLOP) {
          for (const id of g.ids) {
            const o = this.fingers.get(id);
            if (o.mode === "drag") this.host.dragCancel(o.slot, true);
            o.mode = "idle";
          }
          g.pending = false;
          this.host.gestureStart(g.el, g.ids.map((id) => this.fingers.get(id).g0), e);
          moved = true;
        } else if (f.mode === "drag") this.host.dragMove(f.slot, f.at, e);
        else if (f.mode === "pan") this.pan(f, t, e);
        continue;
      }
      switch (f.mode) {
        case "drag":
          if (e.cancelable) e.preventDefault();
          this.host.dragMove(f.slot, f.at, e);
          break;
        case "idle":
        case "taken":
          if (e.cancelable) e.preventDefault();
          break;
        case "pan":
          this.pan(f, t, e);
          break;
        case "wait": {
          const [x, y] = this.host.toPage(t.clientX, t.clientY);
          if (Math.hypot(x - f.x0, y - f.y0) < DRAG_SLOP) break;
          if (f.alone && ![...this.fingers.values()].some((o) => o.mode === "drag")) {
            const claimed = this.host.claim(f.x0 - x, f.y0 - y, e, f.begin, f.slot, f.at);
            if (claimed === "drag") {
              f.mode = "drag";
              if (e.cancelable) e.preventDefault();
              break;
            }
            if (!claimed || this.fingers.size > 1) {
              if (this.fingers.size > 1 && e.cancelable) e.preventDefault();
              this.fingers.clear();
              this.over = true;
              return;
            }
            f.mode = "pan";
            this.pan(f, t, e);
            break;
          }
          if (e.cancelable) e.preventDefault();
          f.mode = this.host.claimDrag(f.x0 - x, f.y0 - y, e, f.begin, f.slot, f.at) ? "drag" : "idle";
          break;
        }
      }
    }
    if (moved) this.host.gestureMove(this.points(), e);
  }
  pan(f, t, e) {
    if (e.cancelable) e.preventDefault();
    const [x, y] = this.host.toPage(t.clientX, t.clientY);
    const dx = x - f.x;
    const dy = y - f.y;
    const dt = Math.max(1, e.timeStamp - f.t);
    f.vx = 0.7 * (dx / dt) + 0.3 * f.vx;
    f.vy = 0.7 * (dy / dt) + 0.3 * f.vy;
    f.x = x;
    f.y = y;
    f.t = e.timeStamp;
    this.host.scroll(-dx, -dy, x, y);
  }
  end(e) {
    if (this.over) {
      if (!e.touches.length) this.over = false;
      return;
    }
    for (const t of Array.from(e.changedTouches)) {
      const f = this.fingers.get(t.identifier);
      if (!f) continue;
      this.fingers.delete(f.id);
      f.at = { x: t.clientX, y: t.clientY };
      const g = this.gesture;
      if (g?.ids.includes(f.id)) {
        if (e.cancelable) e.preventDefault();
        if (g.pending) this.gesture = null;
        else {
          g.ids = g.ids.filter((id) => id !== f.id);
          if (g.ids.length < 2) {
            this.gesture = null;
            this.host.gestureEnd();
            this.spent = true;
          } else this.host.gestureMove(this.points(), e);
          continue;
        }
      }
      switch (f.mode) {
        case "drag":
          if (e.cancelable) e.preventDefault();
          this.host.dragEnd(f.slot, f.at, e);
          break;
        case "pan":
          if (e.timeStamp - f.t < REST_MS3 && !reducedMotion(this.win)) this.startFling(-f.vx, -f.vy, f.x, f.y);
          break;
        case "wait":
          if (!f.alone || this.fingers.size) {
            if (e.cancelable) e.preventDefault();
            this.host.tap(f.slot, f.at, e, f.begin);
          }
          break;
        case "idle":
        case "taken":
          if (e.cancelable) e.preventDefault();
          break;
      }
    }
    if (!this.fingers.size) this.spent = false;
  }
  cancel() {
    if (this.gesture && !this.gesture.pending) this.host.gestureEnd();
    this.gesture = null;
    if ([...this.fingers.values()].some((f) => f.mode === "drag")) this.host.dragCancel();
    this.fingers.clear();
    this.over = false;
    this.spent = false;
  }
  startFling(vx, vy, x, y) {
    let last = this.win.performance.now();
    const step2 = (now) => {
      const dt = now - last;
      last = now;
      const decay = Math.pow(FLING_DECAY2, dt);
      vx *= decay;
      vy *= decay;
      if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) {
        this.fling = 0;
        return;
      }
      this.host.scroll(vx * dt, vy * dt, x, y);
      this.fling = this.win.requestAnimationFrame(step2);
    };
    this.fling = this.win.requestAnimationFrame(step2);
  }
  /** A key or a program's scroll op takes over from this momentum. */
  stopFling() {
    if (this.fling) this.win.cancelAnimationFrame(this.fling);
    this.fling = 0;
  }
};
function transform(points) {
  const n = points.length || 1;
  const cx = points.reduce((s, p) => s + p.x, 0) / n;
  const cy = points.reduce((s, p) => s + p.y, 0) / n;
  const [a, b] = points;
  if (!a || !b) return { cx, cy, spread: 0, angle: 0 };
  return { cx, cy, spread: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
}
function turn(from, to) {
  let d = (to - from) % 360;
  if (d <= -180) d += 360;
  if (d > 180) d -= 360;
  return d;
}

// src/steps.ts
function parseSteps(value) {
  if (value === null) return null;
  const words = value.trim().split(/\s+/);
  if (words.length > 2 || !words.every((w) => /^[0-9]+$/.test(w))) return null;
  const [x, y = 0] = words.map(Number);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x === 0 && y === 0) return null;
  return [x, y];
}
function stepAt(offset, size, count) {
  if (!(size > 0)) return 0;
  const at2 = Math.min(Math.max(offset / size, 0), 1) * count;
  return Math.min(Math.floor(at2 + 0.5), count);
}

// src/view.ts
var style = (el) => el.ownerDocument.defaultView.getComputedStyle(el);
function slack(edge, cell, dpr) {
  return 0.5 / dpr + Math.abs(edge / cell) / 60;
}
function containsPositioned(s, pos) {
  if (pos === "absolute" && s.position !== "static") return true;
  const v = (p) => s.getPropertyValue(p);
  return v("transform") !== "none" || v("perspective") !== "none" || v("filter") !== "none" || /\b(layout|paint|strict|content)\b/.test(v("contain")) || /\b(transform|perspective|filter)\b/.test(v("will-change")) || /\b(size|inline-size)\b/.test(v("container-type"));
}
function holders(el) {
  const doc = el.ownerDocument;
  const root = doc.documentElement;
  const rs = style(root);
  const fromBody = rs.overflowX === "visible" && rs.overflowY === "visible";
  const boxes = [];
  let pos = style(el).position;
  for (let a = el.parentElement; a && a !== root; a = a.parentElement) {
    const s = style(a);
    if (s.display === "contents") continue;
    if ((pos === "absolute" || pos === "fixed") && !containsPositioned(s, pos)) continue;
    pos = s.position;
    if (a === doc.body && fromBody) continue;
    boxes.push(a);
  }
  return { boxes, viewport: pos !== "fixed" };
}
function clips(s, axis) {
  if (s.display === "inline") return false;
  return (axis === "x" ? s.overflowX : s.overflowY) !== "visible" || /\b(paint|strict|content)\b/.test(s.getPropertyValue("contain"));
}
function port(el) {
  const root = el.ownerDocument.documentElement;
  if (el === root) return { left: 0, top: 0, right: root.clientWidth, bottom: root.clientHeight };
  const r = el.getBoundingClientRect();
  const left = r.left + el.clientLeft;
  const top = r.top + el.clientTop;
  return { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight };
}
function scrolls(box, axis, axes) {
  if (!(axes & (axis === "y" ? 1 : 2))) return false;
  const doc = box.ownerDocument;
  const prop = axis === "y" ? "overflowY" : "overflowX";
  if (box !== doc.documentElement) return /auto|scroll/.test(style(box)[prop]);
  const rs = style(box);
  const fromBody = rs.overflowX === "visible" && rs.overflowY === "visible";
  return !/hidden|clip/.test((fromBody ? style(doc.body) : rs)[prop]);
}
function range(box, axis) {
  const span = Math.max(0, axis === "y" ? box.scrollHeight - box.clientHeight : box.scrollWidth - box.clientWidth);
  return axis === "x" && style(box).direction === "rtl" ? [-span, 0] : [0, span];
}
function nearest(e0, e1, p0, p1, tol) {
  const before = e0 < p0 - tol;
  const after = e1 > p1 + tol;
  if (before === after) return 0;
  const fits = e1 - e0 <= p1 - p0;
  return before === fits ? e0 - p0 : e1 - p1;
}
function reveal(el, where, axes, tol) {
  const doc = el.ownerDocument;
  const { boxes, viewport } = holders(el);
  if (viewport) boxes.push(doc.documentElement);
  const b = el.getBoundingClientRect();
  let dx = 0;
  let dy = 0;
  for (const box of boxes) {
    const along2 = ["y", "x"].filter((axis) => scrolls(box, axis, axes));
    if (!along2.length) continue;
    const p = port(box);
    const to = { left: box.scrollLeft, top: box.scrollTop };
    let moves = false;
    for (const axis of along2) {
      const [e0, e1, p0, p1] = axis === "y" ? [b.top - dy, b.bottom - dy, p.top, p.bottom] : [b.left - dx, b.right - dx, p.left, p.right];
      const by = axis === "y" && where === "start" ? e0 - p0 : axis === "y" && where === "end" ? e1 - p1 : nearest(e0, e1, p0, p1, tol);
      if (Math.abs(by) <= tol) continue;
      const [min, max] = range(box, axis);
      const at2 = axis === "y" ? box.scrollTop : box.scrollLeft;
      const next = Math.min(max, Math.max(min, at2 + by));
      if (next === at2) continue;
      if (axis === "y") [to.top, dy] = [next, dy + next - at2];
      else [to.left, dx] = [next, dx + next - at2];
      moves = true;
    }
    if (moves) box.scrollTo({ left: to.left, top: to.top, behavior: "auto" });
  }
}
function rendered(el) {
  const check = el.checkVisibility;
  if (check) return check.call(el, { visibilityProperty: true, checkVisibilityCSS: true });
  return el.getClientRects().length > 0 && style(el).visibility === "visible";
}
function parseMargin(text) {
  const parts = text?.trim().split(/\s+/) ?? [];
  if (!parts.length || parts.length > 4) return null;
  const sides = parts.map((p) => {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|%)?$/.exec(p);
    return m && (m[2] || Number(m[1]) === 0) ? { n: Number(m[1]), percent: m[2] === "%" } : null;
  });
  if (!sides.every((s) => s !== null)) return null;
  const [t, r = t, b = t, l = r] = sides;
  return [t, r, b, l];
}
function shows(el, shown, tol, margin = null) {
  const boxes = holders(el).boxes;
  const root = margin && boxes.find((box) => clips(style(box), "x") || clips(style(box), "y"));
  let clip = { ...shown };
  if (margin) {
    const of = root ? port(root) : shown;
    const [w, h] = [of.right - of.left, of.bottom - of.top];
    const [t, r, b2, l] = margin.map((s, i) => s.percent ? s.n / 100 * (i % 2 ? w : h) : s.n);
    clip = { left: of.left - l, top: of.top - t, right: of.right + r, bottom: of.bottom + b2 };
  }
  for (const box of margin ? [] : boxes) {
    const s = style(box);
    const [x, y] = [clips(s, "x"), clips(s, "y")];
    if (!x && !y) continue;
    const p = port(box);
    if (x) [clip.left, clip.right] = [Math.max(clip.left, p.left), Math.min(clip.right, p.right)];
    if (y) [clip.top, clip.bottom] = [Math.max(clip.top, p.top), Math.min(clip.bottom, p.bottom)];
  }
  const b = el.getBoundingClientRect();
  const along2 = (axis, e0, e1, c0, c1) => {
    const t = Math.max(tol(e0, axis), tol(e1, axis));
    if (e1 - e0 > 2 * t) return Math.min(e1, c1) - Math.max(e0, c0) > t;
    const m = (e0 + e1) / 2;
    return m >= c0 - t && m < c1 - t;
  };
  return along2("x", b.left, b.right, clip.left, clip.right) && along2("y", b.top, b.bottom, clip.top, clip.bottom);
}
function atEnd(doc, axes) {
  const root = doc.documentElement;
  if (!scrolls(root, "y", axes)) return true;
  return root.scrollTop >= root.scrollHeight - root.clientHeight - 1;
}

// src/resolver.ts
var XLINK_NS = "http://www.w3.org/1999/xlink";
var HTML_NS = "http://www.w3.org/1999/xhtml";
var DROP = /* @__PURE__ */ new Set(["script", "iframe", "frame", "frameset", "object", "embed", "applet", "base", "meta", "portal", "fencedframe"]);
var DROP_ATTRS = /* @__PURE__ */ new Set(["srcdoc", "autofocus", "http-equiv", "ping", "nonce", "integrity"]);
var Resolver = class {
  /** The program's value of each attribute the resolver rewrote. */
  orig = /* @__PURE__ */ new WeakMap();
  /** The program's text of each `<style>` whose CSS names a resource. */
  css = /* @__PURE__ */ new WeakMap();
  /** Elements that name resources, and which. */
  refs = /* @__PURE__ */ new Map();
  /** Attributes the host set and the program did not write (a detached
   * surface's `disabled`, SPEC §5.5): live, never reported. */
  own = /* @__PURE__ */ new WeakMap();
  store;
  /** The document's base URL and effective network policy (set per a=doc). */
  ctx;
  constructor(store) {
    this.store = store;
  }
  /** Cleans and resolves an inert subtree, in place. */
  adopt(root) {
    const walk = (node) => {
      if (node.nodeType === 1) {
        const el = node;
        if (!this.allowed(el)) {
          el.remove();
          return;
        }
        this.cleanAttributes(el);
        if (el.localName === "style") this.setCss(el, el.textContent ?? "");
      }
      for (const child of Array.from(node.childNodes)) walk(child);
      if (node.nodeType === 1 && node.localName === "template") {
        walk(node.content);
      }
    };
    walk(root);
  }
  allowed(el) {
    const name = el.localName;
    if (DROP.has(name)) return false;
    if (name === "link") {
      const rel = (el.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
      return rel.includes("stylesheet");
    }
    return true;
  }
  cleanAttributes(el) {
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on") || DROP_ATTRS.has(n)) {
        el.removeAttributeNode(a);
      } else if (isUrlAttr(n) || n === "style") {
        this.set(el, a.name, a.value);
      }
    }
  }
  /** An attribute as the program wrote it. */
  get(el, name) {
    if (this.own.get(el)?.has(name)) return null;
    return this.orig.get(el)?.get(name) ?? el.getAttribute(name);
  }
  /** Every attribute as the program wrote it, in order. */
  attributes(el) {
    const o = this.orig.get(el);
    const own = this.own.get(el);
    const out = [];
    for (const a of Array.from(el.attributes)) if (!own?.has(a.name)) out.push([a.name, o?.get(a.name) ?? a.value]);
    return out;
  }
  /** Sets an attribute of the host's own, which the program does not see. */
  setOwn(el, name, value) {
    el.setAttribute(name, value);
    let own = this.own.get(el);
    if (!own) this.own.set(el, own = /* @__PURE__ */ new Set());
    own.add(name);
  }
  /** Gives an attribute the program wrote a live value of the host's,
   * while the program's stays the one reported, until `unmask`. */
  mask(el, name, live) {
    const value = this.get(el, name);
    if (value === null) return;
    let o = this.orig.get(el);
    if (!o) this.orig.set(el, o = /* @__PURE__ */ new Map());
    o.set(name, value);
    el.setAttribute(name, live);
  }
  /** The program's value again, after `mask`. */
  unmask(el, name) {
    const o = this.orig.get(el);
    const value = o?.get(name);
    if (value === void 0) return;
    o.delete(name);
    el.setAttribute(name, value);
  }
  /** Removes an attribute, if it is the host's own. */
  removeOwn(el, name) {
    if (!this.own.get(el)?.delete(name)) return;
    el.removeAttribute(name);
  }
  /** Sets an attribute to the program's value, resolving URLs and CSS. */
  set(el, name, value) {
    const n = name.toLowerCase();
    if (n.startsWith("on") || DROP_ATTRS.has(n)) return;
    const names = /* @__PURE__ */ new Set();
    let live = value;
    if (n === "style") live = this.store.rewriteCss(value, names, this.ctx);
    else if (isUrlAttr(n)) {
      const d = directiveFor(el.localName, n, el.getAttribute("rel") ?? "");
      live = n === "srcset" ? this.srcset(value, names) : this.store.resolveUrl(value, names, this.ctx, d);
    }
    if ((el.localName === "a" || el.localName === "area") && n === "href") live = isScriptUrl(value) ? INVALID : value;
    try {
      if (n === "xlink:href" && el.namespaceURI !== HTML_NS) el.setAttributeNS(XLINK_NS, name, live);
      else el.setAttribute(name, live);
    } catch {
      return;
    }
    this.own.get(el)?.delete(n);
    this.remember(el, name, value, live, names);
  }
  remove(el, name) {
    const n = name.toLowerCase();
    if (n === "xlink:href" && el.namespaceURI !== HTML_NS) el.removeAttributeNS(XLINK_NS, "href");
    el.removeAttribute(name);
    this.orig.get(el)?.delete(name);
    this.own.get(el)?.delete(n);
  }
  /** A `<style>`'s CSS as the program wrote it. */
  cssOf(el) {
    return this.css.get(el) ?? el.textContent ?? "";
  }
  setCss(el, text) {
    const names = /* @__PURE__ */ new Set();
    const live = this.store.rewriteCss(text, names, this.ctx);
    if (el.textContent !== live) el.textContent = live;
    if (live !== text) this.css.set(el, text);
    else this.css.delete(el);
    if (names.size > 0) this.track(el, names);
  }
  /** Gives `copy`, a deep copy of `node`, the program's own attributes and
   * CSS, without the host's. */
  unresolve(node, copy) {
    if (node.nodeType === 1) {
      const [el, to] = [node, copy];
      for (const name of this.own.get(el) ?? []) to.removeAttribute(name);
      for (const [name, value] of this.orig.get(el) ?? []) {
        const a = to.getAttributeNode(name);
        if (a) a.value = value;
      }
      const css = this.css.get(el);
      if (css !== void 0) to.textContent = css;
      if (el.localName === "template") this.unresolve(el.content, to.content);
    }
    for (let a = node.firstChild, b = copy.firstChild; a && b; a = a.nextSibling, b = b.nextSibling) this.unresolve(a, b);
  }
  /** Re-resolves everything that names one of `names` (a resource changed);
   * whether anything did. */
  refresh(names, loading) {
    let any = false;
    for (const [el, uses] of Array.from(this.refs)) {
      if (!el.isConnected) {
        this.refs.delete(el);
        continue;
      }
      if (![...uses].some((u) => names.has(u))) continue;
      any = true;
      this.refs.delete(el);
      const o = this.orig.get(el);
      if (o) for (const [attr, value] of Array.from(o)) {
        const before = el.getAttribute(attr);
        this.set(el, attr, value);
        const after = el.getAttribute(attr);
        if (el.localName === "link" && attr === "href" && after?.startsWith("blob:") && after !== before) loading(el, after);
      }
      const css = this.css.get(el);
      if (css !== void 0) this.setCss(el, css);
    }
    return any;
  }
  srcset(value, names) {
    return value.split(",").map((part) => {
      const [url, ...rest2] = part.trim().split(/\s+/);
      return [this.store.resolveUrl(url ?? "", names, this.ctx, "img-src"), ...rest2].join(" ");
    }).join(", ");
  }
  remember(el, name, value, live, names) {
    let o = this.orig.get(el);
    if (value !== live) {
      if (!o) this.orig.set(el, o = /* @__PURE__ */ new Map());
      o.set(name, value);
    } else {
      o?.delete(name);
    }
    if (names.size > 0) this.track(el, names);
  }
  track(el, names) {
    const uses = this.refs.get(el) ?? /* @__PURE__ */ new Set();
    for (const n of names) uses.add(n);
    this.refs.set(el, uses);
  }
};

// src/coast.ts
var RATE = 0.998;
var FAST_RATE = 0.99;
var LEFT_PX = 0.5;
function coastFor(fast, from, velocity, t0) {
  const coast = { from, velocity, rate: fast ? FAST_RATE : RATE, t0 };
  return done(coast, t0) ? null : coast;
}
function rest({ from, velocity, rate }) {
  const k = -Math.log(rate);
  return [from[0] + velocity[0] / k, from[1] + velocity[1] / k];
}
function done({ velocity, rate, t0 }, t) {
  const scale = rate ** Math.max(t - t0, 0) / -Math.log(rate);
  return velocity.every((v) => Math.abs(v * scale) < LEFT_PX);
}
function at(coast, t) {
  if (done(coast, t)) return rest(coast);
  const { from, velocity, rate, t0 } = coast;
  const travelled = (1 - rate ** Math.max(t - t0, 0)) / -Math.log(rate);
  return [from[0] + velocity[0] * travelled, from[1] + velocity[1] * travelled];
}

// src/release.ts
var AIM = "aim";
var PROJECT_MS = 150;
var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
function number2(s) {
  const t = s.trim();
  return NUMBER.test(t) ? Number(t) : null;
}
function parseZoom(text) {
  if (text === null) return null;
  let snaps = [];
  const rest2 = text.replace(/(?<![^\s,])snap\s*\(([^()]*)\)/, (_, list) => {
    snaps = notchList(list)?.filter((v) => v.n > 0) ?? [];
    return " ";
  });
  const [prop, ...words] = rest2.split(/[\s,]+/).filter(Boolean);
  if (!prop?.startsWith("--")) return null;
  const zoom = { prop, min: 0, max: Infinity, bounce: false, snaps };
  for (const word2 of words) {
    if (word2 === "bounce") {
      zoom.bounce = true;
      continue;
    }
    const m = /^(minimum|maximum)-scale=(.+)$/.exec(word2);
    const n = Number(m?.[2]);
    if (!m || !(n > 0)) return null;
    if (m[1] === "minimum") zoom.min = n;
    else zoom.max = n;
  }
  return zoom.max >= zoom.min ? zoom : null;
}
function parseWheel(text) {
  const words = (text ?? "").split(/\s+/).filter(Boolean);
  if (words[0] !== "move" || words.length > 2) return null;
  if (words.length === 1) return "move";
  return words[1] === "hold" ? "hold" : null;
}
function panGain(text) {
  const t = text?.trim() ?? "";
  const n = /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : 1;
  return n >= 0.1 && n <= 10 ? n : 1;
}
var POLICY = /[a-z]+(?:\s*\([^()]*\))?/g;
function policies(text) {
  return (text ?? "").replace(POLICY, "").trim() ? [] : text?.match(POLICY) ?? [];
}
function parseRelease(text) {
  for (const one2 of policies(text)) {
    const release = parseOne(one2);
    if (release) return release;
  }
  return null;
}
function notchList(text) {
  const values = text.split(",").map((v) => {
    const n = number2(v);
    return n === null ? null : { n, text: v.trim() };
  });
  return values.every((v) => v !== null) ? values : null;
}
function settleZoom(zoom, value, scale) {
  const p = number2(value) || 1;
  const at2 = Math.log(p * scale);
  let best = zoom.snaps[0];
  for (const v of zoom.snaps) if (Math.abs(Math.log(v.n) - at2) < Math.abs(Math.log(best.n) - at2)) best = v;
  return { scale: best.n / p, to: best.text };
}
function parseOne(text) {
  const m = /^\s*([a-z]+)\s*(?:\(([^()]*)\))?\s*$/.exec(text ?? "");
  if (!m) return null;
  const [, name, args] = m;
  if (name === "coast") return args === void 0 || args.trim() === "fast" ? { kind: "coast", fast: args !== void 0 } : null;
  if (args === void 0) return name === "stay" || name === "return" ? { kind: name } : null;
  switch (name) {
    case "grid": {
      const n = number2(args);
      return n !== null && n > 0 ? { kind: "grid", n } : null;
    }
    case "dismiss": {
      const [axis, d, more] = args.trim().split(/\s+/);
      const percent = d?.endsWith("%") ?? false;
      const n = d === void 0 ? null : number2(percent ? d.slice(0, -1) : d);
      return (axis === "x" || axis === "y") && n !== null && n >= 0 && more === void 0 ? { kind: "dismiss", axis, d: { n, percent } } : null;
    }
    case "snap": {
      const head = /^\s*([xy])\s+(--[^\s:,]+)\s*:(.*)$/.exec(args);
      if (!head) return null;
      const values = notchList(head[3]);
      return values ? { kind: "snap", axis: head[1], prop: head[2], values } : null;
    }
    default:
      return null;
  }
}
var px = (l, along2) => l.percent ? l.n / 100 * along2 : l.n;
function rootScale(el) {
  const root = el.ownerDocument.documentElement;
  const view2 = el.ownerDocument.defaultView;
  if (el === root || !view2) return [1, 1];
  const { transform: transform2, scale } = view2.getComputedStyle(root);
  const [sx = 1, sy = sx] = !scale || scale === "none" ? [] : scale.split(" ").map(Number);
  const m = new DOMMatrixReadOnly(transform2 === "none" ? "" : transform2);
  return [Math.hypot(sx * m.a, sy * m.b) || 1, Math.hypot(sx * m.c, sy * m.d) || 1];
}
function onGrid(n, step2) {
  return Math.round(n / step2) * step2 + 0;
}
function settle(r, translation, velocity, g) {
  const [tx, ty] = translation;
  switch (r.kind) {
    case "stay":
    case "coast":
      return { translate: [tx, ty] };
    case "return":
      return { translate: [0, 0] };
    case "grid":
      return { translate: [onGrid(tx, r.n * g.root[0]), onGrid(ty, r.n * g.root[1])] };
    case "dismiss": {
      const i = r.axis === "x" ? 0 : 1;
      const travel = translation[i] + velocity[i] * PROJECT_MS;
      const side = r.axis === "x" ? g.box.width : g.box.height;
      if (Math.abs(travel) <= px(r.d, side)) return { translate: [0, 0], to: "back" };
      const { box, surface } = g;
      if (r.axis === "x") {
        return travel > 0 ? { translate: [surface.width - box.left, 0], to: "right" } : { translate: [-(box.left + box.width), 0], to: "left" };
      }
      return travel > 0 ? { translate: [0, surface.height - box.top], to: "down" } : { translate: [0, -(box.top + box.height)], to: "up" };
    }
    case "snap": {
      const i = r.axis === "x" ? 0 : 1;
      const at2 = (number2(g.value) ?? 0) + translation[i] + velocity[i] * PROJECT_MS;
      let best = r.values[0];
      for (const v of r.values) if (Math.abs(v.n - at2) < Math.abs(best.n - at2)) best = v;
      const translate = [tx, ty];
      translate[i] = 0;
      return { translate, prop: [r.prop, best.text], to: best.text };
    }
  }
}

// src/hold.ts
var Hold = class {
  framed = false;
  bouncing = /* @__PURE__ */ new Map();
  wheeling = null;
  parts = [];
  live;
  changed;
  clock;
  /** `changed` is called when what the host shows has changed. */
  constructor(live, changed, clock) {
    this.live = live;
    this.changed = changed;
    this.clock = clock;
  }
  /** After a change of the document: what held an element that went goes on
   * with the one of its id. */
  rebind(doc) {
    for (const part of this.parts) {
      if (part.el.isConnected) continue;
      const el = doc.getElementById(part.el.getAttribute("id") ?? "");
      if (!el) continue;
      part.el = el;
      part.ink?.moveTo(el);
      this.show(el);
    }
  }
  /** A drag, a gesture, a coast or a wheel is under way. */
  moving() {
    return this.wheeling !== null || this.parts.some((p) => pointed(p));
  }
  /** A part goes on top of what the element shows, or under `before`. */
  start(el, kind, grid = 0, ink = null, before = null) {
    const part = {
      el,
      translate: [0, 0],
      transform: kind === "gesture" ? { scale: 1, rotate: 0 } : null,
      origin: null,
      about: null,
      past: null,
      over: false,
      grid,
      prop: null,
      released: false,
      end: null,
      ink,
      coast: null,
      wheel: kind === "wheel",
      rounds: []
    };
    const i = before ? this.parts.indexOf(before) : -1;
    if (i < 0) this.parts.push(part);
    else this.parts.splice(i, 0, part);
    return part;
  }
  move(part, x, y) {
    part.translate = [x, y];
    this.show(part.el);
  }
  transform(part, scale, rotate, x, y) {
    const bounds = zoomBounds(part.el);
    const others = this.others(part);
    const hard = this.bounded(part, scale);
    part.past = bounds?.bounce && hard !== scale ? scale : null;
    part.transform = { scale: part.past === null ? hard : resist(others * scale, bounds) / others, rotate };
    part.translate = [x, y];
    this.show(part.el);
  }
  /** The wheel scrolled `part`'s element by (dx, dy): it moves as content
   * does. */
  scrolled(part, dx, dy) {
    part.translate = [part.translate[0] - dx, part.translate[1] - dy];
    this.wheeled(part);
  }
  /** Ctrl and the wheel scaled it by `k` about `q`; a `precise` one, a
   * touchpad's, may go past a bound with `bounce`, shown beneath `under`. */
  zoomed(part, k, q, precise2, under = null) {
    const bounds = zoomBounds(part.el);
    if (precise2 && bounds?.bounce) this.overshoot(part.el, k, q, bounds, under);
    const scale = part.transform?.scale ?? 1;
    k = this.bounded(part, scale * k) / scale;
    const o = part.origin ?? [0, 0];
    const to = [0, 1].map((i) => q[i] + k * (o[i] + part.translate[i] - scale * o[i] - q[i]));
    part.transform = { scale: scale * k, rotate: 0 };
    part.origin = q;
    part.translate = [to[0] + scale * k * q[0] - q[0], to[1] + scale * k * q[1] - q[1]];
    this.wheeled(part);
  }
  overshoot(el, k, q, bounds, under) {
    let b = this.bouncing.get(el);
    if (!b) {
      b = { raw: compose(this.parts.filter((p) => p.el === el)).scale, part: this.startOver(el, under) };
      this.bouncing.set(el, b);
    }
    b.raw *= k;
    const hard = Math.min(Math.max(b.raw, bounds.min), bounds.max);
    b.part.about = q;
    b.part.transform = { scale: resist(b.raw, bounds) / hard, rotate: 0 };
  }
  startOver(el, under = null) {
    const part = this.start(el, "wheel", 0, null, under);
    part.over = true;
    return part;
  }
  /** The product of the scales of the element's other parts, overshoots
   * aside. */
  others(part) {
    return this.parts.reduce((n, p) => p !== part && !p.over && p.el === part.el ? n * (p.transform?.scale ?? 1) : n, 1);
  }
  /** Eases an overshoot away, about its centre, and drops it. */
  easeBack(part) {
    const from = part.transform.scale;
    const start = this.clock.now();
    const step2 = () => {
      if (!this.parts.includes(part)) return;
      const t = Math.min((this.clock.now() - start) / BOUNCE_MS, 1);
      part.transform = { scale: from ** (1 - t) ** 3, rotate: 0 };
      this.show(part.el);
      if (t < 1) this.clock.frame(step2);
      else this.drop(part);
    };
    this.clock.frame(step2);
  }
  /** `scale`, `part`'s own, as far as its element's `data-zoom` lets the
   * whole go: the program's property times the scale the host shows stays
   * within it. */
  bounded(part, scale) {
    const bounds = zoomBounds(part.el);
    if (!bounds) return scale;
    const others = this.others(part);
    return Math.min(Math.max(others * scale, bounds.min), bounds.max) / others;
  }
  wheeled(part) {
    if (this.wheeling) clearTimeout(this.wheeling);
    this.wheeling = setTimeout(() => {
      this.wheeling = null;
      this.changed();
    }, WHEEL_REST_MS);
    this.show(part.el);
  }
  /** Where a gesture's end settles the scale of `el`, about where its
   * fingers' centre ended, so what is under them stays. `notch` takes the
   * whole scale of the fingers, within the bounds, to what it writes. A
   * pinch past a bound with `bounce` eases back from where it showed.
   * Both go beneath `under`. Null without a notch. */
  zoom(el, notch, pointer, under = null) {
    const bounce = this.bouncing.get(el);
    this.bouncing.delete(el);
    const on = this.parts.filter((p) => p.el === el && !p.over);
    const past = on.filter((p) => p.past !== null);
    const over = bounce !== void 0 && (bounce.part.transform?.scale ?? 1) !== 1;
    if (bounce && !over) this.drop(bounce.part);
    if (!notch && !past.length && !over) return null;
    const bounds = zoomBounds(el);
    let fingers = bounce?.raw ?? on.reduce((n, p) => n * (p.past ?? p.transform?.scale ?? 1), 1);
    if (bounds) fingers = Math.min(Math.max(fingers, bounds.min), bounds.max);
    const last = on.findLast((p) => p.origin);
    const [ox, oy] = last?.origin ?? [0, 0];
    const [tx, ty] = last && !last.wheel ? last.translate : [0, 0];
    const about = pointer ?? [ox + tx, oy + ty];
    const shown = compose(on).scale * (bounce?.part.transform?.scale ?? 1);
    if (over) this.drop(bounce.part);
    for (const p of past) {
      p.transform = { ...p.transform, scale: this.bounded(p, p.past) };
      p.past = null;
    }
    let settled = null;
    if (notch) {
      const { scale } = compose(on);
      settled = this.start(el, "gesture", 0, null, under);
      settled.about = about;
      settled.transform = { scale: this.bounded(settled, notch(fingers) / scale), rotate: 0 };
    }
    if (past.length || over) {
      const over2 = this.startOver(el, under);
      over2.about = about;
      over2.released = true;
      over2.transform = { scale: shown / compose(this.parts.filter((p) => p.el === el && !p.over)).scale, rotate: 0 };
      this.easeBack(over2);
    }
    this.show(el);
    return settled;
  }
  /** The wheel over `el` rested: what it shows waits for the answers. */
  rested(el) {
    for (const part of this.parts) if (part.el === el && part.wheel) part.released = true;
    this.show(el);
  }
  /** What an event of `part` made now tells the pacer to call with its
   * count, when it goes. */
  mark(part) {
    const points = part.ink?.length ?? 0;
    return (count) => part.rounds.push({ count, points });
  }
  /** As `mark`, for the event that ends `part`. */
  markEnd(part) {
    return (count) => part.end = count;
  }
  /** `part` was let go, and stays until answered. A `settled` release
   * moves it there at once; with `coast`, it carries on as that has it. */
  release(part, settled, coast = null) {
    if (!this.parts.includes(part)) return;
    part.released = true;
    if (coast) part.coast = { ...coast, based: false, state: "moving", stop: null };
    if (settled) {
      part.translate = settled.translate;
      part.prop = settled.prop ?? null;
      part.grid = 0;
    }
    this.show(part.el);
    this.schedule();
  }
  /** Stops every coast where it is: each stays until its `mark`ed
   * `coastcancel` is answered. */
  cut() {
    return this.parts.flatMap((part) => {
      const c = part.coast;
      if (c?.state !== "moving") return [];
      c.state = "cut";
      const translation = at(c, this.clock.now());
      c.stopped = translation;
      this.carry(part, translation);
      return [{ el: part.el, translation, mark: (count) => c.stop = count }];
    });
  }
  carry(part, to) {
    const c = part.coast;
    const base = c.based ? rest(c) : [0, 0];
    part.translate = [to[0] - base[0], to[1] - base[1]];
    this.show(part.el);
  }
  schedule() {
    if (this.framed || !this.parts.some((p) => p.coast?.state === "moving")) return;
    this.framed = true;
    this.clock.frame(() => {
      this.framed = false;
      const now = this.clock.now();
      for (const part of [...this.parts]) {
        const c = part.coast;
        if (c?.state !== "moving") continue;
        if (!done(c, now)) this.carry(part, at(c, now));
        else {
          c.state = "rested";
          if (c.based) this.drop(part);
          else this.carry(part, rest(c));
        }
      }
      this.schedule();
    });
  }
  /** The program answered the surface's events up to `ack`. */
  answered(ack) {
    for (const part of [...this.parts]) {
      const c = part.coast;
      const ended = part.end !== null && part.end <= ack;
      if (c) {
        if (ended && !c.based) {
          c.based = true;
          if (c.state !== "rested") this.carry(part, c.stopped ?? at(c, this.clock.now()));
        }
        if (c.state === "rested" && c.based || c.state === "cut" && c.stop !== null && c.stop <= ack) this.drop(part);
        continue;
      }
      if (ended) {
        this.drop(part);
        continue;
      }
      let points = 0;
      while (part.rounds.length && part.rounds[0].count <= ack) points = part.rounds.shift().points;
      if (points) part.ink?.trim(points);
    }
  }
  drop(part) {
    const i = this.parts.indexOf(part);
    if (i < 0) return;
    this.parts.splice(i, 1);
    part.ink?.remove();
    this.show(part.el);
  }
  clear() {
    this.bouncing.clear();
    for (const part of this.parts) part.ink?.remove();
    this.parts = [];
    this.live.clear();
    this.changed();
  }
  /** The document moved under the ink. */
  redraw() {
    for (const part of this.parts) part.ink?.draw();
  }
  inked(el) {
    return this.parts.some((p) => p.el === el && p.ink !== null && p.ink.length > 0);
  }
  /** Each part moves what the ones before it show; the pivot is the latest
   * gesture's, and the translation is where that puts it. */
  show(el) {
    const on = this.parts.filter((p) => p.el === el);
    const props = /* @__PURE__ */ new Map();
    if (on.length) {
      const { scale, rotate, at: at2 } = compose(on);
      const origin = on.findLast((p) => p.origin)?.origin;
      const o = origin ?? [0, 0];
      const moved = at2(o);
      const grid = on[on.length - 1].grid;
      const root = rootScale(el);
      for (const [i, name] of [[0, "--hotty-translate-x"], [1, "--hotty-translate-y"]]) {
        const t = (moved[i] - o[i]) / root[i];
        props.set(name, number3(grid ? onGrid(t, grid) : t));
      }
      if (on.some((p) => p.transform)) {
        props.set("--hotty-scale", number3(scale));
        props.set("--hotty-rotate", number3(rotate));
      }
      if (origin) {
        props.set("--hotty-origin-x", number3(origin[0] / root[0]));
        props.set("--hotty-origin-y", number3(origin[1] / root[1]));
      }
    }
    for (const p of on) if (p.prop) props.set(...p.prop);
    const attrs = /* @__PURE__ */ new Map();
    if (on.some((p) => p.wheel && !p.released || pointed(p))) attrs.set("data-hotty-moving", "");
    if (on.some((p) => p.released && !p.over)) attrs.set("aria-busy", "true");
    this.live.set(el, props, attrs);
    this.changed();
  }
};
function zoomBounds(el) {
  const zoom = parseZoom(el.getAttribute("data-zoom"));
  if (!zoom) return null;
  const p = Number(el.ownerDocument.defaultView.getComputedStyle(el).getPropertyValue(zoom.prop)) || 1;
  return { min: zoom.min / p, max: zoom.max / p, bounce: zoom.bounce };
}
function resist(scale, { min, max }) {
  if (scale < min) return min * (scale / min) ** RESISTANCE;
  return scale > max ? max * (scale / max) ** RESISTANCE : scale;
}
var RESISTANCE = 0.3;
var BOUNCE_MS = 250;
function pointed(p) {
  return !p.wheel && (!p.released || p.coast?.state === "moving");
}
var WHEEL_REST_MS = 150;
function number3(n) {
  return String(Math.round(n * 1e6) / 1e6 + 0);
}
function compose(parts) {
  let scale = 1;
  let rotate = 0;
  const steps = parts.map((part) => {
    const { scale: k, rotate: turn2 } = part.transform ?? { scale: 1, rotate: 0 };
    scale *= k;
    rotate += turn2;
    const rad = turn2 * Math.PI / 180;
    const [cos, sin] = [Math.cos(rad) * k, Math.sin(rad) * k];
    const [ox, oy] = part.about ?? part.origin ?? [0, 0];
    const [tx, ty] = part.translate;
    return ([x, y]) => [ox + cos * (x - ox) - sin * (y - oy) + tx, oy + sin * (x - ox) + cos * (y - oy) + ty];
  });
  return { scale, rotate, at: (p) => steps.reduce((q, step2) => step2(q), p) };
}

// src/ink.ts
function inkWidth(pressure, speed) {
  const p = pressure === null ? 1 / (1 + speed) : Math.min(Math.max(pressure, 0), 1);
  return 0.25 + 0.75 * p;
}
var Ink = class {
  el;
  frame;
  canvas;
  width;
  color;
  /** `data-ink="variable"`: each point has a width of its own. */
  variable;
  /** The points not yet trimmed, from the element's border box. */
  dots = [];
  /** The point trimmed last, which the line's curve at the front needs. */
  before;
  /** The last sample, in the surface's viewport: a speed is from it. */
  last = null;
  /** How many were trimmed off the front. */
  trimmed = 0;
  raf = 0;
  constructor(el, frame, variable = false) {
    this.el = el;
    this.frame = frame;
    this.variable = variable;
    [this.width, this.color] = pen(el);
    this.canvas = frame.ownerDocument.createElement("canvas");
    this.canvas.className = "hotty-ink";
    Object.assign(this.canvas.style, { position: "absolute", pointerEvents: "none" });
    frame.after(this.canvas);
  }
  /** The element of the stroke's id is another now. */
  moveTo(el) {
    this.el = el;
    this.schedule();
  }
  /** Every point the stroke has had. */
  get length() {
    return this.trimmed + this.dots.length;
  }
  /** The widths of the points not yet trimmed, in CSS pixels. */
  get widths() {
    return this.dots.map((d) => d.wide * this.width);
  }
  /** A point of the surface's document, in its viewport's pixels, at `t`
   * on the document's clock, with a pen's pressure. */
  add(x, y, t, pressure) {
    const from = this.last;
    this.last = { x, y, t };
    const box = this.el.getBoundingClientRect();
    const end = this.dots[this.dots.length - 1]?.at;
    const at2 = [x - box.left, y - box.top];
    if (end && end[0] === at2[0] && end[1] === at2[1]) return;
    const dt = from ? t - from.t : 0;
    const speed = from && dt > 0 ? Math.hypot(x - from.x, y - from.y) / dt : 0;
    this.dots.push({ at: at2, wide: this.variable ? inkWidth(pressure, speed) : 1 });
    this.schedule();
  }
  /** The program has the first `n` points: all but the last of them go. */
  trim(n) {
    const drop = Math.min(n - 1 - this.trimmed, this.dots.length);
    if (drop <= 0) return;
    this.before = this.dots.splice(0, drop).pop().at;
    this.trimmed += drop;
    this.schedule();
  }
  schedule() {
    this.raf ||= requestAnimationFrame(() => this.draw());
  }
  draw() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    const box = this.el.getBoundingClientRect();
    const scale = devicePixelRatio || 1;
    const w = Math.round(box.width * scale);
    const h = Math.round(box.height * scale);
    const style2 = this.canvas.style;
    style2.left = `${this.frame.offsetLeft + box.left}px`;
    style2.top = `${this.frame.offsetTop + box.top}px`;
    style2.width = `${box.width}px`;
    style2.height = `${box.height}px`;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const g = this.canvas.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    const first = this.dots[0];
    if (!first || !this.width) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const points = this.dots.map((d) => d.at);
    const pieces = curve(points, this.before);
    if (this.variable) {
      g.fillStyle = this.color;
      g.beginPath();
      brush(g, first.at, pieces, this.widths);
      g.fill();
      return;
    }
    g.strokeStyle = this.color;
    g.lineWidth = this.width;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(...first.at);
    if (points.length === 1) g.lineTo(...first.at);
    for (const [a, b, p] of pieces) g.bezierCurveTo(...a, ...b, ...p);
    g.stroke();
  }
  remove() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.remove();
  }
};
function brush(path, from, pieces, widths) {
  const disc = ([x, y], r2) => {
    path.moveTo(x + r2, y);
    path.arc(x, y, r2, 0, 2 * Math.PI);
    path.closePath();
  };
  let p = from;
  let r = widths[0] / 2;
  disc(p, r);
  pieces.forEach(([a, b, to], i) => {
    const start = p;
    const [w0, w1] = [widths[i] / 2, widths[i + 1] / 2];
    const steps = Math.min(Math.max(Math.ceil(Math.hypot(to[0] - start[0], to[1] - start[1]) / BRUSH_STEP), 1), BRUSH_STEPS);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const q = along(start, a, b, to, t);
      const s = w0 + (w1 - w0) * t;
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      const d = Math.hypot(dx, dy);
      if (d > 0) {
        const [nx, ny] = [-dy / d, dx / d];
        path.moveTo(p[0] - nx * r, p[1] - ny * r);
        path.lineTo(q[0] - nx * s, q[1] - ny * s);
        path.lineTo(q[0] + nx * s, q[1] + ny * s);
        path.lineTo(p[0] + nx * r, p[1] + ny * r);
        path.closePath();
      }
      disc(q, s);
      [p, r] = [q, s];
    }
  });
}
var BRUSH_STEP = 3;
var BRUSH_STEPS = 32;
function along(p, a, b, q, t) {
  const u = 1 - t;
  const [i, j, k, l] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
  return [i * p[0] + j * a[0] + k * b[0] + l * q[0], i * p[1] + j * a[1] + k * b[1] + l * q[1]];
}
function curve(points, before) {
  return points.slice(1).map((to, i) => {
    const from = points[i];
    return [handle(from, to, points[i - 1] ?? before), handle(to, from, points[i + 2]), to];
  });
}
function handle(p, to, beyond) {
  const a = [to[0] - p[0], to[1] - p[1]];
  if (!beyond) return [p[0] + a[0] / 3, p[1] + a[1] / 3];
  const b = [beyond[0] - p[0], beyond[1] - p[1]];
  const la = Math.hypot(...a);
  const lb = Math.hypot(...b);
  const k = 3 * Math.sqrt(lb) * (Math.sqrt(lb) + Math.sqrt(la));
  return [p[0] + (a[0] * lb - b[0] * la) / k, p[1] + (a[1] * lb - b[1] * la) / k];
}
function pen(el) {
  const doc = el.ownerDocument;
  const style2 = doc.defaultView.getComputedStyle(el);
  const [length2, color] = splitFirst(style2.getPropertyValue("--hotty-ink").trim());
  const probe = doc.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;box-sizing:content-box;min-width:0;max-width:none;width:2px;height:0;min-height:0;padding:0;border:0;transform:none;translate:none;rotate:none;scale:none;color:inherit";
  probe.style.width = length2 || "2px";
  probe.style.color = color || style2.color;
  (el instanceof doc.defaultView.HTMLElement ? el : doc.body).append(probe);
  const drawn = probe.getBoundingClientRect();
  const out = [Math.hypot(drawn.width, drawn.height), doc.defaultView.getComputedStyle(probe).color];
  probe.remove();
  return out;
}
function splitFirst(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (!depth && /\s/.test(c)) return [text.slice(0, i), text.slice(i).trim()];
  }
  return [text, ""];
}

// src/live.ts
var Live = class {
  shown = /* @__PURE__ */ new Map();
  resolver;
  depth = 0;
  constructor(resolver) {
    this.resolver = resolver;
  }
  /** Shows `props` and `attrs` on `el`, in place of what it showed; none
   * of either takes the element off. */
  set(el, props, attrs = /* @__PURE__ */ new Map()) {
    let s = this.shown.get(el);
    if (!s) {
      if (!props.size && !attrs.size) return;
      s = { props: /* @__PURE__ */ new Map(), attrs: /* @__PURE__ */ new Map(), saved: el.getAttribute("style"), own: /* @__PURE__ */ new Set() };
      this.shown.set(el, s);
    }
    const same2 = s.props.size === props.size && [...props.keys()].every((k) => s.props.has(k));
    if (!same2) this.takeProps(el, s);
    const style2 = styleOf(el);
    if (style2) {
      for (const [k, v] of props) if (s.props.get(k) !== v || !same2) style2.setProperty(k, v, "important");
    }
    s.props = new Map(props);
    s.attrs = attrs;
    this.setAttrs(el, s, attrs);
    if (!props.size && !attrs.size) this.shown.delete(el);
  }
  /** Runs `f` with the document as the program has it. */
  lifted(f) {
    if (this.depth++ === 0) {
      for (const [el, s] of this.shown) {
        this.takeProps(el, s);
        this.setAttrs(el, s, /* @__PURE__ */ new Map());
      }
    }
    try {
      return f();
    } finally {
      if (--this.depth === 0) this.restore();
    }
  }
  clear() {
    for (const [el, s] of this.shown) {
      this.takeProps(el, s);
      this.setAttrs(el, s, /* @__PURE__ */ new Map());
    }
    this.shown.clear();
  }
  /** What `el` shows of the property `name`; null where the host set none. */
  prop(el, name) {
    return this.shown.get(el)?.props.get(name) ?? null;
  }
  restore() {
    for (const [el, s] of this.shown) {
      if (!el.isConnected) {
        this.shown.delete(el);
        continue;
      }
      s.saved = el.getAttribute("style");
      const style2 = styleOf(el);
      if (style2) for (const [k, v] of s.props) style2.setProperty(k, v, "important");
      this.setAttrs(el, s, s.attrs);
    }
  }
  takeProps(el, s) {
    if (!s.props.size) {
      s.saved = el.getAttribute("style");
      return;
    }
    el.getAttribute("style");
    if (s.saved === null) el.removeAttribute("style");
    else el.setAttribute("style", s.saved);
    s.props = this.depth ? s.props : /* @__PURE__ */ new Map();
  }
  setAttrs(el, s, attrs) {
    for (const name of s.own) {
      if (attrs.has(name)) continue;
      this.resolver.removeOwn(el, name);
      s.own.delete(name);
    }
    for (const [name, value] of attrs) {
      if (s.own.has(name) || this.resolver.get(el, name) !== null) continue;
      this.resolver.setOwn(el, name, value);
      s.own.add(name);
    }
  }
};
function styleOf(el) {
  return el.style ?? null;
}

// src/history.ts
var LIMIT = 100;
var History = class {
  /** The states to go back to, the latest last. */
  undo = [];
  /** The states undone, to go forward to. */
  redo = [];
  /** The run the last edit made, which an edit of the same kind goes on
   * with while the field is as that edit left it. */
  run = null;
  /** The field as the last edit, undo or redo left it. A value that
   * differs was set by the program, which clears the history. */
  after = null;
};
function stateOf(el) {
  const n = el.value.length;
  return { value: el.value, start: el.selectionStart ?? n, end: el.selectionEnd ?? n, backward: el.selectionDirection === "backward" };
}
var same = (a, b) => a.value === b.value && a.start === b.start && a.end === b.end;
function clear(h) {
  h.undo = [];
  h.redo = [];
  h.run = null;
  h.after = null;
}
function edited(h, before, after, run) {
  if (after.value === before.value) {
    if (run === null) h.run = null;
    return;
  }
  if (h.after !== null && h.after.value !== before.value) clear(h);
  const r = run === "deleting" && before.start !== before.end ? null : run;
  if (r === null || h.run !== r || h.after === null || !same(h.after, before)) {
    h.undo.push(before);
    if (h.undo.length > LIMIT) h.undo.shift();
  }
  h.redo = [];
  h.run = r;
  h.after = after;
}
function step(h, now, redo) {
  if (h.after === null || h.after.value !== now.value) {
    clear(h);
    return null;
  }
  const [from, to] = redo ? [h.redo, h.undo] : [h.undo, h.redo];
  const s = from.pop();
  if (s === void 0) return null;
  to.push(h.after);
  h.after = s;
  h.run = null;
  return s;
}
function runOf(inputType) {
  if (inputType === "insertText" || inputType === "insertLineBreak" || inputType === "insertParagraph") return "typing";
  if (inputType === "deleteContentBackward" || inputType === "deleteContentForward") return "deleting";
  return null;
}

// src/surface.ts
var SANDBOX = "allow-same-origin allow-forms";
var SANDBOX_FALLBACK = "allow-same-origin allow-forms allow-scripts";
var cachedSandbox = null;
var generations = 0;
function probeDocumentSandbox(doc) {
  let fired = false;
  const onProbe = () => {
    fired = true;
  };
  try {
    doc.addEventListener("hotty-probe", onProbe, { once: true });
    doc.dispatchEvent(new Event("hotty-probe"));
  } catch {
    return null;
  } finally {
    try {
      doc.removeEventListener("hotty-probe", onProbe);
    } catch {
    }
  }
  return fired ? SANDBOX : SANDBOX_FALLBACK;
}
function csp(host, fonts = "") {
  const with_ = (fixed, d) => [fixed, cspSources(host, d)].filter(Boolean).join(" ");
  return [
    "default-src 'none'",
    "script-src 'none'",
    "object-src 'none'",
    with_("img-src data: blob:", "img-src"),
    with_("media-src data: blob:", "media-src"),
    with_(["font-src data: blob:", cspPath(fonts)].filter(Boolean).join(" "), "font-src"),
    with_("style-src 'unsafe-inline' blob:", "style-src"),
    "form-action 'none'",
    "base-uri http: https:"
  ].join("; ");
}
function cspPath(url) {
  return url.replace(/[\s;,]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
}
function baseOf(doc) {
  const href = doc.querySelector("base[href]")?.getAttribute("href") ?? "";
  try {
    const u = new URL(href);
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
  } catch {
  }
  return NO_BASE;
}
var RELAYED_POINTER = 1073741824;
var TAP_RUN_MS = 500;
var SCROLL_ACTIONS2 = {
  "scroll-up": { axis: "y", sign: -1, by: "line" },
  "scroll-down": { axis: "y", sign: 1, by: "line" },
  "scroll-left": { axis: "x", sign: -1, by: "line" },
  "scroll-right": { axis: "x", sign: 1, by: "line" },
  "scroll-page-up": { axis: "y", sign: -1, by: "page" },
  "scroll-page-down": { axis: "y", sign: 1, by: "page" },
  "scroll-half-page-up": { axis: "y", sign: -1, by: "half" },
  "scroll-half-page-down": { axis: "y", sign: 1, by: "half" },
  "scroll-start": { axis: "y", sign: -1, by: "end" },
  "scroll-end": { axis: "y", sign: 1, by: "end" }
};
var SCROLL_ENDS = typeof window !== "undefined" && "onscrollend" in window;
var SCROLL_REST_MS = 150;
var SCROLL_REST_LONG_MS = 600;
var LINE_PX = 40;
var PAGE_FRACTION = 0.875;
var FIELD_TYPES = /* @__PURE__ */ new Set(["text", "email", "password", "search", "tel", "url", "number"]);
var DATE_TYPES = /* @__PURE__ */ new Set(["date", "datetime-local", "month", "time", "week"]);
var NO_CARET = /* @__PURE__ */ new Set(["email", "number"]);
var NUMBER_CHARS = /^[0-9.,+\-eE]$/;
var chromium = typeof navigator !== "undefined" && /\b(?:Chrome|HeadlessChrome|Chromium)\//.test(navigator.userAgent);
var linux = typeof navigator !== "undefined" && /Linux/.test(navigator.platform);
var mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
var LAYOUT_STYLES = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-variant",
  "font-stretch",
  "font-feature-settings",
  "font-kerning",
  "letter-spacing",
  "word-spacing",
  "line-height",
  "text-transform",
  "text-indent",
  "tab-size",
  "white-space",
  "overflow-wrap",
  "word-break",
  "direction",
  "text-align",
  "padding-left",
  "padding-right",
  "padding-top",
  "padding-bottom"
];
var CONTROLS = "input, select, textarea, button";
var HYPERLINK = "data-xterm-hotty-hyperlink";
var DETACHED_CSS = `@layer hotty-host {
* { cursor: auto !important; }
a[href], a[href] * { cursor: text !important; }
a[href][${HYPERLINK}], a[href][${HYPERLINK}] * { cursor: pointer !important; }
}`;
var Surface = class {
  name;
  box;
  frame;
  doc;
  resolver;
  deltas;
  cols = 80;
  rows = 24;
  /** The part of the surface on screen, in cells (SPEC §5.2). */
  win = { x: 0, y: 0, w: 80, h: 24 };
  autoRows = false;
  host;
  hostStyle;
  /** Set while the program moves focus, so no `focus` event echoes back. */
  programFocus = false;
  /** The document's base URL (SPEC §7.3). */
  base = NO_BASE;
  /** The network the document asks for (SPEC §7.2). */
  request = {};
  /** Which document it is, of every surface's: each `a=doc` is another. */
  generation = 0;
  keyboard = false;
  /** `a=focus` came while the page's focus was outside the terminal: the
   * surface has the keyboard, and takes the browser's focus, at this
   * element id ("" for none), once the terminal has it. Null when nothing
   * waits. */
  waiting = null;
  /** The element the program knows has focus: the last `focus` named it,
   * or the program's `a=focus` gave it (SPEC §10.1). */
  told = null;
  /** Chromium can fire change before a removed control is disconnected. */
  documentCommits = null;
  /** Detached (SPEC §5.5): nothing in the surface reaches the program. */
  detachedState = false;
  /** A press is on something that takes no focus (SPEC §10.1): the focus
   * the browser gives the frame for it is not the surface's. */
  pressNothing = false;
  /** The element a press focuses, until the browser is done with it. */
  pressed = null;
  /** A press of another button than the primary one, until the browser is
   * done with it: it neither takes nor gives back the keyboard. */
  auxPress = false;
  settling = null;
  /** A drag under way (SPEC §9.1). */
  drag = null;
  /** A drag just ended at a release: it reported its own click, so the
   * browser's, which follows in the same task, is not reported. */
  dragReleased = false;
  /** The program asked for presses (`p=1`, SPEC §5.2): the surface's, held
   * until it sends `p=0`. */
  presses = false;
  /** `v` (SPEC §5.2, §9.4): the program hears `hover`. */
  hoverOn = false;
  /** The hover the program last heard: the element's id, "" for none with
   *  one, null for out. */
  hoverHeard = null;
  /** The element with `move` the pointer is over, which heard it. */
  moveIn = null;
  /** Where the last `move` was, in the document, with its pointer's kind
   *  and the modifiers then: a change of the modifiers sends it again. */
  lastMove = null;
  /** And for `fit` (`f=1`), held in the same way. */
  fits = false;
  /** A mouse's or a pen's pointerdown came first: the mousedown that
   * follows is the same press, not a tap's. */
  pointerPress = false;
  /** The pointer of a press with Alt held (SPEC §9.2), until its release:
   * the gesture is the program's. */
  altPointer = null;
  /** Its button. */
  altButton = 0;
  finger = null;
  /** Touch drags by finger: each finger drags on its own. */
  touchDrags = /* @__PURE__ */ new Map();
  /** A gesture under way: its element, its steps, and the
   * transform at its start and as last sent. */
  /** The press under way stopped a coast. */
  caught = false;
  /** Drags a gesture took over: held until its end is answered. */
  takenOver = [];
  gest = null;
  /** The kind of pointer of the input under way: `mouse`, `pen` or
   * `touch`; "" from the keyboard. */
  via = "";
  /** Where the page scrolls: the touch under way is kept from the browser
   * only for the long press that would drag its element. */
  engagedForHold = false;
  /** The wheel an element with `wheel` takes: its pixels summed
   * since the last `wheel` sent, and the frame that sends them. */
  /** The element the wheel gesture under way is for (`wheelFor`). */
  wheelEl = null;
  wheelIn = null;
  /** Whether the wheel gesture under way is a touchpad's (or another
   * device's that scrolls by pixels), and when its last event came. */
  wheelKind = { precise: false, ctrl: false, at: -Infinity };
  /** A touch that may become a long press on an element that takes it
   * (SPEC §9.1): where and when it began, and the timer that makes it one.
   * `done` once it has: the touch is the surface's to its lift. */
  longPress = null;
  buttonHold = null;
  suppressMouse = false;
  mismatchedButton = false;
  suppressPaste = false;
  primaryClickEmitted = false;
  /** The last thing the user pressed, until a key: what a `contextmenu`
   * with no secondary pointerdown before it came from. The keyboard's (the
   * Menu key, Shift+F10) is a key for the program (§10.2), not a press. */
  lastDown = null;
  /** Such a gesture just ended at a release: the browser's click that
   * follows in the same task is not the surface's. */
  altReleased = false;
  /** A touch that began where the surface takes no pointer (SPEC §9.3):
   *  the cells' until its last finger lifts. */
  throughTouch = false;
  /** Where that touch goes: the window below that takes the pointer where
   * it began, or null, the cells (SPEC §9.3). */
  throughTo = null;
  /** A touch a window above passes through to this one (`touchFrom`),
   * from its first finger's touch to the last one's lift. */
  relayed = null;
  /** The last tap made of such a touch, for the next one's place in a run
   * of clicks. */
  relayedTap = null;
  /** One cell, in CSS pixels: a drag's detail counts cells (SPEC §9.1). */
  cellW = 9;
  cellH = 17;
  css = "";
  /** Keys whose keydown went to the program, so their keyup follows. */
  forwarded = /* @__PURE__ */ new Set();
  /** A run of row moves in a field (SPEC §10.2): the caret it left, and the
   * place along the row it keeps. Anything else that moves the caret ends
   * it. */
  goal = null;
  /** Each text field's history of edits (SPEC §10.2, undo). */
  histories = /* @__PURE__ */ new WeakMap();
  /** The edit under way, from its `beforeinput` or from `replace`, which
   *  its `input` puts in the field's history. */
  pending = null;
  /** `replace` is editing: the edit is pending already. */
  editing = false;
  /** The field shown as `text` while focused (`NO_CARET`). */
  masked = null;
  /** Each control's `rev` (SPEC §6.4): the changes the user made to it
   * since it entered the document. A radio group's is its buttons'
   * highest (`revOf`). */
  revs = /* @__PURE__ */ new WeakMap();
  /** Text fields the user edited since they were focused or last sent
   * `change`: focus leaving commits only theirs (SPEC §6.4, no echo). */
  dirty = /* @__PURE__ */ new WeakSet();
  /** A text field's value when it last committed, or was focused: a
   * commit sends `change` only for a value changed since (SPEC §9). The
   * browser keeps its own, which the `submit` action cannot move. */
  committed = /* @__PURE__ */ new WeakMap();
  /** Controls whose `input` counted a pick or a value, which the `change`
   * after it carries without counting it again. */
  picked = /* @__PURE__ */ new WeakSet();
  /** A text field's selection while it is not focused (SPEC §10.2), which
   * `a=focus` gives back; none is the caret at the end of its value. */
  kept = /* @__PURE__ */ new WeakMap();
  /** What the program last heard of a field with `data-on~=caret`: its
   * selection, in bytes, and its `rev` (SPEC §9, `caret`). None is the
   * caret at the end and `rev` 0, as the field entered the document. */
  heard = /* @__PURE__ */ new WeakMap();
  /** The field whose selection the next frame checks (`caret`), and that
   * frame. */
  caretField = null;
  caretFrame = 0;
  /** The field an input method composes text in: `a=field` is stale
   * meanwhile (SPEC §6.4). */
  composing = null;
  /** `a=field` is changing a control: the events that fire are not the
   * user's. */
  applying = false;
  /** Tab is moving focus: the field it reaches selects its text. */
  tabbing = false;
  /** A prefix is on (SPEC §10.5): every key reaches the program, whatever is
   * focused, until the program sends `a=focus` or `a=blur`, the surface
   * loses the keyboard, or the user focuses an element with a press. */
  prefix = false;
  /** The rows the program heard last, while the placement asked for `fit`
   * (`f=1`, SPEC §5.2); null when it did not. */
  /** A changed linked resource may be unloaded for a frame before its
   * replacement applies. Fit and view check the replacement's layout. */
  loadingStyles = /* @__PURE__ */ new Map();
  fitRows = null;
  /** The height may have changed since the last check. */
  fitDirty = false;
  /** The frame a check waits for. */
  fitFrame = 0;
  fitObserver = null;
  /** The axes the document asked to scroll along (`scroll`, SPEC §5.1): 1
   * vertically, 2 horizontally, 3 both; 0, nothing scrolls. */
  axes = 0;
  /** Each axis of a claimed touch pan keeps the route of its first move. */
  touchRoutes = {};
  /** Where the pan started, used to find scroll boxes on either axis. */
  touchTarget = null;
  /** The box the wheel gesture under way scrolls, if it went to the
   * document: the gesture moves no other (`scrollWheel`). */
  wheelBoxes = {};
  /** Some element may carry `CLIP`. */
  clipping = false;
  /** Placed (SPEC §5.2), from `a=place` until the placement goes: drawn or
   * not, as the terminal scrolls it in and out of view (§5.4). */
  placed = false;
  offscreenLayout = false;
  /** What the program heard last of which elements are in view (`view`,
   * SPEC §9.5), as `checkView` compares it, across placements; null when it
   * has heard nothing of this document. */
  viewSent = null;
  /** The elements it named in view. */
  viewIds = null;
  /** What is in view may have changed since the last check. */
  viewDirty = false;
  /** The frame a check waits for. */
  viewFrame = 0;
  /** What notices the elements that report whether they are in view
   * changing size, or coming into the window or leaving it, whatever moved
   * them, once one asks; and the elements they watch. */
  viewObservers = null;
  viewWatched = /* @__PURE__ */ new Set();
  /** The boxes that scroll now (the document, for its root), until each
   * comes to rest (`scrollend`), or, where the browser tells no rest, until
   * none has moved for a while (`restTimer`). */
  moving = /* @__PURE__ */ new Set();
  /** A smooth key/op scroll starts its next step at this destination,
   * not at the position the browser is drawing (SPEC §6.1). */
  scrollDestinations = /* @__PURE__ */ new Map();
  restTimer = null;
  live;
  hold;
  tracks = /* @__PURE__ */ new Map();
  /** By the element's id. */
  wheelRests = /* @__PURE__ */ new Map();
  constructor(name, host, hostCss2, scheme) {
    this.name = name;
    this.host = host;
    this.box = document.createElement("div");
    this.box.className = "hotty-surface";
    this.box.dataset.surface = name;
    Object.assign(this.box.style, {
      position: "absolute",
      left: "0px",
      top: "0px",
      overflow: "hidden",
      pointerEvents: "auto",
      visibility: "hidden"
    });
    const makeFrame = (sandbox) => {
      const frame2 = document.createElement("iframe");
      frame2.setAttribute("sandbox", sandbox);
      frame2.setAttribute("title", `hotty surface ${name}`);
      Object.assign(frame2.style, {
        border: "0",
        position: "absolute",
        left: "0px",
        top: "0px",
        width: "100%",
        height: "100%",
        display: "block",
        colorScheme: scheme
      });
      return frame2;
    };
    const writeSkeleton = (frame2) => {
      const doc2 = frame2.contentDocument;
      if (!doc2) throw new Error("surface iframe has no document");
      doc2.open();
      doc2.write(
        `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp(host.policy, host.fonts)}"><base href="${NO_BASE}"><style id="hotty-host"></style></head><body></body></html>`
      );
      doc2.close();
      return doc2;
    };
    let frame = makeFrame(cachedSandbox ?? SANDBOX);
    this.box.append(frame);
    host.layer.append(this.box);
    let doc = writeSkeleton(frame);
    if (cachedSandbox === null) {
      const probed = probeDocumentSandbox(doc);
      if (probed !== null) cachedSandbox = probed;
      if (probed === SANDBOX_FALLBACK) {
        const next = makeFrame(SANDBOX_FALLBACK);
        frame.replaceWith(next);
        frame = next;
        doc = writeSkeleton(frame);
      }
    }
    this.frame = frame;
    this.doc = doc;
    this.hostStyle = doc.getElementById("hotty-host");
    this.css = hostCss2;
    this.restyle();
    this.resolver = new Resolver(host.store);
    this.deltas = new Deltas(doc, this.resolver, (el, where) => this.reveal(el, where), (el) => this.valueSet(el), (el, action) => this.scrollAction(el, action));
    this.live = new Live(this.resolver);
    this.hold = new Hold(this.live, () => this.requestView(), {
      now: () => performanceNow(this.doc),
      frame: (f) => this.frame.ownerDocument.defaultView.requestAnimationFrame(f)
    });
    this.listen();
  }
  setHostCss(css, scheme) {
    this.css = css;
    this.restyle();
    if (this.frame.style.colorScheme !== scheme) this.frame.style.colorScheme = scheme;
    this.relayout();
  }
  restyle() {
    const css = [this.css, scrollCss(this.axes, this.host.pageScrolls), ...this.detachedState ? [DETACHED_CSS] : []].join("\n");
    if (this.hostStyle.textContent !== css) this.hostStyle.textContent = css;
    this.clip();
  }
  /** Replaces the whole document (`a=doc`): its head's styles and its body.
   * `detached` (`d=1`) detaches the surface first; without it, the surface
   * is the program's again (SPEC §5.1, §5.5). `axes` (`scroll`) are the
   * axes it scrolls along, 0 for none (§5.3). */
  setDocument(html, detached = false, axes = 0) {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    this.base = baseOf(parsed);
    this.request = parse(parsed.querySelector('meta[name="hotty-network" i]')?.getAttribute("content") ?? "");
    this.adopt(parsed, detached, axes);
  }
  /** Takes `from`'s document, as its program has it now. */
  copy(from) {
    this.base = from.base;
    this.request = from.request;
    const parsed = document.implementation.createHTMLDocument();
    from.asProgram(() => {
      const root = parsed.importNode(from.doc.documentElement, true);
      from.resolver.unresolve(from.doc.documentElement, root);
      parsed.documentElement.replaceWith(root);
    });
    parsed.getElementById("hotty-host")?.remove();
    this.adopt(parsed, from.detachedState, from.axes);
  }
  adopt(parsed, detached, axes) {
    this.generation = ++generations;
    this.scrollDestinations.clear();
    if (detached) this.detach();
    this.hold.clear();
    const scrolled = this.axes !== 0;
    this.axes = axes;
    this.resolver.ctx = { base: this.base, policy: intersect(this.host.policy, this.request) };
    const ours = this.doc.head.querySelector("base");
    if (ours && ours.getAttribute("href") !== this.base) ours.setAttribute("href", this.base);
    this.resolver.adopt(parsed.documentElement);
    const head = this.doc.head;
    for (const n of Array.from(head.childNodes)) {
      const el = n;
      const ours2 = el.nodeType === 1 && (el.id === "hotty-host" || el.localName === "meta" || el.localName === "base");
      if (!ours2) n.remove();
    }
    head.append(...Array.from(parsed.head.childNodes));
    this.copyAttributes(parsed.documentElement, this.doc.documentElement);
    this.copyAttributes(parsed.body, this.doc.body);
    this.editDocument(() => this.doc.body.replaceChildren(...Array.from(parsed.body.childNodes)));
    this.detachedState = detached;
    this.sync();
    if (scrolled) {
      this.doc.documentElement.scrollTo(0, 0);
      this.doc.body.scrollTo(0, 0);
    }
    this.viewSent = null;
    this.relayout();
  }
  /** A delta (SPEC §6.1): its ops in order, as one unit, and the first that
   * failed, if any. On a detached surface, the controls it adds are
   * disabled too, and so is one whose `disabled` it removes. */
  delta(ops) {
    if (ops.some((o) => o.op !== "scroll")) this.scrollDestinations.clear();
    try {
      const error = this.asProgram(() => this.editDocument(() => this.deltas.apply(ops)));
      this.hold.rebind(this.doc);
      return error;
    } finally {
      if (this.detachedState) this.sync();
      else this.clip();
      this.relayout();
      this.hold.redraw();
    }
  }
  /** Runs `f` with the document as the program has it, without what the
   * host shows on it (SPEC §9.11). */
  asProgram(f) {
    return this.live.lifted(f);
  }
  /** The program answered this surface's events up to `ack`. */
  answered(ack) {
    this.hold.answered(ack);
  }
  /** The surface is paced no more, or the session speaks another version:
   * it shows nothing of its own. */
  dropFeedback() {
    this.dropWheelRests();
    this.hold.clear();
  }
  look(id, props) {
    const el = this.doc.getElementById(id);
    if (!el) return null;
    const names = ["--hotty-translate-x", "--hotty-translate-y", "--hotty-scale", "--hotty-rotate", "--hotty-origin-x", "--hotty-origin-y", ...props];
    return {
      props: Object.fromEntries(names.map((name) => {
        const v = this.live.prop(el, name);
        return [name, v === null ? null : Number(v)];
      })),
      attrs: Object.fromEntries(["aria-busy", "data-hotty-moving"].map((name) => [name, el.getAttribute(name)])),
      active: el.matches(":active"),
      ink: this.hold.inked(el)
    };
  }
  editDocument(edit) {
    const commits = this.documentCommits = /* @__PURE__ */ new Set();
    try {
      return edit();
    } finally {
      this.documentCommits = null;
      for (const el of commits) this.commitField(el);
    }
  }
  // --- Ownership (SPEC §5.5) -----------------------------------------------
  get detached() {
    return this.detachedState;
  }
  /** `a=detach`: nothing in the surface reaches the program any more. A
   * surface that has the keyboard gives it back silently, with no `change`
   * and no `blur`, and its form controls act disabled. */
  detach() {
    if (!this.detachedState) {
      this.detachedState = true;
      this.buttonHold = null;
      this.dropDrag();
      this.dropWheelRests();
      this.hold.clear();
      const had = this.keyboard && this.waiting === null || this.frameFocused();
      this.prefix = false;
      this.keyboard = false;
      this.waiting = null;
      this.told = null;
      this.focusedControl()?.blur();
      if (had) this.giveBack();
    }
    this.sync();
  }
  /** Disables the form controls of a detached surface, as if each had the
   * `disabled` attribute, or enables those it disabled, and marks its
   * hyperlinks for the host's stylesheet. The attributes are the host's
   * own: the document reports the program's (SPEC §16). */
  sync() {
    const detached = this.detachedState;
    for (const el of Array.from(this.doc.querySelectorAll(CONTROLS))) {
      if (!detached) this.resolver.removeOwn(el, "disabled");
      else if (!el.hasAttribute("disabled")) this.resolver.setOwn(el, "disabled", "");
    }
    for (const a of Array.from(this.doc.querySelectorAll("a"))) {
      if (detached && this.isHyperlink(a)) {
        if (!a.hasAttribute(HYPERLINK)) this.resolver.setOwn(a, HYPERLINK, "");
      } else this.resolver.removeOwn(a, HYPERLINK);
    }
    this.restyle();
  }
  copyAttributes(from, to) {
    for (const [name] of this.resolver.attributes(to)) {
      if (!from.hasAttribute(name)) this.resolver.remove(to, name);
    }
    for (const [name, value] of this.resolver.attributes(from)) this.resolver.set(to, name, value);
  }
  /** Rows the content needs at `cols` columns (`r=auto`). */
  contentRows(cols, cellW, cellH) {
    Object.assign(this.box.style, { display: "block", visibility: "hidden" });
    return this.neededRows(cols, cellW, cellH);
  }
  /**
   * Rows the document needs at `cols` columns: `r=auto`'s, and `fit`'s
   * (SPEC §5.2). The frame is laid out at the width a placement gives it
   * and a height of 1px, so the viewport adds nothing, then restored in the
   * same task: nothing is drawn in between.
   */
  neededRows(cols, cellW, cellH) {
    const f = this.frame.style;
    const [width, height] = [f.width, f.height];
    const root = this.doc.documentElement;
    if (this.axes) this.resolver.setOwn(root, MEASURE, "");
    Object.assign(f, { width: `${Math.round(cols * cellW)}px`, height: "1px" });
    const h = root.scrollHeight;
    Object.assign(f, { width, height });
    if (this.axes) this.resolver.removeOwn(root, MEASURE);
    return Math.max(1, Math.min(1e3, Math.ceil(h / cellH)));
  }
  /**
   * In a document that scrolls along one axis only, the elements whose
   * `overflow` along the other is `auto` or `scroll` are marked (`CLIP`), so
   * that the host stylesheet clips that axis as `overflow: hidden` does
   * (SPEC §5.3): no scrollbar, and nothing the user does scrolls it. CSS
   * cannot select by a computed value, so the addon reads it, with its own
   * rule off (`UNCLIPPED`), each time the document or its style may have
   * changed: a document, a delta, the host stylesheet. Style only, no
   * layout, and only for a document with `scroll` of 1 or 2.
   */
  clip() {
    const prop = this.axes === 1 ? "overflowX" : this.axes === 2 ? "overflowY" : null;
    if (!prop && !this.clipping) return;
    const marked = new Set(this.doc.querySelectorAll(`[${CLIP}]`));
    const want = /* @__PURE__ */ new Set();
    if (prop) {
      const root = this.doc.documentElement;
      const win = this.frame.contentWindow;
      this.resolver.setOwn(root, UNCLIPPED, "");
      for (const el of [this.doc.body, ...Array.from(this.doc.body.querySelectorAll("*"))]) {
        if (/auto|scroll/.test(win.getComputedStyle(el)[prop])) want.add(el);
      }
      this.resolver.removeOwn(root, UNCLIPPED);
    }
    for (const el of marked) if (!want.has(el)) this.resolver.removeOwn(el, CLIP);
    for (const el of want) if (!marked.has(el)) this.resolver.setOwn(el, CLIP, "");
    this.clipping = want.size > 0;
  }
  // --- Fit (SPEC §5.2: f=1 on a=place) --------------------------------------
  /**
   * `f=1` on the surface: from `rows`, the placement's own, the program
   * hears `fit` whenever the rows the document needs differ from those it
   * heard last. `null`: the surface did not ask, or has no placement.
   *
   * What can change the height asks for a check in the next frame drawn:
   * a document, a delta, a resource (`refresh`), the host stylesheet (cell
   * size, font), an image, stylesheet or font loading, and, for whatever
   * else does (the user opening a `<details>`, say), the root's and the
   * body's boxes changing size. One check per frame, so one `fit` at most.
   */
  setFit(rows) {
    this.fitRows = rows;
    if (rows === null) {
      this.fitObserver?.disconnect();
      this.fitObserver = null;
      if (this.fitFrame) this.frame.ownerDocument.defaultView?.cancelAnimationFrame(this.fitFrame);
      this.fitFrame = 0;
      this.fitDirty = false;
      return;
    }
    if (!this.fitObserver) {
      this.fitObserver = new ResizeObserver(() => this.refit());
      this.fitObserver.observe(this.doc.documentElement);
      this.fitObserver.observe(this.doc.body);
    }
    this.refit();
  }
  /** The document's height may have changed: a check in the next frame
   * drawn. A surface out of view draws none; it checks once shown. */
  refit() {
    if (this.fitRows === null) return;
    this.fitDirty = true;
    if (this.fitFrame || !this.shown) return;
    this.fitFrame = this.frame.ownerDocument.defaultView.requestAnimationFrame(() => {
      this.fitFrame = 0;
      this.checkFit();
    });
  }
  checkFit() {
    if (this.fitRows === null || !this.fitDirty || !this.shown || this.stylesLoading()) return;
    this.fitDirty = false;
    if (this.detachedState) return;
    const rows = this.neededRows(this.cols, this.cellW, this.cellH);
    if (rows === this.fitRows) return;
    this.fitRows = rows;
    this.emit("fit", "", { r: rows });
  }
  /** A resource changed (`a=res`, `a=del`): what names it resolves again. */
  refresh(names) {
    if (this.resolver.refresh(names, (link, href) => {
      if (!link.hasAttribute("disabled")) this.loadingStyles.set(link, href);
    })) this.relayout();
  }
  stylesLoading() {
    for (const [link, href] of this.loadingStyles) {
      if (!link.isConnected || link.getAttribute("href") !== href || link.hasAttribute("disabled") || !link.rel.toLowerCase().split(/[ \t\n\f\r]+/).includes("stylesheet")) {
        this.loadingStyles.delete(link);
      }
    }
    return this.loadingStyles.size > 0;
  }
  /** The layout may have changed: `fit` and `view` check it in the next
   * frame drawn. */
  relayout() {
    this.fixFocus();
    this.refit();
    this.requestView();
  }
  // --- Reveal and view (SPEC §6.1, §9.5) -----------------------------------
  /**
   * A placement begins (`a=place`, SPEC §5.2). Its first `view` goes out
   * once the document is laid out in it and drawn, if what it carries
   * differs from what the program last heard (§9.5). Placing again, a new
   * window, is a new placement.
   */
  beginPlacement() {
    this.endPlacement();
    this.placed = true;
    this.requestView();
  }
  /** The placement goes (`a=hide`, `a=del`, its line gone): no `view` until
   * the next, which reports how what it carries differs from what the
   * program last heard (SPEC §9.5). */
  endPlacement() {
    this.scrollDestinations.clear();
    this.placed = false;
    this.viewDirty = false;
    if (this.viewFrame) this.frame.ownerDocument.defaultView?.cancelAnimationFrame(this.viewFrame);
    this.viewFrame = 0;
    this.viewObservers?.size.disconnect();
    this.viewObservers?.window.disconnect();
    this.viewObservers = null;
    this.viewWatched.clear();
    this.moving.clear();
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = null;
  }
  /**
   * `reveal` (SPEC §6.1): scrolls the boxes that hold `el`, along the axes
   * the document scrolls. A surface not placed has nothing in view to bring
   * it into, and scrolls nothing. One placed but out of view (§5.4) is laid
   * out unseen for the operation, as `r=auto` measures.
   */
  reveal(el, where) {
    if (!this.placed || !this.axes) return;
    this.scrollDestinations.clear();
    this.layoutForScroll();
    reveal(el, where, this.axes, 0.5 / (this.frame.ownerDocument.defaultView?.devicePixelRatio || 1));
  }
  /** Keep an explicitly scrolled offscreen frame laid out, without drawing
   * it. Chromium can lose an offset set while a frame is briefly displayed
   * and then suspended again in the same task. */
  layoutForScroll() {
    if (this.box.style.display !== "none") return;
    this.offscreenLayout = true;
    Object.assign(this.box.style, { display: "block", visibility: "hidden" });
  }
  /**
   * What is in view may have changed (SPEC §9.5): a check in the next frame
   * drawn, once every scroll under way has come to rest. One check per
   * frame, so one `view` at most. A placement out of view draws no frame,
   * and checks once it is shown again.
   */
  requestView() {
    if (!this.placed) return;
    this.viewDirty = true;
    if (this.viewFrame || this.moving.size && !this.host.speaks012() || !this.shown) return;
    this.viewFrame = this.frame.ownerDocument.defaultView.requestAnimationFrame(() => {
      this.viewFrame = 0;
      this.checkView();
    });
  }
  /** A box scrolled (SPEC §9.5): what comes into view or leaves it is told
   * at once, the rest once it rests. */
  viewScrolled(e) {
    if (!this.placed || !e.target) return;
    this.moving.add(e.target);
    this.requestView();
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = setTimeout(() => {
      this.scrollDestinations.clear();
      this.rested();
    }, SCROLL_ENDS ? SCROLL_REST_LONG_MS : SCROLL_REST_MS);
  }
  /** A box came to rest (`scrollend`): once all have, what is in view is
   * checked. */
  scrollEnded(e) {
    const el = e.target === this.doc ? this.doc.scrollingElement : e.target;
    if (el && isElement(el)) {
      const dest = this.scrollDestinations.get(el);
      if (dest && (Math.abs(el.scrollTop - dest.top) > 1 || Math.abs(el.scrollLeft - dest.left) > 1) && el.ownerDocument.defaultView.getComputedStyle(el).scrollSnapType === "none") return;
      this.scrollDestinations.delete(el);
    }
    if (e.target && this.moving.delete(e.target) && !this.moving.size) this.rested();
  }
  rested() {
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = null;
    this.moving.clear();
    this.requestView();
  }
  /**
   * `view` (SPEC §9.5), if what it would carry changed since the program
   * last heard it, and while something moves only if which elements are in
   * view did: every element with `view` in its `data-on` and an id
   * that is in view, with its area, and `end`. A document with none that
   * asks sends none. A detached surface sends none (§5.5).
   */
  checkView() {
    if (!this.placed || !this.viewDirty || !this.shown || this.stylesLoading()) return;
    if (this.moving.size && !this.host.speaks012()) return;
    const moving = this.moving.size > 0 || this.hold.moving();
    this.viewDirty = moving;
    if (this.detachedState) return;
    const asks = Array.from(this.doc.querySelectorAll("[data-on~=view][id]")).filter((el) => el.id !== "");
    this.watchViews(asks);
    if (!asks.length) {
      this.viewSent = null;
      this.viewIds = null;
      return;
    }
    const inView = /* @__PURE__ */ Object.create(null);
    const shown = this.shownRect();
    const dpr = this.frame.ownerDocument.defaultView?.devicePixelRatio || 1;
    const tol = (edge, axis) => slack(edge, axis === "x" ? this.cellW : this.cellH, dpr);
    for (const el of asks) {
      if (el.id in inView || !el.id.isWellFormed() || !rendered(el) || !shows(el, shown, tol, this.host.speaks012() ? parseMargin(el.getAttribute("data-view-margin")) : null)) continue;
      inView[el.id] = this.areaOf(el);
    }
    const end = atEnd(this.doc, this.axes);
    const key = JSON.stringify([end, Object.keys(inView).sort().map((id) => [id, inView[id]])]);
    const ids = JSON.stringify(Object.keys(inView).sort());
    if (key === this.viewSent || moving && ids === this.viewIds) return;
    this.viewSent = key;
    this.viewIds = ids;
    this.emit("view", "", { in: inView, end });
  }
  /** The placement's window (SPEC §5.2) within the viewport, without its
   * scrollbars, in the frame's pixels: what the user can see of the
   * document. */
  shownRect() {
    const root = this.doc.documentElement;
    const left = Math.round(this.win.x * this.cellW);
    const top = this.win.y * this.cellH;
    return {
      left,
      top,
      right: Math.min(root.clientWidth, left + Math.round(this.win.w * this.cellW)),
      bottom: Math.min(root.clientHeight, top + this.win.h * this.cellH)
    };
  }
  /** The observers watch the elements that ask, as deltas add and remove
   * them, and the root and the body, from the first that asks in the
   * placement. */
  watchViews(asks) {
    if (!asks.length && !this.viewObservers) return;
    if (!this.viewObservers) {
      const w = this.win;
      const [left, top] = [Math.round(w.x * this.cellW), w.y * this.cellH];
      const [right, bottom] = [Math.round(this.cols * this.cellW) - left - Math.round(w.w * this.cellW), (this.rows - w.y - w.h) * this.cellH];
      this.viewObservers = {
        size: new ResizeObserver(() => this.requestView()),
        window: new IntersectionObserver(() => this.requestView(), { root: this.doc, rootMargin: `${-top}px ${-right}px ${-bottom}px ${-left}px` })
      };
      this.viewObservers.size.observe(this.doc.documentElement);
      this.viewObservers.size.observe(this.doc.body);
    }
    const o = this.viewObservers;
    const now = new Set(asks);
    for (const el of this.viewWatched) {
      if (now.has(el)) continue;
      o.size.unobserve(el);
      o.window.unobserve(el);
      this.viewWatched.delete(el);
    }
    for (const el of now) {
      if (this.viewWatched.has(el)) continue;
      o.size.observe(el);
      o.window.observe(el);
      this.viewWatched.add(el);
    }
  }
  /** The surface is `cols`×`rows` cells, and the box shows `win` of it:
   *  the document keeps the whole size, offset by the window's corner. */
  setSize(cols, rows, cellW, cellH, win = { x: 0, y: 0, w: cols, h: rows }) {
    this.cols = cols;
    this.rows = rows;
    this.win = win;
    this.cellW = cellW;
    this.cellH = cellH;
    Object.assign(this.frame.style, {
      left: `${-Math.round(win.x * cellW)}px`,
      top: `${-win.y * cellH}px`,
      width: `${Math.round(cols * cellW)}px`,
      height: `${rows * cellH}px`
    });
    this.box.style.width = `${Math.round(win.w * cellW)}px`;
    this.box.style.height = `${win.h * cellH}px`;
    this.fixFocus();
  }
  /** The placement's z (SPEC §5.2): CSS z-index on the box, so overlapping
   *  boxes stack by it, and by their order in the layer at the same z. */
  setZ(z) {
    this.box.style.zIndex = String(z);
  }
  get shown() {
    return this.box.style.visibility === "visible";
  }
  /** Shows the surface with its top-left corner at (x, y) in the screen's pixels. */
  show(x, y) {
    this.offscreenLayout = false;
    this.box.style.left = `${x}px`;
    this.box.style.top = `${y}px`;
    this.box.style.visibility = "visible";
    this.box.style.display = "block";
    if (this.fitDirty) this.refit();
    if (this.viewDirty) this.requestView();
  }
  /** Out of view (its line left the screen): a drag under way ends
   * (SPEC §9.1). */
  hide() {
    this.cancelDrag();
    this.dropAlt();
    this.box.style.visibility = "hidden";
    if (!this.offscreenLayout) this.box.style.display = "none";
  }
  /** No placement (hidden, or not placed yet): the document stays, and the
   *  browser skips its style, layout and paint until it is placed again. */
  park() {
    this.offscreenLayout = false;
    this.box.style.visibility = "hidden";
    this.box.style.display = "none";
  }
  destroy() {
    this.endThrough();
    this.setFit(null);
    this.endPlacement();
    this.dropDrag();
    this.dropAlt();
    if (this.settling) clearTimeout(this.settling);
    if (this.caretFrame) this.frame.ownerDocument.defaultView?.cancelAnimationFrame(this.caretFrame);
    this.prefix = false;
    if (this.keyboard && this.waiting === null || this.frameFocused()) this.host.focusTerminal();
    this.waiting = null;
    this.box.remove();
  }
  // --- Keyboard (PROTOCOL §8, Q-0005) -------------------------------------
  hasKeyboard() {
    return this.keyboard;
  }
  /** The text selected in the surface, for the host's copy keys (SPEC
   * §11): the focused text field's selection, never a password field's, or
   * else the document's. */
  selectedText() {
    const el = this.doc.activeElement;
    if (el && (el.localName === "input" || el.localName === "textarea")) {
      const type = (this.resolver.get(el, "type") ?? el.type ?? "").toLowerCase();
      if (type === "password") return "";
      try {
        const [a, b] = [el.selectionStart, el.selectionEnd];
        return a === null || b === null ? "" : el.value.slice(a, b);
      } catch {
        return "";
      }
    }
    return this.doc.getSelection()?.toString() ?? "";
  }
  /**
   * A key for the selection in the document outside a text field (SPEC
   * §11): null when there is none, or a focused text field holds the
   * selection; else its text when the document selection's keymap
   * binds the key to `copy`, and false
   * when it does not, the key going on as if nothing were selected.
   */
  selectionCopy(e) {
    const active = this.doc.activeElement;
    if (isValueField(active) || active?.isContentEditable) return null;
    const sel = this.doc.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const text = sel.toString();
    if (text === "") return null;
    const keymap = this.keymapOf(null, "selection");
    const named = pressNames(e).find((n) => keymap.binds(n));
    return named !== void 0 && keymap.lookup(named) === "copy" ? text : false;
  }
  /** Drops the document's selection: the user pressed elsewhere (SPEC §11). */
  clearSelection() {
    const sel = this.doc.getSelection();
    if (sel && sel.rangeCount > 0) sel.removeAllRanges();
  }
  /** `a=focus`: the surface takes the keyboard, at `target` if given. With
   * `now` false, the page's focus is outside the terminal, and stays there:
   * the surface has the keyboard, and takes the browser's focus when the
   * terminal does (`takeFocus`). */
  focus(target, now = true) {
    const el = target ? this.doc.getElementById(target) : null;
    if (target && !el) throw new Error(target);
    this.prefix = false;
    this.waiting = null;
    if (!now) {
      this.keyboard = true;
      this.waiting = target ?? "";
      return;
    }
    this.programFocus = true;
    try {
      if (!this.frameFocused()) {
        this.frame.focus({ preventScroll: true });
        this.frame.contentWindow?.focus();
      }
      const had = this.focusedControl();
      const to = el ?? (had ? null : this.tabbable()[0]);
      if (to) {
        to.focus({ preventScroll: true });
        this.reveal(to, "");
      }
      this.keyboard = true;
      this.told = this.focusedControl();
      if (this.told && this.told !== had && this.isTextField(this.told)) this.restoreSelection(this.told);
    } finally {
      setTimeout(() => this.programFocus = false, 0);
    }
  }
  /** `a=blur`, or the keyboard leaving: the edited control commits first. */
  blur() {
    this.pressed = null;
    this.prefix = false;
    if (this.dropWait(true)) return;
    this.commit();
    if (this.keyboard) this.giveBack();
  }
  /** The terminal has the page's focus, and not by a click: the focus that
   * waited moves now, as the program's (no echo). Its element may have gone
   * meanwhile; the surface takes the focus all the same. */
  takeFocus() {
    if (this.waiting === null) return;
    const target = this.waiting;
    this.waiting = null;
    const el = target ? this.doc.getElementById(target) : null;
    this.focus(el ? target : void 0);
  }
  /** A focus that waits ends without moving: a click elsewhere gives the
   * keyboard back (SPEC §10.1), and says so with `blur` when `say`;
   * another `a=focus` moves it, and the program knows. Whether one waited. */
  dropWait(say) {
    if (this.waiting === null) return false;
    this.waiting = null;
    this.keyboard = false;
    this.told = null;
    if (say) this.emit("blur", "");
    return true;
  }
  /** The browser's focus goes from the frame to the terminal. The frame lets
   * go of it first: Firefox can leave the frame focused otherwise. */
  giveBack() {
    this.frame.blur();
    this.host.focusTerminal();
  }
  commit() {
    const active = this.focusedControl();
    if (active) active.blur();
  }
  /** Complete focus fixup before input where the browser defers it to rendering. */
  fixFocus() {
    if (!this.keyboard || this.waiting !== null) return;
    const active = this.focusedControl();
    if (active && this.shown && !this.focusable(active)) active.blur();
    if (!this.focusedControl()) this.told = null;
  }
  focusable(el) {
    if (this.isHyperlink(el) || el.matches(":disabled, input[type=hidden]") || el.closest("[inert]") || !takesFocus(el, this.hyper) && !/^[\t\n\f\r ]*[+-]?\d+/.test(el.getAttribute("tabindex") ?? "")) return false;
    return this.frame.contentWindow.getComputedStyle(el).visibility === "visible" && el.checkVisibility();
  }
  focusedControl() {
    const a = this.doc.activeElement;
    return a && a !== this.doc.body && a !== this.doc.documentElement ? a : null;
  }
  /** Whether the browser's focus is in this surface's frame. */
  frameFocused() {
    return this.frame.ownerDocument.activeElement === this.frame;
  }
  /**
   * A press (SPEC §10.1). On an element that takes focus, the focus that
   * follows gives the surface the keyboard (`onFocusIn`). On anything else,
   * or anywhere in a detached surface, it takes nothing: a surface that had
   * the keyboard gives it back (its control commits, then `blur`), and the
   * focus the browser gives the frame anyway goes back to the terminal.
   */
  onPress(e) {
    if (e.type === "pointerdown" && e.pointerType === "touch") return;
    if (e.button !== 0) {
      this.auxPress = true;
      setTimeout(() => this.auxPress = false, 0);
      return;
    }
    this.pressAt(e);
  }
  /** What a click (SPEC §10.1) at `e`'s target does to the keyboard: a
   * press of the primary button, a tap, or a touch that becomes a drag. */
  pressAt(e) {
    this.prefix = false;
    this.host.clicked(this.name);
    const el = this.detachedState ? null : focusTargetAt(e, this.hyper);
    if (this.waiting !== null) {
      this.waiting = null;
      if (el) this.keyboard = false;
    }
    if (el) {
      this.pressed = el;
      this.settle();
      return;
    }
    this.pressNothing = true;
    if (this.keyboard) {
      this.commit();
      this.keyboard = false;
      this.told = null;
      this.emit("blur", "");
    }
    this.settle();
  }
  /**
   * Once the browser is done with a press (its default action focuses the
   * frame): an element that takes focus has it, even where the browser does
   * not focus one on a click (a button on a Mac, say); and focus the
   * surface does not hold goes back to the terminal. The frame keeps it
   * until then, so text selection starts as usual.
   */
  settle() {
    if (this.settling) return;
    this.settling = setTimeout(() => {
      this.settling = null;
      const el = this.pressed;
      this.pressed = null;
      this.pressNothing = false;
      if (el && !this.keyboard && !this.detachedState && el.isConnected && this.doc.activeElement !== el) {
        this.frame.focus({ preventScroll: true });
        el.focus({ preventScroll: true });
      }
      if (!this.keyboard && this.frameFocused()) this.giveBack();
    }, 0);
  }
  /** An element got focus: the surface takes the keyboard if the element is
   * one that takes focus, and the focus is neither the program's (no echo)
   * nor a detached surface's. The program hears where the user put focus,
   * each time it is another element than the one it knows (SPEC §10.1). */
  onFocusIn(e) {
    const el = isElement(e.target) ? e.target : null;
    if (this.programFocus) {
      this.told = el;
      return;
    }
    if (this.auxPress || this.mismatchedButton) return;
    if (this.detachedState || this.pressNothing || !el || !takesFocus(el, this.hyper)) {
      this.settle();
      return;
    }
    const gained = !this.keyboard;
    this.keyboard = true;
    if (!gained && el === this.told) return;
    this.told = el;
    this.emit("focus", el.closest('[id]:not([id=""])')?.id ?? "");
  }
  tabbable() {
    const all = this.doc.querySelectorAll(
      "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=''], [contenteditable=true]"
    );
    return Array.from(all).filter((el) => (el.tabIndex >= 0 || !el.hasAttribute("tabindex") && takesFocus(el, this.hyper)) && this.focusable(el)).sort((a, b) => (a.tabIndex > 0 ? a.tabIndex : Infinity) - (b.tabIndex > 0 ? b.tabIndex : Infinity));
  }
  controlKind(el) {
    if (!el) return "none";
    const tag = el.localName;
    if (tag === "textarea" || el.isContentEditable) return "textarea";
    if (tag === "select") return "select";
    if (tag === "input") {
      const type = this.inputType(el);
      if (FIELD_TYPES.has(type)) return "text";
      if (DATE_TYPES.has(type)) return "date";
      return "activatable";
    }
    if (tag === "button" || tag === "a" || tag === "summary") return "activatable";
    return "none";
  }
  /** Whether the focused element uses the key; if not, the program gets it. */
  consumes(e, kind) {
    const plain2 = !e.ctrlKey && !e.altKey && !e.metaKey;
    const k = e.key;
    const printable = [...k].length === 1;
    if (k === "Escape") return false;
    switch (kind) {
      case "date":
        return (plain2 || e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) && (printable || ["Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", "Enter"].includes(k));
      case "select":
        return plain2 && (printable || ["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", "Enter", " "].includes(k));
      case "activatable":
        return plain2 && (k === " " || k === "Enter");
      default:
        return false;
    }
  }
  onKey(e) {
    if (e.isComposing || e.defaultPrevented) return;
    this.fixFocus();
    this.host.typed(e);
    if (this.host.copyKey(e)) {
      e.stopPropagation();
      return;
    }
    if (!this.keyboard) {
      this.settle();
      if (this.host.browserKey(e)) return;
      this.forward(e);
      return;
    }
    if (listOpen(this.focusedControl())) return;
    if (this.prefix) {
      if (!this.host.browserKey(e)) this.forward(e);
      return;
    }
    this.plainKey(e);
  }
  /**
   * A key for the focused element (SPEC §10.2): Tab, a text field's keys,
   * what the element's keymap gives the program, what the element uses, the
   * scroll actions and the keys the document scrolls with; the rest is the
   * program's.
   */
  plainKey(e) {
    const active = this.focusedControl();
    const kind = this.controlKind(active);
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (!e.shiftKey && active && (kind === "text" || kind === "textarea") && this.keymapOf(active, kind === "textarea" ? "multiline" : "input").program("tab")) {
        this.toProgram(e, this.host.encodeKey(e));
        return;
      }
      const order = this.tabbable();
      const at2 = order.indexOf(this.doc.activeElement);
      if (!active && order.length) {
        e.preventDefault();
        const next = e.shiftKey ? order[order.length - 1] : order[0];
        next.focus();
        return;
      }
      const direction = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
      const leaving = !order.length || (at2 < 0 && active ? !order.some((el) => active.compareDocumentPosition(el) & direction) : e.shiftKey ? at2 === 0 : at2 === order.length - 1);
      if (leaving) {
        e.preventDefault();
        this.blur();
      } else {
        this.tabbing = true;
        setTimeout(() => this.tabbing = false, 0);
      }
      return;
    }
    if (kind === "text" || kind === "textarea") {
      this.scrollDestinations.clear();
      this.fieldKey(e, active, kind === "textarea");
      return;
    }
    if (this.host.browserKey(e)) return;
    const reader = kind === "activatable" ? "button" : kind === "none" ? "element" : kind;
    const keymap = this.keymapOf(active, reader);
    if (keymap.bindings.size && this.programKey(e, keymap)) return;
    if (this.consumes(e, kind)) {
      this.scrollDestinations.clear();
      return;
    }
    if (keymap.bindings.size && this.scrollActionKey(e, active ?? this.doc.body, keymap)) return;
    if (this.axes && this.scrollKey(e)) return;
    if (!this.menuKey(e, active)) this.forward(e);
  }
  /** A key given to the program before the element uses it (§10.2). */
  programKey(e, keymap) {
    const data = this.host.encodeKey(e);
    const keys = asked(keymap, e, data);
    if (!keys.some((k) => keymap.program(k))) return false;
    this.toProgram(e, data);
    if (keys.some((k) => keymap.prefix(k))) this.prefix = true;
    return true;
  }
  /**
   * A key the focused element's keymap binds to a scroll action (SPEC
   * §10.2, *Scrolling keys*), outside a text field, and that the element
   * does not use. Along an axis the document scrolls, it scrolls the
   * nearest box from the element outward that can still move that way, as
   * a gesture goes (§5.3), and never the terminal: where nothing can move,
   * the key is used and does nothing. Along an axis the document does not
   * scroll, it goes on as if its keymap did not bind it. The key is named
   * as in a text field (`fieldKey`).
   */
  scrollActionKey(e, el, keymap) {
    const data = this.host.encodeKey(e);
    const action = asked(keymap, e, data).map((k2) => keymap.scroll(k2)).find((a) => a !== null);
    const k = action ? SCROLL_ACTIONS2[action] : void 0;
    if (!k || !(this.axes & (k.axis === "y" ? 1 : 2))) return false;
    e.preventDefault();
    e.stopPropagation();
    this.scrollAction(el, action);
    return true;
  }
  /** A delta's or a key's scroll action, confined to this document. */
  scrollAction(el, action) {
    if (!this.placed) return;
    const k = SCROLL_ACTIONS2[action];
    if (!k || !(this.axes & (k.axis === "y" ? 1 : 2))) return;
    this.finger?.stopFling();
    this.layoutForScroll();
    const to = this.scroller(el, k.axis, k.sign);
    if (typeof to !== "string") this.scrollBox(to, k);
  }
  /** Scrolls `to` as a key does (`KeyScroll`), by Chromium's amounts. */
  scrollBox(to, k) {
    this.finger?.stopFling();
    const y = k.axis === "y";
    const port2 = y ? to.clientHeight : to.clientWidth;
    const by = k.by === "line" ? LINE_PX : k.by === "page" ? Math.max(1, port2 * PAGE_FRACTION) : k.by === "half" ? Math.max(1, port2 / 2) : y ? to.scrollHeight : to.scrollWidth;
    const from = this.scrollDestinations.get(to) ?? { left: to.scrollLeft, top: to.scrollTop };
    const next = { ...from };
    const style2 = to.ownerDocument.defaultView.getComputedStyle(to);
    if (y) next.top = Math.max(0, Math.min(to.scrollHeight - to.clientHeight, from.top + k.sign * by));
    else {
      const span = to.scrollWidth - to.clientWidth;
      const [min, max] = style2.direction === "rtl" ? [-span, 0] : [0, span];
      next.left = Math.max(min, Math.min(max, from.left + k.sign * by));
    }
    if (style2.scrollBehavior === "smooth") this.scrollDestinations.set(to, next);
    else this.scrollDestinations.delete(to);
    to.scrollTo(next);
  }
  /** A key the program has, as xterm.js encoded it (`data`; null when it
   * cannot say, and the key goes through it). Its release follows. */
  toProgram(e, data) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "keydown" && this.host.command(e)) return;
    this.forwarded.add(e.code);
    if (data === null) this.host.key(e);
    else if (data) this.host.sendKey(data);
  }
  // --- Text fields (SPEC §10.2, §10.4) ------------------------------------
  /** An input's type, as the browser has it; the program's for a field
   * that is `text` while focused (`NO_CARET`). */
  inputType(el) {
    return el === this.masked ? (this.resolver.get(el, "type") ?? "").toLowerCase() : el.type;
  }
  /** Whether a text field has text selected. */
  selects(el) {
    if (isValueField(el)) return el.selectionStart !== el.selectionEnd;
    const sel = this.doc.getSelection();
    return !!sel && !sel.isCollapsed && el.contains(sel.anchorNode);
  }
  /**
   * A key in a text field, offered at most twice (SPEC §10.4). A key that
   * types no text is offered first as pressed, named from the DOM's event
   * by its physical key and its character (`pressNames`), before xterm.js
   * translates it (on a Mac, Option+ArrowLeft is ESC b to the program).
   * Otherwise it is named as the program would read it: from
   * what xterm.js would send the program for it, in the encoding the
   * program enabled, read as SPEC §10.4 says. The field's resolved keymap
   * says what the field does with each key. A key it leaves goes to the
   * program.
   */
  fieldKey(e, el, multiline) {
    if (this.host.browserKey(e)) return;
    const keymap = this.keymapOf(el, multiline ? "multiline" : "input");
    const cuts = this.selects(el) && !(el.localName === "input" && this.inputType(el) === "password");
    const lookup = (key) => {
      const use = keymap.lookup(key);
      return (use === "copy" || use === "cut") && !cuts ? null : use;
    };
    const named = typesNoText(e) ? pressNames(e).find((n) => keymap.binds(n)) : void 0;
    const first = named !== void 0 && lookup(named) !== null;
    const data = first ? "" : this.host.encodeKey(e);
    const keys = first ? [{ key: named, data: "" }] : named !== void 0 ? [{ key: named, data: data ?? "" }] : typedKeys(e, data);
    const uses = keys.map((k) => k.key === null ? null : lookup(k.key));
    const extend = keys.map((k) => k.key !== null && keymap.selects(k.key));
    if (uses.every((u) => u === null)) {
      const program = keys.some((k) => k.key !== null && keymap.program(k.key));
      if (!program && (this.axes && this.scrollKey(e) || this.menuKey(e, el))) return;
      this.toProgram(e, data);
      if (keys.some((k) => k.key !== null && keymap.prefix(k.key))) this.prefix = true;
      return;
    }
    const number4 = el.localName === "input" && this.inputType(el) === "number";
    if (keys.length === 1) {
      const [use, key] = [uses[0], keys[0].key];
      const typed = use === INSERT && !(number4 && !NUMBER_CHARS.test(keyText(key) ?? ""));
      const enter = use === "submit" && e.key === "Enter" && el.localName === "input";
      const paste = use === "paste" && first && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey;
      if (typed || enter || paste) {
        this.goal = null;
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    keys.forEach((k, i) => {
      const use = uses[i];
      if (use === null) {
        if (k.data) this.host.sendKey(k.data);
      } else if (use === INSERT) {
        const text = keyText(k.key) ?? "";
        if (text && (!number4 || NUMBER_CHARS.test(text))) this.edit(el, multiline, { kind: "type", text });
      } else if (use === "submit") {
        this.goal = null;
        this.commitField(el);
        submitFrom(el);
      } else if (use === "undo" || use === "redo") this.undo(el, use === "redo");
      else if (use === "copy") this.host.writeClipboard(this.selectedText());
      else if (use === "cut") this.cut(el);
      else if (use === "paste") this.pasteFrom(el, multiline);
      else this.edit(el, multiline, { kind: "action", action: use, extend: extend[i] });
    });
  }
  keymapOf(el, reader) {
    const own = (el ?? this.doc.body).getAttribute("data-keys") ?? "";
    const inner = [];
    for (let n = el ? el.parentElement : this.doc.body; n; n = n.parentElement) {
      const value = n.getAttribute("data-keys-inner");
      if (value !== null) inner.unshift(value);
    }
    return resolve(this.host.keys.platform, reader, own, ...inner);
  }
  /** Does an action in a field, or types text in it. */
  edit(el, multiline, what) {
    if (what.kind === "action" && MULTILINE_ACTIONS.has(what.action) && !multiline) return;
    if (el.localName === "input" || el.localName === "textarea") this.editValue(el, multiline, what);
    else this.editHost(el, what);
  }
  /** An input's or a textarea's value: the action's plan, applied with
   * the editing commands, so that the browser sends `input` (and `change`
   * when focus leaves) as for typing. */
  editValue(el, multiline, what) {
    const cl = chars(el.value);
    const at2 = [0];
    for (const c of cl) at2.push(at2[at2.length - 1] + c.length);
    const index = (cu) => {
      let i = 0;
      while (i < cl.length && at2[i + 1] <= cu) i++;
      return i;
    };
    const start = index(el.selectionStart ?? el.value.length);
    const end = index(el.selectionEnd ?? el.value.length);
    const caret = el.selectionDirection === "backward" ? start : end;
    if (what.kind === "type") {
      this.goal = null;
      this.replace(el, at2[start], at2[end], what.text, "typing");
      return;
    }
    const action = what.action;
    const run = action === "newline" ? "typing" : action === "delete-char-backward" || action === "delete-char-forward" ? "deleting" : null;
    if (run === null) {
      const h = this.histories.get(el);
      if (h) h.run = null;
    }
    const password = el.localName === "input" && this.inputType(el) === "password";
    const text = { chars: cl, start, end, caret, multiline, password };
    const g = this.goal;
    const goal = ROW_ACTIONS.has(action) && g && g.el === el && g.caret === caret ? g.x : null;
    const rows = multiline && ROW_ACTIONS.has(action) ? this.textareaRows(el, cl) : null;
    const p = plan(text, action, rows, goal, what.extend);
    this.goal = p.kind === "move" && p.goal !== void 0 ? { el, caret: p.to, x: p.goal } : null;
    if (p.kind === "move") {
      const a = p.anchor ?? p.to;
      el.setSelectionRange(at2[Math.min(a, p.to)], at2[Math.max(a, p.to)], a > p.to ? "backward" : "forward");
    } else if (p.kind === "replace") this.replace(el, at2[p.from], at2[p.to], p.text, run);
  }
  /** Replaces code units `from` to `to` of a field's value with `text`, the
   * caret after it, as typing does: an edit in the `run` for the field's
   * history (SPEC §10.2, undo). */
  replace(el, from, to, text, run) {
    this.flushCaret(el);
    const before = stateOf(el);
    el.setSelectionRange(from, to);
    if (from === to && !text) return;
    this.pending = { el, before, run };
    this.editing = true;
    try {
      const done2 = text ? this.doc.execCommand("insertText", false, text) : this.doc.execCommand("delete", false);
      if (done2) return;
      el.setRangeText(text, from, to, "end");
      const win = this.frame.contentWindow;
      el.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: text ? "insertText" : "deleteContent", data: text || null }));
    } finally {
      this.editing = false;
      this.pending = null;
    }
  }
  /**
   * A textarea's rows as it lays them out (SPEC §10.2: a line that wraps is
   * several rows): a hidden copy of its text, wrapped as it wraps, with
   * every character in an element of its own, measured where each
   * position is. The place along a row is a position's x.
   */
  textareaRows(el, cl) {
    const win = this.frame.contentWindow;
    const cs = win.getComputedStyle(el);
    const copy = this.doc.createElement("hotty-rows");
    for (const p of LAYOUT_STYLES) copy.style.setProperty(p, cs.getPropertyValue(p));
    const width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    Object.assign(copy.style, {
      display: "block",
      position: "absolute",
      left: "0px",
      top: "0px",
      visibility: "hidden",
      boxSizing: "content-box",
      width: `${Math.max(width, 1)}px`,
      height: "auto",
      border: "0",
      margin: "0"
    });
    const cells = [...cl, "\u200B"].map((c) => {
      const s = this.doc.createElement("hotty-c");
      s.style.cssText = "display:inline;margin:0;padding:0;border:0;font:inherit;letter-spacing:inherit";
      s.textContent = c;
      return s;
    });
    copy.append(...cells);
    this.doc.body.append(copy);
    const pos = cells.map((s) => {
      const r = s.getClientRects()[0] ?? s.getBoundingClientRect();
      return { x: r.left, y: Math.round(r.top) };
    });
    copy.remove();
    const tops = [...new Set(pos.map((p) => p.y))].sort((a, b) => a - b);
    const line = tops.length > 1 ? tops[1] - tops[0] : parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
    const shown = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const n = cl.length;
    return {
      page: Math.max(1, Math.round(shown / line)),
      move(from, by, goal) {
        const g = goal ?? pos[from].x;
        const r = tops.indexOf(pos[from].y) + by;
        if (r < 0) return { to: 0, goal: g };
        if (r >= tops.length) return { to: n, goal: g };
        let best = -1;
        for (let i = 0; i <= n; i++) {
          if (pos[i].y !== tops[r]) continue;
          if (best < 0 || Math.abs(pos[i].x - g) < Math.abs(pos[best].x - g)) best = i;
        }
        return { to: best, goal: g };
      }
    };
  }
  /**
   * An editing host (`contenteditable`): the actions with the selection's
   * own moves, a character at a time where they need to see the text, so
   * that words and lines are SPEC §10.2's, then the editing commands.
   */
  editHost(host, what) {
    this.goal = null;
    const sel = this.doc.getSelection();
    if (!sel || !sel.rangeCount) return;
    const d = this.doc;
    if (what.kind === "type") {
      d.execCommand("insertText", false, what.text);
      return;
    }
    const action = what.action;
    if (action === "newline") {
      d.execCommand("insertLineBreak", false);
      return;
    }
    if (action === "select-all") {
      sel.selectAllChildren(host);
      return;
    }
    const within = () => sel.focusNode !== null && host.contains(sel.focusNode);
    const next = (dir) => {
      const [an, ao, fn, fo] = [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
      sel.collapse(fn, fo);
      sel.modify("extend", dir, "character");
      const c = within() ? sel.toString() : "";
      sel.setBaseAndExtent(an, ao, fn, fo);
      return c;
    };
    const walk = (alter2, dir, go) => {
      for (let i = 0; i < 1e5; i++) {
        const c = next(dir);
        if (!c || !go(c)) return;
        sel.modify(alter2, dir, "character");
      }
    };
    const back = (alter2, unit) => {
      if (unit === "word") {
        walk(alter2, "backward", isSpace);
        walk(alter2, "backward", (c) => !isSpace(c));
      } else if (unit === "line") walk(alter2, "backward", (c) => !isBreak(c));
      else sel.modify(alter2, "backward", "character");
    };
    const forward = (alter2, unit) => {
      if (unit === "word") {
        walk(alter2, "forward", isSpace);
        walk(alter2, "forward", (c) => !isSpace(c));
      } else if (unit === "line") walk(alter2, "forward", (c) => !isBreak(c));
      else sel.modify(alter2, "forward", "character");
    };
    if (action.startsWith("delete-")) {
      if (sel.isCollapsed) {
        const unit = action.includes("word") ? "word" : action.includes("line") ? "line" : "char";
        if (action.endsWith("backward") || action.endsWith("start")) back("extend", unit);
        else forward("extend", unit);
      }
      if (!sel.isCollapsed) d.execCommand("delete", false);
      return;
    }
    const backward = ["char-backward", "word-backward", "line-start", "line-previous", "page-up", "input-start"].includes(action);
    const alter = what.extend ? "extend" : "move";
    if (!what.extend && !sel.isCollapsed) {
      if (backward) sel.collapseToStart();
      else sel.collapseToEnd();
      if (action === "char-backward" || action === "char-forward") return;
    }
    const by = { "char-backward": "char", "char-forward": "char", "word-backward": "word", "word-forward": "word", "line-start": "line", "line-end": "line" }[action];
    if (by) {
      if (backward) back(alter, by);
      else forward(alter, by);
      return;
    }
    if (action === "input-start" || action === "input-end") {
      sel.modify(alter, backward ? "backward" : "forward", "documentboundary");
      return;
    }
    if (ROW_ACTIONS.has(action)) {
      const rows = action.startsWith("page") ? Math.max(1, Math.round(host.clientHeight / (parseFloat(this.frame.contentWindow.getComputedStyle(host).lineHeight) || 16))) : 1;
      for (let i = 0; i < rows; i++) {
        const [fn, fo] = [sel.focusNode, sel.focusOffset];
        sel.modify(alter, backward ? "backward" : "forward", "line");
        if (sel.focusNode === fn && sel.focusOffset === fo) {
          sel.modify(alter, backward ? "backward" : "forward", "documentboundary");
          return;
        }
      }
    }
  }
  /** A field that hides its caret (`NO_CARET`) is `text` while focused:
   * from the press that focuses it, so that the caret lands where the
   * press does, or from the focus. */
  maskField(target, focusing) {
    const el = target;
    if (!el || el.nodeType !== 1 || el.localName !== "input" || el === this.masked || this.detachedState) return;
    const type = (this.resolver.get(el, "type") ?? "").toLowerCase();
    if (!NO_CARET.has(type) || el.disabled) return;
    this.unmaskField();
    this.masked = el;
    this.resolver.mask(el, "type", "text");
    if (!el.hasAttribute("inputmode")) this.resolver.setOwn(el, "inputmode", type === "number" ? "decimal" : "email");
    if (focusing) el.setSelectionRange(this.tabbing ? 0 : el.value.length, el.value.length);
  }
  unmaskField() {
    const el = this.masked;
    if (!el) return;
    this.masked = null;
    this.resolver.removeOwn(el, "inputmode");
    this.resolver.unmask(el, "type");
  }
  /**
   * A key a browser scrolls with, in a document that scrolls (SPEC §5.3):
   * it scrolls the innermost box, from the focused element outward (from
   * the root when none is), that can still move that way. Where none can,
   * the key goes on to the program, as every key the surface does not use
   * does (§10.2), unless `overscroll-behavior` stops it. The addon scrolls
   * the box itself: the browser's own action could be the focused
   * element's instead (a radio button's arrows, a number field's).
   */
  scrollKey(e) {
    const k = keyScroll(e);
    if (!k) return false;
    const to = this.scroller(this.focusedControl(), k.axis, k.sign);
    if (to === "terminal") return false;
    e.preventDefault();
    if (to === "stop") return true;
    this.scrollBox(to, k);
    return true;
  }
  forward(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "keydown" && this.host.command(e)) return;
    this.forwarded.add(e.code);
    this.host.key(e);
  }
  /** The release of a key the program had: the program hears it too, if it
   *  asked the terminal for releases (SPEC §10.3). */
  onKeyUp(e) {
    if (!this.forwarded.delete(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    this.host.key(e);
  }
  // --- Drags (SPEC §9.1) ----------------------------------------------------
  /**
   * A press of a mouse's or a pen's primary button on an element with
   * `drag` in its `data-on` (the nearest, from the pressed one outward, and
   * only if it has an id) starts a drag. The surface then holds the pointer
   * until the release: captured by its root element, which no delta
   * replaces, so every move comes here wherever it is (over the cells,
   * another surface, or outside the page), and nothing else hears it.
   */
  onDragDown(e) {
    if (this.detachedState || e.pointerType === "touch" || e.button !== 0 || !e.isPrimary) return;
    let start = null;
    for (const n of e.composedPath()) {
      if (isElement(n) && listens(n, "drag")) {
        start = n;
        break;
      }
    }
    if (start) this.startDrag(start, e);
  }
  startDrag(start, e, button) {
    const id = start.getAttribute("id");
    if (!id) return;
    const [c, r] = this.cellOf(e);
    const mods = modsOf2(e);
    const d = { pointer: e.pointerId, button, start: id, steps: stepsOf(start), target: id, c, r, mods, step: {}, tstep: {}, clicks: 1, ...this.feedbackFor(start, e.clientX, e.clientY, e.timeStamp, pressureOf(e)) };
    d.step = this.stepIn(d, e.clientX, e.clientY);
    d.path = this.pathFor(start, d, e.timeStamp, e.pointerType === "pen");
    this.drag = d;
    this.emit("dragstart", id, { c, r, mods, button, ...d.step }, this.mark(d.part));
    if (d.part) this.hold.move(d.part, 0, 0);
    this.capture(e);
  }
  /** What a drag of `el` that began at (x, y), time `t`, keeps for what
   * the host shows of it (SPEC §9.11): nothing but its motion where the
   * surface is not paced. */
  feedbackFor(el, x, y, t, pressure = null) {
    const motion = new Motion(x, y, t);
    if (!this.feeds()) return { motion, part: null, release: null, geometry: null, aim: null };
    const release = parseRelease(el.getAttribute("data-release"));
    const rect2 = el.getBoundingClientRect();
    const geometry = this.geometry(el, rect2, release);
    const ink = el.hasAttribute("data-ink") ? new Ink(el, this.frame, this.host.speaks013() && el.getAttribute("data-ink") === "variable") : null;
    ink?.add(x, y, t, pressure);
    const aims = (release?.kind === "dismiss" || release?.kind === "snap") && listens(el, AIM);
    return {
      motion,
      part: this.hold.start(el, "drag", release?.kind === "grid" ? release.n : 0, ink),
      release,
      geometry,
      aim: aims ? settle(release, [0, 0], [0, 0], geometry).to : null
    };
  }
  geometry(el, box, release) {
    const root = this.doc.documentElement;
    return {
      box: { left: box.left, top: box.top, width: box.width, height: box.height },
      surface: { width: root.clientWidth, height: root.clientHeight },
      root: rootScale(el),
      value: release?.kind === "snap" ? this.doc.defaultView.getComputedStyle(el).getPropertyValue(release.prop) : ""
    };
  }
  /** Whether the host shows what moves here (SPEC §9.11). */
  feeds() {
    return this.host.speaks012() && this.host.paced(this.name);
  }
  mark(part) {
    return part ? this.hold.mark(part) : void 0;
  }
  /** A position the platform reported of a drag under way. */
  follow(d, x, y, t, pressure = null) {
    d.motion.add(x, y, t);
    d.part?.ink?.add(x, y, t, pressure);
  }
  /** After the events of a move at time `t`: where the element shows, and
   * where a release would take it, if that changed. */
  showDrag(d, t, dragged) {
    const translation = d.motion.translation();
    if (d.part) this.hold.move(d.part, ...translation);
    if (d.aim === null) return;
    const { to } = settle(d.release, translation, d.motion.velocity(t), d.geometry);
    if (to === void 0 || to === d.aim) return;
    d.aim = to;
    this.emit(AIM, d.start, { to }, this.mark(d.part), dragged);
  }
  /** A drag let go at time `t`: what its `dragend` says of it, and where it
   * settles. */
  letGo(d, t) {
    const translation = d.motion.translation();
    const velocity = d.motion.velocity(t);
    const settled = d.release ? settle(d.release, translation, velocity, d.geometry) : void 0;
    const moved = this.host.speaks012() ? { translation: floats(translation), velocity: floats(velocity) } : {};
    return { detail: { ...moved, to: settled?.to }, settled };
  }
  capture(e) {
    try {
      this.doc.documentElement.setPointerCapture(e.pointerId);
    } catch {
    }
  }
  /** A move during a drag (`moveDrag`): a precise one keeps every point
   * the browser coalesced into it. */
  onDragMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    for (const p of coalesced(e)) {
      this.follow(d, p.clientX, p.clientY, p.timeStamp, pressureOf(p));
      if (d.path) this.addPoint(d, p.clientX, p.clientY, p.timeStamp, p.pressure);
    }
    this.showDrag(d, e.timeStamp, this.moveDrag(d, e.clientX, e.clientY, modsOf2(e)));
  }
  /** A drag of `start` is precise where it has `path` in its `data-on`
   * and steps, in a 0.11 session (SPEC §9.1): its points count from the
   * press at `t0`, and a pen's carry its pressure. */
  pathFor(start, d, t0, pen2) {
    if (!d.steps || !listens(start, "path")) return void 0;
    return { t0, pts: [], pressure: pen2 ? [] : null, ms: 0, last: null };
  }
  /** A point of a precise drag, at (x, y) of the document, at time `t` on
   * the press's clock: its step, 0 on an axis without steps. */
  addPoint(d, x, y, t, pressure) {
    const p = d.path;
    if (!p) return;
    const step2 = this.stepIn(d, x, y);
    p.ms = Math.max(Math.round(t - p.t0), p.ms, 0);
    p.pts.push([step2.x ?? 0, step2.y ?? 0, p.ms]);
    p.pressure?.push(Math.min(Math.max(pressure ?? 0, 0), 1));
    p.last = [step2.x ?? 0, step2.y ?? 0];
  }
  /** A release at (x, y) at time `t`: a point where it moved since the
   * last one. */
  releasePoint(d, x, y, t, pressure) {
    const p = d.path;
    if (!p) return;
    const step2 = this.stepIn(d, x, y);
    if (p.last && p.last[0] === (step2.x ?? 0) && p.last[1] === (step2.y ?? 0)) return;
    this.addPoint(d, x, y, t, pressure);
  }
  /** The points a precise drag's event carries, those since the event
   * before, which it takes. */
  takePath(d) {
    const p = d.path;
    if (!p) return {};
    const out = { pts: p.pts, pressure: p.pressure?.length === p.pts.length && p.pts.length ? p.pressure.map(float) : void 0 };
    p.pts = [];
    if (p.pressure) p.pressure = [];
    return out;
  }
  /** The pointer or the finger of a drag moved to (x, y) of the document:
   * an event each time its target changes, while it has none each time its
   * cell does, and each time its step does (SPEC §9.1); one for a move that
   * changes more than one. */
  moveDrag(d, x, y, mods) {
    const [c, r] = this.cellAt(x, y);
    const t = this.dragTarget(this.elementAtPoint(x, y, c, r));
    const target = t?.getAttribute("id") ?? "";
    const step2 = this.stepIn(d, x, y);
    const tstep = stepInTarget(t, x, y);
    const news = target !== d.target || target === "" && (c !== d.c || r !== d.r) || step2.x !== d.step.x || step2.y !== d.step.y || tstep.tx !== d.tstep.tx || tstep.ty !== d.tstep.ty;
    if (news) {
      this.emit("drag", target, { c, r, mods, finger: this.fingerOf(d), ...step2, ...tstep, ...this.takePath(d) }, this.mark(d.part));
    }
    Object.assign(d, { target, c, r, mods, step: step2, tstep });
    return news;
  }
  /**
   * Where (x, y) of the document is in the element a drag started on, in
   * its steps (SPEC §9.1): measured against its border box where the user
   * sees it now, wherever the point is, and as they last were once the
   * element has left the document. None when it has no steps.
   */
  stepIn(d, x, y) {
    const s = d.steps;
    if (!s) return {};
    if (!s.el.isConnected) return d.step;
    const box = s.el.getBoundingClientRect();
    const step2 = {};
    if (s.x) step2.x = stepAt(x - box.left, box.width, s.x);
    if (s.y) step2.y = stepAt(y - box.top, box.height, s.y);
    return step2;
  }
  /** The release ends the drag, wherever it is. Where it began, it is the
   * click it would have been without the drag; anywhere else, no click. */
  onDragUp(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer || e.button !== (d.button ?? 0)) return;
    this.drag = null;
    const [c, r] = this.cellOf(e);
    this.releasePoint(d, e.clientX, e.clientY, e.timeStamp, e.pressure);
    this.follow(d, e.clientX, e.clientY, e.timeStamp, pressureOf(e));
    this.endDrag(d, e.clientX, e.clientY, c, r, this.elementAt(e, c, r), modsOf2(e), e.timeStamp);
  }
  /** A drag released at (x, y) of the document, cell (c, r), over `at`:
   * `dragend`, then the click it is where it began (SPEC §9.1): where the
   * nearest element that opts in to drags is the one it started on, whatever
   * its target, a drop-only element inside it included. */
  endDrag(d, x, y, c, r, at2, mods, time) {
    const t = this.dragTarget(at2);
    const { detail, settled } = this.letGo(d, time);
    this.emit("dragend", t?.getAttribute("id") ?? "", { c, r, mods, finger: this.fingerOf(d), ...this.stepIn(d, x, y), ...stepInTarget(t, x, y), ...this.takePath(d), ...detail }, d.part ? this.hold.markEnd(d.part) : void 0);
    if (d.part) {
      const coast = d.release?.kind === "coast" ? coastFor(d.release.fast, d.motion.translation(), d.motion.velocity(time), time) : null;
      this.hold.release(d.part, settled, coast);
    }
    this.dragReleased = true;
    setTimeout(() => this.dragReleased = false, 0);
    if (d.button === void 0 && !d.held && at2 && this.draggedAt(at2) === d.start) this.reportClick(ancestry(at2), d.clicks, mods, [x, y]);
  }
  /** The browser took the pointer away before the release. */
  lostPointer(e) {
    if (e.pointerId === this.buttonHold?.down.pointerId && !this.buttonHold.released) this.buttonHold = null;
    if (this.drag && e.pointerId === this.drag.pointer) this.cancelDrag();
    if (e.pointerId === this.altPointer) this.altPointer = null;
  }
  /**
   * Ends a drag under way without a release (SPEC §9.1: its placement went
   * away, a new document came, or the pointer was lost): `dragend` with no
   * target, at the last cell and step the program heard of.
   */
  cancelDrag() {
    this.cutCoasts();
    this.cancelPointerDrag();
    this.cancelTouchDrag();
    this.endGesture(true);
  }
  /** Stops every coast where it is (SPEC §9.11): `coastcancel` says where.
   * Whether one was stopped. */
  cutCoasts() {
    const cut = this.hold.cut();
    for (const { el, translation, mark } of cut) {
      this.emit("coastcancel", el.getAttribute("id") ?? "", { translation: translation.map((n) => float(Math.round(n * 1e3) / 1e3)) }, mark);
    }
    return cut.length > 0;
  }
  /** `dragend` for a drag that ends with no release, which holds
   * nothing. */
  cutDrag(d, taken = false) {
    const { detail } = this.letGo(d, performanceNow(this.doc));
    this.emit("dragend", "", { c: d.c, r: d.r, mods: d.mods, finger: this.fingerOf(d), ...d.step, ...this.cutShort(), ...this.takePath(d), ...detail });
    if (!d.part) return;
    if (!taken) return this.hold.drop(d.part);
    this.hold.release(d.part);
    this.takenOver.push(d.part);
  }
  /** Ends a mouse's or a pen's drag under way (`cancelDrag`). */
  cancelPointerDrag() {
    if (this.buttonHold) this.buttonHold.element = void 0;
    const d = this.drag;
    if (!d) return;
    this.releaseDrag();
    this.cutDrag(d);
  }
  /** Ends a drag under way, silently (a detached or deleted surface). */
  dropDrag() {
    this.dropTouchDrag();
    if (this.gest?.raf) this.frame.contentWindow?.cancelAnimationFrame(this.gest.raf);
    if (this.gest?.part) this.hold.drop(this.gest.part);
    this.gest = null;
    if (this.drag?.part) this.hold.drop(this.drag.part);
    this.releaseDrag();
  }
  /** The pointer of a drag under way is let go of. */
  releaseDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    try {
      if (this.doc.documentElement.hasPointerCapture(d.pointer)) this.doc.documentElement.releasePointerCapture(d.pointer);
    } catch {
    }
  }
  /** The surface's cell under the pointer, from its top left (the frame's
   * origin), counting on past its edges. */
  cellOf(e) {
    return this.cellAt(e.clientX, e.clientY);
  }
  /** The element under the pointer, if it is in the window (SPEC §5.2). */
  elementAt(e, c, r) {
    return this.elementAtPoint(e.clientX, e.clientY, c, r);
  }
  /** A drag's target, t: the nearest element with an id and `drag` or
   * `drop` in its `data-on`, from `el` outward; null where there is none. */
  dragTarget(el) {
    for (let n = el; n; n = n.parentElement) {
      if (n.getAttribute("id") && (listens(n, "drag") || listens(n, "drop"))) return n;
    }
    return null;
  }
  /** What a drag would name at a cell's centre (SPEC §9.7), in this
   * document regardless of anything drawn above it. Changes no state. */
  hit(c, r) {
    if (!this.placed || !this.shown) return {};
    const x = (c + 0.5) * this.cellW;
    const y = (r + 0.5) * this.cellH;
    const t = this.dragTarget(this.elementAtPoint(x, y, c, r));
    return t ? { t: t.getAttribute("id"), ...stepInTarget(t, x, y) } : {};
  }
  /** The id of the nearest element with an id and `drag` in its `data-on`,
   * from `el` outward: a drag that ends where this is the element it began
   * on is a click (SPEC §9.1). "" where there is none. */
  draggedAt(el) {
    for (let n = el; n; n = n.parentElement) {
      const id = n.getAttribute("id");
      if (id && listens(n, "drag")) return id;
    }
    return "";
  }
  // --- Touch drags (SPEC §9.1) ----------------------------------------------
  /**
   * Where a touch that has just gone past the slop, scrolling by dx, dy so
   * far, goes. A drag, where the touched element opts in and the
   * touch-action that counts for it allows no pan along the touch's first
   * move (the larger delta; a tie pans). Otherwise a pan, as §5.3 and §9
   * have it, whatever touch-action says: where the browser would pan the
   * document but the document's touch-action stops it, the surface scrolls
   * the box itself.
   */
  claimTouch(dx, dy, e, begin, finger, at2) {
    const el = targetElement(begin.target);
    const pans = this.allowedPans(el);
    if (this.blocks(pans, dx, dy) && this.touchDragStart(e, begin, finger, at2)) return "drag";
    if (this.engagedForHold) return false;
    this.touchTarget = el;
    this.touchRoutes = {};
    if (this.relayed) return true;
    if (this.snapsNatively(el, ...mainAxis(dx, dy), pans)) return false;
    return !this.host.pageScrolls || !this.axes || !pans.x || !pans.y || typeof this.scroller(el, ...mainAxis(dx, dy)) === "string";
  }
  /** Whether a touch on `el` that first moves `delta` along `axis` pans a
   * box that snaps, with room that way, where the browser may pan it. */
  snapsNatively(el, axis, delta, pans) {
    if (!(this.axes & (axis === "y" ? 1 : 2)) || !pans[axis]) return false;
    const box = this.scroller(el, axis, delta);
    if (typeof box === "string") return false;
    const type = box.ownerDocument.defaultView.getComputedStyle(box).scrollSnapType;
    return type !== "" && type !== "none";
  }
  /** A finger beside others drags where a first finger would;
   * it never pans. */
  claimTouchDrag(dx, dy, e, begin, finger, at2) {
    const el = targetElement(begin.target);
    return this.blocks(this.allowedPans(el), dx, dy) && this.touchDragStart(e, begin, finger, at2);
  }
  /** Where the page scrolls: whether a touch is the surface's to decide.
   * One on an element a long press drags is, for that long press alone. */
  engages(e) {
    this.engagedForHold = false;
    if (this.relayed) return true;
    if (!this.axes && this.inScroller(e.target) || !this.pansFreely(e.target)) return true;
    return this.engagedForHold = !this.detachedState && !e.altKey && !!this.holdTarget(e.composedPath());
  }
  /** The element a long press of a touch along `path` drags (SPEC §9.1):
   * the nearest with `drag` in its `data-on`, where it has an id and
   * `hold` in its `data-drag`, and no element with `contextmenu` is
   * nearer. A 0.11 session reads no `data-drag`. */
  holdTarget(path) {
    if (!this.host.speaks012()) return void 0;
    for (const el of path) {
      if (!isElement(el)) continue;
      if (listens(el, "drag")) return el.getAttribute("id") && dragsOn(el, "hold") ? el : void 0;
      if (listens(el, "contextmenu")) return void 0;
    }
    return void 0;
  }
  /** Whether a first move of dx, dy goes no way the touch-action pans: a
   * tie pans, but only where a pan is allowed at all, so a touch-action
   * that allows none drags every way (SPEC §9.1). */
  blocks(pans, dx, dy) {
    return panBlocked(pans, dx, dy) || !pans.x && !pans.y;
  }
  /** Whether the touch-action that counts at `target` allows every pan. */
  pansFreely(target) {
    const p = this.allowedPans(targetElement(target));
    return p.x && p.y;
  }
  /**
   * The pans the document's touch-action allows a touch on `el`, as Pointer
   * Events determine them: its own, with its ancestors' up to the nearest
   * element that scrolls (SPEC §5.3), both included. The root's is the
   * document's only where it differs from the host's (`rootTouchAction`),
   * which is there for the browser's own panning.
   */
  allowedPans(el) {
    let x = true;
    let y = true;
    const root = this.doc.documentElement;
    const host = rootTouchAction(this.axes, this.host.pageScrolls);
    for (let n = el; n; n = n.parentElement) {
      const s = n.ownerDocument.defaultView.getComputedStyle(n);
      const value = n === root && s.touchAction === host ? "auto" : s.touchAction;
      const [px2, py] = touchPans(value);
      x &&= px2;
      y &&= py;
      if (n !== root && this.scrolls(s)) break;
    }
    return { x, y };
  }
  /** Whether an element with this style scrolls (SPEC §5.3): its overflow is
   * `auto` or `scroll` along an axis the document asked to scroll. */
  scrolls(s) {
    return !!(this.axes & 1) && /auto|scroll/.test(s.overflowY) || !!(this.axes & 2) && /auto|scroll/.test(s.overflowX);
  }
  /**
   * A touch becomes a drag (SPEC §9.1), if it can: one that began without
   * Alt and was not held still past a long press, on an element that opts
   * in and has an id, in a surface not detached. It presses at this moment
   * as a mouse does: `press`, then `dragstart`, both for where it began,
   * then what the press causes; then a `drag` if the finger is by now over
   * another element. `held`: the long press itself began it.
   */
  touchDragStart(e, begin, finger, at2, held2 = false) {
    if (this.detachedState || begin.altKey || !held2 && e.timeStamp - begin.time >= LONG_PRESS_MS) return false;
    const el = targetElement(begin.target);
    let start = null;
    for (let n = el; n; n = n.parentElement) {
      if (listens(n, "drag")) {
        start = n;
        break;
      }
    }
    const id = start?.getAttribute("id");
    if (!id) return false;
    this.cancelPointerDrag();
    this.dropTouchDrag(finger);
    const [c, r] = this.cellAt(begin.x, begin.y);
    const mods = modsOf2(begin);
    this.via = "touch";
    this.reportPress(e, el, [begin.x, begin.y]);
    const d = { pointer: NaN, finger, held: held2, start: id, steps: stepsOf(start), target: id, c, r, mods, step: {}, tstep: {}, clicks: 1, ...this.feedbackFor(start, begin.x, begin.y, begin.time) };
    d.step = this.stepIn(d, begin.x, begin.y);
    d.path = this.pathFor(start, d, begin.time, false);
    this.touchDrags.set(finger, d);
    this.emit("dragstart", id, { c, r, mods, finger: this.fingerOf(d), ...d.step }, this.mark(d.part));
    this.pressAt(e);
    this.followTouch(d, at2, e.timeStamp);
    this.addPoint(d, at2.x, at2.y, e.timeStamp);
    this.showDrag(d, e.timeStamp, this.moveDrag(d, at2.x, at2.y, modsOf2(e)));
    return true;
  }
  /** A touch drag's finger moved to (x, y) of the document: as a pointer's
   * move (`moveDrag`). */
  touchDragMove(finger, at2, e) {
    const d = this.touchDrags.get(finger);
    if (!d) return;
    this.followTouch(d, at2, e.timeStamp);
    this.addPoint(d, at2.x, at2.y, e.timeStamp);
    this.showDrag(d, e.timeStamp, this.moveDrag(d, at2.x, at2.y, modsOf2(e)));
  }
  /** `follow` for a finger at `at`: through what its pointer reported since
   * last taken, where that is known. */
  followTouch(d, at2, t) {
    for (const track of this.tracks.values()) {
      if (Math.abs(track.x - at2.x) > 1.5 || Math.abs(track.y - at2.y) > 1.5) continue;
      for (const p of track.queue.splice(0)) this.follow(d, p.x, p.y, p.t);
      break;
    }
    this.follow(d, at2.x, at2.y, t);
  }
  /** A touch drag's finger lifted at (x, y): as a pointer's release
   * (`onDragUp`), a click where it began. */
  touchDragEnd(finger, at2, e) {
    const d = this.touchDrags.get(finger);
    if (!d) return;
    this.touchDrags.delete(finger);
    const [c, r] = this.cellAt(at2.x, at2.y);
    this.releasePoint(d, at2.x, at2.y, e.timeStamp);
    this.follow(d, at2.x, at2.y, e.timeStamp);
    this.via = "touch";
    this.endDrag(d, at2.x, at2.y, c, r, this.elementAtPoint(at2.x, at2.y, c, r), modsOf2(e), e.timeStamp);
  }
  /** A dragend that no release made: `cut`, so a program can tell it from
   * a release off every element (SPEC §9.1). */
  cutShort() {
    return { cut: true };
  }
  /** A touch drag's finger; none for a mouse's or a pen's. */
  fingerOf(d) {
    return d.finger;
  }
  /** A touch drag ends early: `dragend` with no target, at the last cell
   * and step the program heard of; every one without a finger. */
  /** `gesture`: a gesture takes the drag over, and holds what it shows. */
  cancelTouchDrag(finger, gesture = false) {
    for (const [f, d] of [...this.touchDrags]) {
      if (finger !== void 0 && f !== finger) continue;
      this.touchDrags.delete(f);
      this.cutDrag(d, gesture);
    }
  }
  dropTouchDrag(finger) {
    for (const [f, d] of [...this.touchDrags]) {
      if (finger !== void 0 && f !== finger) continue;
      this.touchDrags.delete(f);
      if (d.part) this.hold.drop(d.part);
    }
  }
  /** A finger beside others lifted before the slop: a tap, a press
   * and the click of what it touched, which the browser makes none of. */
  touchTap(at2, e, begin) {
    if (this.detachedState || begin.altKey) return;
    const [c, r] = this.cellAt(at2.x, at2.y);
    const el = this.elementAtPoint(at2.x, at2.y, c, r);
    if (!el) return;
    this.via = "touch";
    this.reportPress(e, el, [at2.x, at2.y]);
    this.reportClick(ancestry(el), 1, modsOf2(begin), [at2.x, at2.y]);
  }
  // --- Gestures (SPEC §9) ------------------------------------------------
  /** The element two fingers make a gesture on (SPEC §9.8): the nearest
   * with `gesture` in its `data-on`, from where the first touched outward,
   * if it has an id and the second touched inside it too. */
  gestureFor(a, b) {
    if (this.detachedState || a.altKey) return null;
    const n = nearestWith(a.target, "gesture");
    const bEl = targetElement(b.target);
    if (!n?.getAttribute("id") || !bEl || !n.contains(bEl)) return null;
    return n;
  }
  /** Where the fingers' centre is: its cell, and its step in the element's
   * box where it has data-steps. */
  gestureAt(g, x, y) {
    const [c, r] = this.cellAt(x, y);
    const out = { c, r };
    const s = g.steps;
    if (s && g.el.isConnected) {
      const box = g.el.getBoundingClientRect();
      if (s.x) out.x = stepAt(x - box.left, box.width, s.x);
      if (s.y) out.y = stepAt(y - box.top, box.height, s.y);
    }
    return out;
  }
  /** `by`, a distance as drawn, in `el`'s CSS pixels: less the root's
   * scale. */
  unscaled(el, by) {
    const [x, y] = rootScale(el);
    return [by[0] / x, by[1] / y];
  }
  /** `el`'s border box as the document lays it out, before any transform of
   * its own: the frame `transform-origin` counts in. */
  layoutRect(el) {
    const style2 = el.style;
    if (!style2) return el.getBoundingClientRect();
    return this.live.lifted(() => {
      const saved = el.getAttribute("style");
      style2.setProperty("transition", "none", "important");
      for (const p of ["transform", "translate", "scale", "rotate"]) style2.setProperty(p, "none", "important");
      const rect2 = el.getBoundingClientRect();
      for (const p of ["transform", "translate", "scale", "rotate"]) style2.removeProperty(p);
      el.getBoundingClientRect();
      if (saved === null) el.removeAttribute("style");
      else el.setAttribute("style", saved);
      return rect2;
    });
  }
  gestureStart(el, points, e) {
    this.endGesture(true);
    const id = el.getAttribute("id") ?? "";
    const tf = transform(points);
    const travel = [0, 0];
    const box = this.layoutRect(el);
    const part = this.feeds() ? this.hold.start(el, "gesture") : null;
    const origin = [tf.cx - box.left, tf.cy - box.top];
    if (part) part.origin = origin;
    const g = { el, id, steps: stepsOf(el), mods: modsOf2(e), d0: tf.spread || 1, a0: tf.angle, scale0: 1, angle0: 0, fingers: points.length, lastAngle: tf.angle, part, origin, travel0: travel, centre0: [tf.cx, tf.cy], travel, now: {}, sent: "", raf: 0 };
    this.gest = g;
    this.via = "touch";
    const at2 = this.gestureAt(g, tf.cx, tf.cy);
    g.now = { scale: float(1), rotation: float(0), fingers: points.length, ...at2 };
    if (g.part) this.hold.transform(g.part, 1, 0, ...travel);
    g.sent = JSON.stringify([1, 0, at2]);
    this.emit("gesturestart", id, { ...at2, fingers: points.length, mods: g.mods }, this.mark(g.part));
  }
  /** The fingers moved: the transform since the start, sent at most once a
   * frame. A finger that joins or leaves starts the count again from the
   * transform reached, so nothing jumps. */
  gestureMove(points) {
    const g = this.gest;
    if (!g) return;
    const tf = transform(points);
    const now = g.now;
    if (points.length !== g.fingers) {
      g.scale0 = now.scale?.value ?? 1;
      g.angle0 = now.rotation?.value ?? 0;
      g.d0 = tf.spread || 1;
      g.a0 = tf.angle;
      g.lastAngle = tf.angle;
      g.fingers = points.length;
      g.travel0 = g.travel;
      g.centre0 = [tf.cx, tf.cy];
    }
    g.travel = [g.travel0[0] + tf.cx - g.centre0[0], g.travel0[1] + tf.cy - g.centre0[1]];
    g.angle0 += turn(g.lastAngle, tf.angle);
    g.lastAngle = tf.angle;
    g.a0 = tf.angle;
    const scale = Math.round(g.scale0 * (tf.spread / g.d0) * 1e3) / 1e3;
    const angle = Math.round(g.angle0 * 10) / 10;
    const at2 = this.gestureAt(g, tf.cx, tf.cy);
    g.now = { scale: float(scale), rotation: float(angle), fingers: points.length, ...at2 };
    if (g.part) this.hold.transform(g.part, scale, angle, ...g.travel);
    const key = JSON.stringify([scale, angle, at2, points.length]);
    if (key === g.sent || g.raf) return;
    const win = this.frame.contentWindow;
    if (!win) return;
    g.raf = win.requestAnimationFrame(() => {
      g.raf = 0;
      if (this.gest !== g) return;
      const k = JSON.stringify([g.now.scale.value, g.now.rotation.value, { c: g.now.c, r: g.now.r, x: g.now.x, y: g.now.y }, g.now.fingers]);
      if (k === g.sent) return;
      g.sent = k;
      this.emit("gesture", g.id, g.now, this.mark(g.part));
    });
  }
  /** What `gestureend` tells the pacer: it ends the gesture's part and the
   * drags it took over. */
  markGesture(own) {
    const parts = [...this.takenOver, ...own];
    if (!parts.length) return void 0;
    const marks = parts.map((p) => this.hold.markEnd(p));
    return (count) => marks.forEach((mark) => mark(count));
  }
  /** A gesture's detail with its turn by the session's name for it. */
  turnNamed({ rotation, ...rest2 }) {
    return { ...rest2, [this.host.speaks012() ? "rotation" : "angle"]: rotation };
  }
  /** The gesture ends: fewer than two fingers, or what ends a drag early. */
  endGesture(cut = false) {
    const g = this.gest;
    if (!g) return;
    this.gest = null;
    if (g.raf) this.frame.contentWindow?.cancelAnimationFrame(g.raf);
    const pair = (v) => v.map((n) => float(Math.round(n * 100) / 100));
    const snaps = g.part && !cut ? parseZoom(g.el.getAttribute("data-zoom")) : null;
    const zoom = snaps?.snaps.length ? snaps : null;
    let to;
    const value = zoom && this.doc.defaultView.getComputedStyle(g.el).getPropertyValue(zoom.prop);
    const settled = !g.part || cut ? null : this.hold.zoom(g.el, zoom && ((scale) => {
      const notch = settleZoom(zoom, value, scale);
      to = notch.to;
      return notch.scale;
    }));
    const held2 = [...g.part ? [g.part] : [], ...settled ? [settled] : []];
    const moved = this.host.speaks012() ? { translation: pair(g.travel), origin: pair(this.unscaled(g.el, g.origin)) } : {};
    this.emit("gestureend", g.id, { ...this.turnNamed(g.now), ...moved, to }, this.markGesture(held2));
    const parts = [...this.takenOver.splice(0), ...held2];
    for (const part of parts) {
      if (cut) this.hold.drop(part);
      else this.hold.release(part);
    }
  }
  /** The surface's cell at (x, y) of the document, counting on past its
   * edges. */
  cellAt(x, y) {
    return [Math.floor(x / this.cellW), Math.floor(y / this.cellH)];
  }
  /** The element at (x, y) of the document, if cell (c, r) is in the
   * window (SPEC §5.2). */
  elementAtPoint(x, y, c, r) {
    const w = this.win;
    if (c < w.x || c >= w.x + w.w || r < w.y || r >= w.y + w.h) return null;
    return this.doc.elementFromPoint(x, y);
  }
  // --- Hover and move (SPEC §9.4) -------------------------------------------
  /** `v` from a placement: turned on, the surface starts from out. */
  setHover(on) {
    if (on && !this.hoverOn) this.hoverHeard = null;
    this.hoverOn = on;
  }
  /**
   * The pointer, a mouse's or a pen's with no button held, is in the window
   * at (x, y) of the page: `hover` where the nearest element with an id
   * under it differs from what the program last heard (with `v`), and
   * `move` over an element with `move` in its `data-on` (a 0.11 session),
   * after `out` for the one it left. A release reports hover only: the
   * next move sends `move`.
   */
  pointerOver(pageX, pageY, e, release = false) {
    const box = this.frame.getBoundingClientRect();
    const x = pageX - box.left, y = pageY - box.top;
    const [c, r] = this.cellAt(x, y);
    const el = this.elementAtPoint(x, y, c, r);
    if (this.hoverOn && this.shown && !this.detachedState) {
      let t = "";
      for (let n = el; n; n = n.parentElement) {
        const id = n.getAttribute("id");
        if (id) {
          t = id;
          break;
        }
      }
      if (this.hoverHeard !== t) {
        this.hoverHeard = t;
        this.emit("hover", t, { c, r });
      }
    }
    if (release) return;
    const m = el && nearestWith(el, "move");
    const to = m?.getAttribute("id") ? m : null;
    if (this.moveIn && this.moveIn !== to) this.moveOut();
    this.moveIn = to;
    if (!to) return;
    this.lastMove = { x, y, pointer: e.pointerType || "mouse", mods: modsOf2(e) ?? 0 };
    this.sendMove();
  }
  /** `move` on the element the pointer is over, from `lastMove`. */
  sendMove() {
    const m = this.moveIn, at2 = this.lastMove;
    if (!m || !at2) return;
    const [c, r] = this.cellAt(at2.x, at2.y);
    this.emit("move", m.getAttribute("id") ?? "", { c, r, mods: at2.mods || void 0, ...this.stepOn(m, at2.x, at2.y), pointer: at2.pointer });
  }
  /** `move` with `out` on the element the pointer was over. */
  moveOut() {
    const m = this.moveIn;
    this.moveIn = null;
    this.lastMove = null;
    if (m) this.emit("move", m.getAttribute("id") ?? "", { out: true });
  }
  /** The window lost the pointer: `hover` out, if the program heard it in,
   * and `move` out. Hidden, or detached, it sends no hover, and the
   * program's view stays as it was. */
  pointerOut() {
    if (this.hoverOn && this.hoverHeard !== null && this.shown && !this.detachedState) {
      this.hoverHeard = null;
      this.emit("hover", "", { out: true });
    }
    this.moveOut();
  }
  /** A press on the window: `move` out, and with Alt, which takes the
   * pointer from it, `hover` out too. */
  pressedOn(alt) {
    if (alt) this.pointerOut();
    else this.moveOut();
  }
  /** The modifiers held changed to `mods` while the pointer is over an
   * element with `move`: it hears them. */
  modsChanged(mods) {
    if (!this.moveIn || !this.lastMove || this.lastMove.mods === mods) return;
    this.lastMove.mods = mods;
    this.sendMove();
  }
  // --- Where the pointer passes through (SPEC §9.3) -------------------------
  /**
   * Whether the surface takes the pointer at a point of its frame: CSS hit
   * testing finds an element there for it (SPEC §9.3). Where it finds none,
   * the browser still targets the root, so a root whose `pointer-events`
   * is `none` takes nothing.
   */
  takesPointer(x, y) {
    return this.takesAt(this.doc.elementFromPoint(x, y));
  }
  /** Whether an event's target, as the browser hit-tested it, is there for
   * the pointer. An event says so by its target, not its point: the window
   * may have moved since the browser picked it (a scroll that goes on). */
  takesAt(target) {
    const el = targetElement(target);
    if (!el) return false;
    if (el !== this.doc.documentElement) return true;
    return this.frame.contentWindow?.getComputedStyle(el).pointerEvents !== "none";
  }
  /** Whether a point in the page is in the window, which is shown. */
  under(x, y) {
    if (!this.shown) return false;
    const r = this.box.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  }
  /** Whether the surface takes the pointer at a point in the page. */
  takesPointerAt(x, y) {
    const r = this.frame.getBoundingClientRect();
    return this.takesPointer(x - r.left, y - r.top);
  }
  /** The window lets the pointer through, to what the browser finds below
   * it: another window, or the cells, whose terminal does with it what it
   * does over cells (SPEC §9.3). Off, it takes the pointer as any element. */
  passThrough(on) {
    const v = on ? "none" : "auto";
    if (this.box.style.pointerEvents !== v) this.box.style.pointerEvents = v;
  }
  /** Where the window is in the stack: its z, then its place in the layer. */
  get stackZ() {
    return Number(this.box.style.zIndex) || 0;
  }
  /**
   * A mouse's or a pen's press where the surface takes no pointer, which a
   * move before it did not already send below (a press with no move): the
   * cells', as a press with Alt is (`onAltDown`), any button. The surface
   * hears nothing of it, and the gesture is the cells' to its release
   * (the press decides, SPEC §9.3).
   */
  onThroughDown(e) {
    if (e.pointerType === "touch" || e.button < 0 || this.takesAt(e.target)) return false;
    this.cancelPointerDrag();
    this.dropAlt();
    this.pointerPress = true;
    this.altPointer = e.pointerId;
    this.altButton = e.button;
    this.onLeave(e);
    try {
      this.doc.documentElement.setPointerCapture(e.pointerId);
    } catch {
    }
    const [x, y] = this.toPage(e);
    this.host.cells("down", e, x, y, this.altButton);
    return true;
  }
  /**
   * A touch where the surface takes no pointer passes through it (SPEC
   * §9.3), to the topmost window below that takes the pointer there, or
   * else to the cells: its events go to that window (`touchFrom`) or to
   * the terminal's touch, and this surface hears nothing of it: no press,
   * click, focus or long press. Where it began decides, to its last
   * finger's lift. Registered before the surface's own touch listeners,
   * which it stops.
   */
  passTouches(d) {
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"]) {
      d.addEventListener(type, (ev) => {
        const e = ev;
        if (!e.isTrusted && this.relayed) return;
        if (type === "touchstart" && e.touches.length === e.changedTouches.length) this.endThrough();
        if (type === "touchstart" && !this.throughTouch) {
          const t = e.touches.length === 1 ? e.touches[0] : void 0;
          this.throughTouch = !!t && !this.takesAt(t.target);
          if (t && this.throughTouch) {
            const r = this.frame.getBoundingClientRect();
            this.throughTo = this.host.touchBelow(r.left + t.clientX, r.top + t.clientY, this);
          }
        }
        if (!this.throughTouch) return;
        e.stopImmediatePropagation();
        if (e.cancelable) e.preventDefault();
        if (this.throughTo) this.throughTo.touchFrom(e, this.frame);
        else this.host.touchCells(e, this.frame);
        if ((type === "touchend" || type === "touchcancel") && e.touches.length === 0) {
          this.throughTouch = false;
          this.throughTo = null;
        }
      }, { capture: true, passive: false });
    }
  }
  /** A touch that passes through this window ends here, unheard: the
   * window it went to loses it, as it loses one the browser cancels. */
  endThrough() {
    if (this.throughTouch) this.throughTo?.touchLost();
    this.throughTouch = false;
    this.throughTo = null;
  }
  /**
   * A touch's event from a window above this one, which takes no pointer
   * where the touch began, while this is the topmost below it that does
   * (SPEC §9.3). The browser sends the whole touch to the frame it landed
   * in, so it is made again here, at the same points of the page: the
   * touch event, on the element under the finger where it touched, with
   * the pointer event that comes before it, and after a lift the surface
   * did not cancel, the mouse events and the click a tap ends with
   * (`tapFrom`). From there it is this surface's touch, and what it does
   * with its own it does with this one: a tap, a long press, a pan, a
   * drag and a gesture. It pans by its own scroll alone, never the
   * browser's.
   */
  touchFrom(e, from) {
    const win = this.frame.contentWindow;
    if (!win || !this.frame.isConnected) return;
    const a = from.getBoundingClientRect();
    const b = this.frame.getBoundingClientRect();
    const r = this.relayed ??= { targets: /* @__PURE__ */ new Map(), first: -1, x: 0, y: 0, time: 0, far: false, many: false, cancelled: false, down: [] };
    const at2 = (t) => {
      const x = a.left + t.clientX - b.left;
      const y = a.top + t.clientY - b.top;
      let target = r.targets.get(t.identifier);
      if (!target) r.targets.set(t.identifier, target = this.doc.elementFromPoint(x, y) ?? this.doc.documentElement);
      return {
        identifier: t.identifier,
        target,
        clientX: x,
        clientY: y,
        pageX: x + win.scrollX,
        pageY: y + win.scrollY,
        screenX: t.screenX,
        screenY: t.screenY,
        radiusX: t.radiusX,
        radiusY: t.radiusY,
        rotationAngle: t.rotationAngle,
        force: t.force
      };
    };
    const changed = Array.from(e.changedTouches, at2);
    const touches = Array.from(e.touches, at2);
    const lead = changed[0];
    if (!lead) return;
    const start = e.type === "touchstart";
    if (r.first < 0) {
      if (!start) {
        this.relayed = null;
        return;
      }
      r.first = lead.identifier;
      r.x = a.left + e.changedTouches[0].clientX;
      r.y = a.top + e.changedTouches[0].clientY;
      r.time = win.performance.now();
    }
    r.down = touches;
    const keys = { shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey };
    const prevented = this.relay(win, e.type, changed, touches, r.first, keys);
    if (touches.length > 1) r.many = true;
    if (start && prevented) r.cancelled = true;
    if (e.type === "touchmove") {
      const t = Array.from(e.changedTouches).find((t2) => t2.identifier === r.first);
      if (t && Math.hypot(a.left + t.clientX - r.x, a.top + t.clientY - r.y) >= DRAG_SLOP) r.far = true;
    }
    if (start || e.type === "touchmove") return;
    for (const t of changed) r.targets.delete(t.identifier);
    if (touches.length) return;
    this.relayed = null;
    if (e.type === "touchend" && !r.many && !r.far && !r.cancelled && !prevented && win.performance.now() - r.time < LONG_PRESS_MS) {
      this.tapFrom(win, lead, keys);
    }
  }
  /** The window above that passed a touch through is gone, or never told
   * of the touch's end: it is cancelled here, as the browser cancels one. */
  touchLost() {
    const r = this.relayed;
    const win = this.frame.contentWindow;
    this.relayed = null;
    if (!r?.down.length || !win || !this.frame.isConnected) return;
    this.relay(win, "touchcancel", r.down, [], r.first, {});
  }
  /** One event of a touch made in this document (`touchFrom`): each
   * changed finger's pointer event, then the touch event, on the element
   * the first of them touched. Whether the touch event was cancelled. */
  relay(win, type, changed, touches, first, keys) {
    const init = { bubbles: true, cancelable: true, composed: true, ...keys };
    const kind = { touchstart: "pointerdown", touchmove: "pointermove", touchend: "pointerup", touchcancel: "pointercancel" }[type];
    const down = type === "touchstart" || type === "touchmove";
    for (const t of changed) {
      t.target.dispatchEvent(new win.PointerEvent(kind, {
        ...init,
        pointerId: RELAYED_POINTER + t.identifier,
        pointerType: "touch",
        isPrimary: t.identifier === first,
        button: type === "touchmove" ? -1 : 0,
        buttons: down ? 1 : 0,
        clientX: t.clientX,
        clientY: t.clientY,
        screenX: t.screenX,
        screenY: t.screenY
      }));
    }
    const ev = new win.Event(type, init);
    for (const [k, v] of Object.entries({ touches, targetTouches: touches, changedTouches: changed, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...keys })) {
      Object.defineProperty(ev, k, { value: v });
    }
    changed[0].target.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  /** The mouse events and the click the browser makes of a tap, for one it
   * made none of (`touchFrom`), on what is under the finger where it
   * lifted: the surface's press, focus and click follow from them as from
   * the browser's. */
  tapFrom(win, t, keys) {
    const el = this.doc.elementFromPoint(t.clientX, t.clientY);
    if (!el || !this.takesAt(el)) return;
    const now = win.performance.now();
    const last = this.relayedTap;
    const again = last && now - last.time < TAP_RUN_MS && Math.hypot(t.clientX - last.x, t.clientY - last.y) < 2 * DRAG_SLOP;
    const count = again ? last.count + 1 : 1;
    this.relayedTap = { x: t.clientX, y: t.clientY, time: now, count };
    const at2 = { bubbles: true, cancelable: true, composed: true, ...keys, detail: count, button: 0, clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY };
    el.dispatchEvent(new win.MouseEvent("mousedown", { ...at2, buttons: 1 }));
    el.dispatchEvent(new win.MouseEvent("mouseup", at2));
    el.dispatchEvent(new win.PointerEvent("click", { ...at2, pointerId: RELAYED_POINTER + t.identifier, pointerType: "touch", isPrimary: true }));
  }
  // --- Presses with Alt (SPEC §9.2) ---------------------------------------
  /**
   * A press of a mouse's or a pen's primary button with Alt held is the
   * program's: the addon replays it on the cells beneath, and the surface
   * hears nothing of it (no press, drag, click, focus or selection; its
   * mousedown is cancelled). It holds the pointer until the release, as a
   * drag does, so every move and the release go to the cells, wherever the
   * pointer is. Whether it is the program's is decided here, at the press:
   * Alt let go later changes nothing.
   */
  onAltDown(e) {
    if (e.pointerType === "touch" || e.button !== 0 || !e.altKey || !e.isPrimary) return false;
    this.cancelPointerDrag();
    this.dropAlt();
    this.pointerPress = true;
    this.altPointer = e.pointerId;
    this.altButton = e.button;
    this.onLeave(e);
    try {
      this.doc.documentElement.setPointerCapture(e.pointerId);
    } catch {
    }
    const [x, y] = this.toPage(e);
    this.host.cells("down", e, x, y, this.altButton);
    return true;
  }
  onAltMove(e) {
    if (e.pointerId !== this.altPointer) return false;
    const [x, y] = this.toPage(e);
    this.host.cells("move", e, x, y, this.altButton);
    return true;
  }
  onAltUp(e) {
    if (e.pointerId !== this.altPointer || e.button !== this.altButton) return false;
    this.dropAlt();
    this.altReleased = true;
    setTimeout(() => this.altReleased = false, 0);
    const [x, y] = this.toPage(e);
    this.host.cells("up", e, x, y, this.altButton);
    return true;
  }
  /** Ends such a gesture without a release: the frame goes away. */
  dropAlt() {
    const p = this.altPointer;
    if (p === null) return;
    this.altPointer = null;
    try {
      if (this.doc.documentElement.hasPointerCapture(p)) this.doc.documentElement.releasePointerCapture(p);
    } catch {
    }
  }
  /** A point of the frame's document in the page. */
  toPage(e) {
    const r = this.frame.getBoundingClientRect();
    return [r.left + e.clientX, r.top + e.clientY];
  }
  // --- Other buttons (SPEC §9) ---------------------------------------------
  buttonTarget(path, button, physical2 = false) {
    for (const el of path) {
      if (!isElement(el)) continue;
      if (button !== 2) {
        if (listens(el, "aux") && !this.isHyperlink(el)) return el;
      } else if (listens(el, "contextmenu") || physical2 && listens(el, "rightbutton")) {
        return el;
      }
    }
    return void 0;
  }
  /** Start a single-button hold. Chords arrive as later pointermoves. */
  buttonDown(e) {
    if (e.pointerType === "touch") return false;
    const controlClick = mac && e.button === 0 && e.ctrlKey && e.pointerType === "mouse" && !e.altKey;
    if (e.button === 0 && !controlClick) {
      this.buttonHold = { down: e, buttons: e.buttons, button: 0, route: e.altKey ? "cells" : "primary" };
      return false;
    }
    const button = controlClick ? 2 : e.button;
    if (button === 5 || button < 1) return false;
    if (button > 2 && !chromium) return true;
    const physical2 = e.pointerType === "mouse" && !controlClick;
    const path = e.composedPath();
    const element = this.detachedState || e.shiftKey || e.altKey ? void 0 : this.buttonTarget(path, button, physical2);
    const pasteField = linux && button === 1 && !e.shiftKey && !e.altKey && !this.detachedState && path.find((el) => isElement(el) && (this.isTextField(el) || el.isContentEditable));
    if (pasteField && !listens(pasteField, "aux")) {
      this.buttonHold = { down: e, buttons: e.buttons, button, route: "browser" };
      return true;
    }
    if (!element && button > 2 && !this.host.tracksMouse() && !e.shiftKey && !e.altKey) {
      this.buttonHold = { down: e, buttons: e.buttons, button, route: "browser" };
      return true;
    }
    const route = !element ? "cells" : button === 2 && !(physical2 && listens(element, "rightbutton")) ? "menu" : "aux";
    this.buttonHold = { down: e, buttons: e.buttons, button, route, element };
    this.suppressPaste = route === "aux" && button === 1;
    this.capture(e);
    e.preventDefault();
    if (route === "cells") this.reportButton("down", e, button, e.altKey && !e.shiftKey);
    return true;
  }
  reportButton(kind, e, button, giveKeyboard = false) {
    const [x, y] = this.toPage(e);
    this.host.reportMouse(kind, e, x, y, button, giveKeyboard);
  }
  relayCellPointer(e) {
    if (!this.host.cellPointer(e, this.frame)) return false;
    this.suppressMouse = true;
    e.preventDefault();
    return true;
  }
  buttonMove(e) {
    if (this.mismatchedButton || this.relayCellPointer(e)) return;
    const hold2 = this.buttonHold;
    if (!hold2 || hold2.down.pointerId !== e.pointerId) {
      this.onAltMove(e) || this.onDragMove(e);
      return;
    }
    if (hold2.route === "browser") return;
    const changed = hold2.buttons ^ e.buttons;
    hold2.buttons = e.buttons;
    if (e.button >= 0 && changed & buttonMask(e.button)) {
      hold2.chord = true;
      this.suppressMouse = true;
      e.preventDefault();
      if (e.button === hold2.down.button && !hold2.released && !(e.buttons & buttonMask(e.button))) {
        this.buttonRelease(hold2, e);
      } else if (hold2.route === "cells") {
        this.reportButton(e.buttons & buttonMask(e.button) ? "down" : "up", e, e.button);
      }
      return;
    }
    if (hold2.released) return;
    if (this.onAltMove(e)) return;
    if (hold2.route === "cells") {
      this.reportButton("move", e, hold2.button);
    } else if (hold2.route === "aux" && !this.drag) {
      const el = hold2.element;
      if (el?.isConnected && listens(el, "drag") && Math.hypot(e.clientX - hold2.down.clientX, e.clientY - hold2.down.clientY) >= DRAG_SLOP) {
        this.startDrag(el, hold2.down, hold2.button);
      }
    }
    this.onDragMove(e);
  }
  buttonUp(e) {
    if (this.mismatchedButton || this.relayCellPointer(e)) return;
    const hold2 = this.buttonHold;
    if (!hold2 || hold2.down.pointerId !== e.pointerId) {
      this.onAltUp(e) || this.onDragUp(e);
      return;
    }
    if (hold2.route === "browser") {
      hold2.released = e.buttons === 0;
      return;
    }
    if (hold2.down.button === e.button && !hold2.released) this.buttonRelease(hold2, e);
    else {
      this.suppressMouse = true;
      e.preventDefault();
      if (hold2.route === "cells") this.reportButton("up", e, e.button);
    }
  }
  buttonRelease(hold2, e) {
    hold2.released = true;
    if (hold2.route === "primary") {
      this.suppressMouse = false;
      if (this.drag) this.onDragUp(e);
      else if (hold2.chord) this.clickAfterChord(hold2, e);
      return;
    }
    this.suppressMouse = true;
    e.preventDefault();
    if (this.onAltUp(e)) return;
    if (hold2.route === "cells") this.reportButton("up", e, hold2.button);
    if (hold2.route !== "aux") return;
    if (this.drag) {
      this.onDragUp(e);
      return;
    }
    const [c, r] = this.cellOf(e);
    const at2 = this.elementAt(e, c, r);
    const el = hold2.element;
    if (!at2 || !el || this.buttonTarget(ancestry(at2), hold2.button, true) !== el) return;
    const id = el.getAttribute("id") ?? "";
    const link = el.localName === "a" && el.hasAttribute("href") && !this.isHyperlink(el);
    this.emit("auxclick", id, {
      button: hold2.button,
      c,
      r,
      mods: modsOf2(e),
      area: id || link ? this.areaOf(el) : void 0,
      href: link ? this.resolver.get(el, "href") ?? "" : void 0,
      url: link ? this.urlOf(el) || void 0 : void 0,
      value: el.getAttribute("value") ?? void 0,
      ...this.clickStep(el, [e.clientX, e.clientY])
    });
  }
  /** A chord can suppress the browser's click for the first button. */
  clickAfterChord(hold2, e) {
    const target = hold2.down.target;
    if (!target || !isElement(target)) return;
    const [c, r] = this.cellOf(e);
    const at2 = this.elementAt(e, c, r);
    const shared = at2 && ancestry(at2).find((el) => el.contains(target));
    if (!shared) return;
    this.reportClick(ancestry(shared), hold2.down.detail || 1, modsOf2(e), [e.clientX, e.clientY]);
    this.primaryClickEmitted = true;
  }
  menuKey(e, active) {
    if (!active || e.altKey || e.ctrlKey || e.metaKey || !(e.key === "ContextMenu" && !e.shiftKey || e.key === "F10" && e.shiftKey)) return false;
    const el = this.buttonTarget(ancestry(active), 2);
    if (!el) return false;
    e.preventDefault();
    this.reportContext(el, {});
    return true;
  }
  /** `contextmenu` on `el`, with the pointer's step in it where a pointer
   * made it at (x, y) of the document; none from the menu key. */
  reportContext(el, detail, at2) {
    const id = el.getAttribute("id") ?? "";
    this.emit("contextmenu", id, { ...detail, area: id ? this.areaOf(el) : void 0, ...this.clickStep(el, at2) });
  }
  /**
   * Where a pointer's click, press, auxclick or contextmenu at (x, y) of the
   * document is in `el`, the element `t` names, in its steps (SPEC §9,
   * *Steps*): measured against its box as a drag's are. None without a
   * point (the keyboard's), where it has no id or no steps, and in a 0.10
   * session.
   */
  clickStep(el, at2) {
    if (!at2 || !el.getAttribute("id")) return {};
    return this.stepOn(el, at2[0], at2[1]);
  }
  /** Where (x, y) of the document is in `el`, in its `data-steps`,
   * measured against its box as a drag's are (SPEC §9.1); none without
   * steps. */
  stepOn(el, x, y) {
    const s = stepsOf(el);
    if (!s) return {};
    const box = el.getBoundingClientRect();
    const step2 = {};
    if (s.x) step2.x = stepAt(x - box.left, box.width, s.x);
    if (s.y) step2.y = stepAt(y - box.top, box.height, s.y);
    return step2;
  }
  /**
   * `contextmenu` (SPEC §9, HOST.md §3): the browser's menu opens over a
   * menu gesture the surface took, or over one the program owns (Alt),
   * unless cancelled here. A `contextmenu` with no pointerdown of a
   * secondary button before it is a touch's long press, or a secondary
   * button pressed while another was down (no pointerdown comes of that).
   * Over an element that takes it, it is the same press. A keyboard's menu
   * is a key (§10.2), and Shift is the terminal's: both are left alone.
   */
  onContextMenu(e) {
    if (this.mismatchedButton) return;
    if (this.suppressMouse && !this.buttonHold) {
      e.preventDefault();
      return;
    }
    const hold2 = this.buttonHold;
    if (hold2 && this.lastDown?.type !== "touch") {
      if (hold2.route === "cells" && hold2.button === 2 && !hold2.down.altKey && (!this.suppressMouse || hold2.released)) return;
      e.preventDefault();
      if (hold2.route === "menu" && !hold2.menuSent && hold2.element?.isConnected) {
        hold2.menuSent = true;
        const [c2, r2] = this.cellOf(e);
        const mods = modsOf2(hold2.down.button === 0 ? { shiftKey: e.shiftKey, ctrlKey: false, altKey: e.altKey, metaKey: e.metaKey } : e);
        this.reportContext(hold2.element, { c: c2, r: r2, mods }, [e.clientX, e.clientY]);
      }
      return;
    }
    if (this.altPointer !== null) {
      e.preventDefault();
      return;
    }
    const down = this.lastDown;
    if (down === null) return;
    const pointer = e.pointerType;
    const touch = pointer === "touch" || down?.type === "touch" && !pointer;
    if (touch && this.longPress?.drag) {
      e.preventDefault();
      this.longPressed(this.longPress);
      return;
    }
    if (this.detachedState || e.shiftKey || e.altKey || !(touch || e.button === 2) || this.drag) return;
    const el = this.buttonTarget(e.composedPath(), 2);
    if (!el || !touch) return;
    e.preventDefault();
    if (this.longPress?.done) return;
    this.endLongPress();
    this.finger?.take();
    this.longPress = { id: -1, x: e.clientX, y: e.clientY, el, mods: void 0, timer: null, done: true };
    const [c, r] = this.cellOf(e);
    this.reportContext(el, { c, r, mods: modsOf2(e) }, [e.clientX, e.clientY]);
  }
  /**
   * A touch held still over an element that takes `contextmenu`, past
   * the long-press time (SPEC §9.1), is one. The browser's own long press
   * is a `contextmenu` on mobile and nothing on a desktop's touch screen,
   * so the surface times it. The touch is then the surface's to its lift:
   * it scrolls nothing (`Touch.take`) and its lift is cancelled, so the
   * browser makes no click of it. Shift or Alt held at the touch is the
   * terminal's (§9.2). Over an element a long press drags
   * (`holdTarget`), the long press is its drag instead, with Shift too.
   */
  longPressStart(e) {
    this.endLongPress();
    const t = e.touches.length === 1 ? e.touches[0] : void 0;
    if (!t || this.detachedState || e.altKey) return;
    const path = e.composedPath();
    const drag = this.holdTarget(path);
    const el = drag ?? (e.shiftKey ? void 0 : this.buttonTarget(path, 2));
    if (!el) return;
    const touched = path.find(isElement);
    const lp = { id: t.identifier, x: t.clientX, y: t.clientY, el, mods: modsOf2(e), timer: null, done: false, drag: !!drag, touched };
    lp.timer = setTimeout(() => this.longPressed(lp), LONG_PRESS_MS);
    this.longPress = lp;
  }
  /** The host takes the touch as a long press: a `contextmenu`, or the
   * drag of an element that asked for one (SPEC §9.1). */
  longPressed(lp) {
    if (lp.timer) clearTimeout(lp.timer);
    lp.timer = null;
    if (this.longPress !== lp || lp.done || this.detachedState || !lp.el.isConnected) return;
    lp.done = true;
    if (!lp.drag) {
      this.finger?.take();
      const [c, r] = this.cellAt(lp.x, lp.y);
      this.reportContext(lp.el, { c, r, mods: lp.mods }, [lp.x, lp.y]);
      return;
    }
    const touched = lp.touched?.isConnected ? lp.touched : lp.el;
    const path = ancestry(touched);
    const now = performanceNow(this.doc);
    const dragged = this.finger?.hold(lp.id, (finger, begin, at2) => {
      const e = { timeStamp: now, target: touched, composedPath: () => path, shiftKey: begin.shiftKey, ctrlKey: begin.ctrlKey, altKey: begin.altKey, metaKey: begin.metaKey };
      return this.touchDragStart(e, { ...begin, target: touched }, finger, at2, true);
    });
    if (!dragged) this.endLongPress();
  }
  longPressMove(e) {
    const lp = this.longPress;
    if (!lp) return;
    if (lp.done) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const t = [...e.touches].find((x) => x.identifier === lp.id);
    if (e.touches.length !== 1 || !t || Math.hypot(t.clientX - lp.x, t.clientY - lp.y) >= DRAG_SLOP) this.endLongPress();
  }
  /** The touch lifted or was lost: no long press after this; one that was
   * made cancels its lift. */
  longPressEnd(e) {
    const lp = this.longPress;
    if (!lp) return;
    if (lp.done && e.type === "touchend" && e.touches.length === 0 && e.cancelable) e.preventDefault();
    if (e.touches.length === 0 || e.type === "touchcancel") this.endLongPress();
  }
  endLongPress() {
    if (this.longPress?.timer) clearTimeout(this.longPress.timer);
    this.longPress = null;
  }
  /** `press` (SPEC §9), if the surface asked for it (`p`, §5.2): `t` is the
   * nearest element with an id, and the detail its cells, the modifier
   * keys held, and the step in it of `point` of the document, a mouse
   * event's own where none is given. A press on a hyperlink is the
   * terminal's. */
  reportPress(e, at2, point2) {
    if (!this.presses) return;
    const path = at2 ? ancestry(at2) : e.composedPath();
    const link = path.find((n) => isElement(n) && n.localName === "a" && n.hasAttribute("href"));
    if (link && this.isHyperlink(link)) return;
    const p = point2 ?? ("clientX" in e ? [e.clientX, e.clientY] : void 0);
    for (const n of path) {
      const id = isElement(n) ? n.getAttribute("id") : null;
      if (id) {
        this.emit("press", id, { area: this.areaOf(n), mods: modsOf2(e), ...this.clickStep(n, p) });
        return;
      }
    }
    this.emit("press", "", { mods: modsOf2(e) });
  }
  /**
   * The cells an element's border box covers as the user sees it, scrolled
   * included (SPEC §9: `area`), counted from the surface's top left cell:
   * whole, where it is clipped or scrolled away. An edge close enough to a
   * cell's (`slack`) is on it.
   */
  areaOf(el) {
    const b = el.getBoundingClientRect();
    const dpr = this.frame.ownerDocument.defaultView?.devicePixelRatio || 1;
    const c = Math.floor((b.left + slack(b.left, this.cellW, dpr)) / this.cellW);
    const r = Math.floor((b.top + slack(b.top, this.cellH, dpr)) / this.cellH);
    const right = Math.ceil((b.right - slack(b.right, this.cellW, dpr)) / this.cellW);
    const bottom = Math.ceil((b.bottom - slack(b.bottom, this.cellH, dpr)) / this.cellH);
    return { c, r, w: Math.max(0, right - c), h: Math.max(0, bottom - r) };
  }
  // --- Events for the program (PROTOCOL §8) --------------------------------
  listen() {
    const d = this.doc;
    const win = this.frame.contentWindow;
    d.addEventListener("pointerdown", (e) => {
      if (e.isPrimary) this.caught = this.cutCoasts();
      if (e.pointerType !== "touch") this.host.pointerPress(this, e.altKey && e.button === 0 && e.isPrimary);
      this.via = e.pointerType || "mouse";
      this.host.pointerKind(this.via);
    }, true);
    const track = (e) => {
      if (e.pointerType !== "touch") return;
      let t = this.tracks.get(e.pointerId);
      if (!t || e.type === "pointerdown") this.tracks.set(e.pointerId, t = { x: 0, y: 0, queue: [] });
      for (const p of coalesced(e)) t.queue.push({ x: p.clientX, y: p.clientY, t: p.timeStamp });
      if (t.queue.length > 64) t.queue.splice(0, t.queue.length - 64);
      t.x = e.clientX;
      t.y = e.clientY;
    };
    d.addEventListener("pointerdown", track, true);
    d.addEventListener("pointermove", track, true);
    d.addEventListener("scroll", () => this.hold.redraw(), true);
    d.addEventListener("wheel", (e) => {
      if (e.isTrusted) this.host.pointerKind("mouse");
    }, { capture: true, passive: true });
    d.addEventListener("keydown", () => {
      this.via = "";
      this.cutCoasts();
    }, true);
    this.passTouches(d);
    d.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || e.buttons) return;
      const [x, y] = this.toPage(e);
      this.host.pointerMove(x, y, e);
    }, true);
    d.addEventListener("pointerup", (e) => {
      if (e.pointerType === "touch" || e.buttons) return;
      const [x, y] = this.toPage(e);
      this.host.pointerRelease(x, y, e);
    }, true);
    d.addEventListener("pointercancel", (e) => {
      if (e.pointerType !== "touch") this.host.pointerRelease(null, null, e);
    }, true);
    d.addEventListener("keydown", (e) => this.host.modsKey(e), true);
    d.addEventListener("keyup", (e) => this.host.modsKey(e), true);
    d.addEventListener(
      "pointerdown",
      (e) => {
        this.mismatchedButton = e.pointerType !== "touch" && (e.button === 0 || e.button === 1) && !(e.buttons & buttonMask(e.button));
        if (this.mismatchedButton) return;
        if (e.pointerType !== "touch") this.cancelPointerDrag();
        this.buttonHold = null;
        this.suppressMouse = false;
        this.primaryClickEmitted = false;
        this.suppressPaste = false;
        if (this.relayCellPointer(e)) return;
        if (this.throughTouch || this.onThroughDown(e)) return;
        if (e.pointerType === "touch" && !this.takesAt(e.target)) return;
        this.lastDown = { type: e.pointerType };
        if (this.buttonDown(e)) return;
        if (e.button === 0 && e.isPrimary) this.host.pressed(e.altKey ? null : this.name);
        if (this.onAltDown(e)) return;
        if (e.button === 0) this.maskField(e.target, false);
        this.pointerPress = e.pointerType !== "touch";
        if (this.pointerPress && e.button === 0 && e.isPrimary) this.reportPress(e);
        this.onDragDown(e);
        this.onPress(e);
      },
      true
    );
    d.addEventListener("pointermove", (e) => this.buttonMove(e), true);
    d.addEventListener("pointerup", (e) => this.buttonUp(e), true);
    d.addEventListener("pointercancel", (e) => {
      this.relayCellPointer(e);
      this.lostPointer(e);
    }, true);
    d.addEventListener("lostpointercapture", (e) => this.lostPointer(e), true);
    d.addEventListener(
      "mousedown",
      (e) => {
        if (this.mismatchedButton) {
          if (e.button === 0 || e.button === 1) e.preventDefault();
          return;
        }
        if (this.buttonHold?.route === "browser") return;
        if (this.altPointer !== null || this.suppressMouse || this.buttonHold && this.buttonHold.route !== "primary") {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (!this.pointerPress && e.button === 0) this.reportPress(e);
        if (this.drag && e.button === 0 && e.detail > 0) this.drag.clicks = e.detail;
        this.pointerPress = false;
        this.onPress(e);
      },
      true
    );
    d.addEventListener("focusin", (e) => {
      const el = e.target;
      if (isElement(el)) this.dirty.delete(el);
      if (isElement(el) && this.isTextField(el)) this.committed.set(el, el.value);
      this.maskField(e.target, true);
      this.onFocusIn(e);
      this.noteCaret();
    }, true);
    d.addEventListener("focusout", (e) => {
      const el = e.target;
      if (isElement(el) && this.isTextField(el)) {
        this.kept.set(el, fieldSel(el));
        this.flushCaret(el);
        this.commitField(el);
      }
      if (e.target === this.masked) this.unmaskField();
    }, true);
    d.addEventListener("selectionchange", () => this.noteCaret(), true);
    d.addEventListener("pointerup", () => this.noteCaret(), true);
    d.addEventListener("mouseup", () => this.noteCaret(), true);
    d.addEventListener("keyup", () => this.noteCaret(), true);
    d.addEventListener("compositionstart", (e) => this.composing = e.target, true);
    d.addEventListener("compositionend", () => this.composing = null, true);
    d.addEventListener("click", (e) => this.onClick(e), true);
    d.addEventListener("mouseup", (e) => {
      if (this.suppressMouse) e.preventDefault();
    }, true);
    d.addEventListener("paste", (e) => {
      if (this.suppressPaste) e.preventDefault();
    }, true);
    d.addEventListener("auxclick", (e) => this.onAuxClick(e), true);
    d.addEventListener("contextmenu", (e) => this.onContextMenu(e), true);
    d.addEventListener("pointerdown", () => this.scrollDestinations.clear(), true);
    d.addEventListener("focusin", () => this.scrollDestinations.clear(), true);
    d.addEventListener("touchstart", (e) => {
      this.scrollDestinations.clear();
      this.longPressStart(e);
    }, { capture: true, passive: true });
    d.addEventListener("touchmove", (e) => this.longPressMove(e), { capture: true, passive: false });
    d.addEventListener("touchend", (e) => this.longPressEnd(e), { capture: true, passive: false });
    d.addEventListener("touchcancel", (e) => this.longPressEnd(e), { capture: true, passive: true });
    d.addEventListener("mouseover", (e) => this.onOver(e), true);
    d.addEventListener("mouseout", (e) => this.onOut(e), true);
    d.addEventListener("submit", (e) => this.onSubmit(e), true);
    d.addEventListener("change", (e) => this.onChange(e), true);
    d.addEventListener("beforeinput", (e) => this.onBeforeInput(e), true);
    d.addEventListener("input", (e) => this.onInput(e), true);
    d.addEventListener("keydown", (e) => {
      this.lastDown = null;
      this.mismatchedButton = false;
      this.onKey(e);
      this.noteCaret();
    }, true);
    d.addEventListener("keyup", (e) => this.onKeyUp(e), true);
    d.addEventListener("dragstart", (e) => e.preventDefault(), true);
    d.addEventListener("wheel", (e) => this.onWheel(e), { capture: true, passive: false });
    d.addEventListener("scroll", (e) => this.onScroll(e), true);
    d.addEventListener("scroll", (e) => this.viewScrolled(e), true);
    d.addEventListener("scrollend", (e) => this.scrollEnded(e), true);
    const resourceSettled = (e) => {
      if (e.target && isElement(e.target) && e.target.localName === "link") this.loadingStyles.delete(e.target);
      this.relayout();
    };
    d.addEventListener("load", resourceSettled, true);
    d.addEventListener("error", resourceSettled, true);
    d.fonts.addEventListener("loadingdone", () => this.relayout());
    for (const kind of ["toggle", "transitionend", "animationend"]) d.addEventListener(kind, () => this.requestView(), true);
    const toPage = (x, y) => {
      const r = this.frame.getBoundingClientRect();
      return [r.left + x, r.top + y];
    };
    this.finger = new Fingers(
      d,
      this.frame.ownerDocument.defaultView,
      {
        scroll: (dx, dy, x, y) => this.panTouch(dx, dy, x, y),
        toPage,
        claim: (dx, dy, e, begin, finger, at2) => this.claimTouch(dx, dy, e, begin, finger, at2),
        claimDrag: (dx, dy, e, begin, finger, at2) => this.claimTouchDrag(dx, dy, e, begin, finger, at2),
        dragMove: (finger, at2, e) => this.touchDragMove(finger, at2, e),
        dragEnd: (finger, at2, e) => this.touchDragEnd(finger, at2, e),
        dragCancel: (finger, gesture) => this.cancelTouchDrag(finger, gesture),
        tap: (_finger, at2, e, begin) => this.touchTap(at2, e, begin),
        gestureFor: (a, b) => this.gestureFor(a, b),
        gestureStart: (el, points, e) => this.gestureStart(el, points, e),
        gestureMove: (points) => this.gestureMove(points),
        gestureEnd: () => this.endGesture()
      },
      // Where the page scrolls, the browser pans it from a touch the
      // surface leaves alone.
      this.host.pageScrolls ? (e) => this.engages(e) : void 0
    );
    win.addEventListener("focus", () => {
      if (!this.programFocus && !this.auxPress && !this.keyboard) this.settle();
    });
    win.addEventListener("blur", () => {
      this.prefix = false;
      this.commit();
      if (this.keyboard) {
        this.keyboard = false;
        this.told = null;
        this.emit("blur", "");
      }
    });
  }
  /**
   * Nothing in a surface scrolls, and a wheel over it is the terminal's
   * (SPEC §5.3, §9). Wheel events never leave an iframe, so without this
   * the terminal's scrollback (or, on the alternate screen, the program's
   * wheel input) would stall under the pointer. Ctrl and the wheel stay the
   * browser's: its zoom. Where the page scrolls (the `scroll` option), the
   * wheel is the browser's too: nothing in the frame scrolls, so it scrolls
   * the page, as over the cells; but over an element it would scroll
   * instead, the surface scrolls the page itself.
   */
  onWheel(e) {
    this.scrollDestinations.clear();
    this.cutCoasts();
    if (this.wheelFor(e)) return;
    if (e.ctrlKey) return;
    if (this.axes) {
      this.scrollWheel(e);
      return;
    }
    if (this.host.pageScrolls) {
      if (!this.inScroller(e.target)) return;
      e.preventDefault();
      const px2 = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 400;
      this.host.scrollPage(e.deltaX * px2, e.deltaY * px2);
      return;
    }
    e.preventDefault();
    const r = this.frame.getBoundingClientRect();
    this.host.wheel(e, r.left + e.clientX, r.top + e.clientY);
  }
  /**
   * A wheel over an element with `wheel` in its `data-on` (SPEC §9.9), the
   * nearest from the one under the pointer, is the program's: nothing
   * scrolls, Ctrl and the wheel (a touchpad's pinch) included. A gesture
   * that began over it stays its own, and one that began elsewhere does
   * not become its. Where it has an id, the program hears `wheel` with the
   * pixels it would have scrolled, summed and sent at most once a frame,
   * with the pointer's cell and step, and whether the device scrolls by
   * pixels (`precise`: a touchpad) or by a wheel's notches.
   */
  wheelFor(e) {
    if (this.detachedState) return false;
    if (!this.host.wheelTaken(this.name, () => (this.wheelEl = nearestWith(e.target, "wheel")) !== null)) return false;
    e.preventDefault();
    const el = this.wheelEl;
    const moves = parseWheel(el?.getAttribute("data-wheel") ?? null) !== null;
    const id = el?.isConnected ? el.getAttribute("id") : null;
    if (!el || !id) return true;
    const box = e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? el.getBoundingClientRect() : null;
    const ux = box ? box.width : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? this.cellW : 1;
    const uy = box ? box.height : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? this.cellH : 1;
    const now = e.timeStamp;
    if (now - this.wheelKind.at > WHEEL_GESTURE_MS || e.ctrlKey !== this.wheelKind.ctrl) this.wheelKind.precise = precise(e);
    this.wheelKind.ctrl = e.ctrlKey;
    this.wheelKind.at = now;
    const kind = this.wheelKind.precise;
    let w = this.wheelIn;
    if (w && (w.el !== el || w.mods !== modsOf2(e) || w.precise !== kind)) {
      this.sendWheel();
      w = null;
    }
    if (!w) {
      w = { el, id, dx: 0, dy: 0, mods: modsOf2(e), precise: kind, x: 0, y: 0, raf: 0, box: moves && this.feeds() ? this.layoutRect(el) : null, part: null, held: false, less: [0, 0] };
      this.wheelIn = w;
    }
    const gain = w.box && kind && !e.ctrlKey && this.host.speaks013() ? panGain(el.getAttribute("data-pan-gain")) : 1;
    const [dx, dy] = [e.deltaX * ux * gain, e.deltaY * uy * gain];
    w.dx += dx;
    w.dy += dy;
    if (moves) this.wheelMove(w, e, dx, dy, kind);
    w.x = e.clientX;
    w.y = e.clientY;
    const win = this.frame.contentWindow;
    if (!w.raf && win) w.raf = win.requestAnimationFrame(() => this.sendWheel());
    return true;
  }
  /** `data-wheel="move"` or `"move hold"` (SPEC §9.11): on a paced surface
   * the wheel moves what the host shows, and Ctrl with it scales that about
   * the pointer. */
  wheelMove(w, e, dx, dy, precise2) {
    if (!w.box) return;
    const rest2 = this.wheelRest(w);
    const under = rest2.hold ? rest2.held : null;
    const held2 = e.ctrlKey && under ? null : rest2.held;
    w.held = held2 !== null;
    const part = w.part = held2 ?? w.part ?? this.hold.start(w.el, "wheel", 0, null, under);
    if (!e.ctrlKey) {
      rest2.total = [rest2.total[0] - dx, rest2.total[1] - dy];
      return this.hold.scrolled(part, dx, dy);
    }
    w.less = under ? [rest2.total[0], rest2.total[1]] : [0, 0];
    const q = [e.clientX - w.box.left - w.less[0], e.clientY - w.box.top - w.less[1]];
    if (precise2) rest2.pinch = q;
    this.hold.zoomed(part, Math.exp(-dy / (precise2 ? ZOOM_PRECISE : ZOOM_NOTCH)), q, precise2, under);
  }
  /** The wheel's moves of an element since it last rested, its rest put off
   * by this event. A policy that settles a place, or `"move hold"`, holds
   * them as one, as a drag's; otherwise they go round by round. */
  wheelRest(w) {
    let rest2 = this.wheelRests.get(w.id);
    if (!rest2) {
      const release = parseRelease(w.el.getAttribute("data-release"));
      const places = release !== null && release.kind !== "stay" && release.kind !== "coast";
      const hold2 = parseWheel(w.el.getAttribute("data-wheel")) === "hold";
      const held2 = places || hold2 ? this.hold.start(w.el, "wheel", places && release.kind === "grid" ? release.n : 0) : null;
      rest2 = { total: [0, 0], pinch: null, held: held2, hold: hold2, release: places ? release : null, box: w.box, timer: 0 };
      this.wheelRests.set(w.id, rest2);
    }
    clearTimeout(rest2.timer);
    rest2.timer = window.setTimeout(() => this.wheelEnd(w.id), WHEEL_REST_MS2);
    return rest2;
  }
  wheelEnd(id) {
    const rest2 = this.wheelRests.get(id);
    this.wheelRests.delete(id);
    const el = this.doc.getElementById(id);
    if (!rest2 || !el) return;
    if (this.wheelIn?.id === id) this.sendWheel();
    const settled = rest2.release ? settle(rest2.release, rest2.total, [0, 0], this.geometry(el, rest2.box, rest2.release)) : void 0;
    const part = rest2.held ?? this.hold.start(el, "wheel");
    let to = settled?.to;
    const snaps = rest2.pinch && parseZoom(el.getAttribute("data-zoom"));
    const value = snaps && this.doc.defaultView.getComputedStyle(el).getPropertyValue(snaps.prop);
    const zoomed = !rest2.pinch ? null : this.hold.zoom(el, snaps && snaps.snaps.length ? (scale) => {
      const snap = settleZoom(snaps, value, scale);
      to = snap.to;
      return snap.scale;
    } : null, rest2.pinch, rest2.hold ? rest2.held : null);
    const translation = rest2.total.map((n) => float(Math.round(n * 1e3) / 1e3));
    const held2 = [part, ...zoomed ? [zoomed] : []];
    const marks = held2.map((p) => this.hold.markEnd(p));
    this.emit("wheelend", id, { translation, to }, (count) => marks.forEach((mark) => mark(count)));
    this.hold.release(part, settled);
    if (zoomed) this.hold.release(zoomed);
    this.hold.rested(el);
  }
  dropWheelRests() {
    for (const rest2 of this.wheelRests.values()) clearTimeout(rest2.timer);
    this.wheelRests.clear();
  }
  sendWheel() {
    const w = this.wheelIn;
    if (!w) return;
    this.wheelIn = null;
    if (w.raf) this.frame.contentWindow?.cancelAnimationFrame(w.raf);
    if (!w.dx && !w.dy) return w.part && !w.held ? this.hold.drop(w.part) : void 0;
    const [c, r] = this.cellAt(w.x, w.y);
    const at2 = { c, r };
    const s = stepsOf(w.el);
    if (s && w.el.isConnected) {
      const box = w.el.getBoundingClientRect();
      if (s.x) at2.x = stepAt(w.x - box.left, box.width, s.x);
      if (s.y) at2.y = stepAt(w.y - box.top, box.height, s.y);
    }
    this.via = "mouse";
    const offset = w.box ? this.unscaled(w.el, [w.x - w.box.left - w.less[0], w.y - w.box.top - w.less[1]]).map((n) => float(Math.round(n * 100) / 100)) : void 0;
    this.emit("wheel", w.id, { dx: float(Math.round(w.dx * 100) / 100), dy: float(Math.round(w.dy * 100) / 100), ...at2, mods: w.mods, precise: w.precise, offset }, w.part && !w.held ? this.hold.markEnd(w.part) : void 0);
  }
  /** Whether a wheel or a touch at target would scroll an element of the
   * document, overflowing with `overflow: auto` or `scroll`: the browser
   * gives the gesture to it before the page, and nothing in a surface
   * scrolls (SPEC §5.3), so the gesture would go nowhere. */
  inScroller(target) {
    for (let n = targetElement(target); n; n = n.parentElement) {
      const s = n.ownerDocument.defaultView.getComputedStyle(n);
      const y = /auto|scroll/.test(s.overflowY) && n.scrollHeight > n.clientHeight;
      const x = /auto|scroll/.test(s.overflowX) && n.scrollWidth > n.clientWidth;
      if (x || y) return true;
    }
    return false;
  }
  /**
   * A wheel over a document that scrolls (SPEC §5.3). A gesture's first
   * wheel decides where all of it goes, as a browser latches scrolling to
   * what it began on: while an element under the pointer can still move
   * that way, the browser scrolls it; where none can, the gesture goes on
   * to the terminal, as over the cells beneath (§9), unless
   * `overscroll-behavior` stops it. A gesture the document took goes no
   * further when it reaches the end there, as in a browser. Where the page
   * scrolls (the `scroll` option), the page is the terminal, and the
   * browser chains to it from the document natively. A wheel the browser
   * does not let the page cancel is the browser's already.
   */
  scrollWheel(e) {
    if (this.host.pageScrolls || !e.cancelable) return;
    const [axis, d] = mainAxis(e.deltaX, e.deltaY);
    const protectEdge = this.protectScrollAxis(axis);
    const target = e.target && isElement(e.target) ? e.target : null;
    const route = this.host.wheelGesture(this.name, axis, () => {
      const to = this.scroller(target, axis, d);
      this.wheelBoxes[axis] = typeof to === "string" ? void 0 : to;
      return to === "terminal" && protectEdge ? "doc" : typeof to === "string" ? to : "doc";
    });
    const box = this.wheelBoxes[axis];
    if (route === "doc" && box && this.canMove(box, axis, d)) return;
    e.preventDefault();
    if (protectEdge && (route === "terminal" || route === "doc")) {
      const to = this.scroller(target, axis, d);
      if (typeof to !== "string") {
        const px2 = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? axis === "y" ? to.clientHeight : to.clientWidth : 1;
        to.scrollBy(e.deltaX * px2, e.deltaY * px2);
      }
      return;
    }
    if (route !== "terminal") return;
    const r = this.frame.getBoundingClientRect();
    this.host.wheel(e, r.left + e.clientX, r.top + e.clientY);
  }
  panTouch(dx, dy, x, y) {
    const [axis, delta] = mainAxis(dx, dy);
    const protect = this.protectScrollAxis(axis);
    const route = this.touchRoutes[axis] ??= this.touchRoute(axis, delta, protect);
    if (route === "stop") return;
    if (route === "chain" || route === "terminal" && protect) {
      this.scrollTouch(dx, dy, x, y);
    } else if (typeof route !== "string") {
      route.scrollBy({ left: dx, top: dy, behavior: "instant" });
    } else if (this.host.pageScrolls) {
      this.host.scrollPage(dx, dy);
    } else {
      this.host.wheel(new WheelEvent("wheel", { deltaX: dx, deltaY: dy }), x, y);
    }
  }
  touchRoute(axis, delta, protect) {
    const to = this.scroller(this.touchTarget, axis, delta);
    if (to === "terminal" && protect) return "chain";
    if (typeof to === "string") return to;
    return !this.host.pageScrolls && !this.canMove(to, axis, delta, Math.abs(delta)) ? "chain" : to;
  }
  scrollTouch(dx, dy, x, y) {
    const [axis, delta] = mainAxis(dx, dy);
    const pos = axis === "y" ? "scrollTop" : "scrollLeft";
    let left = delta;
    while (Math.abs(left) > 0.5) {
      const box = this.scroller(this.touchTarget, axis, left);
      if (box === "stop") return;
      if (box === "terminal") {
        if (!this.protectScrollAxis(axis)) {
          const fraction2 = left / delta;
          this.host.wheel(new WheelEvent("wheel", { deltaX: dx * fraction2, deltaY: dy * fraction2 }), x, y);
        }
        return;
      }
      const before = box[pos];
      const step2 = Math.sign(left) * Math.min(Math.abs(left), this.scrollRoom(box, axis, left, before));
      const fraction = step2 / delta;
      box.scrollBy({ left: dx * fraction, top: dy * fraction, behavior: "instant" });
      const moved = box[pos] - before;
      if (Math.abs(moved - step2) > 0.5 || Math.abs(step2) <= 0.5) return;
      left -= step2;
    }
  }
  protectScrollAxis(axis) {
    return !!(this.axes & (axis === "y" ? 1 : 2)) && this.host.stopEdgeScroll();
  }
  /** Whether a box that scrolls can still move along `axis`, `d`'s way. */
  canMove(el, axis, d, distance = 0.5) {
    if (!d || !(this.axes & (axis === "y" ? 1 : 2))) return false;
    const dest = this.scrollDestinations.get(el);
    const at2 = axis === "y" ? dest?.top ?? el.scrollTop : dest?.left ?? el.scrollLeft;
    return this.scrollRoom(el, axis, d, at2) > distance;
  }
  scrollRoom(el, axis, d, at2) {
    const span = axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    const rtl = axis === "x" && this.frame.contentWindow.getComputedStyle(el).direction === "rtl";
    const [min, max] = rtl ? [-span, 0] : [0, span];
    return Math.max(0, d > 0 ? max - at2 : at2 - min);
  }
  /**
   * What a scroll along `axis`, `d`'s way, from `from` (an element, or the
   * root for none) moves in a document that scrolls (SPEC §5.3): the
   * innermost box, from `from` outward, that the user scrolls along it
   * (`overflow` `auto` or `scroll`; the root's, unless `hidden` or `clip`),
   * that overflows there, and that can still move that way. At a box that
   * cannot, the scroll stops if its `overscroll-behavior` is `contain` or
   * `none`, and goes on outward otherwise. Past the root, and along an axis
   * the document did not ask for, it is the terminal's.
   */
  scroller(from, axis, d) {
    if (!d || !(this.axes & (axis === "y" ? 1 : 2))) return "terminal";
    const win = this.frame.contentWindow;
    const root = this.doc.documentElement;
    const body = this.doc.body;
    const rootStyle = win.getComputedStyle(root);
    const fromBody = rootStyle.overflowX === "visible" && rootStyle.overflowY === "visible";
    const prop = axis === "y" ? "overflowY" : "overflowX";
    for (let el = from ?? root; el; el = el.parentElement) {
      if (el === body && fromBody) continue;
      const s = el === root ? rootStyle : win.getComputedStyle(el);
      const scrolls2 = el === root ? !/hidden|clip/.test((fromBody ? win.getComputedStyle(body) : s)[prop]) : /auto|scroll/.test(s[prop]);
      const span = axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
      if (!scrolls2 || span < 1) continue;
      if (this.canMove(el, axis, d)) return el;
      const stops = axis === "y" ? s.overscrollBehaviorY : s.overscrollBehaviorX;
      if (stops === "contain" || stops === "none") return "stop";
    }
    return "terminal";
  }
  /** Whatever the browser scrolled along an axis the document did not ask
   * for (a focused element into view, say) goes back to zero. A text
   * field's own text follows its caret (SPEC §5.3). */
  onScroll(e) {
    if (this.axes === 3) return;
    const t = e.target;
    const el = t === this.doc ? this.doc.scrollingElement : t && isElement(t) ? t : null;
    if (!el || t !== this.doc && (el.localName === "input" || el.localName === "textarea")) return;
    const x = !(this.axes & 2) && el.scrollLeft !== 0;
    const y = !(this.axes & 1) && el.scrollTop !== 0;
    if (x || y) el.scrollTo(x ? 0 : el.scrollLeft, y ? 0 : el.scrollTop);
  }
  /** An event for the program (SPEC §9); a detached surface sends none (§5.5). */
  emit(kind, target, detail, mark, follows) {
    if (this.detachedState) return;
    if (this.via && POINTER_KINDS.has(kind)) detail = { ...detail, pointer: this.via };
    this.host.event(this.name, kind, target, detail, mark, follows);
  }
  linkIn(e) {
    for (const n of e.composedPath()) {
      if (isElement(n) && n.localName === "a" && n.hasAttribute("href")) return n;
    }
    return null;
  }
  /** A link's `url` (SPEC §9): its href resolved against the document's
   * base, or "" under hotty.invalid or when it is no URL. */
  urlOf(link) {
    const href = this.resolver.get(link, "href") ?? "";
    let url = "";
    try {
      url = new URL(href, this.base).href;
    } catch {
    }
    return url.startsWith(NO_BASE) ? "" : url;
  }
  /** The link's box in the page (the iframe may be offset for a window). */
  pageBox(el) {
    const f = this.frame.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return new DOMRect(f.left + r.left, f.top + r.top, r.width, r.height);
  }
  /** A hyperlink (SPEC §9): a link with target="_blank" and a `url`. One
   * without a url is the program's, as any other link. */
  isHyperlink(link) {
    return (link.localName === "a" || link.localName === "area") && link.hasAttribute("href") && link.getAttribute("target") === "_blank" && this.urlOf(link) !== "";
  }
  hyper = (link) => this.isHyperlink(link);
  /** A link's click (SPEC §9). A hyperlink is the terminal's, as an OSC 8
   * one is, and not reported; any other link is the program's: an event,
   * with or without an id. The host opens nothing itself. */
  onLink(link, e) {
    e.preventDefault();
    const url = this.urlOf(link);
    if (this.isHyperlink(link)) {
      if (e.button === 0) this.host.hyperlink("activate", e, url, this.pageBox(link));
      return;
    }
    const detail = { href: this.resolver.get(link, "href") ?? "" };
    if (url) detail.url = url;
    detail.area = this.areaOf(link);
    detail.mods = modsOf2(e);
    const n = this.host.clickCount(this.name, link, e.detail);
    if (n > 1) detail.count = n;
    Object.assign(detail, this.clickStep(link, e.detail > 0 ? [e.clientX, e.clientY] : void 0));
    this.emit("click", link.getAttribute("id") ?? "", detail);
  }
  /** Other buttons on a link do nothing: no navigation, no new tab. */
  onAuxClick(e) {
    if (this.suppressMouse || this.linkIn(e)) e.preventDefault();
  }
  hovered = null;
  /** The pointer onto a hyperlink: the terminal hears it, as it does over
   * an OSC 8 one. */
  onOver(e) {
    if (this.altPointer !== null || this.buttonHold && !this.buttonHold.released && this.buttonHold.route !== "primary") return;
    const link = this.linkIn(e);
    const hyper = link && this.isHyperlink(link) ? link : null;
    if (hyper === this.hovered?.link) return;
    this.onLeave(e);
    const url = hyper ? this.urlOf(hyper) : "";
    if (hyper) {
      this.hovered = { link: hyper, url };
      this.host.hyperlink("hover", e, url, this.pageBox(hyper));
    }
  }
  onOut(e) {
    if (this.altPointer !== null || this.buttonHold && !this.buttonHold.released && this.buttonHold.route !== "primary") return;
    const to = e.relatedTarget;
    if (this.hovered && to && this.hovered.link.contains(to)) return;
    this.onLeave(e);
  }
  onLeave(e) {
    const h = this.hovered;
    if (!h) return;
    this.hovered = null;
    this.host.hyperlink("leave", e, h.url, this.pageBox(h.link));
  }
  onClick(e) {
    if (this.mismatchedButton && e.detail !== 0) {
      e.preventDefault();
      return;
    }
    const link = this.linkIn(e);
    if (this.primaryClickEmitted && e.detail > 0) {
      if (link) e.preventDefault();
      return;
    }
    if (this.suppressMouse && e.detail !== 0 || this.altReleased) {
      this.altReleased = false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (this.dragReleased) {
      this.dragReleased = false;
      if (link) e.preventDefault();
      return;
    }
    if (link) {
      this.onLink(link, e);
      return;
    }
    const pt = e.pointerType;
    if (e.detail === 0) this.via = "";
    else if (pt && !(pt === "mouse" && this.lastDown?.type && this.lastDown.type !== "mouse")) this.via = pt;
    this.reportClick(e.composedPath(), e.detail, modsOf2(e), e.detail > 0 ? [e.clientX, e.clientY] : void 0);
  }
  /** The click of the nearest element on `path` that reports one (SPEC §9),
   * the `count`th of its run as the platform counts clicks (`detail`; a
   * drag's release is the first), with the modifier keys held at its
   * release, and its step where a pointer released it at (x, y) of the
   * document. */
  reportClick(path, count = 1, mods, at2) {
    if (this.caught) return;
    for (const n of path) {
      if (!isElement(n)) continue;
      if (n.localName === "a" && n.hasAttribute("href")) {
        if (this.isHyperlink(n)) return;
        const url = this.urlOf(n);
        const detail = { href: this.resolver.get(n, "href") ?? "" };
        if (url) detail.url = url;
        detail.area = this.areaOf(n);
        detail.mods = mods;
        const c = this.host.clickCount(this.name, n, count);
        if (c > 1) detail.count = c;
        Object.assign(detail, this.clickStep(n, at2));
        this.emit("click", n.getAttribute("id") ?? "", detail);
        return;
      }
      const el = n;
      const tag = el.localName;
      const type = (el.getAttribute("type") ?? "").toLowerCase();
      const wants = (el.getAttribute("data-on") ?? "").split(/\s+/).includes("click");
      const reportable = tag === "button" || tag === "a" || tag === "summary" || tag === "input" && ["button", "submit", "reset"].includes(type) || wants;
      if (!reportable) continue;
      const id = el.getAttribute("id");
      if (id) {
        const detail = {};
        const href = this.resolver.get(el, "href");
        if (href !== null) detail.href = href;
        const value = this.resolver.get(el, "value");
        if (value !== null) detail.value = value;
        detail.area = this.areaOf(el);
        detail.mods = mods;
        const c = this.host.clickCount(this.name, el, count);
        if (c > 1) detail.count = c;
        Object.assign(detail, this.clickStep(el, at2));
        this.emit("click", id, detail);
      }
      break;
    }
  }
  onSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const id = form.getAttribute("id");
    if (!id) return;
    const fields2 = [];
    const data = new this.frame.contentWindow.FormData(form, e.submitter ?? void 0);
    for (const [k, v] of data) if (typeof v === "string") fields2.push([k, v]);
    this.emit("submit", id, { fields: fields2 });
  }
  /** A control's value committed (SPEC §9): a toggle, a check or a pick at
   * once, a text field's edits on Enter or as focus leaves it
   * (`commitField`). Each toggle and check is one more `rev`, and so is a
   * pick that no `input` counted (§6.4). */
  onChange(e) {
    if (this.applying) return;
    const el = e.target;
    if (!isElement(el) || !isControl(el)) return;
    const check = el.localName === "input" && (el.type === "checkbox" || el.type === "radio");
    if (check) this.bump(el);
    else if (this.isTextField(el)) return this.commitField(el);
    else if (!this.picked.delete(el)) this.bump(el);
    this.flushCaret(el);
    const id = el.getAttribute("id");
    if (!id) return;
    const rev = this.revOf(el);
    this.emit("change", id, check ? { checked: el.checked, value: el.value, rev } : { value: el.value, rev });
  }
  /** A text field's edits committed (SPEC §9 `change`): by Enter in an
   * `input`, whose `change` the browser fires, by the `submit` action
   * (§10.2), or by focus leaving it. Only the user's edits, and only a
   * value changed since the field last committed: a field that only
   * a=field changed sends none (§6.4), one committed already none again
   * when the browser's own `change` follows, and one edited back to what
   * it was none at all. */
  commitField(el) {
    if (this.documentCommits) {
      this.documentCommits.add(el);
      return;
    }
    if (!this.dirty.delete(el) || !el.isConnected) return;
    const value = el.value;
    if (this.committed.get(el) === value) return;
    this.committed.set(el, value);
    this.flushCaret(el);
    const id = el.getAttribute("id");
    if (id) this.emit("change", id, { value, rev: this.revOf(el) });
  }
  /** An edit the browser makes (typing, a paste): what the field was, for
   *  its history (SPEC §10.2, undo). A move of the caret before it is
   *  heard before it (`caret`). */
  onBeforeInput(e) {
    const el = e.target;
    if (this.applying || this.editing) return;
    if (isElement(el)) this.flushCaret(el);
    if (!isValueField(el) || e.inputType.startsWith("history")) return;
    this.pending = { el, before: stateOf(el), run: runOf(e.inputType) };
  }
  /** Puts an edit in its field's history: the one pending, else one from
   *  where the field last was. Undo's and redo's own are not edits. */
  record(e) {
    const el = e.target;
    const p = this.pending;
    this.pending = null;
    if (!isValueField(el) || e.inputType?.startsWith("history")) return;
    let h = this.histories.get(el);
    if (!h) this.histories.set(el, h = new History());
    const before = p?.el === el ? p.before : h.after;
    if (before) edited(h, before, stateOf(el), p?.el === el ? p.run : null);
  }
  /** Undoes a field's last edit, or with `redo` redoes the one last undone
   *  (SPEC §10.2), sending `input` as for an edit. An editing host has the
   *  browser's own history. */
  undo(el, redo) {
    this.goal = null;
    if (!isValueField(el)) {
      this.doc.execCommand(redo ? "redo" : "undo", false);
      return;
    }
    const h = this.histories.get(el);
    const s = h ? step(h, stateOf(el), redo) : null;
    if (!s) return;
    this.flushCaret(el);
    el.value = s.value;
    el.setSelectionRange(s.start, s.end, s.backward ? "backward" : "forward");
    const win = this.frame.contentWindow;
    el.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: redo ? "historyRedo" : "historyUndo" }));
  }
  /** Cuts a field's selection to the clipboard (SPEC §10.2). */
  cut(el) {
    this.goal = null;
    if (!isValueField(el)) {
      const sel = this.doc.getSelection();
      if (!sel || sel.isCollapsed) return;
      this.host.writeClipboard(sel.toString());
      this.doc.execCommand("delete", false);
      return;
    }
    const [from, to] = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
    this.host.writeClipboard(el.value.slice(from, to));
    this.replace(el, from, to, "", null);
  }
  /** Types the clipboard's text in place of a field's selection, as
   *  `paste` does where the browser does not (SPEC §10.2): an `input`
   *  drops line breaks. */
  pasteFrom(el, multiline) {
    void this.host.readClipboard().then((t) => {
      if (t === null || t === "" || this.doc.activeElement !== el) return;
      const text = multiline ? t.replace(/\r\n?/g, "\n") : t.replace(/[\r\n]/g, "");
      if (!isValueField(el)) {
        this.doc.execCommand("insertText", false, text);
        return;
      }
      this.replace(el, el.selectionStart ?? 0, el.selectionEnd ?? 0, text, null);
    });
  }
  /** An edit of a control's value, or a pick (SPEC §9): one more `rev`
   * (§6.4), and `input` with `data-on~=input`, its selection with it in a
   * text field with `data-on~=caret`; without `input`, that field's
   * `caret` says the edit. A toggle and a check count at their `change`;
   * a change of a=field's is none of these. */
  onInput(e) {
    if (this.applying) return;
    this.record(e);
    const el = e.target;
    if (!isElement(el) || !isControl(el)) return;
    if (el.localName === "input" && (el.type === "checkbox" || el.type === "radio")) return;
    this.bump(el);
    const text = this.isTextField(el);
    if (text) this.dirty.add(el);
    else this.picked.add(el);
    const id = el.getAttribute("id");
    if (!id || !listens(el, "input")) {
      this.noteCaret(el);
      return;
    }
    const rev = this.revOf(el);
    if (text && listens(el, "caret")) {
      const sel = wireSel(el.value, this.selectionOf(el));
      this.heard.set(el, { sel, rev });
      this.emit("input", id, { value: el.value, rev, sel });
    } else this.emit("input", id, { value: el.value, rev });
  }
  // --- Fields (SPEC §6.4) ---------------------------------------------------
  /**
   * `a=field`: changes a control as the program says, focused or not, if
   * the user has not changed it since `rev`, and sends nothing back. It is
   * checked whole before anything changes: the error is the first of
   * `EDETACHED`, `ENOTARGET` (no element `target`), `EINVAL` and `ESTALE`
   * (the user changed it since, or an input method composes in it) that
   * holds, as a `FieldError`. Positions come last, `EINVAL` past the end
   * or inside a code point only when the command is not stale: they count
   * bytes of the value the program heard.
   */
  field(target, body) {
    if (this.detachedState) throw new FieldError("EDETACHED", `surface ${this.name} is detached`);
    if (!target) throw new FieldError("EINVAL", "a=field needs t");
    const el = this.doc.getElementById(target);
    if (!el) throw new FieldError("ENOTARGET", target);
    const change = readField(body);
    const invalid2 = (why) => new FieldError("EINVAL", why);
    const kind = this.fieldKind(el);
    if (kind === null) throw invalid2(`${target} is not a control`);
    if (kind !== "text" && (change.text !== void 0 || change.sel !== void 0)) throw invalid2("text, from, to and sel are for text fields");
    if (kind === "check" && change.value !== void 0) throw invalid2("value is not for checkboxes and radio buttons");
    if (kind !== "check" && change.checked !== void 0) throw invalid2("checked is for checkboxes and radio buttons");
    const stale = () => {
      const rev = this.revOf(el);
      if (change.rev !== rev || this.composing === el) throw new FieldError("ESTALE", String(rev));
    };
    if (kind === "text") {
      this.fieldText(el, change, stale);
      return;
    }
    if (kind === "select") {
      const s = el;
      const i = Array.from(s.options).findIndex((o) => o.value === change.value);
      if (i < 0) throw invalid2(`${target} has no option ${JSON.stringify(change.value)}`);
      stale();
      s.selectedIndex = i;
      return;
    }
    stale();
    const c = el;
    if (kind === "check") c.checked = change.checked;
    else c.value = change.value;
  }
  /** `a=field` in a text field (SPEC §6.4): if it is not stale, positions
   * checked against its value, `sel` against the new one, then the edit
   * made as one of its history, and the selection set, or kept while it is
   * not focused. */
  fieldText(f, change, stale) {
    const invalid2 = (why) => new FieldError("EINVAL", why);
    stale();
    const now = f.value;
    const sel = this.selectionOf(f);
    let value = now;
    let edit = null;
    let after = sel;
    if (change.value !== void 0) {
      value = this.sanitized(f, change.value);
      edit = { from: 0, to: now.length, text: value };
      after = { start: value.length, end: value.length, backward: false };
    } else if (change.text !== void 0) {
      let [from, to] = [sel.start, sel.end];
      if (change.from !== void 0) {
        const a = unitAt(now, change.from);
        const b = unitAt(now, change.to);
        if (a === null || b === null) throw invalid2("from or to is negative, past the end of the value, or inside a code point");
        [from, to] = [a, b];
      }
      const text = f.localName === "textarea" ? change.text.replace(/\r\n?/g, "\n") : change.text.replace(/[\r\n]/g, "");
      value = now.slice(0, from) + text + now.slice(to);
      edit = { from, to, text };
      after = { start: from + text.length, end: from + text.length, backward: false };
    }
    if (change.sel !== void 0) {
      const [a, c] = change.sel.map((b) => unitAt(value, b));
      if (a == null || c == null) throw invalid2("sel is negative, past the end of the value, or inside a code point");
      const [anchor, caret] = [clusterStart(value, a), clusterStart(value, c)];
      after = { start: Math.min(anchor, caret), end: Math.max(anchor, caret), backward: anchor > caret };
    }
    const focused = this.doc.activeElement === f;
    this.applying = true;
    try {
      if (edit && focused) this.insert(f, edit.from, edit.to, edit.text, value);
      else if (edit) f.value = value;
      if (focused) f.setSelectionRange(after.start, after.end, after.backward ? "backward" : "forward");
      else this.kept.set(f, after);
    } finally {
      this.applying = false;
    }
    let h = this.histories.get(f);
    if (!h) this.histories.set(f, h = new History());
    edited(h, { value: now, ...sel }, { value, ...after }, null);
    if (this.pending?.el === f) this.pending = null;
    if (this.goal?.el === f) this.goal = null;
    if (this.caretField === f) this.caretField = null;
    if (listens(f, "caret")) this.heard.set(f, { sel: wireSel(value, after), rev: this.revOf(f) });
  }
  /** Puts `text` in place of code units `from` to `to` of a focused field
   * as a paste does, the editing command's events the field's own
   * (`applying`): the browser commits it with the user's edits as focus
   * leaves. Its value is then `value`, as the command left it or as set
   * where the command does not (a `maxlength`, a read-only field). */
  insert(f, from, to, text, value) {
    f.setSelectionRange(from, to);
    if (text) this.doc.execCommand("insertText", false, text);
    else if (from !== to) this.doc.execCommand("delete", false);
    if (f.value !== value) f.setRangeText(value, 0, f.value.length, "end");
  }
  /** `value` as `f` takes it from a script (SPEC §6.4): sanitized as its
   * type says, the program's for a field shown as `text` (`NO_CARET`). */
  sanitized(f, value) {
    if (f.localName === "textarea") return value.replace(/\r\n?/g, "\n");
    const probe = f.cloneNode(false);
    if (f === this.masked) probe.setAttribute("type", this.resolver.get(f, "type") ?? "text");
    probe.value = value;
    return probe.value;
  }
  /** What `a=field` takes `el` for (SPEC §6.4): a text field, a checkbox
   * or a radio button, a select, another control; null for what is none. */
  fieldKind(el) {
    if (el.localName === "textarea") return "text";
    if (el.localName === "select") return "select";
    if (el.localName !== "input") return null;
    const type = this.inputType(el);
    if (FIELD_TYPES.has(type)) return "text";
    if (type === "checkbox" || type === "radio") return "check";
    return NOT_CONTROLS.has(type) ? null : "other";
  }
  /** A text field of §10.2: an input of a text type, or a textarea. */
  isTextField(el) {
    return this.fieldKind(el) === "text";
  }
  /** A control's `rev` (SPEC §6.4); a radio button's is its group's. */
  revOf(el) {
    const group = radioGroup(el);
    return group ? Math.max(0, ...group.map((b) => this.revs.get(b) ?? 0)) : this.revs.get(el) ?? 0;
  }
  /** One more change of the user's to `el`: to its whole group, for a
   * radio button. */
  bump(el) {
    const rev = this.revOf(el) + 1;
    for (const b of radioGroup(el) ?? [el]) this.revs.set(b, rev);
  }
  /** A text field's selection: its own while focused, the one it keeps
   * otherwise (SPEC §10.2), the caret at the end of the value if none. */
  selectionOf(f) {
    return this.doc.activeElement === f ? fieldSel(f) : this.keptSel(f);
  }
  /** The selection a field keeps while it is not focused. */
  keptSel(f) {
    const n = f.value.length;
    const k = this.kept.get(f);
    return k ? { start: Math.min(k.start, n), end: Math.min(k.end, n), backward: k.backward } : { start: n, end: n, backward: false };
  }
  /** `a=focus` gives a field its selection back as it was (SPEC §10.1). */
  restoreSelection(f) {
    const s = this.keptSel(f);
    f.setSelectionRange(s.start, s.end, s.backward ? "backward" : "forward");
    if (this.caretField === f) this.caretField = null;
    if (listens(f, "caret")) this.heard.set(f, { sel: wireSel(f.value, s), rev: this.revOf(f) });
  }
  /** A delta set a field's value (SPEC §6.2): its caret goes to the end,
   * where the program knows it is. */
  valueSet(el) {
    if (!this.isTextField(el)) return;
    this.kept.delete(el);
    if (this.doc.activeElement === el) el.setSelectionRange(el.value.length, el.value.length);
    if (this.caretField === el) this.caretField = null;
    const end = byteAt(el.value, el.value.length);
    if (listens(el, "caret")) this.heard.set(el, { sel: [end, end], rev: this.revOf(el) });
  }
  /** The user may have moved the selection of the focused field, or `el`
   * (SPEC §9, `caret`): the next frame checks it, once however often it
   * moved meanwhile. Another field's check, waiting, is made first. */
  noteCaret(el = this.focusedControl()) {
    if (!el || this.detachedState || !this.isTextField(el) || !listens(el, "caret")) return;
    if (this.caretField && this.caretField !== el) this.flushCaret(this.caretField);
    this.caretField = el;
    if (this.caretFrame) return;
    this.caretFrame = this.frame.ownerDocument.defaultView.requestAnimationFrame(() => {
      this.caretFrame = 0;
      const f = this.caretField;
      this.caretField = null;
      if (f) this.checkCaret(f);
    });
  }
  /** Makes `el`'s check now, if one waits: before another event of the
   * field (SPEC §9). */
  flushCaret(el) {
    if (this.caretField !== el) return;
    this.caretField = null;
    this.checkCaret(el);
  }
  /** `caret`, if the field's selection or its `rev` is not what the program
   * last heard: the user moved it, or edited a field that sends no
   * `input`. */
  checkCaret(el) {
    if (!el.isConnected || this.detachedState || !this.isTextField(el) || !listens(el, "caret")) return;
    const sel = wireSel(el.value, this.selectionOf(el));
    const rev = this.revOf(el);
    const end = byteAt(el.value, el.value.length);
    const h = this.heard.get(el) ?? { sel: [end, end], rev: 0 };
    if (h.sel[0] === sel[0] && h.sel[1] === sel[1] && h.rev === rev) return;
    this.heard.set(el, { sel, rev });
    const id = el.getAttribute("id");
    if (id) this.emit("caret", id, { sel, rev });
  }
};
var NOT_CONTROLS = /* @__PURE__ */ new Set(["hidden", "button", "submit", "reset", "image", "file"]);
function isControl(el) {
  const n = el.localName;
  return n === "input" || n === "textarea" || n === "select";
}
function radioGroup(el) {
  const b = el;
  if (b.localName !== "input" || b.type !== "radio") return null;
  const name = b.getAttribute("name");
  if (!name || !b.isConnected) return null;
  return Array.from(b.ownerDocument.querySelectorAll("input")).filter((r) => r.type === "radio" && r.getAttribute("name") === name && r.form === b.form);
}
function fieldSel(f) {
  const n = f.value.length;
  return { start: f.selectionStart ?? n, end: f.selectionEnd ?? n, backward: f.selectionDirection === "backward" };
}
function isValueField(el) {
  const n = el?.localName;
  return n === "input" || n === "textarea";
}
function isElement(n) {
  return n.nodeType === 1;
}
function targetElement(n) {
  if (!n) return null;
  if (isElement(n)) return n;
  return n.nodeType === 3 ? n.parentElement : null;
}
function buttonMask(button) {
  return button === 1 ? 4 : button === 2 ? 2 : button === 0 ? 1 : 1 << button;
}
var PINCH_MAX_PX = 40;
var WHEEL_REST_MS2 = 150;
var ZOOM_PRECISE = 100;
var ZOOM_NOTCH = 500;
var POINTER_KINDS = /* @__PURE__ */ new Set(["click", "press", "contextmenu", "dragstart", "gesturestart", "wheel"]);
var WHEEL_GESTURE_MS = 150;
function precise(e) {
  if (e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return false;
  if (e.ctrlKey && Math.abs(e.deltaY) < PINCH_MAX_PX) return true;
  if (e.ctrlKey && e.deltaY % 100 === 0) return false;
  if (e.deltaX !== 0) return true;
  const legacy = e.wheelDeltaY;
  if (typeof legacy === "number" && legacy !== 0) {
    const dpr = e.view?.devicePixelRatio || 1;
    return ![legacy, legacy * dpr].some((v) => Math.abs(v / 120 - Math.round(v / 120)) < 0.01);
  }
  return Math.abs(e.deltaY) < 50;
}
function nearestWith(target, what) {
  for (let n = targetElement(target); n; n = n.parentElement) if (listens(n, what)) return n;
  return null;
}
function listens(el, what) {
  return (el.getAttribute("data-on") ?? "").split(/\s+/).includes(what);
}
function dragsOn(el, what) {
  return (el.getAttribute("data-drag") ?? "").split(/\s+/).includes(what);
}
function stepsOf(el) {
  const n = parseSteps(el.getAttribute("data-steps"));
  return n && { el, x: n[0], y: n[1] };
}
function stepInTarget(t, x, y) {
  const n = t && listens(t, "drop") && parseSteps(t.getAttribute("data-steps"));
  if (!t || !n) return {};
  const box = t.getBoundingClientRect();
  const step2 = {};
  if (n[0]) step2.tx = stepAt(x - box.left, box.width, n[0]);
  if (n[1]) step2.ty = stepAt(y - box.top, box.height, n[1]);
  return step2;
}
function coalesced(e) {
  const all = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
  return all.length ? all : [e];
}
function pressureOf(e) {
  return e.pointerType === "pen" ? e.pressure : null;
}
function performanceNow(doc) {
  return doc.defaultView.performance.now();
}
var floats = ([x, y]) => [float(Math.round(x * 1e3) / 1e3 + 0), float(Math.round(y * 1e3) / 1e3 + 0)];
function ancestry(el) {
  const out = [];
  for (let n = el; n; n = n.parentElement) out.push(n);
  return out;
}
function modsOf2(e) {
  const bits = (e.shiftKey ? 1 : 0) | (e.altKey ? 2 : 0) | (e.ctrlKey ? 4 : 0) | (e.metaKey ? 8 : 0);
  return bits || void 0;
}
function takesFocus(el, hyper) {
  if (el.matches(":disabled")) return false;
  switch (el.localName) {
    case "button":
    case "select":
    case "textarea":
      return true;
    case "input":
      return el.type !== "hidden";
    case "a":
    case "area":
      if (el.hasAttribute("href")) return !hyper(el);
      break;
    case "summary": {
      const d = el.parentElement;
      if (d?.localName === "details" && d.querySelector(":scope > summary") === el) return true;
      break;
    }
  }
  const ce = el.getAttribute("contenteditable");
  if (ce !== null && ce.toLowerCase() !== "false" && el.isContentEditable) return true;
  return el.hasAttribute("tabindex") && el.tabIndex >= 0;
}
function focusTargetAt(e, hyper) {
  for (const n of e.composedPath()) {
    if (!isElement(n)) continue;
    if (n.localName === "a" && n.hasAttribute("href") && hyper(n)) return null;
    if (takesFocus(n, hyper)) return n;
    const control = n.localName === "label" ? n.control : null;
    if (control) return takesFocus(control, hyper) ? control : null;
  }
  return null;
}
function mainAxis(dx, dy) {
  return Math.abs(dy) >= Math.abs(dx) ? ["y", dy] : ["x", dx];
}
function keyScroll(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.shiftKey) return e.key === " " ? { axis: "y", sign: -1, by: "page" } : null;
  switch (e.key) {
    case "ArrowDown":
      return { axis: "y", sign: 1, by: "line" };
    case "ArrowUp":
      return { axis: "y", sign: -1, by: "line" };
    case "ArrowRight":
      return { axis: "x", sign: 1, by: "line" };
    case "ArrowLeft":
      return { axis: "x", sign: -1, by: "line" };
    case "PageDown":
    case " ":
      return { axis: "y", sign: 1, by: "page" };
    case "PageUp":
      return { axis: "y", sign: -1, by: "page" };
    case "End":
      return { axis: "y", sign: 1, by: "end" };
    case "Home":
      return { axis: "y", sign: -1, by: "end" };
  }
  return null;
}
function listOpen(el) {
  if (el?.localName !== "select") return false;
  try {
    return el.matches(":open");
  } catch {
    return false;
  }
}
function typesNoText(e) {
  if (e.getModifierState?.("AltGraph")) return false;
  if ([...e.key].length === 1) return e.ctrlKey || e.metaKey;
  return !NOT_KEYS.has(e.key);
}
function typedKeys(e, data) {
  if (data === null) return [{ key: pressNames(e).at(-1) ?? null, data: "" }];
  const keys = inputKeys(data);
  return e.metaKey ? keys.map((k) => k.key !== null && !/(^|\+)super\+/.test(k.key) ? { ...k, key: null } : k) : keys;
}
function asked(keymap, e, data) {
  const named = typesNoText(e) ? pressNames(e).find((n) => keymap.binds(n)) : void 0;
  return named !== void 0 ? [named] : typedKeys(e, data).flatMap((k) => k.key === null ? [] : [k.key]);
}
function submitFrom(el) {
  const form = el.form ?? el.closest("form");
  if (!form) return;
  const controls = Array.from(form.elements);
  const button = controls.find((c) => c.localName === "button" && (c.type || "submit") === "submit" || c.localName === "input" && (c.type === "submit" || c.type === "image"));
  if (button) {
    if (!button.disabled) button.click();
    return;
  }
  const blocking = controls.filter((c) => c.localName === "input" && (FIELD_TYPES.has(c.type) || DATE_TYPES.has(c.type)));
  if (blocking.length <= 1) form.requestSubmit();
}

// src/version.ts
var VERSION = "0.13.0";
var HOST = "@neuroplastio/xterm-addon-hotty";

// src/wire.ts
var OSC = 7279;
var CHUNK = 4096;
var MAX_COMMAND = 16 << 20;
var encodedMax = (max) => Math.ceil((max + Math.floor(max / 256) + 64) / 3) * 4;
var Control = class _Control {
  pairs;
  constructor(pairs = []) {
    this.pairs = pairs;
  }
  static parse(text) {
    const pairs = [];
    if (text === "") return new _Control(pairs);
    for (const part of text.split(":")) {
      const eq = part.indexOf("=");
      if (eq <= 0) throw new Error(`bad control pair ${JSON.stringify(part)}`);
      pairs.push([part.slice(0, eq), part.slice(eq + 1)]);
    }
    return new _Control(pairs);
  }
  get(key) {
    for (const [k, v] of this.pairs) if (k === key) return v;
    return void 0;
  }
  set(key, value) {
    const i = this.pairs.findIndex(([k]) => k === key);
    if (i >= 0) this.pairs[i] = [key, value];
    else this.pairs.push([key, value]);
    return this;
  }
  delete(key) {
    const i = this.pairs.findIndex(([k]) => k === key);
    if (i >= 0) this.pairs.splice(i, 1);
    return this;
  }
  /** A continuation chunk carries nothing but `m` (SPEC §3.4). */
  onlyChunkKeys() {
    return this.pairs.every(([k]) => k === "m");
  }
  encode() {
    return this.pairs.map(([k, v]) => `${k}=${clean2(v)}`).join(":");
  }
};
function clean2(value) {
  return value.replace(/[^\x20-\x7e]|[:;=]/gu, "_");
}
var Assembler = class {
  partial = null;
  /** A chunked command was dropped as too large: its further chunks are dropped too, until its last. */
  dropping = false;
  /** A full reset ends the session, including a resource partway in. */
  reset() {
    this.partial = null;
    this.dropping = false;
  }
  /** Feeds the data of one OSC 7279 sequence. */
  feed(data) {
    const semi = data.indexOf(";");
    const ctlText = semi < 0 ? data : data.slice(0, semi);
    const b64 = semi < 0 ? "" : data.slice(semi + 1);
    let control;
    try {
      control = Control.parse(ctlText);
    } catch (e) {
      this.partial = null;
      return [{ kind: "invalid", reason: String(e.message) }];
    }
    const more = control.get("m") === "1";
    const dropping = this.dropping;
    this.dropping = false;
    if (dropping && !this.partial && control.get("m") !== void 0 && control.onlyChunkKeys()) {
      this.dropping = more;
      return [{ kind: "partial" }];
    }
    const partial = this.partial;
    this.partial = null;
    if (partial && control.onlyChunkKeys()) {
      partial.b64.push(b64);
      partial.size += b64.length;
      if (partial.size > encodedMax(MAX_COMMAND)) {
        this.dropping = more;
        return [{ kind: "invalid", reason: "command too large" }];
      }
      if (more) {
        this.partial = partial;
        return [{ kind: "partial" }];
      }
      return settle2([], emit(partial.control, partial.b64.join("")));
    }
    const out = [];
    if (partial) out.push({ kind: "invalid", reason: "chunked command interrupted" });
    if (more) {
      this.partial = { control, b64: [b64], size: b64.length };
      out.push({ kind: "partial" });
      return out;
    }
    return settle2(out, emit(control, b64));
  }
};
function settle2(out, d) {
  if (d instanceof Promise) return d.then((x) => [...out, x]);
  out.push(d);
  return out;
}
function emit(control, b64) {
  const fail = (e) => ({ kind: "invalid", reason: `bad payload: ${e.message}` });
  let bytes;
  try {
    bytes = fromBase64(b64);
  } catch (e) {
    return fail(e);
  }
  const done2 = (payload) => {
    control.delete("m").delete("o");
    return { kind: "command", command: { control, payload } };
  };
  if (control.get("o") === "z") return inflate(bytes).then(done2, fail);
  if (bytes.length > MAX_COMMAND) return { kind: "invalid", reason: "command too large" };
  return done2(bytes);
}
function fromBase64(b64) {
  const s = b64.replace(/\s+/g, "");
  if (s === "") return new Uint8Array(0);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(bin);
}
async function inflate(bytes, max = MAX_COMMAND) {
  const ds = new DecompressionStream("deflate");
  const writer = ds.writable.getWriter();
  writer.write(bytes).catch(() => {
  });
  writer.close().catch(() => {
  });
  const reader = ds.readable.getReader();
  const parts = [];
  let size = 0;
  for (; ; ) {
    const { done: done2, value } = await reader.read();
    if (done2) break;
    size += value.length;
    if (size > max) {
      void reader.cancel().catch(() => {
      });
      throw new Error("command too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at2 = 0;
  for (const p of parts) {
    out.set(p, at2);
    at2 += p.length;
  }
  return out;
}
var utf82 = new TextDecoder("utf-8", { fatal: false });
var utf8Encoder = new TextEncoder();
var strictUtf8 = new TextDecoder("utf-8", { fatal: true });
function strictText(bytes) {
  try {
    return strictUtf8.decode(bytes);
  } catch {
    return null;
  }
}
function encode(control, payload = new Uint8Array(0)) {
  const bytes = typeof payload === "string" ? utf8Encoder.encode(payload) : payload;
  const b64 = toBase64(bytes);
  const osc = (ctl, chunk) => `\x1B]${OSC};${ctl}${chunk === null ? "" : `;${chunk}`}\x1B\\`;
  if (b64.length <= CHUNK) return osc(control.encode(), b64 === "" ? null : b64);
  let out = "";
  for (let i = 0; i < b64.length; i += CHUNK) {
    const last = i + CHUNK >= b64.length;
    const ctl = i === 0 ? new Control([...control.pairs]).set("m", "1") : new Control([["m", last ? "0" : "1"]]);
    out += osc(ctl.encode(), b64.slice(i, i + CHUNK));
  }
  return out;
}
async function decodeAll(stream) {
  const a = new Assembler();
  const out = [];
  const re = /\x1b\]7279;([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
  for (const m of stream.matchAll(re)) {
    for (const d of await a.feed(m[1])) if (d.kind === "command") out.push(d.command);
  }
  return out;
}

// src/pace.ts
var DEFAULT_FRAME = 1e3 / 60;
var HELD = /* @__PURE__ */ new Set(["drag", "move", "wheel", "gesture", "hover", "caret", "view", "fit", "input", AIM]);
function isHeld(e) {
  if (e.s === "") return e.e === "command" && e.repeat === true;
  if ((e.e === "hover" || e.e === "move") && e.detail?.out === true) return false;
  return HELD.has(e.e);
}
var Pacer = class {
  /** How long a frame of the display shows, in ms: a surface sends at most
   * one round a frame while another is out. */
  frame = DEFAULT_FRAME;
  /** When above 0, the most rounds a surface keeps out, as a test keeps it
   * at one (SPEC §16). */
  limit = 0;
  /** The paced surfaces, by name; the stream is "". */
  surfaces = /* @__PURE__ */ new Map();
  /** The events sent each surface, and the stream under "": what an ack
   * counts. */
  counts = /* @__PURE__ */ new Map();
  /** The surface whose event the last one to be paced was, where it went. */
  went = null;
  /** What answers released, to go out first at the next `pace`, counted. */
  released = [];
  /** Whether surface `s` is paced; "" is the terminal's stream. */
  paced(s) {
    return this.surfaces.has(s);
  }
  /** Whether anything is paced, or released and still to go. */
  any() {
    return this.surfaces.size > 0 || this.released.length > 0;
  }
  /** How many events surface `s` has been sent, "" for the stream: what the
   * program's ack counts. */
  sent(s) {
    return this.counts.get(s) ?? 0;
  }
  /** When the earliest surface holding events may send them without an
   * answer, for a frame to call `pace(at, [])` at; null when none waits on
   * time. Events already released go at the next `pace`, so that is now. */
  next(now) {
    if (this.released.length) return now;
    let at2 = null;
    for (const s of this.surfaces.values()) {
      if (!s.held.length) continue;
      const t = s.win.next(now, this.frame, this.limit);
      if (t !== null && (at2 === null || t < at2)) at2 = t;
    }
    return at2;
  }
  /** Surface `s` was created (its `a=doc`), or the stream heard a query's
   * reply: its count starts again at 0, with its last ack 0 and no round
   * out. */
  restart(s) {
    this.counts.set(s, 0);
    const p = this.surfaces.get(s);
    if (p) p.win.restart();
  }
  /** Surface `s` went: its count and its pacing with it. */
  forget(s) {
    this.counts.delete(s);
    this.surfaces.delete(s);
  }
  /** Every surface went; the stream keeps its count and its pacing. */
  forgetSurfaces() {
    for (const s of [...this.surfaces.keys()]) if (s !== "") this.surfaces.delete(s);
    for (const s of [...this.counts.keys()]) if (s !== "") this.counts.delete(s);
  }
  /** Pacing on or off for surface `s` ("" the stream). Off, what it holds
   * goes at the next `pace` as one round that needs no answer. */
  setPaced(now, s, on) {
    const p = this.surfaces.get(s);
    if (on) {
      if (!p) this.surfaces.set(s, { win: new Window(), held: [], hovered: "" });
      return;
    }
    if (!p) return;
    this.surfaces.delete(s);
    this.released = this.flushOne(now, s, p, this.released, false);
  }
  /** What surface `s` ("" the stream) holds goes at the next `pace`, as a
   * round: a switch of screen, or an `a=edit` that changes `take`. */
  release(now, s) {
    const p = this.surfaces.get(s);
    if (p) this.released = this.flushOne(now, s, p, this.released, true);
  }
  /**
   * An answer: a command to surface `s` ("" the stream) with `ack`. It
   * answers every round out that the ack covers, which releases what is
   * held to the next `pace` when the window has room. On a surface that is
   * not paced it does nothing.
   */
  answer(now, s, ack) {
    const p = this.surfaces.get(s);
    if (!p) return;
    p.win.answer(now, this.frame, ack, this.sent(s));
    if (p.held.length && p.win.room(now, this.frame, this.limit)) this.released = this.flushOne(now, s, p, this.released, true);
  }
  /** Everything released and held, at `now`, for what the host writes to
   * the program that must not overtake it: a reply, a key's bytes, a paste,
   * a mouse report. */
  flush(now) {
    const out = this.released;
    this.released = [];
    return this.flushEvery(now, out);
  }
  /** The events the host made, at `now`, paced: what a paced surface holds
   * stays here until the program answers, or the window has room at a later
   * `pace`. With none, what may go now. */
  pace(now, events) {
    let out = this.released;
    this.released = [];
    if (this.surfaces.size === 0) {
      for (const e of events) this.emit(out, e);
      return out;
    }
    for (const name of this.names()) {
      const p = this.surfaces.get(name);
      if (p.held.length && p.win.room(now, this.frame, this.limit)) out = this.flushOne(now, name, p, out, true);
    }
    for (const e of events) {
      const held2 = isHeld(e);
      if (!held2) out = this.flushEvery(now, out);
      const p = this.surfaces.get(e.s);
      if (!p) {
        this.emit(out, e);
        continue;
      }
      const along2 = e.follows === true && !p.held.length && this.went === e.s;
      this.went = null;
      if (held2 && !along2 && (p.held.length || !p.win.room(now, this.frame, this.limit))) {
        hold(p, e);
        continue;
      }
      this.emit(out, e);
      if (e.e === "hover") p.hovered = e.t;
      this.went = e.s;
      p.win.send(now, this.frame, this.limit, this.sent(e.s));
    }
    return out;
  }
  emit(out, e) {
    const count = this.sent(e.s) + 1;
    this.counts.set(e.s, count);
    out.push(e);
    for (const mark of e.marks ?? []) mark(count);
  }
  names() {
    return [...this.surfaces.keys()].sort();
  }
  flushEvery(now, out) {
    for (const name of this.names()) {
      const p = this.surfaces.get(name);
      if (p.held.length) out = this.flushOne(now, name, p, out, true);
    }
    return out;
  }
  /** What `p` holds, appended to `out` in the order each first came, as a
   * round out when `round` is true. */
  flushOne(now, s, p, out, round) {
    if (!p.held.length) return out;
    const before = out.length;
    for (const h of p.held) {
      if (h.event.e === "hover") {
        if (h.merged > 1 && h.event.t === p.hovered) continue;
        p.hovered = h.event.t;
      }
      this.emit(out, h.event);
    }
    p.held = [];
    if (round && out.length > before) p.win.send(now, this.frame, this.limit, this.sent(s));
    return out;
  }
};
function hold(p, e) {
  for (let i = p.held.length - 1; i >= 0; i--) {
    const h = p.held[i];
    if (h.event.finger !== e.finger) continue;
    if (mergeable(h.event, e)) {
      const marks = [...h.event.marks ?? [], ...e.marks ?? []];
      h.event = merge(h.event, e);
      if (marks.length) h.event = { ...h.event, marks };
      h.merged++;
      return;
    }
    break;
  }
  p.held.push({ event: e, merged: 1 });
}
function mergeable(h, next) {
  if (h.e === "input" && next.e === "caret") return h.t === next.t;
  if (h.e === "hover" && next.e === "hover") return true;
  if (h.e !== next.e || h.t !== next.t || h.detail?.mods !== next.detail?.mods) return false;
  if (h.e === "wheel") return h.detail?.precise === next.detail?.precise;
  if (h.e === "command") return h.detail?.name === next.detail?.name && h.detail?.key === next.detail?.key;
  return true;
}
function merge(h, next) {
  const a = h.detail ?? {};
  const b = next.detail ?? {};
  if (h.e === "input" && next.e === "caret") return { ...h, detail: { ...a, sel: b.sel } };
  if (h.e === "drag") {
    const d = { ...b };
    if (Array.isArray(a.pts)) d.pts = [...a.pts, ...b.pts ?? []];
    d.pressure = Array.isArray(a.pressure) && Array.isArray(b.pressure) ? [...a.pressure, ...b.pressure] : void 0;
    return { ...next, detail: d };
  }
  if (h.e === "wheel") {
    const sum = (k) => float(Math.round(((a[k]?.value ?? 0) + (b[k]?.value ?? 0)) * 100) / 100);
    return { ...next, detail: { ...b, dx: sum("dx"), dy: sum("dy") } };
  }
  if (h.e === "command") {
    const times = (x) => Math.max(typeof x === "number" ? x : 1, 1);
    return { ...next, detail: { ...b, times: times(a.times) + times(b.times) } };
  }
  return next;
}
var LATENCY_COUNT = 32;
var QUICKEST_LEFT_OUT = 3;
var PACE_COUNT = 8;
var PACES_TRUSTED = 3;
var WINDOW_MAX = 16;
var GAP_STALE = 5e3;
var Window = class {
  /** The rounds out, oldest first. */
  sentRounds = [];
  /** The highest ack heard. */
  acked = 0;
  /** The rounds that may be out; 0 counts as 1. */
  w = 0;
  latencies = [];
  paces = [];
  gap = 0;
  gapAt = 0;
  hasGap = false;
  /** When the last answer came, and whether its round waited at the
   * program. */
  lastAt = null;
  waited = false;
  /** The rounds that may be out, at least 1. */
  get size() {
    return Math.max(this.w, 1);
  }
  /** Counting starts again: no round out, the last ack 0. */
  restart() {
    this.acked = 0;
    this.sentRounds = [];
  }
  most(limit) {
    return limit > 0 ? Math.min(this.size, limit) : this.size;
  }
  /** Whether a round may go at `now`: fewer than the window are out, and
   * while one is, the gate passed since the last went. */
  room(now, frame, limit = 0) {
    const n = this.sentRounds.length;
    if (n === 0) return true;
    return n < this.most(limit) && since(now, this.sentRounds[n - 1].at) >= this.gate(frame);
  }
  /** How far apart rounds go while one is out: a frame, or the round trip
   * when it is shorter, so a near program that answers in less than a
   * frame isn't held for one. Never under a quarter frame: what comes at
   * once is one round. */
  gate(frame) {
    if (!this.latencies.length) return frame;
    return Math.max(Math.min(frame, this.base()), frame / 4);
  }
  /** The earliest `room` may be true without an answer: now with nothing
   * out, the gate after the last round with room in the window; null when
   * only an answer can make room. */
  next(now, frame, limit = 0) {
    const n = this.sentRounds.length;
    if (n === 0) return now;
    if (n < this.most(limit)) return this.sentRounds[n - 1].at + this.gate(frame);
    return null;
  }
  /** Events went at `now`, the surface's count at `end` after them: a
   * round, or part of the last one when it went within the gate. */
  send(now, frame, limit, end) {
    if (end <= this.acked) return;
    const n = this.sentRounds.length;
    if (n > 0 && since(now, this.sentRounds[n - 1].at) < this.gate(frame)) {
      this.sentRounds[n - 1].end = end;
      return;
    }
    this.sentRounds.push({ at: now, end, full: n + 1 >= this.most(limit) });
  }
  /** An answer at `now` with its ack: it answers every round out the ack
   * covers, and one past `sent`, the surface's count, covers them all. An
   * ack no greater than the last answers nothing. Returns whether the
   * window changed. */
  answer(now, frame, ack, sent) {
    ack = Math.min(ack, sent);
    if (ack <= this.acked) return false;
    this.acked = ack;
    let n = 0;
    while (n < this.sentRounds.length && this.sentRounds[n].end <= ack) n++;
    if (n === 0) return false;
    const answered = this.sentRounds.slice(0, n);
    this.sentRounds = this.sentRounds.slice(n);
    let full = false;
    for (const r of answered) {
      this.latencies = push(this.latencies, since(now, r.at), LATENCY_COUNT);
      full ||= r.full;
    }
    const waited = since(now, answered[0].at) > this.base() + frame / 2;
    const sample = this.lastAt !== null && waited && this.waited ? since(now, this.lastAt) : full && !waited ? 0 : null;
    this.waited = waited;
    if (sample !== null) {
      this.paces = push(this.paces, sample, PACE_COUNT);
      if (this.paces.length >= PACES_TRUSTED) {
        const sorted = [...this.paces].sort((x, y) => x - y);
        this.gap = sorted[Math.floor(sorted.length / 2)];
        this.gapAt = now;
        this.hasGap = true;
      }
    }
    this.lastAt = now;
    const target = this.target(now, frame);
    const next = full ? Math.min(target, this.size + 1) : Math.min(target, this.size);
    if (next === this.w) return false;
    this.w = next;
    return true;
  }
  /** The answer latency: the shortest of the latest, but the quickest few
   * once there are all of them. */
  base() {
    if (!this.latencies.length) return 0;
    const sorted = [...this.latencies].sort((x, y) => x - y);
    return sorted[sorted.length >= LATENCY_COUNT ? QUICKEST_LEFT_OUT : 0];
  }
  target(now, frame) {
    const base = this.base();
    const over = (d, least) => {
      const v = Math.round(base / d);
      if (!(v >= least)) return least;
      return Math.min(v, WINDOW_MAX);
    };
    if (this.hasGap && since(now, this.gapAt) < GAP_STALE) return over(Math.max(this.gap, frame), this.gap <= frame ? 2 : 1);
    return over(frame, 2);
  }
};
function push(xs, x, n) {
  const out = [...xs, x];
  return out.length > n ? out.slice(out.length - n) : out;
}
function since(now, at2) {
  return Math.max(now - at2, 0);
}
function readAck(v) {
  if (!/^(0|[1-9][0-9]*)$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

// src/addon.ts
var mac2 = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function browserKeys(e) {
  if (e.key === "F5" || e.key === "F11" || e.key === "F12") return true;
  if (mac2 && e.metaKey) return true;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && !e.altKey && k === "r") return true;
  if (mod && ["=", "+", "-", "0"].includes(e.key)) return true;
  if (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(k)) return true;
  return false;
}
function fontsUrl(fonts) {
  if (!fonts) return "";
  try {
    const u = new URL(fonts, document.baseURI);
    if (!u.pathname.endsWith("/")) u.pathname += "/";
    u.search = u.hash = "";
    return u.href;
  } catch {
    return "";
  }
}
function copyKeys(e) {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c";
}
var GESTURE_MS = 150;
var SPEAKS = ["0.13", "0.12", "0.11"];
function answerIn(v) {
  const listed = (v ?? "").split(",");
  const shared = SPEAKS.find((s) => listed.includes(s));
  if (shared === void 0) throw new Failure("EVERSION", [...SPEAKS].reverse().join(","));
  return shared;
}
var LABEL_CHARS = 32;
var COLUMN_ITEMS = 10;
var Failure = class extends Error {
  code;
  constructor(code, detail) {
    super(detail);
    this.code = code;
  }
};
var MAX_PIXELS = 16777216;
function fixedSize(c) {
  const size = (k) => {
    const text = c.get(k) ?? "";
    const n = Number(text);
    if (!/^[0-9]+$/.test(text) || n < 1 || n > 1e3) throw new Failure("EINVAL", `${k} is a whole number from 1 to 1000`);
    return n;
  };
  return { cols: size("c"), rows: size("r") };
}
var NOT_OF_CELLS = ["x", "y", "w", "h", "z", "b", "p", "f", "v", "pace", "motion"];
function gridSize(c) {
  const other = NOT_OF_CELLS.find((k) => c.get(k) !== void 0);
  if (other) throw new Failure("EINVAL", `cells are placed without ${other}`);
  return fixedSize(c);
}
var FEATURES = ["passthrough", "count", "menu", "hover", "feedback"];
var keysOf = (e) => ({ altKey: e.altKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, metaKey: e.metaKey });
var HottyAddon = class {
  term;
  /** The motion stage and its sources (SPEC §5.6), once a program has one. */
  motion = null;
  /** The cells surfaces (SPEC §5.6), and where each is placed. */
  grids = /* @__PURE__ */ new Map();
  /** The sources (SPEC §5.6) whose surfaces are not made yet. */
  drafts = /* @__PURE__ */ new Map();
  /** The session's query was answered in 0.13, which its motion and cells
   * need: what a program sends before one has none. */
  motions = false;
  opts;
  store;
  surfaces = /* @__PURE__ */ new Map();
  placements = /* @__PURE__ */ new Map();
  assembler = new Assembler();
  /** Replies' and events' bodies (SPEC §3.3), each sent as it is written. */
  writer = new Writer();
  disposables = [];
  layer = null;
  /** The terminal's element, whose presses drop the surfaces' selections,
   * and whose focus moves an `a=focus` that waits (`watch`). */
  pressed = null;
  dropSelections = () => {
    for (const s of this.surfaces.values()) s.clearSelection();
  };
  /** A press on the cells drops the surfaces' selections. A click (SPEC
   * §10.1: the primary button, without Alt) also ends an `a=focus` that
   * waits: the keyboard comes back to the terminal. */
  cellsPressed = (e) => {
    this.dropSelections();
    if (e.button === 0 && !e.altKey) for (const s of this.surfaces.values()) s.dropWait(true);
  };
  /** A mouse gesture that started on the cells can cross into an iframe. */
  cellHold = null;
  cellPointerDown = (e) => {
    if (e.pointerType === "touch" || e.button < 0 || !(e.buttons & buttonMask(e.button)) || this.motion?.contains(e.target)) return;
    this.cellHold = { pointer: e.pointerId, buttons: e.buttons };
    if (this.term.modes.mouseTrackingMode !== "none" && e.target instanceof Element) {
      try {
        e.target.setPointerCapture(e.pointerId);
      } catch {
      }
    }
  };
  cellPointerChange = (e) => {
    const hold2 = this.cellHold;
    if (!hold2 || hold2.pointer !== e.pointerId) return;
    if (e.type === "pointercancel" || !e.buttons) this.cellHold = null;
    else hold2.buttons = e.buttons;
  };
  /** Focus comes into the terminal, and not by a click (Tab, or the page
   * focusing it): an `a=focus` that waited moves now. */
  focusIn = () => {
    for (const s of this.surfaces.values()) s.takeFocus();
  };
  /** Commands held while synchronized output is on (PROTOCOL §5). */
  held = [];
  /** How many times the alternate screen was entered: a placement held on
   * one that has gone since goes with it. */
  altScreens = 0;
  heldTimer = null;
  css = "";
  policy;
  /** The `fonts` option, absolute, ending in a slash; "" without it. */
  fonts;
  metrics = { cellW: 0, cellH: 0, key: "" };
  /** The capabilities the program last heard (SPEC §4), from its query or a
   * `caps` event; null while it has asked for none. */
  heard = null;
  /** The hotty version the session speaks (SPEC §4, HOST.md §5.1): the one
   *  the last query was answered in, until a full reset (RIS). Before a
   *  query it is the highest the addon speaks. */
  version = SPEAKS[0];
  /** The font and the cell (CSS px) it heard them with: a new cell is owed
   * as `cellcss` when the font changed, or by more than a device pixel's
   * rounding (SPEC §5.3). */
  told = { cellW: 0, cellH: 0, font: "" };
  capsTimer = null;
  pixelWatch = null;
  /** A surface's key is being forwarded to the terminal (`key`), and the
   * terminal's own focus is held off meanwhile. A program in the page may
   * answer the key inside its dispatch, since xterm.js parses what follows
   * user input at once: a surface that gives the keyboard back then has
   * its focus carried out once the key is through. */
  forwarding = false;
  focusAfter = false;
  /** The wheel gesture under way: the surface its last wheel was over ("" for
   * the cells), where it goes, and when that wheel came. */
  gesture = null;
  /** How keys are read (SPEC §10.4): `mod` is `super` on a Mac, `ctrl` elsewhere. */
  keys;
  /** The edit commands the program takes on each screen (SPEC §10.6). */
  taken = { normal: /* @__PURE__ */ new Set(), alternate: /* @__PURE__ */ new Set() };
  /** Keys whose keydown was a command: their release sends nothing. */
  commandCodes = /* @__PURE__ */ new Set();
  /** A paste command waiting for the browser's paste, which brings the
   * clipboard's text: the key, and the fallback that reads it instead. */
  pasting = null;
  inputQueue = [];
  drainInput = null;
  restoreInput = null;
  /** `encodeKey` runs a key through xterm.js: it is not typed. */
  encoding = false;
  /** The program's menu on each screen (SPEC §10.7). */
  menus = new Menus();
  /** The cells where a finger drags as the mouse, on each screen (SPEC
   * §9.6). */
  touchAreas = { normal: [], alternate: [] };
  /** The keys of the level shown (`a=menu:show=1`), null when none is, and
   * where it shows. */
  shownSeq = null;
  menuEl = null;
  /** The terminal's element, whose paste a `paste` command takes. */
  pasteOn = null;
  /** Paces the events of the surfaces placed with `pace=1`, and of the
   * terminal's stream on a screen whose `a=edit` has it (SPEC §9.10), and
   * counts every event the program is sent, which its acks count. */
  pacer = new Pacer();
  /** Whether each screen's `a=edit` asked for `pace=1` (SPEC §10.6). */
  editPace = { normal: false, alternate: false };
  /** The frame that sends what a paced surface may send without an
   * answer, and when the last one came (`paceFrame`). */
  paceRaf = 0;
  lastFrameAt = 0;
  /** The latest frames' lengths, in ms, of which the pacer takes the median. */
  frames = [];
  /** The addon is writing to the program: what it writes goes through the
   * terminal's input, which sends what is held before anything else. */
  writing = 0;
  constructor(options = {}) {
    this.opts = { maxSurfaces: 64, resourceQuota: 64 << 20, ...options };
    const platform = { mod: mac2 ? "super" : "ctrl" };
    this.keys = { platform };
    this.policy = clean(options.network);
    this.fonts = fontsUrl(options.fonts);
    this.store = new Store(this.opts.resourceQuota);
    this.pacer.limit = options.paceWindow ?? 0;
    this.store.onChange = (names) => {
      for (const s of this.surfaces.values()) s.refresh(names);
      for (const s of this.motion?.allCopies() ?? []) s.refresh(names);
    };
  }
  /** Alternate scroll (`CSI ? 1007 h`): on the alternate screen, with no
   * mouse reports, a wheel or a touch drag is arrow keys. Off until a
   * program sets it, as in hottyterm: on, a wheel meant for a surface
   * reaches a hotty program as keys. RIS turns it off. */
  alternateScroll = false;
  activate(term) {
    this.term = term;
    this.orderInput();
    term.attachCustomWheelEventHandler(
      () => this.alternateScroll || term.buffer.active.type !== "alternate" || term.modes.mouseTrackingMode !== "none"
    );
    term.attachCustomKeyEventHandler((e) => {
      if (this.copyKey(e)) return false;
      if (!this.encoding) {
        if (e.type === "keyup" && this.commandCodes.delete(e.code)) return false;
        if (e.type === "keydown") {
          this.menuKey(e);
          if (this.command(e)) return false;
        }
      }
      return !this.browserKey(e);
    });
    this.disposables.push(
      term.onSelectionChange(() => {
        if (term.hasSelection()) this.dropSelections();
      })
    );
    const p = term.parser;
    this.disposables.push(
      p.registerOscHandler(OSC, (data) => this.onOsc(data)),
      // `CSI ? 2026 l` ends a synchronized batch: apply what was held, then
      // let xterm handle the mode as usual.
      p.registerCsiHandler({ prefix: "?", final: "l" }, (params) => {
        if (params.some((x) => x === 2026)) this.release();
        if (params.some((x) => x === 1007)) this.alternateScroll = false;
        return false;
      }),
      p.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
        if (params.some((x) => x === 1007)) this.alternateScroll = true;
        return false;
      }),
      // RIS: every surface goes (PROTOCOL §4).
      p.registerEscHandler({ final: "c" }, () => {
        this.reset();
        this.alternateScroll = false;
        this.clearPaste();
        this.cellHold = null;
        this.store.clear();
        this.assembler.reset();
        this.version = SPEAKS[0];
        this.motions = false;
        this.taken.normal.clear();
        this.taken.alternate.clear();
        this.editPace.normal = this.editPace.alternate = false;
        this.pacer = new Pacer();
        this.pacer.limit = this.opts.paceWindow ?? 0;
        this.touchAreas.normal = [];
        this.touchAreas.alternate = [];
        this.menus.clear();
        this.shownSeq = null;
        this.drawMenu();
        return false;
      }),
      term.buffer.onBufferChange((b) => this.onBufferChange(b.type)),
      term.onRender(() => {
        this.bindPointerKind();
        this.bindTouch();
        this.bindPaste();
        this.checkMetrics();
      }),
      term.onResize(() => this.checkMetrics()),
      term.onScroll(() => this.reposition()),
      term.onWriteParsed(() => this.reposition())
    );
    this.watchPixels();
  }
  /** A zoom, or a display with another pixel density, changes
   * `--hotty-px` (SPEC §5.3, §8) even where nothing is drawn: the media
   * query for the current density stops matching when it changes. */
  watchPixels() {
    this.pixelWatch?.dispose();
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const changed = () => {
      this.checkMetrics();
      this.watchPixels();
    };
    query.addEventListener("change", changed, { once: true });
    this.pixelWatch = { dispose: () => query.removeEventListener("change", changed) };
  }
  dispose() {
    if (this.paceRaf) cancelAnimationFrame(this.paceRaf);
    this.paceRaf = 0;
    this.clearPaste();
    this.pasteOn?.removeEventListener("paste", this.onPaste, true);
    this.pasteOn = null;
    this.menuEl?.remove();
    this.menuEl = null;
    this.cellTouch?.dispose();
    this.cellTouch = null;
    this.reset();
    this.store.clear();
    this.assembler.reset();
    if (this.capsTimer) clearTimeout(this.capsTimer);
    this.capsTimer = null;
    this.pixelWatch?.dispose();
    this.pixelWatch = null;
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.layer?.remove();
    this.layer = null;
    this.unwatch();
  }
  /**
   * An element of a surface as the program wrote it (tag, attributes, text,
   * child elements): the shape the shared conformance vectors check
   * (conformance/README.md). `null` if there is no such surface or element.
   */
  inspect(surface, id) {
    const s = this.surfaces.get(surface);
    const el = s?.doc.getElementById(id);
    if (!s || !el) return null;
    return s.asProgram(() => ({
      tag: el.localName,
      attrs: Object.fromEntries(s.resolver.attributes(el)),
      text: el.textContent ?? "",
      children: Array.from(el.children, (c) => [c.localName, c.getAttribute("id"), c.textContent ?? ""])
    }));
  }
  /**
   * What the addon shows of an element that its document does not have
   * (SPEC §9.11), as the shared vectors' `look` steps check it: each of
   * `props` as the number the addon set, `aria-busy` as shown, whether it
   * is `:active`, and whether a provisional stroke is on it. `null` if
   * there is no such surface or element.
   */
  look(surface, id, props = []) {
    return this.surfaces.get(surface)?.look(id, props) ?? null;
  }
  /** Stops what the motion stage (SPEC §5.6) has under way, a gesture or a
   * flight, and shows its plan's own pose: for a page that takes the user
   * elsewhere meanwhile, as its Back does. */
  cancelMotion() {
    this.motion?.cancel();
  }
  /** The motion stage's camera where the user has it now, which the last
   * `camera` event may be behind; undefined without one. */
  get motionCamera() {
    return this.motion?.camera;
  }
  // --- Wire -----------------------------------------------------------------
  onOsc(data) {
    const decoded = this.assembler.feed(data);
    if (decoded instanceof Promise) return decoded.then((d) => this.run(d)).then(() => true);
    const r = this.run(decoded);
    return r instanceof Promise ? r.then(() => true) : true;
  }
  run(decoded) {
    let chain;
    for (const d of decoded) {
      if (d.kind === "invalid") this.opts.onInvalid?.(d.reason);
      if (d.kind !== "command") continue;
      const cmd = d.command;
      chain = sequence(chain, () => this.submit(cmd));
    }
    return chain;
  }
  submit(cmd) {
    if (this.term.modes.synchronizedOutputMode && !["q", "hit"].includes(cmd.control.get("a") ?? "")) {
      const at2 = cmd.control.get("a") === "place" ? this.hold(cmd.control) : void 0;
      this.held.push({ cmd, at: at2 });
      this.heldTimer ??= setTimeout(() => this.release(), 1e3);
      return;
    }
    return this.apply([{ cmd }]);
  }
  /**
   * A placement held in a batch is drawn when the batch ends (SPEC §6.3),
   * but it goes where the cursor is as it comes, and unless `C=1` it moves
   * the cursor below it then (§5.2), so what the batch writes next is below
   * it. How far is its rows: for `r=auto` only the document can tell, so
   * what the batch held before it is applied first (and may be drawn
   * before the batch ends). A place that will fail moves nothing.
   */
  hold(c) {
    const at2 = this.cursorSpot();
    if (c.get("C") === "1") return at2;
    const r = c.get("r");
    if (r === void 0 || r === "auto") this.release();
    try {
      const name = this.surfaceName(c);
      if (this.cellsHeld(name)) {
        at2.rows = gridSize(c).rows;
        this.moveCursorBelow(at2.rows);
        return at2;
      }
      if (!this.surfaces.has(name) && !this.held.some((h) => h.cmd.control.get("a") === "doc" && h.cmd.control.get("s") === name)) return at2;
      const { cellW, cellH } = this.cell();
      const { rows, win } = this.measure(c, (cols) => this.existing(c).contentRows(cols, cellW, cellH));
      at2.rows = rows;
      this.moveCursorBelow(win.h);
      const p = this.placements.get(name);
      if (p) this.position(p);
    } catch {
    }
    return at2;
  }
  /** Whether `name` is a cells surface once what the batch holds is
   * applied. */
  cellsHeld(name) {
    const last = this.held.findLast(({ cmd }) => ["doc", "cells"].includes(cmd.control.get("a") ?? "") && cmd.control.get("s") === name);
    return last ? last.cmd.control.get("a") === "cells" : this.grids.has(name);
  }
  release() {
    if (this.heldTimer) clearTimeout(this.heldTimer);
    this.heldTimer = null;
    const batch = this.held;
    this.held = [];
    if (batch.length) void this.apply(batch);
  }
  apply(batch) {
    const t0 = performance.now();
    let chain;
    for (const { cmd, at: at2 } of batch) chain = sequence(chain, () => this.handle(cmd, at2));
    const done2 = () => this.opts.onFrame?.({ commands: batch.length, applyMs: performance.now() - t0 });
    if (chain) return chain.then(done2);
    done2();
  }
  handle(cmd, at2) {
    const action = cmd.control.get("a") ?? "";
    const quiet = Number(cmd.control.get("q") ?? (action === "q" || action === "hit" || cmd.control.get("n") !== void 0 ? "0" : "1"));
    const ok = (r) => {
      if (quiet === 0) this.reply("ok", cmd, r ?? {});
    };
    const fail = (e) => {
      const code = e instanceof Failure || e instanceof DeltaError || e instanceof FieldError ? e.code : "EINVAL";
      const detail = e instanceof Error ? e.message : String(e);
      const extra = e instanceof DeltaError && e.i !== void 0 ? [["i", String(e.i)]] : [];
      if (quiet < 2) this.reply("err", cmd, { extra, body: { code, detail } });
    };
    const given = action !== "q" ? cmd.control.get("ack") : void 0;
    const ack = given === void 0 ? null : readAck(given);
    if (given !== void 0 && ack === null) {
      fail(new Failure("EINVAL", "ack is a whole number from 0 to 2^53 - 1"));
      return;
    }
    const answer = () => {
      if (ack !== null) this.answer(cmd.control.get("s") ?? "", ack);
    };
    try {
      const r = this.dispatch(action, cmd, at2);
      if (r instanceof Promise) {
        return r.then(
          (v) => {
            answer();
            ok(v);
          },
          (e) => {
            answer();
            fail(e);
          }
        );
      }
      answer();
      ok(r);
    } catch (e) {
      answer();
      fail(e);
    }
  }
  reply(kind, cmd, r) {
    const c = new Control().set("a", kind);
    for (const k of ["n", "s"]) {
      const v = cmd.control.get(k);
      if (v !== void 0) c.set(k, v);
    }
    c.set("re", cmd.control.get("a") ?? "");
    for (const [k, v] of r.extra ?? []) c.set(k, v);
    const message = encode(c, r.body ? this.writer.body(r.body) : "");
    this.flushHeld();
    if (kind === "ok" && c.get("re") === "q") this.pacer.restart("");
    this.write(message);
  }
  // --- Pacing (SPEC §9.10) ----------------------------------------------------
  /** Writes to the program's input, as typing does. */
  write(message) {
    this.writing++;
    try {
      this.term.input(message, false);
    } finally {
      this.writing--;
    }
  }
  /** An event for the program (SPEC §9): paced, so that it may be held, or
   * send what is held before it. */
  sendEvent(e) {
    this.writeEvents(this.pacer.pace(performance.now(), [e]));
  }
  writeEvents(events) {
    if (events.length) this.write(events.map((e) => this.encodeEvent(e)).join(""));
    this.schedulePace();
  }
  /** `a=ev` with its surface, kind and element; a detail with no field is no
   * payload (SPEC §9). */
  encodeEvent(e) {
    const c = new Control().set("a", "ev");
    if (e.s !== "") c.set("s", e.s);
    c.set("e", e.e);
    if (e.t !== "") c.set("t", e.t);
    const d = e.detail;
    const fields2 = d !== void 0 && Object.values(d).some((v) => v != null);
    return encode(c, fields2 ? this.writer.body(d) : "");
  }
  /** Everything held goes now, before what the host writes next. */
  flushHeld() {
    if (this.pacer.any()) this.writeEvents(this.pacer.flush(performance.now()));
  }
  /** An answer, `ack`, to surface `s` or "" the stream: what it releases
   * goes now. */
  answer(s, ack) {
    const now = performance.now();
    this.pacer.answer(now, s, ack);
    this.writeEvents(this.pacer.pace(now, []));
    if (this.pacer.paced(s)) this.surfaces.get(s)?.answered(ack);
  }
  /** Pacing on or off for surface `s`, or "" the stream; off, what it held
   * goes now. */
  setPaced(s, on) {
    const now = performance.now();
    this.pacer.setPaced(now, s, on);
    if (!this.pacer.paced(s)) this.surfaces.get(s)?.dropFeedback();
    this.writeEvents(this.pacer.pace(now, []));
  }
  /** The stream is paced while the screen in use asked for it (SPEC
   * §10.6). */
  paceStream() {
    this.setPaced("", this.editPace[this.term.buffer.active.type]);
  }
  /**
   * Frames are the browser's: while a paced surface holds what its window
   * may send without an answer, each frame sends what is due, and measures
   * how long a frame is, the median of the latest, a 60 Hz frame at most
   * (HOST.md §6).
   */
  schedulePace() {
    if (this.paceRaf || typeof requestAnimationFrame !== "function") return;
    if (this.pacer.next(performance.now()) === null) {
      this.lastFrameAt = 0;
      return;
    }
    this.paceRaf = requestAnimationFrame((t) => this.paceFrame(t));
  }
  paceFrame(t) {
    this.paceRaf = 0;
    if (this.lastFrameAt && t > this.lastFrameAt) {
      this.frames = [...this.frames, t - this.lastFrameAt].slice(-15);
      const sorted = [...this.frames].sort((a, b) => a - b);
      this.pacer.frame = Math.min(sorted[sorted.length >> 1], DEFAULT_FRAME);
    }
    this.lastFrameAt = t;
    this.writeEvents(this.pacer.pace(performance.now(), []));
  }
  /**
   * Whatever the program reads from the terminal, a key's bytes, a paste or
   * a mouse report, goes after what is held (SPEC §9.10): the core service
   * that sends it (private in xterm.js) sends what is held first.
   */
  orderInput() {
    const cs = this.term._core?.coreService;
    if (!cs || typeof cs.triggerDataEvent !== "function") return;
    const data = cs.triggerDataEvent;
    cs.triggerDataEvent = (d, user) => {
      if (!this.writing) this.flushHeld();
      data.call(cs, d, user);
    };
    const binary = cs.triggerBinaryEvent;
    if (typeof binary === "function") {
      cs.triggerBinaryEvent = (d) => {
        if (!this.writing) this.flushHeld();
        binary.call(cs, d);
      };
    }
  }
  // --- Commands (PROTOCOL §3-§6) -------------------------------------------
  dispatch(action, cmd, at2) {
    const c = cmd.control;
    switch (action) {
      case "q":
        return { body: this.hear(this.capabilities(answerIn(c.get("v")))) };
      case "hit": {
        const s = this.existing(c);
        if (s.detached) throw new Failure("EDETACHED", `surface ${s.name} is detached`);
        const cell = (key) => {
          const value = c.get(key) ?? "";
          const n = Number(value);
          if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(n)) throw new Failure("EINVAL", `${key} is a whole decimal cell`);
          return n;
        };
        return { body: s.hit(cell("c"), cell("r")) };
      }
      case "doc": {
        const name = this.surfaceName(c);
        const doc = strictText(cmd.payload);
        if (doc === null) throw new Failure("EINVAL", "payload is not UTF-8");
        const source2 = this.motions ? c.get("source") : void 0;
        const bound = source2 === void 0 ? null : this.sourceOf(name, source2, c);
        if (this.grids.has(name) || (this.motion?.isSource(name) ?? false) !== (bound !== null)) this.remove(name);
        else this.endMotion(name);
        if (bound) {
          this.defineSource(name, source2, bound, doc);
          return;
        }
        let s = this.surfaces.get(name);
        if (!s) {
          this.room();
          s = new Surface(name, this.host(), this.hostCss(), this.scheme());
          this.surfaces.set(name, s);
          this.pacer.restart(name);
        }
        if (c.get("d") !== "1") s.cancelDrag();
        const scroll = c.get("scroll");
        s.setDocument(doc, c.get("d") === "1", scroll === "1" || scroll === "2" || scroll === "3" ? Number(scroll) : 0);
        return;
      }
      case "cells": {
        if (!this.motions || !this.paintsCells()) throw new Failure("EINVAL", "unknown action a=cells");
        const name = this.surfaceName(c);
        if (cmd.payload.length || ["c", "r", "x", "y", "w", "h"].some((k) => c.get(k) !== void 0)) throw new Failure("EINVAL", "a=cells has no size and no payload");
        if (this.grids.has(name)) return;
        if (this.surfaces.has(name) || this.drafts.has(name)) this.remove(name);
        this.room();
        this.grids.set(name, null);
        return;
      }
      case "place":
        try {
          if (this.grids.has(c.get("s") ?? "")) return this.placeCells(this.surfaceName(c), c, at2);
          if (this.motions && c.get("motion") === "1") return this.placeStage(this.existing(c), c, cmd.payload, at2);
          return this.place(this.existing(c), c, at2);
        } catch (e) {
          at2?.marker?.dispose();
          throw e;
        }
      case "hide": {
        if (this.grids.has(c.get("s") ?? "")) {
          this.unplaceCells(c.get("s"));
          return;
        }
        const s = this.existing(c);
        s.cancelDrag();
        if (s.hasKeyboard()) s.blur();
        this.unplace(s.name);
        return;
      }
      case "delta": {
        const s = this.existing(c);
        const ops = readDelta(cmd.payload);
        const failed = s.delta(ops);
        this.motion?.delta(s.name, ops);
        if (failed) throw failed;
        return;
      }
      case "res": {
        const id = c.get("id");
        if (!id) throw new Failure("EINVAL", "res needs id=<name>");
        try {
          this.store.put(id, c.get("type") ?? "application/octet-stream", cmd.payload);
        } catch (e) {
          throw new Failure("EQUOTA", e.message);
        }
        return;
      }
      case "del": {
        const id = c.get("id");
        if (id !== void 0) {
          this.store.remove(id);
          return;
        }
        const name = c.get("s");
        if (name === void 0) {
          this.reset();
          return;
        }
        if (!this.surfaces.has(name) && !this.grids.has(name) && !this.drafts.has(name)) throw new Failure("ENOENT", `no surface ${name}`);
        this.remove(name);
        return;
      }
      case "detach":
        this.existing(c).detach();
        this.endMotion(c.get("s"));
        return;
      case "focus": {
        const s = this.existing(c);
        if (s.detached) throw new Failure("EDETACHED", `surface ${s.name} is detached`);
        if (this.motion?.isSource(s.name) || this.motion?.name === s.name) throw new Failure("EINVAL", `${s.name} takes no keyboard on a motion stage`);
        const now = this.focusInside();
        try {
          s.focus(c.get("t"), now);
        } catch (e) {
          throw new Failure("ENOTARGET", e.message);
        }
        for (const o of this.surfaces.values()) if (o !== s) o.dropWait(false);
        if (!now) this.watch();
        return;
      }
      case "blur":
        this.existing(c).blur();
        return;
      case "field":
        this.existing(c).field(c.get("t"), cmd.payload);
        return;
      case "edit": {
        const screen = this.term.buffer.active.type;
        const take = new Set((c.get("take") ?? "").split(",").filter((n) => EDIT_ACTIONS.includes(n)));
        const was = this.taken[screen];
        if (take.size !== was.size || [...take].some((n) => !was.has(n))) this.releaseStream();
        this.taken[screen] = take;
        this.editPace[screen] = c.get("pace") === "1";
        this.paceStream();
        return;
      }
      case "ready":
        if (c.get("s") !== void 0) this.existing(c);
        return;
      case "touch":
        this.touchAreas[this.term.buffer.active.type] = readTouchAreas(cmd.payload);
        return;
      case "menu": {
        const screen = this.term.buffer.active.type;
        const show = c.get("show");
        if (show !== void 0 && show !== "0" && show !== "1") throw new Failure("EINVAL", "show is 0 or 1");
        if (show === "1") {
          this.shownSeq = readSeq(cmd.payload);
        } else if (show === "0") {
          this.shownSeq = null;
        } else {
          this.menus.set(screen, cmd.payload.length ? readMenu(cmd.payload) : null);
        }
        this.drawMenu();
        return;
      }
      case "":
        throw new Failure("EINVAL", "missing a=<action>");
      default:
        throw new Failure("EINVAL", `unknown action a=${action}`);
    }
  }
  /** The capabilities (SPEC §4) in version `v`, each field as its type. */
  capabilities(v) {
    const { cellW, cellH } = this.cell();
    const scale = window.devicePixelRatio || 1;
    const limit = (n) => Number.isFinite(n) ? Math.min(Math.floor(n), Number.MAX_SAFE_INTEGER) : void 0;
    return {
      v,
      cellcss: { w: float(cellW), h: float(cellH) },
      scale: float(scale),
      scheme: this.scheme(),
      mod: this.keys.platform.mod,
      features: v === "0.13" ? [...FEATURES, "motion", ...this.paintsCells() ? ["cells"] : []] : FEATURES,
      limits: { resources: limit(this.store.quota), surfaces: limit(this.opts.maxSurfaces), message: MAX_COMMAND },
      net: this.policy,
      edit: editOf(this.keys.platform),
      host: HOST,
      version: VERSION
    };
  }
  surfaceName(c) {
    const s = c.get("s");
    if (s === void 0) throw new Failure("EINVAL", "missing s=<surface>");
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(s)) throw new Failure("EINVAL", `bad surface name ${JSON.stringify(s)}`);
    return s;
  }
  existing(c) {
    const name = this.surfaceName(c);
    if (this.grids.has(name)) throw new Failure("EINVAL", `${name} is a cells surface`);
    const s = this.surfaces.get(name) ?? (this.drafts.has(name) ? this.makeSource(name) : void 0);
    if (!s) throw new Failure("ENOENT", `no surface ${name}`);
    return s;
  }
  /** Room for one surface more. */
  room() {
    if (this.surfaces.size + this.grids.size + this.drafts.size >= this.opts.maxSurfaces) throw new Failure("EQUOTA", `at most ${this.opts.maxSurfaces} surfaces`);
  }
  // --- Motion and cells (SPEC §5.6) -----------------------------------------
  stage() {
    return this.motion ??= new MotionStage({
      layer: this.ensureLayer(),
      copy: (from, layer) => this.source(from.name, layer),
      copies: this.opts.maxSurfaces,
      snapshot: () => this.snapshot(),
      emit: (e, t, detail) => {
        const s = this.motion?.name;
        if (s) this.sendEvent({ s, e, t, detail, finger: -1 });
      },
      pressed: () => {
        for (const s of this.surfaces.values()) {
          s.dropWait(true);
          s.clearSelection();
          if (s.hasKeyboard()) s.blur();
        }
        this.term.focus();
      },
      cellsHeld: () => this.cellHold !== null,
      background: () => palette(this.term.options.theme).bg
    });
  }
  /** `a=doc` with `source`: the document `doc`, for the stage's views. */
  defineSource(name, stage, { cols, rows, generation }, doc) {
    const s = this.surfaces.get(name);
    if (s) {
      const { cellW, cellH } = this.cell();
      s.setDocument(doc);
      s.setSize(cols, rows, cellW, cellH);
    } else {
      if (!this.drafts.has(name)) {
        this.room();
        this.pacer.restart(name);
      }
      this.drafts.set(name, { html: doc, cols, rows });
    }
    this.stage().bind(name, stage, generation, () => this.makeSource(name));
  }
  /** The surface of a source that has none yet. */
  makeSource(name) {
    const { html, cols, rows } = this.drafts.get(name);
    this.drafts.delete(name);
    const { cellW, cellH } = this.cell();
    const s = this.source(name, this.stage().layer);
    this.surfaces.set(name, s);
    s.setDocument(html);
    s.setSize(cols, rows, cellW, cellH);
    this.stage().made(s);
    return s;
  }
  /** A surface of the stage's: the program hears nothing of it. */
  source(name, layer) {
    return new Surface(name, { ...this.host(), layer, event: () => {
    } }, this.hostCss(), this.scheme());
  }
  /** Whether the cells are elements, whose painted rows can be copied:
   * xterm.js's DOM renderer, before it opens too, not its WebGL one. */
  paintsCells() {
    const screen = this.term.element?.querySelector(".xterm-screen");
    return !screen || screen.querySelector(":scope > .xterm-rows") !== null;
  }
  /** The cells as they are painted, with what is selected of them. */
  snapshot() {
    const parts = this.term.element?.querySelectorAll(".xterm-screen > .xterm-rows, .xterm-screen > .xterm-selection");
    if (!parts?.length) return null;
    const out = document.createElement("div");
    out.setAttribute("aria-hidden", "true");
    out.append(...Array.from(parts, (p) => p.cloneNode(true)));
    return out;
  }
  /** What a source (`a=doc` with `source`) is: its size, and which document
   * of its stage it is bound to. */
  sourceOf(name, stage, c) {
    const owner = this.surfaces.get(stage);
    if (!owner || stage === name || owner.detached || this.motion?.isSource(stage)) throw new Failure("EINVAL", "source names an attached document of another surface");
    const { cols, rows } = fixedSize(c);
    this.drawable(cols, rows);
    return { cols, rows, generation: owner.generation };
  }
  /** What a stage or a source may be as drawn, in the display's pixels. */
  drawable(cols, rows) {
    const { cellW, cellH } = this.cell();
    const scale = window.devicePixelRatio || 1;
    if (cols * cellW * rows * cellH * scale * scale > MAX_PIXELS) throw new Failure("EINVAL", "more pixels than a stage draws");
  }
  /** `a=place` with `motion=1`: checked whole before anything changes. */
  placeStage(s, c, payload, at2) {
    const stage = this.stage();
    const bad = (why) => new Failure("EINVAL", why);
    if (stage.isSource(s.name)) throw bad(`${s.name} is a source`);
    if (s.detached) throw bad(`${s.name} is detached`);
    if (stage.name !== null && stage.name !== s.name) throw bad(`${stage.name} is the stage`);
    const { cols, rows } = fixedSize(c);
    if (c.get("C") !== "1" || c.get("b") === "1" || ["x", "y", "w", "h"].some((k) => c.get(k) !== void 0)) throw bad("a stage has C=1 and no window");
    this.drawable(cols, rows);
    const spot = at2 ?? this.cursorSpot();
    if (spot.kind !== "alt" || spot.col || spot.row || !this.onScreen(spot)) {
      if (!at2) spot.marker?.dispose();
      throw bad("a stage is at the top left of the alternate screen");
    }
    let plan2;
    try {
      plan2 = readPlan(payload, {
        source: (name) => stage.boundTo(name, s.name, s.generation),
        cells: (name) => this.cellsOn(name, cols, rows)
      });
    } catch (e) {
      throw e instanceof PlanError ? bad(e.message) : e;
    }
    if (stage.name === s.name && plan2.rev <= stage.rev) throw bad(`rev ${plan2.rev} is not past ${stage.rev}`);
    const reply = this.place(s, c, spot, true);
    const { cellW, cellH } = this.cell();
    stage.place(s.name, cols * cellW, rows * cellH, s.stackZ);
    stage.install(plan2);
    return reply;
  }
  /** The stage's motion ends, if `name` is the stage. */
  endMotion(name) {
    if (this.motion?.name !== name) return;
    this.motion.end();
    const p = this.placements.get(name);
    if (p) this.position(p);
  }
  /** The session speaks no 0.13 any more, or the program's surfaces go. */
  dropMotion() {
    const motion = this.motion;
    if (motion?.name) this.endMotion(motion.name);
    for (const name of [...this.surfaces.keys(), ...this.drafts.keys()]) if (motion?.isSource(name)) this.remove(name);
    for (const name of [...this.grids.keys()]) this.remove(name);
    motion?.dispose();
    this.motion = null;
  }
  placeCells(name, c, at2) {
    const { cols, rows } = gridSize(c);
    const spot = at2 ?? this.cursorSpot();
    this.unplaceCells(name, false);
    const grid = { spot, cols, rows, gone: spot.marker?.onDispose(() => this.unplaceCells(name)) };
    this.grids.set(name, grid);
    if (spot.marker?.isDisposed) this.unplaceCells(name);
    else if (spot.alt !== void 0 && !this.onScreen(spot)) this.remove(name);
    if (!at2 && c.get("C") !== "1") this.moveCursorBelow(rows);
    return { extra: [["c", String(cols)], ["r", String(rows)]] };
  }
  /** The cells surface keeps its name and loses its place. A plan that shows
   * it goes on with its source, until `released` is false: placed again, it
   * is where it was until the next plan. */
  unplaceCells(name, released = true) {
    const grid = this.grids.get(name);
    if (grid) {
      this.grids.set(name, null);
      grid.gone?.dispose();
      grid.spot.marker?.dispose();
    }
    if (released) this.motion?.release(name);
  }
  /** Where the cells surface `name` is on a stage of `cols` by `rows`. */
  cellsOn(name, cols, rows) {
    const g = this.grids.get(name);
    if (!g || g.spot.kind !== "alt" || !this.onScreen(g.spot) || g.spot.col + g.cols > cols || g.spot.row + g.rows > rows) return null;
    const { cellW, cellH } = this.cell();
    return [g.spot.col * cellW, g.spot.row * cellH, g.cols * cellW, g.rows * cellH];
  }
  /** Whether the alternate screen a place was made on still shows. */
  onScreen(spot) {
    return this.term.buffer.active.type === "alternate" && spot.alt === this.altScreens;
  }
  /** `at`: where it was held in a batch (`hold`), not where the cursor is
   * now; the cursor moved then. */
  place(s, c, at2, motion = false) {
    if (this.motion?.isSource(s.name)) throw new Failure("EINVAL", `${s.name} is a source`);
    const { cellW, cellH } = this.cell();
    const { cols, rows, auto, win, z } = this.measure(c, (cols2) => at2?.rows ?? s.contentRows(cols2, cellW, cellH));
    s.autoRows = auto;
    if (!motion) this.endMotion(s.name);
    s.setSize(cols, rows, cellW, cellH, win);
    s.setZ(z);
    this.unplace(s.name, motion);
    const flag = (k) => c.get(k) === "1" ? true : c.get(k) === "0" ? false : void 0;
    s.presses = flag("p") ?? s.presses;
    s.fits = flag("f") ?? s.fits;
    const hover = flag("v");
    if (hover !== void 0) s.setHover(hover);
    const pace = flag("pace");
    if (pace !== void 0) this.setPaced(s.name, pace);
    s.setFit(s.fits ? rows : null);
    s.beginPlacement();
    const spot = at2 ?? this.cursorSpot();
    const p = { surface: s, kind: spot.kind, col: spot.col, row: spot.row, marker: spot.marker, disposables: [], motion };
    if (p.marker) p.disposables.push(p.marker.onDispose(() => this.unplace(s.name)));
    this.placements.set(s.name, p);
    const buf = this.term.buffer.active;
    if (p.marker?.isDisposed) this.unplace(s.name);
    else if (spot.alt !== void 0 && (buf.type !== "alternate" || spot.alt !== this.altScreens)) this.remove(s.name);
    else this.position(p);
    if (!at2 && c.get("C") !== "1") this.moveCursorBelow(win.h);
    return { extra: [["c", String(cols)], ["r", String(rows)]] };
  }
  /** A placement's size, window and z (SPEC §5.2), as its command gives
   * them; `contentRows` lays the document out for `r=auto`. */
  measure(c, contentRows) {
    const cols = Number(c.get("c"));
    if (c.get("c") === void 0 || !Number.isInteger(cols)) throw new Failure("EINVAL", "place needs c=<cols>");
    if (cols < 1 || cols > 1e3) throw new Failure("EINVAL", "c out of range");
    const r = c.get("r");
    const auto = r === void 0 || r === "auto";
    const rows = auto ? contentRows(cols) : Number(r);
    if (!Number.isInteger(rows) || rows < 1 || rows > 1e3) throw new Failure("EINVAL", "r out of range");
    const cell = (k, d) => {
      const v = c.get(k);
      if (v === void 0) return d;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) throw new Failure("EINVAL", `bad ${k}`);
      return n;
    };
    const x = cell("x", 0);
    const y = cell("y", 0);
    const win = { x, y, w: cell("w", cols - x), h: cell("h", rows - y) };
    if (win.w < 1 || win.h < 1 || x + win.w > cols || y + win.h > rows) {
      throw new Failure("EINVAL", "the window is not inside the surface");
    }
    const z = c.get("z") === void 0 ? 0 : Number(c.get("z"));
    if (!Number.isInteger(z) || z < -1e3 || z > 1e3) throw new Failure("EINVAL", "z is an integer from -1000 to 1000");
    return { cols, rows, auto, win, z };
  }
  /** The cursor's cell now, where a placement goes. */
  cursorSpot() {
    const buf = this.term.buffer.active;
    const at2 = { kind: buf.type === "normal" ? "normal" : "alt", col: buf.cursorX, row: buf.cursorY };
    if (buf.type === "alternate") at2.alt = this.altScreens;
    if (at2.kind === "normal") {
      const marker = this.term.registerMarker(0);
      if (marker) at2.marker = marker;
      else at2.kind = "alt";
    }
    return at2;
  }
  /** As the native host: index `rows` times, then carriage return. */
  moveCursorBelow(rows) {
    const core = this.term._core;
    const ih = core?._inputHandler;
    if (ih && core?.buffer) {
      for (let i = 0; i < rows; i++) ih.lineFeed();
      core.buffer.x = 0;
    }
  }
  /** Puts every placed surface where its cells are now. */
  reposition() {
    for (const p of this.placements.values()) this.position(p);
  }
  position(p) {
    const { cellW, cellH } = this.cell();
    const s = p.surface;
    if (p.motion && this.motion?.name === s.name) {
      s.park();
      return;
    }
    let row = p.row;
    if (p.kind === "normal") {
      const buf = this.term.buffer.active;
      if (buf.type !== "normal" || !p.marker || p.marker.line < 0) {
        s.hide();
        return;
      }
      row = p.marker.line - buf.viewportY;
    }
    if (row + s.win.h <= 0 || row >= this.term.rows) {
      s.hide();
      return;
    }
    s.setSize(s.cols, s.rows, cellW, cellH, s.win);
    s.show(Math.round(p.col * cellW), row * cellH);
  }
  unplace(name, motion = false) {
    const p = this.placements.get(name);
    if (!p) return;
    this.placements.delete(name);
    if (!motion) this.endMotion(name);
    for (const d of p.disposables) d.dispose();
    p.marker?.dispose();
    p.surface.setFit(null);
    p.surface.endPlacement();
    p.surface.park();
  }
  remove(name) {
    if (this.grids.has(name)) {
      this.unplaceCells(name);
      this.grids.delete(name);
      return;
    }
    this.unplace(name);
    this.drafts.delete(name);
    this.motion?.forget(name);
    const s = this.surfaces.get(name);
    if (s && this.pointerIn === s) this.pointerIn = null;
    if (s && this.holding?.s === s) this.holding.s = null;
    s?.destroy();
    this.surfaces.delete(name);
    this.pacer.forget(name);
  }
  reset() {
    this.dropMotion();
    for (const name of Array.from(this.surfaces.keys())) this.remove(name);
    for (const h of this.held) h.at?.marker?.dispose();
    this.held = [];
  }
  onBufferChange(type) {
    if (type === "alternate") this.altScreens++;
    for (const p of Array.from(this.placements.values())) {
      if (p.kind === "alt" && type === "normal") this.remove(p.surface.name);
    }
    for (const [name, g] of [...this.grids]) if (g?.spot.kind === "alt" && type === "normal") this.remove(name);
    if (type === "normal") {
      this.taken.alternate.clear();
      this.editPace.alternate = false;
      this.touchAreas.alternate = [];
    }
    this.releaseStream();
    this.paceStream();
    this.menus.change(type);
    this.shownSeq = null;
    this.drawMenu();
    this.reposition();
  }
  // --- Geometry and look ---------------------------------------------------
  /** The run of clicks the last click was in (SurfaceHost.clickCount). */
  clickRun = null;
  host() {
    return {
      layer: this.ensureLayer(),
      store: this.store,
      speaks013: () => this.version === "0.13",
      speaks012: () => this.version !== "0.11",
      pointerKind: (kind) => this.pointerKind(kind),
      event: (surface, kind, target, detail, mark, follows) => {
        const finger = detail?.finger;
        this.sendEvent({ s: surface, e: kind, t: target, detail, finger: typeof finger === "number" ? finger : -1, marks: mark && [mark], follows });
      },
      paced: (surface) => this.pacer.paced(surface),
      browserKey: (e) => this.browserKey(e),
      copyKey: (e) => this.copyKey(e),
      writeClipboard: (text) => void navigator.clipboard?.writeText(text).catch(() => {
      }),
      readClipboard: () => navigator.clipboard?.readText().catch(() => null) ?? Promise.resolve(null),
      pressed: (keep) => {
        if (keep !== null) this.term.clearSelection();
        for (const [name, s] of this.surfaces) if (name !== keep) s.clearSelection();
      },
      key: (e) => this.terminalKey(e),
      encodeKey: (e) => {
        const cs = this.term._core?.coreService;
        if (typeof cs?.triggerDataEvent !== "function") return null;
        let data = "";
        const own = Object.prototype.hasOwnProperty.call(cs, "triggerDataEvent");
        const prev = cs.triggerDataEvent;
        cs.triggerDataEvent = (d) => void (data += d);
        this.encoding = true;
        try {
          this.terminalKey(e);
        } finally {
          this.encoding = false;
          if (own) cs.triggerDataEvent = prev;
          else delete cs.triggerDataEvent;
        }
        return data;
      },
      keys: this.keys,
      command: (e) => this.command(e, true),
      typed: (e) => this.menuKey(e),
      sendKey: (data) => {
        const cs = this.term._core.coreService;
        this.throughTerminal(() => cs.triggerDataEvent(data, true));
      },
      focusTerminal: () => {
        if (this.forwarding) this.focusAfter = true;
        else this.term.focus();
      },
      clicked: (name) => {
        for (const [n, s] of this.surfaces) if (n !== name) s.dropWait(true);
      },
      policy: this.policy,
      fonts: this.fonts,
      pageScrolls: this.pageScrolls,
      scrollPage: (dx, dy) => this.scrollPage(dx, dy),
      stopEdgeScroll: () => this.term.buffer.active.type === "alternate" && this.term.modes.mouseTrackingMode === "none",
      wheelGesture: (surface, axis, decide) => {
        const now = performance.now();
        const g = this.gesture;
        const recent = g !== null && now - g.at < GESTURE_MS;
        const routes = recent && g.surface === surface ? g.routes : {};
        const previous = recent ? g.routes[axis] : void 0;
        const route = routes[axis] ?? (previous === "terminal" ? previous : decide());
        routes[axis] = route;
        this.gesture = { surface, routes, at: now };
        return route;
      },
      wheelTaken: (surface, decide) => {
        const now = performance.now();
        const g = this.gesture;
        if (g !== null && now - g.at < GESTURE_MS) {
          g.at = now;
          return g.surface === surface && g.taken === true;
        }
        const taken = decide();
        this.gesture = { surface, routes: {}, at: now, taken };
        return taken;
      },
      // A hyperlink (SPEC §9) goes where xterm.js sends an OSC 8 one: the
      // terminal's linkHandler, or its confirm-then-open default, and only
      // for http and https unless the handler allows other schemes.
      // The platform counts clicks (MouseEvent.detail), by the user's own
      // settings; a run is kept to one element of one surface (SPEC §9).
      clickCount: (surface, el, detail) => {
        if (detail < 1) {
          this.clickRun = null;
          return 1;
        }
        const r = this.clickRun;
        if (detail === 1 || !r || r.surface !== surface || r.el !== el) this.clickRun = { surface, el, base: detail };
        return detail - this.clickRun.base + 1;
      },
      hyperlink: (kind, e, url, box) => {
        const handler = this.term.options.linkHandler;
        if (!handler?.allowNonHttpProtocols) {
          try {
            if (!["http:", "https:"].includes(new URL(url).protocol)) return;
          } catch {
            return;
          }
        }
        const range2 = this.cellRange(box);
        if (kind === "activate") {
          if (handler) handler.activate(e, url, range2);
          else openAfterConfirm(url);
        } else if (kind === "hover") handler?.hover?.(e, url, range2);
        else handler?.leave?.(e, url, range2);
      },
      // Replayed on the terminal's screen, where xterm handles it as its own:
      // scrollback, or mouse reports on the alternate screen.
      wheel: (e, x, y) => this.forwardWheel(e, x, y),
      cells: (kind, e, x, y, button) => this.pressCells(kind, e, x, y, button),
      tracksMouse: () => this.term.modes.mouseTrackingMode !== "none",
      cellPointer: (e, frame) => this.relayCellPointer(e, frame),
      pointerMove: (x, y, e) => this.pointerMove(x, y, e),
      pointerPress: (s, alt) => this.pointerPress(s, alt),
      pointerRelease: (x, y, e) => this.pointerRelease(x, y, e),
      modsKey: (e) => this.modsKey(e),
      touchCells: (e, frame) => this.touchCells(e, frame),
      touchBelow: (x, y, above) => this.below(x, y, above),
      reportMouse: (kind, e, x, y, button, giveKeyboard) => this.reportMouse(kind, e, x, y, button, giveKeyboard)
    };
  }
  /**
   * A key through xterm.js's own keyboard handling, so it is encoded the
   * way the program asked: DECCKM, modifyOtherKeys, the kitty keyboard
   * protocol. A printable key xterm.js leaves to keypress (legacy input)
   * gets one.
   */
  terminalKey(e) {
    const ta = this.term.textarea;
    if (!ta) return;
    const core = this.term._core;
    const init = {
      key: e.key,
      code: e.code,
      location: e.location,
      repeat: e.repeat,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      keyCode: e.keyCode,
      which: e.which,
      bubbles: true,
      cancelable: true
    };
    this.throughTerminal(() => {
      const ev = new KeyboardEvent(e.type, init);
      ta.dispatchEvent(ev);
      if (e.type !== "keydown" || ev.defaultPrevented) return;
      if (e.key === "ContextMenu" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !core?._keyboardService?.useKitty && !core?._keyboardService?.useWin32InputMode && !this.browserKey(e)) {
        core?.coreService?.triggerDataEvent("\x1B[29~", true);
      } else if ([...e.key].length === 1) {
        const c = e.key.codePointAt(0);
        ta.dispatchEvent(new KeyboardEvent("keypress", { ...init, charCode: c, keyCode: c, which: c }));
      }
    });
  }
  /** Something a surface sends through the terminal (a key, or what one
   * stands for). xterm.js focuses the terminal on every keyup; the surface
   * keeps the keyboard, so its focus does nothing meanwhile, and a surface
   * the program blurs meanwhile gives the keyboard back once it is
   * through. */
  throughTerminal(fn) {
    const ta = this.term.textarea;
    if (ta) Object.defineProperty(ta, "focus", { value: () => {
    }, configurable: true });
    this.forwarding = true;
    try {
      fn();
    } finally {
      if (ta) delete ta.focus;
      this.forwarding = false;
      if (this.focusAfter) {
        this.focusAfter = false;
        this.term.focus();
      }
    }
  }
  cellTouch = null;
  pageScrollBound = false;
  /** Whether the page scrolls, not the terminal (the `scroll` option). */
  get pageScrolls() {
    return this.opts.scroll === "page";
  }
  /**
   * Wheels and touches on the cells left to the browser, which scrolls the
   * page (`scroll: "page"`): they stop at the terminal's element, before
   * xterm.js, which would take them for its scrollback and cancel the
   * browser's scroll. Nothing here cancels it.
   */
  bindPageScroll(el) {
    if (this.pageScrollBound) return;
    this.pageScrollBound = true;
    const stop = (e) => {
      if (!this.motion?.contains(e.target)) e.stopPropagation();
    };
    for (const type of ["wheel", "touchstart", "touchmove", "touchend", "touchcancel"]) {
      el.addEventListener(type, stop, { capture: true, passive: true });
      this.disposables.push({ dispose: () => el.removeEventListener(type, stop, { capture: true }) });
    }
  }
  /** Scrolls what scrolls the terminal's page: its nearest ancestor that
   * scrolls, or the document. */
  scrollPage(dx, dy) {
    let el = this.term.element?.parentElement ?? null;
    for (; el; el = el.parentElement) {
      const o = getComputedStyle(el).overflowY;
      if (/auto|scroll/.test(o) && el.scrollHeight > el.clientHeight) break;
    }
    (el ?? document.scrollingElement ?? document.documentElement).scrollBy(dx, dy);
  }
  cellWheelBound = false;
  /** A wheel over the cells begins or goes on with a gesture of the
   * terminal's: a document that scrolls under the pointer as the terminal
   * scrolls takes none of it (`wheelGesture`). */
  bindCellWheel(el) {
    if (this.cellWheelBound) return;
    this.cellWheelBound = true;
    const wheel = (e) => {
      if (!e.isTrusted) return;
      const { deltaX, deltaY } = e;
      const axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
      const now = performance.now();
      const g = this.gesture;
      const routes = g?.surface === "" && now - g.at < GESTURE_MS ? g.routes : {};
      routes[axis] = "terminal";
      this.gesture = { surface: "", routes, at: now };
    };
    el.addEventListener("wheel", wheel, { capture: true, passive: true });
    this.disposables.push({ dispose: () => el.removeEventListener("wheel", wheel, { capture: true }) });
  }
  /** The kind of pointer the program last heard of (`pointer`, SPEC §9):
   * "" before the session's first press, touch or scroll. */
  lastPointer = "";
  pointerBound = false;
  /** Presses, touches and scrolls over the cells say what kind of pointer
   * the user has, before the terminal handles them. A move alone
   * says nothing: platforms make mouse moves of touches. A wheel the
   * addon makes of a touch (isTrusted false) is no mouse. */
  bindPointerKind() {
    const el = this.term.element;
    if (this.pointerBound || !el) return;
    this.pointerBound = true;
    const down = (e) => this.pointerKind(e.pointerType || "mouse");
    const wheel = (e) => {
      if (e.isTrusted) this.pointerKind("mouse");
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("wheel", wheel, { capture: true, passive: true });
    this.disposables.push({
      dispose: () => {
        el.removeEventListener("pointerdown", down, true);
        el.removeEventListener("wheel", wheel, { capture: true });
      }
    });
  }
  /** The terminal's `pointer` event (SPEC §9), when the kind changes. */
  pointerKind(kind) {
    if (!this.heard || kind === this.lastPointer) return;
    this.lastPointer = kind;
    this.sendEvent({ s: "", e: "pointer", t: "", detail: { pointer: kind }, finger: -1 });
  }
  /** Touch on the cells (the `touch` option), once the terminal is open. */
  bindTouch() {
    const el = this.term.element;
    if (el && this.pageScrolls) return this.bindPageScroll(el);
    if (el) this.bindCellWheel(el);
    if (this.cellTouch || !el || this.opts.touch === false) return;
    const screen = () => el.querySelector(".xterm-screen");
    this.cellTouch = new Touch(
      el,
      el.ownerDocument.defaultView,
      {
        scroll: (dx, dy, x, y) => this.forwardWheel(new WheelEvent("wheel", { deltaX: dx, deltaY: dy, deltaMode: 0 }), x, y),
        // A tap is the press and release a click would make: xterm.js
        // reports them to the program as it reports a mouse.
        tap: (x, y) => {
          const at2 = { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, view: el.ownerDocument.defaultView };
          screen()?.dispatchEvent(new MouseEvent("mousedown", { ...at2, buttons: 1 }));
          el.ownerDocument.dispatchEvent(new MouseEvent("mouseup", { ...at2, buttons: 0 }));
        },
        toPage: (x, y) => [x, y],
        claim: (dx, dy, e, begin) => this.claimCells(dx, dy, e, begin),
        dragMove: (x, y, e) => this.fingerMouse("move", x, y, e),
        dragEnd: (x, y, e) => this.fingerMouse("up", x, y, e),
        dragCancel: () => {
          const f = this.finger;
          if (f) this.fingerMouse("up", f.x, f.y, f.keys);
        }
      },
      true,
      // The motion stage has its own.
      (e) => !this.motion?.contains(e.target)
    );
  }
  /** Where the finger of a drag that is the program's mouse (SPEC §9.6)
   * last was, in the page, with the keys held then. */
  finger = null;
  /**
   * A touch on the cells that has just gone past the slop, by dx, dy so far
   * (SPEC §9.6). One that began in an area the program named, without Alt
   * and not held as a long press, whose first move goes a way the area
   * drags, is the mouse's primary button: pressed on the cell where it
   * began, then moved to the finger's cell if that is another. Every other
   * touch scrolls, as on any cell.
   */
  claimCells(dx, dy, e, begin) {
    if (begin.altKey || e.timeStamp - begin.time >= LONG_PRESS_MS) return true;
    const area = this.areaUnder(begin.x, begin.y);
    if (!area || !areaDrags(area, dx, dy)) return true;
    const [x, y] = [begin.x - dx, begin.y - dy];
    this.fingerMouse("down", begin.x, begin.y, { ...keysOf(e), altKey: false });
    const [c0, r0] = this.screenCell(begin.x, begin.y, true);
    const [c, r] = this.screenCell(x, y, true);
    if (c !== c0 || r !== r0) this.fingerMouse("move", x, y, e);
    return "drag";
  }
  /**
   * The area the program named (SPEC §9.6) under a point in the page, where
   * one applies: while the program has xterm.js report the mouse's buttons
   * (without Alt: `mouseEventsRequireAlt` leaves a finger nothing), and the
   * terminal shows the screen, not its scrollback.
   */
  areaUnder(x, y) {
    const t = this.term;
    const buf = t.buffer.active;
    if (t.modes.mouseTrackingMode === "none" || t.options.mouseEventsRequireAlt || buf.viewportY !== buf.baseY) return null;
    const [col, row] = this.screenCell(x, y, false);
    if (col < 0 || row < 0 || col >= t.cols || row >= t.rows) return null;
    return areaAt(this.touchAreas[buf.type], col, row);
  }
  /** The cell of the screen at a point in the page, from 0 at its top
   * left; `clamp`ed onto the screen as xterm.js reports a mouse past its
   * edge. */
  screenCell(x, y, clamp2) {
    const screen = this.term.element?.querySelector(".xterm-screen")?.getBoundingClientRect();
    const { cellW, cellH } = this.cell();
    const col = Math.floor((x - (screen?.left ?? 0)) / cellW);
    const row = Math.floor((y - (screen?.top ?? 0)) / cellH);
    if (!clamp2) return [col, row];
    return [Math.min(Math.max(col, 0), this.term.cols - 1), Math.min(Math.max(row, 0), this.term.rows - 1)];
  }
  /**
   * The finger of a drag in an area (SPEC §9.6) as the mouse's primary
   * button, pressed, moved or released at a point in the page: replayed on
   * the cells (`pressCells`), so that xterm.js reports it as a mouse's, in
   * the program's mode and encoding, with the keys held. Never with Shift,
   * which on a press makes xterm.js select instead of reporting (but on a
   * Mac), and nothing is selected.
   */
  fingerMouse(kind, x, y, keys) {
    const held2 = { altKey: keys.altKey, ctrlKey: keys.ctrlKey, metaKey: keys.metaKey, shiftKey: false };
    this.finger = kind === "up" ? null : { x, y, keys: held2 };
    this.pressCells(kind, { ...held2, screenX: 0, screenY: 0, buttons: kind === "up" ? 0 : 1, detail: kind === "move" ? 0 : 1 }, x, y);
  }
  /** A wheel, at a point in the page, replayed on the terminal's screen,
   * where xterm.js handles it as its own: scrollback, or mouse reports on
   * the alternate screen (arrow keys only with alternate scroll on). */
  forwardWheel(e, x, y) {
    const ev = new WheelEvent("wheel", {
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaMode: e.deltaMode,
      clientX: x,
      clientY: y,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      bubbles: true,
      cancelable: true
    });
    legacyWheelDelta(ev, e);
    this.term.element?.querySelector(".xterm-screen")?.dispatchEvent(ev);
  }
  /**
   * A press with Alt held on a surface, a move of its gesture, or its
   * release (SPEC §9.2), or a finger's as the mouse (§9.6, `fingerMouse`),
   * replayed on the cells beneath, where xterm.js handles them as its own
   * mouse: a report to the program, with Alt, or its selection
   * (rectangular, with Alt). The press goes to the screen, where xterm.js
   * listens for presses; the moves and the release to its
   * document, where it listens while a button is held. The keyboard goes
   * back to the terminal first, as on a click on the cells (§10.1): a
   * surface that had it sends `blur`.
   */
  pressCells(kind, e, x, y, button = 0) {
    const el = this.term.element;
    if (!el) return;
    const init = {
      clientX: x,
      clientY: y,
      screenX: e.screenX,
      screenY: e.screenY,
      button,
      buttons: e.buttons,
      // xterm.js selects on a press whose detail is the click count.
      detail: kind === "down" ? e.detail || 1 : e.detail,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      bubbles: true,
      cancelable: true,
      view: el.ownerDocument.defaultView
    };
    if (kind === "down") {
      for (const s of this.surfaces.values()) if (s.hasKeyboard()) s.blur();
      el.querySelector(".xterm-screen")?.dispatchEvent(new MouseEvent("mousedown", init));
      return;
    }
    el.ownerDocument.dispatchEvent(new MouseEvent(kind === "move" ? "mousemove" : "mouseup", init));
  }
  /** Use xterm's protocol and encoding for another button from an iframe.
   * Its DOM handler focuses the terminal and maps buttons above 2 to NONE.
   * The underlying encoder already supports the extended button codes. */
  reportMouse(kind, e, x, y, button, giveKeyboard = false) {
    if (giveKeyboard) {
      for (const s of this.surfaces.values()) if (s.hasKeyboard()) s.blur();
    }
    if (this.term.modes.mouseTrackingMode === "none" || e.shiftKey || this.term.options.mouseEventsRequireAlt && !e.altKey || button > 4) return;
    const core = this.term._core;
    const screen = this.term.element?.querySelector(".xterm-screen");
    if (!screen || !core?._mouseService?._triggerMouseEvent) return;
    const rect2 = screen.getBoundingClientRect();
    const px2 = Math.max(0, Math.min(rect2.width - 1, x - rect2.left));
    const py = Math.max(0, Math.min(rect2.height - 1, y - rect2.top));
    core._mouseService._triggerMouseEvent({
      col: Math.floor(px2 * this.term.cols / rect2.width),
      row: Math.floor(py * this.term.rows / rect2.height),
      x: Math.floor(px2),
      y: Math.floor(py),
      button: button > 2 ? button + 5 : button,
      action: kind === "down" ? 1 : kind === "up" ? 0 : 32,
      ctrl: e.ctrlKey,
      alt: e.altKey && !this.term.options.mouseEventsRequireAlt,
      shift: e.shiftKey
    });
  }
  /** The windows under a point of the page, topmost first: the layer
   * stacks them by z, then by their order in it. */
  stackAt(x, y) {
    const under = [...this.surfaces.values()].filter((s) => s.under(x, y) && !this.motion?.over(s.box, x, y));
    const order = (s) => Array.prototype.indexOf.call(this.layer?.children ?? [], s.box);
    return under.sort((a, b) => b.stackZ - a.stackZ || order(b) - order(a));
  }
  /** The topmost window below `above` at a point of the page that takes
   * the pointer there (SPEC §9.3): where a touch that `above` does not
   * take goes, which has no move before it for `routePointer` to route.
   * Null where it is the cells'. */
  below(x, y, above) {
    const under = this.stackAt(x, y);
    return under.slice(under.indexOf(above) + 1).find((s) => s.takesPointerAt(x, y)) ?? null;
  }
  /**
   * Where the pointer passes through (SPEC §9.3), at a point in the page,
   * for a mouse or a pen with no button held: of the windows under it, the
   * topmost whose surface takes the pointer there takes it, and the ones
   * above it let it through, so the browser's own hit testing sends the
   * next press there, or to the cells, whose terminal handles it as its
   * own. A window not under it takes the pointer again, for a touch, which
   * has no move before its press. Decided with no button held only, so a
   * gesture stays where its press was.
   */
  routePointer(x, y) {
    for (const s of this.surfaces.values()) if (!s.under(x, y)) s.passThrough(false);
    const under = this.stackAt(x, y);
    let taker = null;
    for (const s of under) {
      const takes = !taker && s.takesPointerAt(x, y);
      s.passThrough(!taker && !takes);
      if (takes) taker = s;
    }
    return taker;
  }
  // --- Hover and move (SPEC §9.4) --------------------------------------------
  /** The window that has the pointer: null on the cells, or out of the
   * terminal's element. */
  pointerIn = null;
  /** A press on a surface holds hover and move to its release: the surface
   * that reports where the pointer is then, null after a press with Alt,
   * which reports nothing. */
  holding = null;
  /** A mouse's or a pen's move with no button held, at a point in the page:
   * the window that takes the pointer there (SPEC §9.3) has it, after the
   * one that had it hears it leave. */
  pointerMove(x, y, e) {
    const taker = this.routePointer(x, y);
    if (this.holding) return;
    this.pointerTo(taker);
    taker?.pointerOver(x, y, e);
  }
  /** `s` has the pointer now: the window that had it loses it first. */
  pointerTo(s) {
    if (this.pointerIn && this.pointerIn !== s) this.pointerIn.pointerOut();
    this.pointerIn = s;
  }
  pointerPress(s, alt) {
    if (this.holding) return;
    this.holding = { s: alt ? null : s };
    this.pointerIn?.pressedOn(alt);
    if (alt) this.pointerIn = null;
  }
  /**
   * Every button is up: the surface pressed reports where the pointer is
   * now, after the release's other events (`dragend`, `click`), which the
   * browser sends in the same task; another window the pointer is in hears
   * it at the next move. A cancelled press (no point) reports nothing.
   */
  pointerRelease(x, y, e) {
    const h = this.holding;
    if (!h) return;
    this.holding = null;
    if (x === null || y === null) {
      this.pointerIn = null;
      return;
    }
    setTimeout(() => {
      if (this.holding) return;
      const taker = this.routePointer(x, y);
      const s = h.s && this.surfaces.get(h.s.name) === h.s ? h.s : null;
      if (s && taker === s) s.pointerOver(x, y, e, true);
      else if (s) s.pointerOut();
      this.pointerIn = s && taker === s ? s : null;
    });
  }
  /** A modifier key down or up: the window with the pointer hears the
   * modifiers held where it has an element with `move` under it. */
  modsKey(e) {
    if (!["Shift", "Control", "Alt", "Meta"].includes(e.key) || !this.pointerIn || this.holding) return;
    const mods = (e.shiftKey ? 1 : 0) | (e.altKey ? 2 : 0) | (e.ctrlKey ? 4 : 0) | (e.metaKey ? 8 : 0);
    this.pointerIn.modsChanged(mods);
  }
  /** The pointer moves over the cells, or over a window that lets it
   * through: which window takes it is decided again. */
  cellsMoved = (e) => {
    if (e.pointerType === "touch" || e.buttons || !this.surfaces.size) return;
    this.pointerMove(e.clientX, e.clientY, e);
  };
  /** The pointer leaves the terminal: every window takes it again, for a
   * touch that may come next, and none has the pointer. */
  cellsLeft = () => {
    for (const s of this.surfaces.values()) s.passThrough(false);
    if (!this.holding) this.pointerTo(null);
  };
  /** A move in the page outside the terminal's element, or out of the
   * browser's window: no window has the pointer. */
  pageMoved = (e) => {
    if (e.pointerType === "touch" || e.buttons || this.holding || !this.pointerIn) return;
    const el = this.term.element;
    if (el && e.target instanceof Node && el.contains(e.target)) return;
    this.pointerTo(null);
  };
  pageOut = (e) => {
    if (!e.relatedTarget && !this.holding) this.pointerTo(null);
  };
  /** A release in the page, outside every surface. */
  pageUp = (e) => {
    if (e.pointerType !== "touch" && !e.buttons) this.pointerRelease(e.clientX, e.clientY, e);
  };
  pageKey = (e) => this.modsKey(e);
  /**
   * A touch's event on a surface where it takes no pointer (SPEC §9.3),
   * replayed on the terminal's element, at the same points in the page,
   * where the addon's touch on the cells takes it as its own: a drag
   * scrolls, a tap is a click for the program. That touch already makes
   * events of its own (wheels and mouse events), never the browser's.
   */
  touchCells(e, frame) {
    const el = this.term.element;
    const win = el?.ownerDocument.defaultView;
    if (!el || !win) return;
    const r = frame.getBoundingClientRect();
    const at2 = (list) => Array.from(list, (t) => ({
      identifier: t.identifier,
      target: el,
      clientX: r.left + t.clientX,
      clientY: r.top + t.clientY,
      pageX: r.left + t.clientX + win.scrollX,
      pageY: r.top + t.clientY + win.scrollY,
      screenX: t.screenX,
      screenY: t.screenY,
      radiusX: t.radiusX,
      radiusY: t.radiusY,
      rotationAngle: t.rotationAngle,
      force: t.force
    }));
    const touches = at2(e.touches);
    const ev = new win.Event(e.type, { bubbles: true, cancelable: true, composed: true });
    for (const [k, v] of Object.entries({
      touches,
      targetTouches: touches,
      changedTouches: at2(e.changedTouches),
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey
    })) {
      Object.defineProperty(ev, k, { value: v });
    }
    el.dispatchEvent(ev);
  }
  relayCellPointer(e, frame) {
    const hold2 = this.cellHold;
    if (!hold2 || hold2.pointer !== e.pointerId || e.pointerType === "touch") return false;
    const rect2 = frame.getBoundingClientRect();
    const x = rect2.left + e.clientX, y = rect2.top + e.clientY;
    const finalRelease = e.type === "pointerup" && !e.buttons;
    const changed = hold2.buttons ^ e.buttons;
    for (const button of [0, 1, 2, 3, 4]) {
      const mask = buttonMask(button);
      if (!(changed & mask) || finalRelease && button === e.button && button <= 2) continue;
      this.reportMouse(e.buttons & mask ? "down" : "up", e, x, y, button);
    }
    if (finalRelease) this.pressCells("up", e, x, y, e.button);
    if (e.type === "pointermove" && !changed) {
      const button = [0, 1, 2, 3, 4].find((n) => e.buttons & buttonMask(n));
      if (button !== void 0) this.reportMouse("move", e, x, y, button);
    }
    if (e.type === "pointercancel" || !e.buttons) this.cellHold = null;
    else hold2.buttons = e.buttons;
    return true;
  }
  ensureLayer() {
    if (this.layer?.isConnected) return this.layer;
    const screen = this.term.element?.querySelector(".xterm-screen");
    if (!screen) throw new Failure("EINVAL", "terminal is not open");
    const layer = document.createElement("div");
    layer.className = "hotty-layer";
    Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden", zIndex: "6", pointerEvents: "none" });
    screen.append(layer);
    this.layer = layer;
    this.watch();
    return layer;
  }
  /** Binds the terminal's element. A press on the cells drops a surface's
   * selection: there is one (SPEC §11). A press in a surface stays in its
   * frame. Focus coming into the element moves an `a=focus` that waits. */
  watch() {
    const el = this.term.element;
    if (!el || this.pressed === el) return;
    this.unwatch();
    el.addEventListener("mousedown", this.cellsPressed, true);
    el.addEventListener("pointerdown", this.cellPointerDown, true);
    for (const kind of ["pointermove", "pointerup", "pointercancel"]) {
      el.ownerDocument.addEventListener(kind, this.cellPointerChange, true);
    }
    el.addEventListener("pointermove", this.cellsMoved, true);
    el.addEventListener("pointerleave", this.cellsLeft);
    el.addEventListener("focusin", this.focusIn, true);
    const doc = el.ownerDocument;
    doc.addEventListener("pointermove", this.pageMoved, true);
    doc.addEventListener("mouseout", this.pageOut, true);
    doc.addEventListener("pointerup", this.pageUp, true);
    doc.addEventListener("keydown", this.pageKey, true);
    doc.addEventListener("keyup", this.pageKey, true);
    this.pressed = el;
  }
  unwatch() {
    this.pressed?.removeEventListener("mousedown", this.cellsPressed, true);
    this.pressed?.removeEventListener("pointerdown", this.cellPointerDown, true);
    for (const kind of ["pointermove", "pointerup", "pointercancel"]) {
      this.pressed?.ownerDocument.removeEventListener(kind, this.cellPointerChange, true);
    }
    this.pressed?.removeEventListener("pointermove", this.cellsMoved, true);
    this.pressed?.removeEventListener("pointerleave", this.cellsLeft);
    const doc = this.pressed?.ownerDocument;
    doc?.removeEventListener("pointermove", this.pageMoved, true);
    doc?.removeEventListener("mouseout", this.pageOut, true);
    doc?.removeEventListener("pointerup", this.pageUp, true);
    doc?.removeEventListener("keydown", this.pageKey, true);
    doc?.removeEventListener("keyup", this.pageKey, true);
    this.cellHold = null;
    this.pressed?.removeEventListener("focusin", this.focusIn, true);
    this.pressed = null;
  }
  /** Whether the page's focus is in the terminal, or nowhere: where
   * `a=focus` may move it. */
  focusInside() {
    const el = this.term.element;
    if (!el) return true;
    const doc = el.ownerDocument;
    let a = doc.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return !a || a === doc.body || a === doc.documentElement || el.contains(a);
  }
  // --- Commands in the cells and the menu (SPEC §10.6) -----------------
  /** The paste a `paste` command's key brings (SPEC §10.6), heard before
   * xterm.js's own on its textarea: its text goes with the command, and
   * xterm.js pastes nothing. */
  bindPaste() {
    const el = this.term.element;
    if (!el || this.pasteOn === el) return;
    this.pasteOn?.removeEventListener("paste", this.onPaste, true);
    el.addEventListener("paste", this.onPaste, true);
    this.pasteOn = el;
  }
  onPaste = (e) => {
    const p = this.pasting;
    if (!p) return;
    this.pasting = null;
    clearTimeout(p.timer);
    e.preventDefault();
    e.stopImmediatePropagation();
    p.finish(e.clipboardData?.getData("text/plain") ?? "");
  };
  /**
   * A key of an edit command the program on the active screen takes (SPEC
   * §10.6), named as pressed: the command goes to the program, in place of
   * the key's bytes. A `paste` brings the clipboard's text, from the
   * browser's paste where the key makes one, or else read.
   */
  command(e, fromSurface = false) {
    const taken = this.taken[this.term.buffer.active.type];
    if (taken.size === 0) return false;
    const names = pressNames(e);
    let name = null;
    for (const key of names) {
      name = editAction(this.keys.platform, key);
      if (name !== null) break;
    }
    const k = names[names.length - 1] ?? "";
    if (name === null || !taken.has(name)) return false;
    this.commandCodes.add(e.code);
    if (name !== "paste") {
      e.preventDefault();
      this.sendCommand(name, k, void 0, e.repeat);
      return true;
    }
    if (this.pasting) {
      clearTimeout(this.pasting.timer);
      this.pasting.read();
    }
    const finish = this.beginPaste(k);
    const read3 = () => {
      this.pasting = null;
      void this.readPaste().then(finish);
    };
    if (!e.isTrusted || this.forwarding || fromSurface) {
      e.preventDefault();
      read3();
    } else this.pasting = { finish, read: read3, timer: setTimeout(read3, 0) };
    return true;
  }
  async readPaste() {
    try {
      return await navigator.clipboard?.readText() ?? "";
    } catch {
      return "";
    }
  }
  beginPaste(key) {
    const sink = this.term._core?.coreService;
    if (!sink) return (text) => this.sendCommand("paste", key, text);
    const queue = this.inputQueue;
    const pending = {};
    queue.push(pending);
    if (!this.restoreInput) {
      const original = sink.triggerDataEvent;
      const own = Object.hasOwn(sink, "triggerDataEvent");
      sink.triggerDataEvent = (...input) => {
        queue.push({ input });
      };
      this.restoreInput = () => {
        if (own) sink.triggerDataEvent = original;
        else delete sink.triggerDataEvent;
        this.restoreInput = null;
        this.drainInput = null;
      };
      this.drainInput = () => {
        while (queue[0]?.input) original.apply(sink, queue.shift().input);
        if (!queue.length) this.restoreInput?.();
      };
    }
    return (text) => {
      if (this.inputQueue !== queue) return;
      pending.input = [this.commandMessage("paste", key, text), false];
      this.drainInput?.();
    };
  }
  clearPaste() {
    if (this.pasting) clearTimeout(this.pasting.timer);
    this.pasting = null;
    this.inputQueue.length = 0;
    this.inputQueue = [];
    this.restoreInput?.();
    this.commandCodes.clear();
  }
  /** The event `command` (SPEC §10.6): of no surface and no element, with
   * the key that made it where one did. A paste's text is left out where
   * the clipboard holds none. A held key's repeat may be held, on a screen
   * that paces them, and merged with others into one with `times`. */
  sendCommand(name, key, text, repeat = false) {
    this.sendEvent(this.commandEvent(name, key, text, repeat));
  }
  commandEvent(name, key, text, repeat = false) {
    return { s: "", e: "command", t: "", detail: { name, key, text: text || void 0 }, finger: -1, repeat };
  }
  /** A command, written where the input queue keeps its place: with what
   * is held before it, all counted as they go. */
  commandMessage(name, key, text) {
    return this.pacer.pace(performance.now(), [this.commandEvent(name, key, text)]).map((e) => this.encodeEvent(e)).join("");
  }
  /** What the stream holds goes now, as a round. */
  releaseStream() {
    const now = performance.now();
    this.pacer.release(now, "");
    this.writeEvents(this.pacer.pace(now, []));
  }
  // --- The program's menu (SPEC §10.7) --------------------------------------
  /** A key's name as this host reads it (`mod` read), or null. */
  read = (k) => readKey(this.keys.platform, k);
  /** A key as the menu shows it (myelin key names §6): read, with arrows
   * and Tab as symbols. */
  show = (k) => displayKey(this.read(k) ?? k);
  /** The program's menu on the active screen. */
  menu() {
    return this.menus.get(this.term.buffer.active.type);
  }
  /** The level shown: the keyed items of the level `shownSeq` reaches. */
  level() {
    const m = this.menu();
    return m && this.shownSeq ? shownLevel(m, this.shownSeq, this.read) : null;
  }
  /**
   * The keyed items of the level shown, as the program sent them, or null
   * when none shows: what the conformance vectors' `menu: shown` checks.
   */
  shownMenu() {
    const l = this.level();
    return l ? l.items.map((i) => ({ key: i.key, label: i.label, group: isGroup(i), enabled: i.enabled })) : null;
  }
  /**
   * The items of the active screen's menu that have a name (SPEC §10.7), in
   * its order, for a page that lists them in a command palette of its own:
   * each under its groups' labels, with the keys that reach it, `mod` read
   * as the platform does, in myelin key names (a page shows them with
   * `displayKey`, §6). The addon draws no palette; `pick` runs an item.
   */
  menuItems() {
    const m = this.menu();
    return m ? entries(m, (k) => this.read(k) ?? k) : [];
  }
  /**
   * Picks the item the active screen's menu names `name` (SPEC §10.7), for
   * a page's own command palette: `command` goes to the program with just
   * the name. A `copy` while the terminal has text selected copies it
   * instead, and a `paste` brings the clipboard's text, as the terminal's
   * Edit menu does. Returns whether anything was picked: not a disabled
   * item, a name no item has, or no menu.
   */
  pick(name) {
    const m = this.menu();
    const item = m && find(m, name);
    if (!item?.enabled) return false;
    if (name === "copy" && this.term.hasSelection()) {
      navigator.clipboard?.writeText(this.term.getSelection()).catch(() => {
      });
    } else if (name === "paste") {
      const finish = this.beginPaste();
      void this.readPaste().then(finish);
    } else this.sendCommand(name);
    return true;
  }
  /** A key typed on the cells or in a surface while a level of the
   * program's menu shows (SPEC §10.7): Escape, and a key the level does not
   * list, hide it. The key still goes where it would without the menu. */
  menuKey(e) {
    const keys = pressNames(e);
    if (this.shownSeq === null || keys.length === 0) return;
    if (!hides(this.level()?.items ?? [], keys, this.read)) return;
    this.shownSeq = null;
    this.drawMenu();
  }
  /**
   * Draws the level of the program's menu shown (SPEC §10.7) at the bottom
   * right of the screen, on cells, over the surfaces too. A title row, the
   * keys typed and their group's label, then each key that can follow with
   * what it does, in columns of at most `COLUMN_ITEMS`. A group's label has
   * a `+`, and a disabled item is dimmed.
   */
  drawMenu() {
    const m = this.level();
    if (!m) {
      this.menuEl?.remove();
      this.menuEl = null;
      return;
    }
    let layer;
    try {
      layer = this.ensureLayer();
    } catch {
      return;
    }
    const { cellW, cellH } = this.cell();
    const o = this.term.options;
    const p = palette(o.theme);
    const accent = p.ansi[p.dark ? 12 : 4];
    const el = this.menuEl ??= document.createElement("div");
    el.className = "hotty-menu";
    el.replaceChildren();
    Object.assign(el.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "",
      height: "",
      boxSizing: "border-box",
      padding: `0 ${cellW}px`,
      background: boxBackground(p),
      color: p.fg,
      fontFamily: o.fontFamily ?? "monospace",
      fontSize: `${o.fontSize ?? 15}px`,
      lineHeight: `${cellH}px`,
      whiteSpace: "pre",
      zIndex: "7",
      pointerEvents: "none"
    });
    const span = (text, style2) => {
      const s = document.createElement("span");
      s.textContent = text;
      Object.assign(s.style, style2);
      return s;
    };
    const title = document.createElement("div");
    title.append(span(this.shownSeq.map(this.show).join(" "), { color: accent }));
    if (m.label) title.append(" " + m.label);
    const cols = document.createElement("div");
    Object.assign(cols.style, { display: "flex", gap: `${2 * cellW}px` });
    const per = Math.max(1, Math.ceil(m.items.length / Math.max(1, Math.ceil(m.items.length / COLUMN_ITEMS))));
    for (let i = 0; i < m.items.length; i += per) {
      const col = document.createElement("div");
      for (const item of m.items.slice(i, i + per)) {
        const group = isGroup(item);
        let label = group && !item.label.startsWith("+") ? `+${item.label}` : item.label;
        const chars2 = [...label];
        if (chars2.length > LABEL_CHARS) label = chars2.slice(0, LABEL_CHARS - 1).join("") + "\u2026";
        const row = document.createElement("div");
        row.style.height = `${cellH}px`;
        if (!item.enabled) row.style.opacity = "0.5";
        else if (group) row.style.color = p.ansi[5];
        row.append(span(this.show(item.key), { color: accent, fontWeight: "bold" }), " " + label);
        col.append(row);
      }
      cols.append(col);
    }
    el.append(title, cols);
    if (el.parentElement !== layer) layer.append(el);
    const w = Math.min(this.term.cols, Math.ceil(el.offsetWidth / cellW));
    const h = Math.min(this.term.rows, Math.ceil(el.offsetHeight / cellH));
    Object.assign(el.style, {
      width: `${w * cellW}px`,
      height: `${h * cellH}px`,
      left: `${(this.term.cols - w) * cellW}px`,
      top: `${(this.term.rows - h) * cellH}px`,
      overflow: "hidden"
    });
  }
  browserKey(e) {
    return (this.opts.browserKeys ?? browserKeys)(e);
  }
  /** A copy key while something is selected (SPEC §11): the selection goes
   * to the clipboard, and the key no further, the browser's copy included.
   * A selection in a surface's document is copied by its keymap, which may
   * leave the key to the program; one on the cells by `copyKeys`. A focused
   * text field's selection is the field's keymap's (Surface.fieldKey). */
  copyKey(e) {
    const surfaces = [...this.surfaces.values()].sort((a, b) => Number(b.hasKeyboard()) - Number(a.hasKeyboard()));
    for (const s of surfaces) {
      const got = s.selectionCopy(e);
      if (got === null) continue;
      if (got === false) return false;
      return this.copied(e, got);
    }
    if (!(this.opts.copyKeys ?? copyKeys)(e) || !this.term.hasSelection()) return false;
    return this.copied(e, this.term.getSelection());
  }
  /** `text` goes to the clipboard, and the key `e` no further. */
  copied(e, text) {
    e.preventDefault();
    if (e.type === "keydown") navigator.clipboard?.writeText(text).catch(() => {
    });
    return true;
  }
  /** A box in the page as the buffer cells it covers (1-based, as xterm.js
   * gives an OSC 8 link's range). */
  cellRange(box) {
    const screen = this.term.element?.querySelector(".xterm-screen")?.getBoundingClientRect();
    const { cellW, cellH } = this.cell();
    const top = this.term.buffer.active.viewportY;
    const at2 = (x, y) => ({
      x: Math.floor((x - (screen?.left ?? 0)) / cellW) + 1,
      y: top + Math.floor((y - (screen?.top ?? 0)) / cellH) + 1
    });
    return { start: at2(box.left, box.top), end: at2(box.right - 1, box.bottom - 1) };
  }
  /** Cell size in CSS pixels (private in xterm.js), with a measured fallback. */
  cell() {
    const dims = this.term._core?._renderService?.dimensions?.css?.cell;
    if (dims && dims.width > 0 && dims.height > 0) return { cellW: dims.width, cellH: dims.height };
    const screen = this.term.element?.querySelector(".xterm-screen");
    if (screen && this.term.cols > 0) return { cellW: screen.clientWidth / this.term.cols, cellH: screen.clientHeight / this.term.rows };
    return { cellW: 9, cellH: 17 };
  }
  hostCss() {
    const { cellW, cellH } = this.cell();
    const o = this.term.options;
    this.css = hostCss(o.theme, { cellW, cellH, px: this.px(), fontFamily: o.fontFamily ?? "monospace", fontSize: o.fontSize ?? 15, fonts: this.fonts });
    return this.css;
  }
  /** One device pixel in CSS pixels (`--hotty-px`, SPEC §8), the opposite of
   * `scale`. */
  px() {
    return 1 / (window.devicePixelRatio || 1);
  }
  scheme() {
    return palette(this.term.options.theme).dark ? "dark" : "light";
  }
  /** On every render: did the cell size, font, theme or pixel density
   * change? A new pixel density (a zoom) changes `--hotty-px` and draws the
   * surfaces again, and tells the program nothing (SPEC §5.3). */
  checkMetrics() {
    const { cellW, cellH } = this.cell();
    const o = this.term.options;
    const key = `${cellW}x${cellH}|${this.px()}|${this.font()}|${JSON.stringify(o.theme ?? {})}`;
    if (key === this.metrics.key) return;
    const first = this.metrics.cellW === 0;
    this.metrics = { cellW, cellH, key };
    if (first) this.told = { cellW, cellH, font: this.font() };
    else this.settle();
    if (this.surfaces.size === 0) return;
    const css = this.hostCss();
    const scheme = this.scheme();
    for (const s of this.surfaces.values()) s.setHostCss(css, scheme);
    this.resizeStage(css, scheme);
    this.reposition();
  }
  /** The sources are laid out, and the stage placed, at the new cell. */
  resizeStage(css, scheme) {
    const motion = this.motion;
    if (!motion) return;
    const { cellW, cellH } = this.cell();
    for (const s2 of motion.allCopies()) {
      s2.setHostCss(css, scheme);
      s2.setSize(s2.cols, s2.rows, cellW, cellH);
    }
    for (const s2 of this.surfaces.values()) if (motion.isSource(s2.name)) s2.setSize(s2.cols, s2.rows, cellW, cellH);
    const s = motion.name === null ? void 0 : this.surfaces.get(motion.name);
    if (s) motion.relayout(s.cols * cellW, s.rows * cellH, (name) => this.cellsOn(name, s.cols, s.rows));
  }
  /** What sets the cell's size, besides the pixel density. */
  font() {
    const o = this.term.options;
    return `${o.fontFamily}|${o.fontSize}|${o.lineHeight}|${o.letterSpacing}`;
  }
  /** The capabilities the program hears: it asked for them with its query,
   * and answers differ from them in `caps` (SPEC §4). */
  hear(caps) {
    const { cellW, cellH } = this.cell();
    this.heard = caps;
    this.lastPointer = "";
    this.version = String(caps.v);
    this.motions = this.version === "0.13";
    if (!this.motions) this.dropMotion();
    if (this.version === "0.11") for (const surface of this.surfaces.values()) surface.dropFeedback();
    this.told = { cellW, cellH, font: this.font() };
    return caps;
  }
  /** Once the cell, font and theme settle, the program hears what changed.
   * xterm.js may take a font and its cell in two renders, so this waits for
   * both. */
  settle() {
    if (this.capsTimer) clearTimeout(this.capsTimer);
    this.capsTimer = setTimeout(() => {
      this.capsTimer = null;
      this.tellCaps();
    }, 100);
  }
  /**
   * Sends `caps` (SPEC §4, §9) with every field that differs from what the
   * program last heard, to a program that asked for the capabilities. A
   * zoom changes `scale` alone and sends nothing, and moves the cell only by
   * device pixel rounding, with the font kept: that is not a new `cellcss`.
   */
  tellCaps() {
    const { cellW, cellH } = this.cell();
    const font = this.font();
    const t = this.told;
    const owed = font !== t.font && (cellW !== t.cellW || cellH !== t.cellH) || Math.abs(cellW - t.cellW) > 1 || Math.abs(cellH - t.cellH) > 1;
    if (owed) this.told = { cellW, cellH, font };
    const heard = this.heard;
    if (!heard) return;
    const now = this.capabilities(String(heard.v));
    const same2 = (a, b) => JSON.stringify(a, plain) === JSON.stringify(b, plain);
    const changed = {};
    for (const [k, v] of Object.entries(now)) {
      if (v == null || k === "cellcss" && !owed || same2(v, heard[k])) continue;
      changed[k] = v;
    }
    if (Object.keys(changed).every((k) => k === "scale")) return;
    this.heard = { ...heard, ...changed };
    this.sendEvent({ s: "", e: "caps", t: "", detail: changed, finger: -1 });
  }
};
var plain = (_, x) => x instanceof Float ? { float: x.value } : x;
function sequence(chain, f) {
  if (chain) return chain.then(f);
  const r = f();
  return r instanceof Promise ? r : void 0;
}
function openAfterConfirm(uri) {
  if (!confirm(`Do you want to navigate to ${uri}?

WARNING: This link could potentially be dangerous`)) return;
  const w = window.open();
  if (!w) {
    console.warn("Opening link blocked as opener could not be cleared");
    return;
  }
  try {
    w.opener = null;
  } catch {
  }
  w.location.href = uri;
}
function legacyWheelDelta(ev, from) {
  if (!("wheelDeltaY" in WheelEvent.prototype)) return;
  const legacy = from;
  const real = from.isTrusted;
  const pixels = from.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : from.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 400;
  const x = real && legacy.wheelDeltaX || -from.deltaX * pixels * (120 / 50);
  const y = real && legacy.wheelDeltaY || -from.deltaY * pixels * (120 / 50);
  Object.defineProperty(ev, "wheelDeltaX", { value: x });
  Object.defineProperty(ev, "wheelDeltaY", { value: y });
}
export {
  Control,
  HOST,
  HottyAddon,
  OSC,
  VERSION,
  browserKeys,
  copyKeys,
  decodeAll,
  displayKey,
  encode
};
