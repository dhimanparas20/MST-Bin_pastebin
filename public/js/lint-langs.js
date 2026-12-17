/* MST Bin code checker: JSON, YAML, HTML/XML, CSS, SQL, Dockerfile, nginx. */
(function (root) {
  "use strict"
  const core = root.MSTLint._core
  const { libs, closest, scan, CFG, isWord, checkers } = core

  // ---------- JSON ----------
  function jsonScan(text, rep) {
    const n = text.length
    let i = 0
    let fatal = null
    const lenient = rep.flavor === "jsonc" || rep.flavor === "tsconfig"
    const err = (pos, len, msg) => { if (!fatal) fatal = { pos, len, msg } }
    function ws() {
      for (;;) {
        while (i < n && /\s/.test(text[i])) i++
        if (text.startsWith("//", i)) { let e = text.indexOf("\n", i); if (e < 0) e = n; if (!lenient) rep.add(i, i + 2, "error", "Comments are not allowed in JSON", "json"); i = e; continue }
        if (text.startsWith("/*", i)) { const e = text.indexOf("*/", i + 2); if (!lenient) rep.add(i, i + 2, "error", "Comments are not allowed in JSON", "json"); i = e < 0 ? n : e + 2; continue }
        return
      }
    }
    function str(q) {
      const start = i
      i++
      while (i < n) {
        const c = text[i]
        if (c === "\\") {
          const e = text[i + 1]
          if (e === undefined) break
          if (!/["\\/bfnrtu]/.test(e)) rep.add(i, i + 2, "error", "Invalid escape sequence '\\" + e + "'", "json")
          else if (e === "u" && !/^[0-9a-fA-F]{4}/.test(text.slice(i + 2, i + 6))) rep.add(i, i + 2, "error", "Invalid \\u escape: it needs 4 hex digits", "json")
          i += 2
          continue
        }
        if (c === q) { i++; return true }
        if (c === "\n") { err(start, 1, "Unterminated string: the closing quote is missing"); return false }
        if (c < " ") rep.add(i, i + 1, "error", "Control characters in strings must be escaped", "json")
        i++
      }
      err(start, 1, "Unterminated string: the closing quote is missing")
      return false
    }
    function value(depth) {
      ws()
      if (i >= n) { err(n, 1, "Unexpected end of JSON: a value is missing"); return false }
      if (depth > 200) { err(i, 1, "Nesting is too deep"); return false }
      const c = text[i]
      if (c === "{") return object(depth)
      if (c === "[") return array(depth)
      if (c === '"') return str('"')
      if (c === "'") { rep.add(i, i + 1, "error", "JSON strings must use double quotes", "json"); return str("'") }
      if (c === "-" || (c >= "0" && c <= "9")) {
        const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i, i + 60))
        if (!m || isWord(text[i + m[0].length])) { const w = /^[^\s,\]}]+/.exec(text.slice(i, i + 40)); err(i, w ? w[0].length : 1, "Invalid number"); return false }
        i += m[0].length
        return true
      }
      for (const lit of ["true", "false", "null"]) if (text.startsWith(lit, i) && !isWord(text[i + lit.length])) { i += lit.length; return true }
      const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(i, i + 30))
      if (m) { err(i, m[0].length, /^(undefined|NaN|Infinity)$/.test(m[0]) ? "'" + m[0] + "' is not valid JSON" : "Unexpected '" + m[0] + "': text values need double quotes"); return false }
      err(i, 1, "Unexpected character '" + c + "'")
      return false
    }
    function object(depth) {
      const open = i
      i++
      const keys = new Set()
      ws()
      if (text[i] === "}") { i++; return true }
      for (;;) {
        ws()
        if (i >= n) { err(open, 1, "'{' is never closed: a '}' is missing"); return false }
        const ks = i
        const c = text[i]
        let key
        if (c === '"') { if (!str('"')) return false; key = text.slice(ks + 1, i - 1) }
        else if (c === "'") { rep.add(i, i + 1, "error", "Property names must use double quotes", "json"); if (!str("'")) return false; key = text.slice(ks + 1, i - 1) }
        else if (/[A-Za-z_$]/.test(c)) { const m = /^[\w$]+/.exec(text.slice(i, i + 60)); rep.add(i, i + m[0].length, "error", "Property names must be in double quotes", "json"); i += m[0].length; key = m[0] }
        else { err(i, 1, c === "}" ? "Unexpected '}'" : "Expected a property name in double quotes"); return false }
        ws()
        if (text[i] !== ":") { err(Math.min(i, n), 1, "Expected ':' after the property name"); return false }
        i++
        if (!value(depth + 1)) return false
        if (keys.has(key)) rep.add(ks, ks + key.length + 2, "warning", "Duplicate key '" + key + "'", "json")
        keys.add(key)
        ws()
        if (text[i] === ",") {
          const comma = i
          i++
          ws()
          if (text[i] === "}") { if (!lenient) rep.add(comma, comma + 1, "error", "Trailing comma is not allowed in JSON", "json"); i++; return true }
          continue
        }
        if (text[i] === "}") { i++; return true }
        if (i >= n) { err(open, 1, "'{' is never closed: a '}' is missing"); return false }
        err(i, 1, text[i] === '"' ? "Missing ',' between properties" : "Expected ',' or '}' after the value")
        return false
      }
    }
    function array(depth) {
      const open = i
      i++
      ws()
      if (text[i] === "]") { i++; return true }
      for (;;) {
        ws()
        if (i >= n) { err(open, 1, "'[' is never closed: a ']' is missing"); return false }
        if (!value(depth + 1)) return false
        ws()
        if (text[i] === ",") {
          const comma = i
          i++
          ws()
          if (text[i] === "]") { if (!lenient) rep.add(comma, comma + 1, "error", "Trailing comma is not allowed in JSON", "json"); i++; return true }
          continue
        }
        if (text[i] === "]") { i++; return true }
        if (i >= n) { err(open, 1, "'[' is never closed: a ']' is missing"); return false }
        err(i, 1, "Missing ',' between items")
        return false
      }
    }
    if (value(0)) { ws(); if (i < n) err(i, 1, "Unexpected content after the end of the JSON value") }
    return fatal
  }

  checkers.json = function (rep, text) {
    const fatal = jsonScan(text, rep)
    if (!fatal) return
    const ls = text.split("\n").filter((l) => l.trim())
    if (ls.length > 1 && ls.every((l) => { try { JSON.parse(l); return true } catch (e) { return false } })) { rep.items.length = 0; return }
    rep.add(fatal.pos, fatal.pos + fatal.len, "error", fatal.msg, "json")
  }

  // ---------- YAML ----------
  checkers.yaml = function (rep, text) {
    let tabbed = false
    rep.lines.forEach((l, ln) => {
      const m = /^ *\t/.exec(l)
      if (m) { rep.at(ln, 0, m[0].length, "error", "Tabs cannot be used for indentation in YAML; use spaces", "yaml"); tabbed = true }
    })
    if (tabbed || !libs.jsyaml) return
    try { libs.jsyaml.loadAll(text) } catch (e) {
      const mk = e.mark
      const msg = String(e.reason || e.message).replace(/\s+$/, "")
      if (mk && typeof mk.line === "number") {
        const ln = Math.min(mk.line, rep.lines.length - 1)
        const w = /^\S+/.exec((rep.lines[ln] || "").slice(mk.column))
        rep.at(ln, mk.column, mk.column + (w ? w[0].length : 1), "error", msg, "yaml")
      } else rep.add(0, 1, "error", msg, "yaml")
    }
  }

  // ---------- HTML / XML ----------
  const VOID = new Set("area base br col embed hr img input link meta param source track wbr command keygen".split(" "))
  const OPT_END = new Set("p li dt dd tr td th thead tbody tfoot option optgroup colgroup caption rb rt rtc rp html head body".split(" "))
  const P_CLOSERS = new Set("address article aside blockquote details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul".split(" "))
  const CLOSE_ON_OPEN = { li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], tr: ["tr", "td", "th"], td: ["td", "th"], th: ["td", "th"], thead: ["tbody", "tfoot", "tr", "td", "th"], tbody: ["thead", "tbody", "tfoot", "tr", "td", "th"], tfoot: ["thead", "tbody", "tr", "td", "th"], option: ["option"], optgroup: ["option", "optgroup"] }
  const DEPRECATED = new Set("center font marquee blink big strike tt acronym applet basefont frame frameset noframes".split(" "))

  function maskExcept(text, s, e) {
    return text.slice(0, s).replace(/[^\n]/g, " ") + text.slice(s, e) + text.slice(e).replace(/[^\n]/g, " ")
  }

  function markup(rep, text, strict) {
    const n = text.length
    const stack = []
    const ids = {}
    let i = 0
    let roots = 0
    let embedded = 0
    const nameRe = /[A-Za-z][\w:.-]*/y
    while (i < n) {
      const lt = text.indexOf("<", i)
      if (strict) {
        const seg = text.slice(i, lt < 0 ? n : lt)
        const am = /&(?!#?\w+;)/.exec(seg)
        if (am) rep.add(i + am.index, i + am.index + 1, "error", "Unescaped '&': write &amp;", "xml")
      }
      if (lt < 0) break
      i = lt
      if (text.startsWith("<!--", i)) { const j = text.indexOf("-->", i + 4); if (j < 0) { rep.add(i, i + 4, "error", "Comment is never closed: '-->' is missing", "markup"); return } i = j + 3; continue }
      if (text.startsWith("<![CDATA[", i)) { const j = text.indexOf("]]>", i); if (j < 0) { rep.add(i, i + 9, "error", "CDATA section is never closed", "markup"); return } i = j + 3; continue }
      if (text.startsWith("<?", i)) { const j = text.indexOf("?>", i); if (j < 0) { rep.add(i, i + 2, "error", "Processing instruction is never closed: '?>' is missing", "markup"); return } i = j + 2; continue }
      if (text.startsWith("<!", i)) { const j = text.indexOf(">", i); if (j < 0) { rep.add(i, i + 2, "error", "Declaration is never closed", "markup"); return } i = j + 1; continue }
      if (text[i + 1] === "/") {
        const cm = /^<\/([A-Za-z][\w:.-]*)\s*>/.exec(text.slice(i, i + 120))
        if (!cm) { rep.add(i, i + 2, "error", "Malformed closing tag", "markup"); i += 2; continue }
        const name = strict ? cm[1] : cm[1].toLowerCase()
        let k = stack.length - 1
        while (k >= 0 && stack[k].name !== name) k--
        if (k < 0) {
          if (VOID.has(name) && !strict) rep.add(i, i + cm[0].length, "warning", "</" + cm[1] + "> is not needed: <" + cm[1] + "> has no closing tag", "markup")
          else rep.add(i, i + cm[0].length, "error", "Unexpected </" + cm[1] + ">: no matching <" + cm[1] + "> is open", "markup")
        } else {
          for (let j = stack.length - 1; j > k; j--) {
            if (strict || !OPT_END.has(stack[j].name)) rep.add(stack[j].s, stack[j].e, "error", "<" + stack[j].raw + "> is never closed (</" + cm[1] + "> was found first)", "markup")
          }
          stack.length = k
        }
        i += cm[0].length
        continue
      }
      nameRe.lastIndex = i + 1
      const nm = nameRe.exec(text)
      if (!nm) { if (strict) rep.add(i, i + 1, "error", "A '<' must be escaped as &lt;", "xml"); i++; continue }
      const raw = nm[0]
      const name = strict ? raw : raw.toLowerCase()
      let j = i + 1 + raw.length
      const attrs = new Set()
      let selfClose = false
      let closed = false
      const attrVals = {}
      while (j < n) {
        while (j < n && /\s/.test(text[j])) j++
        if (text[j] === ">") { j++; closed = true; break }
        if (text[j] === "/" && text[j + 1] === ">") { selfClose = true; j += 2; closed = true; break }
        if (j >= n) break
        const am = /^[^\s"'<>\/=]+/.exec(text.slice(j, j + 200))
        if (!am) { rep.add(j, j + 1, "error", "Unexpected character '" + text[j] + "' inside <" + raw + ">", "markup"); j++; continue }
        const an = strict ? am[0] : am[0].toLowerCase()
        if (attrs.has(an)) rep.add(j, j + am[0].length, "warning", "Duplicate attribute '" + am[0] + "'", "markup")
        attrs.add(an)
        j += am[0].length
        let k2 = j
        while (k2 < n && /\s/.test(text[k2])) k2++
        if (text[k2] === "=") {
          k2++
          while (k2 < n && /\s/.test(text[k2])) k2++
          const q = text[k2]
          if (q === '"' || q === "'") {
            const e = text.indexOf(q, k2 + 1)
            if (e < 0) { rep.add(k2, k2 + 1, "error", "Attribute value is never closed: the closing " + q + " is missing", "markup"); return }
            attrVals[an] = text.slice(k2 + 1, e)
            j = e + 1
          } else {
            const um = /^[^\s"'=<>`]+/.exec(text.slice(k2, k2 + 300))
            if (!um) { rep.add(k2 - 1, k2, "error", "Missing attribute value after '='", "markup"); j = k2; continue }
            if (strict) rep.add(k2, k2 + um[0].length, "error", "Attribute values must be quoted in XML", "xml")
            attrVals[an] = um[0]
            j = k2 + um[0].length
          }
        }
      }
      if (!closed) { rep.add(i, i + 1 + raw.length, "error", "<" + raw + "> tag is never closed: '>' is missing", "markup"); return }
      const tagEnd = j
      if (!strict) {
        for (;;) {
          const top = stack[stack.length - 1]
          if (!top) break
          if ((top.name === "p" && P_CLOSERS.has(name)) || (CLOSE_ON_OPEN[name] && CLOSE_ON_OPEN[name].includes(top.name))) stack.pop()
          else break
        }
        if (DEPRECATED.has(name)) rep.add(i, i + 1 + raw.length, "info", "<" + raw + "> is obsolete in HTML5; use CSS instead", "markup")
        if (name === "img" && !("alt" in attrVals)) rep.add(i, i + 1 + raw.length, "info", "Image has no alt attribute (needed for accessibility)", "a11y")
        if (name === "html" && !/^\s*<!doctype/i.test(text)) rep.add(i, i + 1 + raw.length, "info", "Add <!DOCTYPE html> at the top so browsers use standards mode", "markup")
        if (attrVals.id !== undefined) {
          if (ids[attrVals.id] !== undefined) rep.add(i, i + 1 + raw.length, "warning", "Duplicate id '" + attrVals.id + "' (first used on line " + (ids[attrVals.id] + 1) + ")", "markup")
          else ids[attrVals.id] = rep.lineAt(i)
        }
        if (selfClose && !VOID.has(name) && name !== "svg" && !stack.some((s) => s.name === "svg" || s.name === "math")) {
          rep.add(i, tagEnd, "warning", "Self-closing syntax is ignored on <" + raw + ">: add a closing tag", "markup")
        }
      } else if (!stack.length) {
        roots++
        if (roots > 1) rep.add(i, i + 1 + raw.length, "error", "An XML document can only have one root element", "xml")
      }
      if (!selfClose && !(VOID.has(name) && !strict)) {
        if (!strict && /^(script|style|textarea|title)$/.test(name)) {
          const re = new RegExp("</" + name + "\\s*>", "gi")
          re.lastIndex = tagEnd
          const cm = re.exec(text)
          const contentEnd = cm ? cm.index : n
          if (!cm) rep.add(i, i + 1 + raw.length, "error", "<" + raw + "> is never closed", "markup")
          const type = (attrVals.type || "").toLowerCase()
          if (embedded < 20 && contentEnd > tagEnd && !("src" in attrVals)) {
            if (name === "script" && (!type || /^(module|text\/javascript|application\/javascript)$/.test(type)) && checkers.javascript) { embedded++; checkers.javascript(rep, maskExcept(text, tagEnd, contentEnd)) }
            else if (name === "script" && /json/.test(type)) { embedded++; checkers.json(rep, maskExcept(text, tagEnd, contentEnd)) }
            else if (name === "style" && checkers.css) { embedded++; checkers.css(rep, maskExcept(text, tagEnd, contentEnd)) }
          }
          i = cm ? cm.index + cm[0].length : n
          continue
        }
        stack.push({ name, raw, s: i, e: i + 1 + raw.length })
      }
      i = tagEnd
    }
    for (const o of stack) if (strict || !OPT_END.has(o.name)) rep.add(o.s, o.e, "error", "<" + o.raw + "> is never closed", "markup")
  }
  checkers.html = (rep, text) => markup(rep, text, false)
  checkers.xml = (rep, text) => markup(rep, text, true)

  // ---------- CSS ----------
  const CSS_PROPS = new Set(("accent-color align-content align-items align-self all animation animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count animation-name animation-play-state animation-timing-function appearance aspect-ratio backdrop-filter backface-visibility background background-attachment background-blend-mode background-clip background-color background-image background-origin background-position background-position-x background-position-y background-repeat background-size block-size border border-block border-bottom border-bottom-color border-bottom-left-radius border-bottom-right-radius border-bottom-style border-bottom-width border-collapse border-color border-image border-inline border-left border-left-color border-left-style border-left-width border-radius border-right border-right-color border-right-style border-right-width border-spacing border-style border-top border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-width bottom box-shadow box-sizing break-after break-before break-inside caption-side caret-color clear clip clip-path color color-scheme column-count column-fill column-gap column-rule column-span column-width columns contain container container-name container-type content counter-increment counter-reset cursor direction display empty-cells fill filter flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap float font font-display font-family font-feature-settings font-kerning font-size font-size-adjust font-stretch font-style font-variant font-variant-caps font-variant-numeric font-variation-settings font-weight gap grid grid-area grid-auto-columns grid-auto-flow grid-auto-rows grid-column grid-column-end grid-column-start grid-gap grid-row grid-row-end grid-row-start grid-template grid-template-areas grid-template-columns grid-template-rows hanging-punctuation height hyphens image-rendering inline-size inset inset-block inset-inline isolation justify-content justify-items justify-self left letter-spacing line-break line-height list-style list-style-image list-style-position list-style-type margin margin-block margin-bottom margin-inline margin-left margin-right margin-top mask mask-image mask-position mask-repeat mask-size max-block-size max-height max-inline-size max-width min-block-size min-height min-inline-size min-width mix-blend-mode object-fit object-position offset opacity order orphans outline outline-color outline-offset outline-style outline-width overflow overflow-anchor overflow-wrap overflow-x overflow-y overscroll-behavior padding padding-block padding-bottom padding-inline padding-left padding-right padding-top page-break-after page-break-before page-break-inside paint-order perspective perspective-origin place-content place-items place-self pointer-events position quotes resize right rotate row-gap scale scroll-behavior scroll-margin scroll-padding scroll-snap-align scroll-snap-stop scroll-snap-type scrollbar-color scrollbar-gutter scrollbar-width shape-outside src stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-width tab-size table-layout text-align text-align-last text-decoration text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness text-indent text-justify text-overflow text-shadow text-transform text-underline-offset text-wrap top touch-action transform transform-origin transform-style transition transition-delay transition-duration transition-property transition-timing-function translate unicode-bidi unicode-range user-select vertical-align view-transition-name visibility white-space widows width will-change word-break word-spacing word-wrap writing-mode z-index zoom inherits initial-value syntax size margin-trim math-style speak-as").split(" "))
  const LENGTH_PROPS = /^(margin|padding)(-(top|right|bottom|left|block|inline))?$|^(width|height|top|left|right|bottom|font-size|gap|row-gap|column-gap|min-width|max-width|min-height|max-height|border-width|border-radius|letter-spacing)$/

  checkers.css = function (rep, text) {
    const code = scan(rep, text, CFG.css)
    const n = code.length
    const blocks = []
    let buf = ""
    let bufStart = 0
    let paren = 0
    function validate() {
      const t = buf.trim()
      if (!t || t[0] === "@" || t[0] === "&" || t[0] === "$" || !blocks.length) return
      const at = bufStart + (buf.length - buf.trimStart().length)
      const m = /^(-{0,2}[A-Za-z][\w-]*)\s*:/.exec(t)
      if (!m) {
        if (!/[{}]/.test(t)) rep.add(at, at + Math.min(t.length, 30), "error", "Expected 'property: value' here", "css")
        return
      }
      const prop = m[1]
      const value = t.slice(m[0].length)
      const vAt = at + m[0].length
      if (!prop.startsWith("-") && !CSS_PROPS.has(prop.toLowerCase())) {
        const s = closest(prop.toLowerCase(), CSS_PROPS)
        if (s) rep.add(at, at + prop.length, "warning", "Unknown property '" + prop + "'. Did you mean '" + s + "'?", "css-unknown")
      }
      if (!value.trim()) { rep.add(at, at + prop.length, "warning", "'" + prop + "' has no value", "css"); return }
      const nl = /\n\s*(-{0,2}[A-Za-z][\w-]*)\s*:\s*\S/.exec(value)
      if (nl && !/\(/.test(value.slice(0, nl.index))) rep.add(vAt + nl.index - 1, vAt + nl.index, "error", "Missing ';' before '" + nl[1] + "'", "css-semicolon")
      for (const hm of value.matchAll(/(^|[^\w&(])#([0-9A-Za-z_-]+)/g)) {
        if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(hm[2])) {
          const p = vAt + hm.index + hm[1].length
          rep.add(p, p + 1 + hm[2].length, "warning", "'#" + hm[2] + "' is not a valid hex color", "css-color")
        }
      }
      if (LENGTH_PROPS.test(prop.toLowerCase())) {
        const flat = value.replace(/\([^()]*\)/g, (s) => " ".repeat(s.length))
        for (const um of flat.matchAll(/(?:^|\s)(-?(?:\d+\.?\d*|\.\d+))(?=\s|$)/g)) {
          if (parseFloat(um[1]) !== 0) { const p = vAt + um.index + um[0].indexOf(um[1]); rep.add(p, p + um[1].length, "warning", "Missing unit after " + um[1] + " (for example " + um[1] + "px)", "css-unit") }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const c = code[i]
      if (c === "(") paren++
      else if (c === ")") paren = Math.max(0, paren - 1)
      if (paren === 0 && c === "{") { blocks.push(i); buf = ""; bufStart = i + 1; continue }
      if (paren === 0 && c === "}") { validate(); blocks.pop(); buf = ""; bufStart = i + 1; continue }
      if (paren === 0 && c === ";") { validate(); buf = ""; bufStart = i + 1; continue }
      if (!buf) bufStart = i
      buf += c
    }
  }

  // ---------- SQL ----------
  const SQL_VERBS = "SELECT INSERT UPDATE DELETE CREATE DROP ALTER TRUNCATE WITH BEGIN COMMIT ROLLBACK GRANT REVOKE USE SET SHOW DESCRIBE EXPLAIN MERGE REPLACE CALL EXEC EXECUTE DECLARE VALUES TABLE ANALYZE VACUUM PRAGMA COPY LOCK UNLOCK START SAVEPOINT RELEASE COMMENT RENAME DO IF END ELSE WHILE RETURN OPEN FETCH CLOSE".split(" ")
  checkers.sql = function (rep, text) {
    const code = scan(rep, text, CFG.sql)
    const n = code.length
    let start = 0
    let depth = 0
    const stmts = []
    for (let i = 0; i <= n; i++) {
      const c = code[i]
      if (c === "(") depth++
      else if (c === ")") depth--
      if (i === n || (c === ";" && depth <= 0)) { stmts.push([start, i]); start = i + 1 }
    }
    for (const [s, e] of stmts) {
      const body = code.slice(s, e)
      const t = body.trim()
      if (!t) continue
      const at = s + (body.length - body.trimStart().length)
      const first = /^[A-Za-z_]+/.exec(t)
      if (first) {
        const w = first[0].toUpperCase()
        if (!SQL_VERBS.includes(w)) {
          const sg = closest(w, SQL_VERBS)
          if (sg) rep.add(at, at + first[0].length, "warning", "Unknown SQL command '" + first[0] + "'. Did you mean '" + sg + "'?", "sql-typo")
        }
        if (w === "INSERT" && !/^INSERT\s+(INTO|IGNORE|OR|OVERWRITE)\b/i.test(t)) rep.add(at, at + 6, "error", "Expected INTO after INSERT", "sql")
        if (/^(DELETE\s+FROM|UPDATE)\b/i.test(t) && !/\bWHERE\b/i.test(t) && !/\bCURRENT\s+OF\b/i.test(t)) {
          rep.add(at, at + first[0].length, "warning", w + " without WHERE affects every row", "sql-no-where")
        }
      }
      for (const m of body.matchAll(/(!=|<>|=)\s*NULL\b/gi)) rep.add(s + m.index, s + m.index + m[0].length, "warning", "Comparing with NULL never matches: use IS NULL / IS NOT NULL", "sql-null")
      const fm = /\bSELECT\b[^;]*?[\s)](FORM)\b/i.exec(body)
      if (fm) { const p = s + fm.index + fm[0].lastIndexOf(fm[1]); rep.add(p, p + 4, "warning", "Did you mean FROM?", "sql-typo") }
      const sm = /\bSELECT\s+\*/i.exec(body)
      if (sm) rep.add(s + sm.index + 7, s + sm.index + 8, "info", "SELECT * returns every column; list only the ones you need", "sql-star")
      // a new statement starting on a later line while the previous one has no ';'
      const lines = body.split("\n")
      let off = 0
      let d = 0
      let seen = ""
      for (const ln of lines) {
        const vm = /^\s*(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE)\b/i.exec(ln)
        const st = seen.trim()
        if (vm && d === 0 && /^(SELECT|INSERT|UPDATE|DELETE)\b/i.test(st) && !/(UNION|ALL|INTERSECT|EXCEPT|MINUS|AS|\(|,|AND|OR|ON|FOR|IN)\s*$/i.test(st) &&
            !(vm[1].toUpperCase() === "SELECT" && /^INSERT/i.test(st))) {
          const prevEnd = s + off - 1
          rep.add(Math.max(s, prevEnd - 1), prevEnd, "error", "Missing ';' before the next statement", "sql-semicolon")
        }
        for (const ch of ln) { if (ch === "(") d++; else if (ch === ")") d-- }
        seen += (seen ? "\n" : "") + ln
        off += ln.length + 1
      }
    }
  }

  // ---------- Dockerfile ----------
  const DOCKER = new Set("FROM RUN CMD LABEL MAINTAINER EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL".split(" "))
  checkers.dockerfile = function (rep, text) {
    const lines = rep.lines
    let sawFrom = false
    let cmdAt = null
    let entryAt = null
    const stages = new Set()
    let aptUpdate = false
    for (let ln = 0; ln < lines.length; ln++) {
      const t0 = lines[ln].trim()
      if (!t0 || t0[0] === "#") continue
      const startLn = ln
      let full = lines[ln]
      while (/\\\s*$/.test(full) && ln + 1 < lines.length) {
        ln++
        if (lines[ln].trim()[0] === "#") { full = full.replace(/\\\s*$/, " "); continue }
        full = full.replace(/\\\s*$/, " ") + lines[ln]
      }
      const m = /^(\s*)([A-Za-z]+)(?:\s+([\s\S]*))?$/.exec(full)
      if (!m) { rep.at(startLn, 0, lines[startLn].length, "error", "Expected a Dockerfile instruction", "docker"); continue }
      const name = m[2].toUpperCase()
      const args = (m[3] || "").trim()
      const col = m[1].length
      const nameEnd = col + m[2].length
      if (!DOCKER.has(name)) {
        const s = closest(name, [...DOCKER])
        rep.at(startLn, col, nameEnd, "error", "Unknown instruction '" + m[2] + "'" + (s ? ". Did you mean " + s + "?" : ""), "docker")
        continue
      }
      if (!sawFrom && name !== "FROM" && name !== "ARG") rep.at(startLn, col, nameEnd, "error", "A Dockerfile must start with FROM", "docker")
      if (name === "FROM") {
        sawFrom = true
        cmdAt = null
        entryAt = null
        const fm = /^(?:--\S+\s+)*(\S+)(?:\s+[Aa][Ss]\s+(\S+))?/.exec(args)
        if (!fm) rep.at(startLn, col, nameEnd, "error", "FROM needs an image name", "docker")
        else {
          const img = fm[1]
          const last = img.split("/").pop()
          if (img !== "scratch" && !img.includes("$") && !img.includes("@") && !stages.has(img.toLowerCase())) {
            if (!last.includes(":")) rep.at(startLn, col, lines[startLn].length, "warning", "No tag: '" + img + "' defaults to 'latest'. Pin a version for reproducible builds", "docker-latest")
            else if (/:latest$/.test(last)) rep.at(startLn, col, lines[startLn].length, "warning", "Avoid ':latest'; pin a version for reproducible builds", "docker-latest")
          }
          if (fm[2]) stages.add(fm[2].toLowerCase())
        }
      }
      if (/^\[/.test(args) && /^(CMD|ENTRYPOINT|RUN|COPY|ADD|VOLUME|SHELL)$/.test(name)) {
        try { JSON.parse(args) } catch (e) { rep.at(startLn, col, lines[startLn].length, "warning", "Looks like the exec form but is not valid JSON (use double quotes)", "docker-json") }
      }
      if (name === "RUN") {
        if (/\bapt(?:-get)?\s+install\b/.test(args) && !/\s(-y|--yes|-qq|--assume-yes)\b/.test(args)) rep.at(startLn, col, nameEnd, "warning", "apt-get install needs -y, otherwise the build stops at the prompt", "docker-apt")
        if (/\bapt(?:-get)?\s+update\b/.test(args) && !/\binstall\b/.test(args)) aptUpdate = startLn
        if (/(^|&&|;)\s*cd\s/.test(args)) rep.at(startLn, col, nameEnd, "info", "Prefer WORKDIR over 'cd' inside RUN", "docker")
      }
      if (name === "MAINTAINER") rep.at(startLn, col, nameEnd, "warning", "MAINTAINER is deprecated: use LABEL maintainer=...", "docker")
      if (name === "ADD" && !/^\[/.test(args) && !/https?:\/\/|\.(tar|tgz|gz|xz|bz2)\b/.test(args)) rep.at(startLn, col, nameEnd, "info", "Use COPY unless you need ADD's URL or archive extraction", "docker")
      if ((name === "COPY" || name === "ADD") && !/^\[/.test(args)) {
        const parts = args.split(/\s+/).filter((p) => p && !p.startsWith("--"))
        if (parts.length < 2) rep.at(startLn, col, lines[startLn].length, "error", name + " needs a source and a destination", "docker")
      }
      if (name === "EXPOSE") for (const p of args.split(/\s+/)) if (p && !/^\$|^\d+(-\d+)?(\/(tcp|udp|sctp))?$/i.test(p)) rep.at(startLn, col, lines[startLn].length, "error", "'" + p + "' is not a valid port", "docker")
      if (/^(ENV|ARG|LABEL|WORKDIR|USER|VOLUME|EXPOSE|STOPSIGNAL)$/.test(name) && !args && name !== "ARG") rep.at(startLn, col, nameEnd, "error", name + " needs a value", "docker")
      if (name === "CMD") { if (cmdAt !== null) rep.at(cmdAt, 0, 3, "warning", "Only the last CMD takes effect", "docker"); cmdAt = startLn }
      if (name === "ENTRYPOINT") { if (entryAt !== null) rep.at(entryAt, 0, 10, "warning", "Only the last ENTRYPOINT takes effect", "docker"); entryAt = startLn }
    }
    if (aptUpdate !== false && /apt(-get)?\s+install/.test(text) && !/apt(-get)?\s+update[^\n]*install/.test(text.replace(/\\\n/g, " "))) {
      rep.at(aptUpdate, 0, lines[aptUpdate].length, "info", "Run 'apt-get update' and 'apt-get install' in the same RUN so the package cache is never stale", "docker")
    }
  }

  // ---------- nginx ----------
  const NGINX = "accept_mutex access_log add_header add_trailer alias allow auth_basic auth_basic_user_file auth_request autoindex client_body_buffer_size client_body_timeout client_header_buffer_size client_max_body_size daemon default_type deny error_log error_page etag events expires fastcgi_buffers fastcgi_index fastcgi_param fastcgi_pass geo gzip gzip_comp_level gzip_min_length gzip_proxied gzip_types gzip_vary http if include index internal ip_hash keepalive keepalive_timeout least_conn limit_conn limit_req limit_req_zone listen location log_format map return rewrite root send_timeout sendfile server server_name server_tokens set ssl_certificate ssl_certificate_key ssl_ciphers ssl_prefer_server_ciphers ssl_protocols ssl_session_cache ssl_session_timeout stub_status tcp_nodelay tcp_nopush try_files types types_hash_max_size upstream user worker_connections worker_processes worker_rlimit_nofile pid proxy_buffering proxy_cache proxy_connect_timeout proxy_http_version proxy_pass proxy_read_timeout proxy_redirect proxy_send_timeout proxy_set_header proxy_ssl_verify real_ip_header set_real_ip_from uwsgi_pass grpc_pass charset charset_map large_client_header_buffers resolver ssl_stapling ssl_dhparam http2 ssl_trusted_certificate".split(" ")
  core.lists = Object.assign(core.lists || {}, { nginx: NGINX, docker: [...DOCKER] })
  checkers.nginx = function (rep, text) {
    const code = scan(rep, text, CFG.nginx)
    const n = code.length
    const heads = []
    let tok = -1
    let last = -1
    const firstWord = () => { const m = /^[^\s;{}]+/.exec(code.slice(tok, tok + 80)); return m ? m[0] : "" }
    function endStmt(isBlock) {
      if (tok < 0) return
      const w = firstWord()
      if (isBlock) heads.push(w)
      const inData = heads.some((h) => /^(map|geo|types|split_clients|charset_map)$/.test(h))
      if (!inData && /^[a-z_]+$/.test(w) && !NGINX.includes(w)) {
        const s = closest(w, NGINX)
        if (s) rep.add(tok, tok + w.length, "warning", "Unknown directive '" + w + "'. Did you mean '" + s + "'?", "nginx")
      }
      tok = -1
    }
    for (let i = 0; i < n; i++) {
      const c = code[i]
      if (c === ";") { endStmt(false); continue }
      if (c === "{") { endStmt(true); continue }
      if (c === "}") {
        if (tok >= 0) { rep.add(last, last + 1, "error", "Missing ';' at the end of this directive", "nginx-semicolon"); tok = -1 }
        heads.pop()
        continue
      }
      if (c === "\n") {
        if (tok >= 0) {
          const nx = /^[ \t]*([a-z_]+)\b/.exec(code.slice(i + 1, i + 60))
          if (nx && NGINX.includes(nx[1]) && NGINX.includes(firstWord()) && code[last] !== "\\") {
            rep.add(last, last + 1, "error", "Missing ';' at the end of this directive", "nginx-semicolon")
            tok = -1
          }
        }
        continue
      }
      if (!/\s/.test(c)) { if (tok < 0) tok = i; last = i }
    }
    if (tok >= 0) rep.add(last, last + 1, "error", "Missing ';' at the end of this directive", "nginx-semicolon")
  }
})(typeof window !== "undefined" ? window : globalThis)
