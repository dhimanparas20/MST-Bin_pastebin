/* MST Bin code checker, core: reports, bracket/string scanner, lazy libraries, public API.
   Language checkers live in lint-python.js, lint-js.js and lint-langs.js and register into
   MSTLint._core.checkers. Everything is pure text analysis in the browser. */
(function (root) {
  "use strict"

  const MAX_CHARS = 300000
  const MAX_ISSUES = 200
  const PAIRS = { ")": "(", "]": "[", "}": "{" }
  const CLOSER = { "(": ")", "[": "]", "{": "}" }
  const libs = {}
  const loading = {}
  const LIB_URLS = {
    acorn: "https://cdnjs.cloudflare.com/ajax/libs/acorn/8.11.3/acorn.min.js",
    jsyaml: "https://cdnjs.cloudflare.com/ajax/libs/js-yaml/4.1.0/js-yaml.min.js",
    ts: "https://cdnjs.cloudflare.com/ajax/libs/typescript/5.4.3/typescript.min.js"
  }

  const isWord = (c) => c !== undefined && c !== "" && /[A-Za-z0-9_]/.test(c)

  function lev(a, b, max) {
    if (a === b) return 0
    if (Math.abs(a.length - b.length) > max) return max + 1
    if (a.length === b.length) {
      let i = 0
      while (a[i] === b[i]) i++
      if (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return 1
    }
    let prev = []
    for (let j = 0; j <= b.length; j++) prev[j] = j
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]
      let rowMin = i
      for (let j = 1; j <= b.length; j++) {
        const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
        cur[j] = v
        if (v < rowMin) rowMin = v
      }
      if (rowMin > max) return max + 1
      prev = cur
    }
    return prev[b.length]
  }

  // Nearest known name (typo suggestion), or null.
  function closest(word, list) {
    if (word.length < 3) return null
    const max = word.length <= 4 ? 1 : 2
    const lw = word.toLowerCase()
    let best = null
    let bd = max + 1
    for (const cand of list) {
      if (cand === word) return null
      const d = lev(lw, cand.toLowerCase(), max)
      if (d < bd) { bd = d; best = cand }
    }
    return best
  }

  function Report(text) {
    this.text = text
    this.items = []
    this.lines = text.split("\n")
    this.starts = []
    let off = 0
    for (let i = 0; i < this.lines.length; i++) { this.starts.push(off); off += this.lines[i].length + 1 }
  }
  Report.prototype.add = function (s, e, sev, msg, rule) {
    if (this.items.length < 3000) this.items.push({ s, e, sev, msg, rule })
  }
  Report.prototype.at = function (line, c1, c2, sev, msg, rule) {
    const b = this.starts[line]
    this.add(b + c1, b + c2, sev, msg, rule)
  }
  Report.prototype.lineAt = function (off) {
    let lo = 0
    let hi = this.starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.starts[mid] <= off) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  Report.prototype.pos = function (off) {
    const line = this.lineAt(off)
    return { line, ch: off - this.starts[line] }
  }
  Report.prototype.result = function () {
    const text = this.text
    const n = text.length
    const seen = new Set()
    const out = []
    this.items.sort((a, b) => a.s - b.s || a.e - b.e)
    for (const it of this.items) {
      let s = Math.max(0, Math.min(it.s, n))
      let e = Math.max(0, Math.min(it.e, n))
      if (e <= s) {
        if (s < n && text[s] !== "\n") e = s + 1
        else if (s > 0) { s -= 1; e = s + 1 }
        else e = Math.min(n, s + 1)
      }
      const key = s + ":" + e + ":" + it.msg
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ from: this.pos(s), to: this.pos(e), severity: it.sev, message: it.msg, rule: it.rule })
      if (out.length >= MAX_ISSUES) break
    }
    return out
  }

  // Pops the opener matching `c`. Openers skipped on the way are reported as never closed.
  function matchClose(rep, stack, c, pos, loose) {
    const want = PAIRS[c]
    let k = stack.length - 1
    while (k >= 0 && stack[k].ch !== want) k--
    if (k < 0) {
      if (!(loose && c === ")")) rep.add(pos, pos + 1, "error", "Unexpected '" + c + "': there is nothing open to close", "unmatched-bracket")
      return null
    }
    const removed = stack.splice(k)
    for (let j = removed.length - 1; j > 0; j--) {
      const o = removed[j]
      rep.add(o.i, o.i + 1, "error", "'" + o.ch + "' is never closed (expected '" + CLOSER[o.ch] + "' before line " + (rep.lineAt(pos) + 1) + ")", "unclosed-bracket")
    }
    return removed
  }

  // ---- generic scanner: comments, strings, heredocs, bracket balance. Returns the code with
  // comments/strings blanked to spaces (same offsets), for the language specific checks.
  function scan(rep, text, cfg) {
    const n = text.length
    const out = text.split("")
    const stack = []
    const saved = []
    const pending = []
    let str = null
    let i = 0
    const blank = (a, b) => { for (let k = a; k < b && k < n; k++) if (out[k] !== "\n") out[k] = " " }
    const api = { blank, rep, out }

    function skipHeredocs(start) {
      let p = start
      for (const h of pending) {
        while (p < n) {
          let e = text.indexOf("\n", p)
          if (e < 0) e = n
          const line = text.slice(p, e)
          blank(p, e)
          p = e + 1
          const t = h.trim ? line.trim() : line
          if (t === h.delim || (h.loose && t.startsWith(h.delim) && !isWord(t[h.delim.length]))) break
        }
      }
      pending.length = 0
      return Math.min(p, n)
    }

    while (i < n) {
      const c = text[i]
      if (str) {
        if (c === "\n" && (!str.multi || cfg.lenient)) {
          if (!cfg.lenient) rep.add(str.start, str.start + 1, "error", "Unterminated string: the closing " + str.q + " is missing", "unterminated-string")
          str = null
          continue
        }
        if (str.interp) {
          let hit = null
          for (const o of str.interp) if (text.startsWith(o, i)) { hit = o; break }
          if (hit) {
            stack.push({ ch: hit[hit.length - 1] === "(" ? "(" : "{", i, interp: true })
            saved.push(str)
            str = null
            i += hit.length
            continue
          }
        }
        if (str.esc && c === "\\") { blank(i, i + 2); i += 2; continue }
        if (str.double && c === str.q && text[i + 1] === str.q) { blank(i, i + 2); i += 2; continue }
        if (text.startsWith(str.q, i)) { i += str.q.length; str = null; continue }
        if (c !== "\n") out[i] = " "
        i++
        continue
      }
      if (c === "\n") {
        i = pending.length ? skipHeredocs(i + 1) : i + 1
        continue
      }
      if (cfg.hooks) {
        let j = -1
        for (const h of cfg.hooks) { j = h(text, i, api); if (j > i) break; j = -1 }
        if (j > i) { i = j; continue }
      }
      let handled = false
      if (cfg.block) {
        for (const pair of cfg.block) {
          const o = pair[0]
          const cl = pair[1]
          if (!text.startsWith(o, i)) continue
          let j = i + o.length
          let depth = 1
          while (j < n) {
            if (cfg.nest && text.startsWith(o, j)) { depth++; j += o.length; continue }
            if (text.startsWith(cl, j)) { depth--; j += cl.length; if (!depth) break; continue }
            j++
          }
          if (depth) {
            rep.add(i, i + o.length, "error", "Unterminated comment: missing " + cl, "unterminated-comment")
            blank(i, n)
            i = n
          } else {
            blank(i, j)
            i = j
          }
          handled = true
          break
        }
        if (handled) continue
      }
      if (cfg.line) {
        for (const lc of cfg.line) {
          if (!text.startsWith(lc, i)) continue
          if (cfg.hashWord && lc === "#" && i > 0 && !/[\s;&|(]/.test(text[i - 1])) continue
          if (cfg.noHashBracket && lc === "#" && text[i + 1] === "[") continue
          let e = text.indexOf("\n", i)
          if (e < 0) e = n
          blank(i, e)
          i = e
          handled = true
          break
        }
        if (handled) continue
      }
      if (cfg.heredoc && c === "<" && text[i + 1] === "<" && text[i + 2] !== "<") {
        cfg.heredoc.re.lastIndex = i
        const m = cfg.heredoc.re.exec(text)
        if (m) {
          pending.push({ delim: m[3], trim: cfg.heredoc.always || cfg.heredoc.trimIf.indexOf(m[1]) >= 0 && m[1] !== "", loose: !!cfg.heredoc.loose })
          i += m[0].length
          continue
        }
      }
      if (cfg.triples) {
        let hit = null
        for (const tq of cfg.triples) if (text.startsWith(tq, i)) { hit = tq; break }
        if (hit) {
          str = { q: hit, start: i, multi: true, esc: !!cfg.triEsc, interp: cfg.triInterp }
          i += 3
          continue
        }
      }
      const qc = cfg.quotes && cfg.quotes[c]
      if (qc) {
        str = { q: c, start: i, multi: !!qc.multi, esc: !!qc.esc, double: !!qc.double, interp: qc.interp }
        i++
        continue
      }
      if (c === "\\") { i += 2; continue }
      if (c === "(" || c === "[" || c === "{") { stack.push({ ch: c, i }); i++; continue }
      if (c === ")" || c === "]" || c === "}") {
        const removed = matchClose(rep, stack, c, i, cfg.looseClose)
        if (removed) {
          for (let j = removed.length - 1; j >= 0; j--) if (removed[j].interp) str = saved.pop()
        }
        i++
        continue
      }
      i++
    }
    if (str && !cfg.lenient) rep.add(str.start, str.start + 1, "error", "Unterminated string: the closing " + str.q + " is missing", "unterminated-string")
    for (const o of stack) {
      if (!o.interp) rep.add(o.i, o.i + 1, "error", "'" + o.ch + "' is never closed: a matching '" + CLOSER[o.ch] + "' is missing", "unclosed-bracket")
    }
    return out.join("")
  }

  // ---- string/comment hooks for individual languages
  function cppRaw(text, i, api) {
    if (text[i] !== "R" || text[i + 1] !== '"') return -1
    if (i > 0 && isWord(text[i - 1]) && !/[LuU8]/.test(text[i - 1])) return -1
    const m = /^R"([^()\\\s]{0,16})\(/.exec(text.slice(i, i + 24))
    if (!m) return -1
    const close = ")" + m[1] + '"'
    const j = text.indexOf(close, i + m[0].length)
    const end = j < 0 ? text.length : j + close.length
    api.blank(i + 1, end)
    return end
  }

  function rustHook(text, i, api) {
    const c = text[i]
    if (c === "r" || c === "b") {
      if (i > 0 && isWord(text[i - 1])) return -1
      const m = /^b?r(#*)"/.exec(text.slice(i, i + 40))
      if (!m) return -1
      const j = text.indexOf('"' + m[1], i + m[0].length)
      const end = j < 0 ? text.length : j + 1 + m[1].length
      api.blank(i, end)
      return end
    }
    if (c === "'") {
      const m = /^'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]+\}|[^\n])|[^\\'\n])'/.exec(text.slice(i, i + 14))
      if (m) { api.blank(i, i + m[0].length); return i + m[0].length }
      return i + 1
    }
    return -1
  }

  function skipHole(text, k) {
    let depth = 1
    while (k < text.length && depth) {
      const ch = text[k]
      if (ch === "{") depth++
      else if (ch === "}") depth--
      else if (ch === '"' || ch === "'") {
        let j = k + 1
        while (j < text.length && text[j] !== ch && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1
        k = j
      }
      k++
    }
    return k
  }

  function csharpHook(text, i, api) {
    const c = text[i]
    if (c !== "@" && c !== "$") return -1
    let j = i
    let verbatim = false
    let interp = false
    while (text[j] === "@" || text[j] === "$") { if (text[j] === "@") verbatim = true; else interp = true; j++ }
    if (text[j] !== '"') return -1
    if (text.startsWith('"""', j)) {
      let q = j
      while (text[q] === '"') q++
      const close = text.slice(j, q)
      const e = text.indexOf(close, q)
      const end = e < 0 ? text.length : e + close.length
      api.blank(i, end)
      return end
    }
    let k = j + 1
    for (;;) {
      if (k >= text.length) { api.rep.add(j, j + 1, "error", "Unterminated string: the closing \" is missing", "unterminated-string"); break }
      const ch = text[k]
      if (verbatim) {
        if (ch === '"') { if (text[k + 1] === '"') { k += 2; continue } k++; break }
      } else {
        if (ch === "\\") { k += 2; continue }
        if (ch === '"') { k++; break }
        if (ch === "\n") { api.rep.add(j, j + 1, "error", "Unterminated string: the closing \" is missing", "unterminated-string"); break }
      }
      if (interp && ch === "{") {
        if (text[k + 1] === "{") { k += 2; continue }
        k = skipHole(text, k + 1)
        continue
      }
      k++
    }
    api.blank(i, k)
    return k
  }

  function luaHook(text, i, api) {
    const c = text[i]
    const isComment = c === "-" && text[i + 1] === "-"
    if (!isComment && c !== "[") return -1
    const from = isComment ? i + 2 : i
    const m = /^\[(=*)\[/.exec(text.slice(from, from + 40))
    if (!m) return -1
    const close = "]" + m[1] + "]"
    const j = text.indexOf(close, from + m[0].length)
    if (j < 0) {
      api.rep.add(i, from + m[0].length, "error", isComment ? "Unterminated block comment" : "Unterminated long string", "unterminated-string")
      api.blank(i, text.length)
      return text.length
    }
    api.blank(i, j + close.length)
    return j + close.length
  }

  function rubyHook(text, i, api) {
    if (text[i] !== "=" && text[i] !== "_") return -1
    if (i > 0 && text[i - 1] !== "\n") return -1
    if (text.startsWith("=begin", i)) {
      const j = text.indexOf("\n=end", i)
      const end = j < 0 ? text.length : j + 5
      api.blank(i, end)
      return end
    }
    if (text.startsWith("__END__", i)) { api.blank(i, text.length); return text.length }
    return -1
  }

  function bashDollar(text, i, api) {
    if (text[i] !== "$" || text[i + 1] !== "'") return -1
    let k = i + 2
    while (k < text.length && text[k] !== "'") k += text[k] === "\\" ? 2 : 1
    api.blank(i, k + 1)
    return k + 1
  }

  function sqlDollar(text, i, api) {
    if (text[i] !== "$") return -1
    const m = /^\$([A-Za-z_]\w*)?\$/.exec(text.slice(i, i + 40))
    if (!m) return -1
    const j = text.indexOf(m[0], i + m[0].length)
    const end = j < 0 ? text.length : j + m[0].length
    api.blank(i, end)
    return end
  }

  const SB = [["/*", "*/"]]
  const Q2 = { '"': { esc: true }, "'": { esc: true } }
  const CFG = {
    c: { line: ["//"], block: SB, quotes: Q2, hooks: [cppRaw] },
    cpp: { line: ["//"], block: SB, quotes: Q2, hooks: [cppRaw] },
    java: { line: ["//"], block: SB, triples: ['"""'], triEsc: true, quotes: Q2 },
    csharp: { line: ["//"], block: SB, triples: ['"""'], quotes: Q2, hooks: [csharpHook] },
    go: { line: ["//"], block: SB, quotes: { '"': { esc: true }, "'": { esc: true }, "`": { multi: true } } },
    rust: { line: ["//"], block: SB, nest: true, quotes: { '"': { esc: true, multi: true } }, hooks: [rustHook] },
    kotlin: { line: ["//"], block: SB, nest: true, triples: ['"""'], triInterp: ["${"], quotes: { '"': { esc: true, interp: ["${"] }, "'": { esc: true } } },
    swift: { line: ["//"], block: SB, nest: true, triples: ['"""'], triEsc: true, triInterp: ["\\("], quotes: { '"': { esc: true, interp: ["\\("] } } },
    php: {
      line: ["//", "#"], noHashBracket: true, block: SB,
      quotes: { "'": { esc: true, multi: true }, '"': { esc: true, multi: true, interp: ["{$"] } },
      heredoc: { re: /<<<()[ \t]*(['"]?)([A-Za-z_]\w*)\2/y, always: true, loose: true, trimIf: "" }
    },
    ruby: {
      line: ["#"], lenient: true,
      quotes: { "'": { esc: true }, '"': { esc: true, interp: ["#{"] }, "`": { esc: true } },
      heredoc: { re: /<<([-~]?)(['"]?)([A-Z_][A-Z0-9_]*)\2/y, trimIf: "-~" }, hooks: [rubyHook]
    },
    bash: {
      line: ["#"], hashWord: true, looseClose: true,
      quotes: { "'": { multi: true }, '"': { esc: true, multi: true, interp: ["${", "$("] }, "`": { esc: true, multi: true } },
      heredoc: { re: /<<(-?)[ \t]*(['"]?)([A-Za-z_]\w*)\2/y, trimIf: "-" }, hooks: [bashDollar]
    },
    lua: { line: ["--"], quotes: Q2, hooks: [luaHook] },
    sql: {
      line: ["--"], block: SB, hooks: [sqlDollar],
      quotes: { "'": { double: true, multi: true }, '"': { double: true, multi: true }, "`": { double: true, multi: true } }
    },
    css: { block: SB, quotes: Q2 },
    nginx: { line: ["#"], quotes: { '"': { esc: true, multi: true }, "'": { esc: true, multi: true } } },
    javascript: { line: ["//"], block: SB, quotes: { '"': { esc: true }, "'": { esc: true }, "`": { esc: true, multi: true, interp: ["${"] } } },
    typescript: { line: ["//"], block: SB, quotes: { '"': { esc: true }, "'": { esc: true }, "`": { esc: true, multi: true, interp: ["${"] } } }
  }

  // ---- lazy libraries (acorn, js-yaml, typescript) ----
  function ensureLib(name) {
    if (libs[name]) return Promise.resolve(libs[name])
    if (typeof document === "undefined") return Promise.resolve(null)
    if (root[name]) { libs[name] = root[name]; return Promise.resolve(libs[name]) }
    if (!loading[name]) {
      loading[name] = new Promise((resolve) => {
        const s = document.createElement("script")
        s.src = LIB_URLS[name]
        s.async = true
        s.onload = () => { libs[name] = root[name] || null; if (!libs[name]) loading[name] = null; resolve(libs[name]) }
        s.onerror = () => { loading[name] = null; s.remove(); resolve(null) }
        document.head.appendChild(s)
      })
    }
    return loading[name]
  }

  const checkers = {}
  const NEEDS = { javascript: ["acorn"], typescript: ["ts"], yaml: ["jsyaml"] }

  function supports(language) { return !!checkers[language] }

  const flavors = {}

  function checkSync(text, language, flavor) {
    const fn = checkers[language]
    if (!fn) return { issues: [], note: "unsupported" }
    if (text.length > MAX_CHARS) return { issues: [], note: "too-large" }
    if (!text.trim()) return { issues: [], note: "empty" }
    const rep = new Report(text)
    rep.flavor = flavor || ""
    try {
      fn(rep, text)
      // Flavor rules (docker-compose, package.json, ...) only run when the base file parses.
      if (flavor && flavors[flavor] && !rep.items.some((i) => i.sev === "error")) flavors[flavor](rep, text)
    } catch (e) {
      if (typeof console !== "undefined") console.warn("MSTLint:", e)
      return { issues: [], note: "error" }
    }
    return { issues: rep.result(), note: "" }
  }

  async function check(text, language, flavor) {
    if (!checkers[language] || text.length > MAX_CHARS) return checkSync(text, language, flavor)
    const need = (NEEDS[language] || []).slice()
    if (language === "html" && /<script\b/i.test(text)) need.push("acorn")
    await Promise.all(need.map(ensureLib))
    return checkSync(text, language, flavor)
  }

  const api = {
    check, checkSync, supports,
    _setLib: (name, lib) => { libs[name] = lib },
    _core: { libs, checkers, flavors, CFG, Report, scan, matchClose, lev, closest, isWord, PAIRS, CLOSER }
  }
  if (typeof module === "object" && module.exports) module.exports = api
  root.MSTLint = api
})(typeof window !== "undefined" ? window : globalThis)
