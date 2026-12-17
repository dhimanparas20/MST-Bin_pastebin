/* MST Bin code checker: C-family, Go, Rust, Kotlin, Swift, PHP, Ruby, Lua, shell, INI, .env, TOML, Markdown. */
(function (root) {
  "use strict"
  const core = root.MSTLint._core
  const { scan, CFG, checkers, isWord } = core

  // ---- "Possible missing ;" for C-like languages (conservative) ----
  function missingSemicolons(rep, code) {
    const lines = code.split("\n")
    const ctx = []
    const st = []
    let stmtStart = 0
    let pos = 0
    for (let ln = 0; ln < lines.length; ln++) {
      ctx.push(st.length ? st[st.length - 1] : "")
      const line = lines[ln]
      for (let c = 0; c < line.length; c++) {
        const ch = line[c]
        if (ch === "(" || ch === "[") st.push(ch)
        else if (ch === "{") {
          const tr = code.slice(stmtStart, pos + c).replace(/\s+$/, "")
          const last = tr[tr.length - 1] || ""
          const init = last === "=" || last === "," || last === "(" || last === "[" || last === "]" || /\benum\b/.test(tr) || /\bnew\s+[\w.<>,\[\] ]*$/.test(tr) || /\bnew$/.test(tr)
          st.push(init ? "{init" : "{")
          stmtStart = pos + c + 1
        } else if (ch === ")" || ch === "]") st.pop()
        else if (ch === "}") { st.pop(); stmtStart = pos + c + 1 }
        else if (ch === ";") stmtStart = pos + c + 1
      }
      pos += line.length + 1
    }
    let inMacro = false
    for (let ln = 0; ln < lines.length; ln++) {
      const raw = lines[ln].replace(/\s+$/, "")
      const t = raw.trim()
      const wasMacro = inMacro
      inMacro = /\\$/.test(raw) && (wasMacro || /^#/.test(t))
      if (!t || wasMacro || /^#/.test(t) || /\\$/.test(raw)) continue
      if (ctx[ln] === "(" || ctx[ln] === "[" || ctx[ln] === "{init") continue
      if (!/[A-Za-z0-9_\])"']$|(\+\+|--)$/.test(t)) continue
      const body = t.replace(/^[}\s]+/, "")
      if (/^(if|else|for|foreach|while|do|switch|try|catch|finally|case|default|using|lock|synchronized|@|\[)/.test(body)) continue
      if (/^[A-Z_][A-Z0-9_]*\s*\(/.test(body)) continue
      if (!(/=[^=]|\(/.test(t) || /^(return|break|continue|throw|goto)\b/.test(body) || /(\+\+|--)$/.test(t))) continue
      let nx = ln + 1
      while (nx < lines.length && !lines[nx].trim()) nx++
      if (nx >= lines.length) continue
      const nt = lines[nx].trim()
      if (!/^[A-Za-z_$}~]/.test(nt)) continue
      if (/^(else|catch|finally|while|extends|implements|throws|where|and|or|instanceof|in|is|as|operator)\b/.test(nt)) continue
      const at = rep.starts[ln] + raw.length
      rep.add(at - 1, at, "warning", "Possible missing ';' at the end of this statement", "missing-semicolon")
    }
  }

  function condAssign(rep, code, strict) {
    const re = /\b(?:if|while)\s*\(/g
    let m
    while ((m = re.exec(code))) {
      let depth = 1
      for (let j = re.lastIndex; j < code.length && depth; j++) {
        const c = code[j]
        if (c === "(") depth++
        else if (c === ")") depth--
        else if (depth === 1 && c === "=" && code[j + 1] !== "=" && !/[=!<>+\-*/%&|^:]/.test(code[j - 1])) {
          if (strict || (m[0][0] === "i" && /^\s*(\d|["']|true\b|false\b|null\b|NULL\b)/i.test(code.slice(j + 1, j + 12)))) {
            rep.add(j, j + 1, "warning", "Assignment inside a condition: did you mean '=='?", "cond-assign")
          }
          break
        }
      }
    }
  }

  function cfamily(name, opts) {
    return function (rep, text) {
      const code = scan(rep, text, CFG[name])
      // #if/#else branches often hold half of a brace pair, so balance is unreliable there
      if ((name === "c" || name === "cpp") && /^[ \t]*#[ \t]*(if|ifdef|ifndef|elif|else)\b/m.test(text)) {
        rep.items = rep.items.filter((it) => it.rule !== "unclosed-bracket" && it.rule !== "unmatched-bracket")
      }
      condAssign(rep, code, opts.strict)
      if (opts.semi) missingSemicolons(rep, code)
      if (opts.after) opts.after(rep, text, code)
    }
  }
  checkers.c = cfamily("c", { semi: true })
  checkers.cpp = cfamily("cpp", { semi: true })
  checkers.java = cfamily("java", { semi: true, strict: true })
  checkers.csharp = cfamily("csharp", { semi: true, strict: true })
  checkers.rust = cfamily("rust", {})
  checkers.kotlin = cfamily("kotlin", {})
  checkers.swift = cfamily("swift", {})
  checkers.php = function (rep, text) {
    if (text.includes("?>")) return
    const code = scan(rep, text, CFG.php)
    condAssign(rep, code, false)
    if (/<\?php/.test(text)) missingSemicolons(rep, code)
  }

  checkers.go = cfamily("go", {
    after(rep, text, code) {
      const imps = []
      const lines = text.split("\n")
      let block = false
      for (let ln = 0; ln < lines.length; ln++) {
        const l = lines[ln]
        let m
        if (block) {
          if (/^\s*\)/.test(l)) { block = false; continue }
          if ((m = /^\s*(?:([\w.]+)\s+)?"([^"]+)"/.exec(l))) imps.push({ alias: m[1], path: m[2], ln, col: l.indexOf('"') })
        } else if ((m = /^\s*import\s*\(\s*$/.exec(l))) block = true
        else if ((m = /^\s*import\s+(?:([\w.]+)\s+)?"([^"]+)"/.exec(l))) imps.push({ alias: m[1], path: m[2], ln, col: l.indexOf('"') })
      }
      const body = imps.length ? code.split("\n").filter((_l, i) => !imps.some((p) => p.ln === i)).join("\n") : ""
      for (const p of imps) {
        if (p.alias === "_" || p.alias === ".") continue
        const seg = p.path.split("/")
        let name = p.alias
        if (!name) {
          if (seg[0].includes(".") && seg.length > 1 && !/^v\d+$/.test(seg[seg.length - 1])) continue
          name = /^v\d+$/.test(seg[seg.length - 1]) ? seg[seg.length - 2] : seg[seg.length - 1]
          if (!/^\w+$/.test(name)) continue
        }
        if (!new RegExp("\\b" + name + "\\.").test(body)) rep.at(p.ln, p.col, p.col + p.path.length + 2, "error", "\"" + p.path + "\" is imported but never used (Go refuses to compile this)", "go-unused-import")
      }
    }
  })

  // ---- block balance: Lua ----
  checkers.lua = function (rep, text) {
    const code = scan(rep, text, CFG.lua)
    const stack = []
    const re = /\b(function|if|do|repeat|end|until)\b/g
    let m
    while ((m = re.exec(code))) {
      const b = code[m.index - 1]
      if (b === "." || b === ":" || b === "_") continue
      const w = m[1]
      if (w === "end") {
        if (!stack.length) rep.add(m.index, m.index + 3, "error", "Unexpected 'end': no block is open", "lua-end")
        else if (stack[stack.length - 1].w === "repeat") { const o = stack.pop(); rep.add(o.s, o.e, "error", "'repeat' must be closed with 'until', not 'end'", "lua-end") }
        else stack.pop()
      } else if (w === "until") {
        if (!stack.length || stack[stack.length - 1].w !== "repeat") rep.add(m.index, m.index + 5, "error", "Unexpected 'until': no 'repeat' is open", "lua-end")
        else stack.pop()
      } else stack.push({ w, s: m.index, e: m.index + w.length })
    }
    for (const o of stack) rep.add(o.s, o.e, "error", "'" + o.w + "' is never closed: a matching '" + (o.w === "repeat" ? "until" : "end") + "' is missing", "lua-end")
    const lines = code.split("\n")
    lines.forEach((l, ln) => {
      let x
      if ((x = /\b(?:if|elseif|while)\b(.*?)\b(?:then|do)\b/.exec(l))) {
        const cond = x[1]
        const eq = /(^|[^=~<>])=(?!=)/.exec(cond)
        if (eq) { const c = x.index + x[0].indexOf(cond) + eq.index + eq[1].length; rep.at(ln, c, c + 1, "error", "Use '==' to compare; a single '=' assigns", "lua-eq") }
      }
      for (const op of l.matchAll(/!=|&&|\|\||\+=|-=|\+\+/g)) {
        const msg = { "!=": "Lua uses '~=' for not-equal", "&&": "Lua uses 'and'", "||": "Lua uses 'or'", "+=": "Lua has no '+='; write x = x + 1", "-=": "Lua has no '-='; write x = x - 1", "++": "Lua has no '++'; write x = x + 1" }[op[0]]
        rep.at(ln, op.index, op.index + op[0].length, "error", msg, "lua-op")
      }
    })
  }

  // ---- block balance: Ruby ----
  checkers.ruby = function (rep, text) {
    const code = scan(rep, text, CFG.ruby)
    const lines = code.split("\n")
    const stack = []
    lines.forEach((l, ln) => {
      const t = l.trim()
      if (!t) return
      const base = rep.starts[ln] + (l.length - l.trimStart().length)
      let loopDo = false
      const first = /^(def|class|module|if|unless|while|until|for|case|begin)\b/.exec(t)
      const endless = /^def\s+[\w.?!]+(\([^)]*\))?\s*=[^=~>]/.test(t)
      if (first && !endless) {
        stack.push({ w: first[1], s: base, e: base + first[1].length })
        loopDo = /^(while|until|for)\b/.test(first[1])
      } else {
        const pd = /\b(?:private|public|protected|module_function|memoize)\s+def\s/.exec(t)
        if (pd && !endless) { const at = base + t.indexOf("def"); stack.push({ w: "def", s: at, e: at + 3 }) }
      }
      for (const m of l.matchAll(/(^|[^\w.:@$])(do|end)\b(?!\s*:)/g)) {
        const w = m[2]
        const at = m.index + m[1].length
        if (w === "do") { if (!loopDo) stack.push({ w: "do", s: rep.starts[ln] + at, e: rep.starts[ln] + at + 2 }) }
        else if (!stack.length) rep.at(ln, at, at + 3, "error", "Unexpected 'end': no block is open", "ruby-end")
        else stack.pop()
      }
    })
    for (const o of stack) rep.add(o.s, o.e, "error", "'" + o.w + "' is never closed: an 'end' is missing", "ruby-end")
  }

  // ---- shell ----
  checkers.bash = function (rep, text) {
    const code = scan(rep, text, CFG.bash)
    const stack = []
    let off = 0
    const lines = code.split("\n")
    lines.forEach((l, ln) => {
      const re = /(^|[;&|(]|\bthen\b|\belse\b|\bdo\b)\s*(if|fi|case|esac|do|done)\b/g
      let m
      while ((m = re.exec(l))) {
        const w = m[2]
        const at = off + m.index + m[0].length - w.length
        if (w === "if") stack.push({ w, at })
        else if (w === "case") stack.push({ w, at })
        else if (w === "do") { if (!/\bfor\b[^;]*\bdo\b/.test(l) || true) stack.push({ w, at }) }
        else {
          const want = { fi: "if", esac: "case", done: "do" }[w]
          const top = stack[stack.length - 1]
          if (top && top.w === want) stack.pop()
          else rep.add(at, at + w.length, "error", "Unexpected '" + w + "': there is no open '" + want + "'", "bash-block")
        }
        re.lastIndex = m.index + m[0].length
      }
      const asg = /^\s*([A-Za-z_]\w*)\s+=\s*\S/.exec(l)
      if (asg && !/^\s*(if|while|until|elif|echo|printf|test|let)\b/.test(l)) rep.at(ln, asg[0].indexOf(asg[1]) + asg[1].length, asg[0].indexOf("=") + 1, "warning", "No spaces around '=' in an assignment: VAR=value", "bash-assign")
      off += l.length + 1
    })
    const closer = { if: "fi", case: "esac", do: "done" }
    for (const o of stack) rep.add(o.at, o.at + o.w.length, "error", "'" + o.w + "' is never closed: a '" + closer[o.w] + "' is missing", "bash-block")
  }

  // ---- INI / .env / TOML / Markdown ----
  checkers.ini = function (rep) {
    const secs = new Set()
    let cur = ""
    const keys = {}
    rep.lines.forEach((l, ln) => {
      const t = l.trim()
      if (!t || t[0] === ";" || t[0] === "#") return
      if (t[0] === "[") {
        const m = /^\[([^\]]*)\]\s*(?:[;#].*)?$/.exec(t)
        if (!m || !m[1].trim()) { rep.at(ln, 0, l.length, "error", m ? "Empty section name" : "Section header is missing its closing ']'", "ini"); return }
        cur = m[1].trim()
        if (secs.has(cur)) rep.at(ln, 0, l.length, "warning", "Duplicate section [" + cur + "]", "ini")
        secs.add(cur)
        keys[cur] = keys[cur] || new Set()
        return
      }
      const m = /^([^=:]+?)\s*[=:]/.exec(t)
      if (!m) { rep.at(ln, 0, l.length, "warning", "Not a 'key = value' pair", "ini"); return }
      const k = m[1].trim()
      keys[cur] = keys[cur] || new Set()
      if (keys[cur].has(k)) rep.at(ln, l.indexOf(k), l.indexOf(k) + k.length, "warning", "Duplicate key '" + k + "' in " + (cur ? "[" + cur + "]" : "this file"), "ini")
      keys[cur].add(k)
    })
  }

  checkers.env = function (rep, text) {
    const seen = {}
    const lines = rep.lines
    for (let ln = 0; ln < lines.length; ln++) {
      const l = lines[ln]
      const t = l.trim()
      if (!t || t[0] === "#") continue
      const m = /^(\s*(?:export\s+)?)([A-Za-z_][\w.-]*)(\s*)=(\s*)(.*)$/.exec(l)
      if (!m) { rep.at(ln, 0, l.length, "error", "Expected KEY=value", "env"); continue }
      const k = m[2]
      const kc = m[1].length
      if (seen[k] !== undefined) rep.at(ln, kc, kc + k.length, "warning", "'" + k + "' is already set on line " + (seen[k] + 1) + ": the later value wins", "env")
      seen[k] = ln
      if (m[3] || m[4]) rep.at(ln, kc + k.length, kc + k.length + m[3].length + 1 + m[4].length, "info", "Spaces around '=' are rejected by some .env parsers (Docker, systemd)", "env")
      const v = m[5]
      const q = v[0]
      if (q === '"' || q === "'") {
        let rest = v.slice(1)
        let at = ln
        let closed = false
        for (;;) {
          const idx = rest.search(q === '"' ? /(?<!\\)"/ : /'/)
          if (idx >= 0) { closed = true; break }
          at++
          if (at >= lines.length) break
          rest = lines[at]
        }
        if (!closed) rep.at(ln, l.length - v.length, l.length - v.length + 1, "error", "Quoted value is never closed: the closing " + q + " is missing", "env")
        else ln = at
      }
    }
  }

  function tomlCheck(rep, text) {
    const n = text.length
    let i = 0
    let table = ""
    const tables = new Set()
    const keysOf = { "": new Set() }
    let bad = false
    const fail = (s, e, msg) => { rep.add(s, e, "error", msg, "toml"); bad = true }
    const lineEnd = (p) => { const e = text.indexOf("\n", p); return e < 0 ? n : e }
    const sp = () => { while (i < n && (text[i] === " " || text[i] === "\t")) i++ }
    function keyPath() {
      const parts = []
      for (;;) {
        sp()
        const c = text[i]
        if (c === '"' || c === "'") {
          const e = text.indexOf(c, i + 1)
          if (e < 0 || e > lineEnd(i)) { fail(i, i + 1, "Unterminated quoted key"); return null }
          parts.push(text.slice(i + 1, e)); i = e + 1
        } else {
          const m = /^[A-Za-z0-9_-]+/.exec(text.slice(i, i + 200))
          if (!m) { fail(i, i + 1, "Expected a key name"); return null }
          parts.push(m[0]); i += m[0].length
        }
        sp()
        if (text[i] === ".") { i++; continue }
        return parts.join(".")
      }
    }
    function value(depth) {
      sp()
      const c = text[i]
      const rest = text.slice(i, i + 80)
      if (text.startsWith('"""', i) || text.startsWith("'''", i)) {
        const q = text.slice(i, i + 3)
        let j = i + 3
        while (j < n && !text.startsWith(q, j)) j += q[0] === '"' && text[j] === "\\" ? 2 : 1
        if (j >= n) { fail(i, i + 3, "Multi-line string is never closed"); return false }
        i = j + 3
        while (text[i] === q[0]) i++
        return true
      }
      if (c === '"' || c === "'") {
        let j = i + 1
        while (j < n && text[j] !== c && text[j] !== "\n") j += c === '"' && text[j] === "\\" ? 2 : 1
        if (text[j] !== c) { fail(i, i + 1, "Unterminated string: the closing " + c + " is missing"); return false }
        i = j + 1
        return true
      }
      if (c === "[") {
        i++
        for (;;) {
          while (i < n && /[\s]/.test(text[i])) i++
          if (text[i] === "#") { i = lineEnd(i); continue }
          if (text[i] === "]") { i++; return true }
          if (i >= n) { fail(i - 1, i, "Array is never closed: a ']' is missing"); return false }
          if (!value(depth + 1)) return false
          while (i < n && /[\s]/.test(text[i])) i++
          if (text[i] === "#") { i = lineEnd(i); while (i < n && /\s/.test(text[i])) i++ }
          if (text[i] === ",") { i++; continue }
          if (text[i] === "]") { i++; return true }
          fail(i, i + 1, "Expected ',' or ']' in the array")
          return false
        }
      }
      if (c === "{") {
        i++
        const seen = new Set()
        sp()
        if (text[i] === "}") { i++; return true }
        for (;;) {
          sp()
          const ks = i
          const k = keyPath()
          if (k === null) return false
          if (seen.has(k)) rep.add(ks, i, "error", "Duplicate key '" + k + "'", "toml")
          seen.add(k)
          sp()
          if (text[i] !== "=") { fail(i, i + 1, "Expected '=' after the key"); return false }
          i++
          if (!value(depth + 1)) return false
          sp()
          if (text[i] === ",") { i++; continue }
          if (text[i] === "}") { i++; return true }
          fail(i, i + 1, "Expected ',' or '}' in the inline table")
          return false
        }
      }
      let m
      if ((m = /^(?:true|false)\b/.exec(rest))) { i += m[0].length; return true }
      if ((m = /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?/.exec(rest)) || (m = /^\d{2}:\d{2}:\d{2}(?:\.\d+)?/.exec(rest))) { i += m[0].length; return true }
      if ((m = /^[+-]?(?:inf|nan)\b/.exec(rest))) { i += m[0].length; return true }
      if ((m = /^[+-]?(?:0x[0-9A-Fa-f_]+|0o[0-7_]+|0b[01_]+)/.exec(rest))) { i += m[0].length; return true }
      if ((m = /^[+-]?\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?/.exec(rest))) {
        if (/^[+-]?0\d/.test(m[0])) { fail(i, i + m[0].length, "Leading zeros are not allowed in TOML numbers"); return false }
        i += m[0].length
        return true
      }
      const w = /^[^\s,\]}#]+/.exec(rest)
      fail(i, i + (w ? w[0].length : 1), "Invalid value" + (w && /^[A-Za-z]/.test(w[0]) ? ": text values must be in quotes" : ""))
      return false
    }
    while (i < n && !bad) {
      sp()
      const c = text[i]
      if (c === "\n" || c === "\r") { i++; continue }
      if (i >= n) break
      if (c === "#") { i = lineEnd(i); continue }
      if (c === "[") {
        const arr = text[i + 1] === "["
        const hs = i
        i += arr ? 2 : 1
        const path = keyPath()
        if (path === null) break
        sp()
        const close = arr ? "]]" : "]"
        if (!text.startsWith(close, i)) { fail(i, i + 1, "Table header is missing its closing '" + close + "'"); break }
        i += close.length
        if (!arr && tables.has(path)) rep.add(hs, i, "error", "Duplicate table [" + path + "]", "toml")
        tables.add(arr ? "[[" + path + "]]" : path)
        if (!arr) tables.add(path)
        table = path
        keysOf[table] = arr ? new Set() : keysOf[table] || new Set()
      } else {
        const ks = i
        const k = keyPath()
        if (k === null) break
        sp()
        if (text[i] !== "=") { fail(Math.min(i, n - 1), Math.min(i, n - 1) + 1, "Expected '=' after the key"); break }
        i++
        if (keysOf[table].has(k)) rep.add(ks, ks + k.length, "error", "Duplicate key '" + k + "' in this table", "toml")
        keysOf[table].add(k)
        if (!value(0)) break
      }
      sp()
      if (text[i] === "#") i = lineEnd(i)
      if (i < n && text[i] !== "\n" && text[i] !== "\r") { fail(i, i + 1, "Unexpected text after the value: expected the end of the line"); break }
    }
  }
  checkers.toml = tomlCheck

  checkers.markdown = function (rep) {
    const lines = rep.lines
    let fence = null
    let tableCols = 0
    for (let ln = 0; ln < lines.length; ln++) {
      const l = lines[ln]
      const fm = /^(\s{0,3})(`{3,}|~{3,})(.*)$/.exec(l)
      if (fence) {
        if (fm && fm[2][0] === fence.ch && fm[2].length >= fence.len && !fm[3].trim()) fence = null
        continue
      }
      if (fm) { fence = { ch: fm[2][0], len: fm[2].length, ln, col: fm[1].length }; continue }
      if (/^#{1,6}[^#\s]/.test(l)) rep.at(ln, 0, 1, "info", "Add a space after '#' to make this a heading", "md")
      for (const m of l.matchAll(/\[[^\]\n]+\]\s+\([^)\n]+\)/g)) rep.at(ln, m.index, m.index + m[0].length, "info", "Remove the space between ']' and '(' to make a link", "md")
      const open = /\]\([^)\n]*$/.exec(l)
      if (open) rep.at(ln, open.index, open.index + 2, "warning", "This link is missing its closing ')'", "md")
      if (/\[[^\]\n]+\]\(\s*\)/.test(l)) { const m = /\[[^\]\n]+\]\(\s*\)/.exec(l); rep.at(ln, m.index, m.index + m[0].length, "info", "This link has an empty URL", "md") }
      if (/^\s*\|.*\|\s*$/.test(l)) {
        const cols = l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).length
        if (tableCols && cols !== tableCols) rep.at(ln, 0, l.length, "warning", "This table row has " + cols + " columns but the header has " + tableCols, "md-table")
        if (!tableCols) tableCols = cols
      } else tableCols = 0
    }
    if (fence) rep.at(fence.ln, fence.col, fence.col + fence.len, "error", "Code fence is never closed: add a closing " + fence.ch.repeat(fence.len), "md")
  }
})(typeof window !== "undefined" ? window : globalThis)
