/* MST Bin code checker: Python (indentation, syntax slips, logic and name checks). */
(function (root) {
  "use strict"
  const core = root.MSTLint._core
  const { matchClose, closest, isWord } = core

  const KW = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "))
  const BUILTINS = new Set(("abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex copyright credits delattr dict dir divmod enumerate eval exec exit filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len license list locals map max memoryview min next object oct open ord pow print property quit range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip __import__ __name__ __file__ __doc__ __package__ __spec__ __loader__ __builtins__ __debug__ __class__ __path__ __all__ __version__ NotImplemented Ellipsis " +
    "BaseException BaseExceptionGroup Exception ExceptionGroup ArithmeticError AssertionError AttributeError BlockingIOError BrokenPipeError BufferError BytesWarning ChildProcessError ConnectionAbortedError ConnectionError ConnectionRefusedError ConnectionResetError DeprecationWarning EOFError EncodingWarning EnvironmentError FileExistsError FileNotFoundError FloatingPointError FutureWarning GeneratorExit IOError ImportError ImportWarning IndentationError IndexError InterruptedError IsADirectoryError KeyError KeyboardInterrupt LookupError MemoryError ModuleNotFoundError NameError NotADirectoryError NotImplementedError OSError OverflowError PendingDeprecationWarning PermissionError ProcessLookupError RecursionError ReferenceError ResourceWarning RuntimeError RuntimeWarning StopAsyncIteration StopIteration SyntaxError SyntaxWarning SystemError SystemExit TabError TimeoutError TypeError UnboundLocalError UnicodeDecodeError UnicodeEncodeError UnicodeError UnicodeTranslateError UnicodeWarning UserWarning ValueError Warning WindowsError ZeroDivisionError self cls _ match case type").split(" "))
  const SHADOW = new Set("list dict set str int float len sum max min sorted map filter input type object bytes tuple range open id".split(" "))
  const BLOCK_KW = new Set(["if", "elif", "else", "for", "while", "try", "except", "finally", "with", "def", "class"])
  const FOREIGN = { null: "None", true: "True", false: "False", undefined: "None", nil: "None", NULL: "None" }

  function indentWidth(ws) {
    let w = 0
    for (const c of ws) { if (c === "\t") w = (Math.floor(w / 8) + 1) * 8; else if (c === " ") w++ }
    return w
  }

  // Splits the file into logical lines (brackets and continuations joined). `code` has strings
  // and comments blanked and keeps offsets: code[k] <-> text[s + k].
  function tokenize(rep, text) {
    const n = text.length
    const lines = []
    let i = 0
    while (i < n) {
      let ws = i
      while (ws < n && (text[ws] === " " || text[ws] === "\t" || text[ws] === "\f")) ws++
      if (ws >= n) break
      if (text[ws] === "\n") { i = ws + 1; continue }
      if (text[ws] === "#") { while (ws < n && text[ws] !== "\n") ws++; i = ws + 1; continue }
      const L = { s: ws, indent: text.slice(i, ws), code: "", e: ws }
      const stack = []
      const parts = []
      let k = ws
      while (k < n) {
        const c = text[k]
        if (c === "\n") {
          if (!stack.length) break
          const m = /^([ \t]*)(def|class|import|return|raise|pass|break|continue|assert|while|try|except|finally|elif|with|global|nonlocal|del)\b/.exec(text.slice(k + 1, k + 60))
          if (m && indentWidth(m[1]) <= indentWidth(L.indent)) break
          parts.push(" "); k++; continue
        }
        if (c === "#") { let e = text.indexOf("\n", k); if (e < 0) e = n; parts.push(" ".repeat(e - k)); k = e; continue }
        if (c === "\\") { if (text[k + 1] === "\n") { parts.push("  "); k += 2 } else { parts.push(" "); k++ } continue }
        if (c === '"' || c === "'") {
          const tq = c + c + c
          let end = -1
          let closed = true
          let qlen = 1
          if (text.startsWith(tq, k)) {
            qlen = 3
            let j = k + 3
            while (j < n) {
              if (text[j] === "\\") { j += 2; continue }
              if (text.startsWith(tq, j)) { end = j + 3; break }
              j++
            }
            if (end < 0) { rep.add(k, k + 3, "error", "Unterminated triple-quoted string", "unterminated-string"); end = n; closed = false }
          } else {
            let j = k + 1
            while (j < n) {
              const ch = text[j]
              if (ch === "\\") { j += 2; continue }
              if (ch === "\n") break
              if (ch === c) { end = j + 1; break }
              j++
            }
            if (end < 0) { end = Math.min(j, n); rep.add(k, end, "error", "Unterminated string: the closing " + c + " is missing", "unterminated-string"); closed = false }
          }
          const body = end - k - (closed ? 2 * qlen : qlen)
          parts.push(text.slice(k, k + qlen) + " ".repeat(Math.max(0, body)) + (closed ? text.slice(end - qlen, end) : ""))
          k = end
          continue
        }
        if (c === "(" || c === "[" || c === "{") { stack.push({ ch: c, i: k }); parts.push(c); k++; continue }
        if (c === ")" || c === "]" || c === "}") { matchClose(rep, stack, c, k, false); parts.push(c); k++; continue }
        parts.push(c); k++
      }
      for (const o of stack) rep.add(o.i, o.i + 1, "error", "'" + o.ch + "' was never closed", "unclosed-bracket")
      L.e = k
      L.code = parts.join("")
      lines.push(L)
      i = k + 1
    }
    return lines
  }

  function findBlockColon(code, from) {
    let depth = 0
    let lambdas = 0
    for (let i = from; i < code.length; i++) {
      const c = code[i]
      if (c === "(" || c === "[" || c === "{") depth++
      else if (c === ")" || c === "]" || c === "}") depth--
      else if (depth === 0) {
        if (c === ":") {
          if (code[i + 1] === "=") continue
          if (lambdas > 0) { lambdas--; continue }
          return i
        } else if (c === "l" && code.startsWith("lambda", i) && !isWord(code[i - 1]) && !isWord(code[i + 6])) lambdas++
      }
    }
    return -1
  }

  // Index of a single "=" at bracket depth 0 (assignment), or -1.
  function findAssign(code, from, to) {
    let depth = 0
    for (let i = from; i < to; i++) {
      const c = code[i]
      if (c === "(" || c === "[" || c === "{") depth++
      else if (c === ")" || c === "]" || c === "}") depth--
      else if (c === "=" && depth === 0 && code[i + 1] !== "=" && !/[=!<>:+\-*/%&|^@~]/.test(code[i - 1] || " ")) return i
    }
    return -1
  }

  function identsIn(s, base, cb) {
    const re = /[A-Za-z_][A-Za-z0-9_]*/g
    let m
    while ((m = re.exec(s))) {
      const b = s[m.index - 1]
      const a = s[m.index + m[0].length]
      if (b === "." || (b && /[0-9]/.test(b))) continue
      if (a && a.charCodeAt(0) > 127) continue
      cb(m[0], base + m.index, a)
    }
  }

  function check(rep, text) {
    const lines = tokenize(rep, text)
    const stackW = [0]
    const blocks = []
    const siblings = {}
    const tryAt = {}
    const defsSeen = {}
    let prev = null
    let dead = null
    let decorators = []
    let seq = 0
    const raw = text

    for (const L of lines) {
      const code = L.code
      if (code[0] === "!" || code[0] === "%") { prev = { opener: false }; continue }
      const w = indentWidth(L.indent)
      const head = /^(?:async\s+)?([A-Za-z_]\w*)/.exec(code)
      const kw = head ? head[1] : ""
      const kwEnd = L.s + (head ? head[0].length : 1)
      const indStart = L.s - L.indent.length

      if (L.indent.indexOf(" ") >= 0 && L.indent.indexOf("\t") >= 0) rep.add(indStart, L.s, "warning", "Mixed tabs and spaces in indentation", "mixed-indent")
      if (prev && prev.opener) {
        if (w <= stackW[stackW.length - 1]) rep.add(indStart, kwEnd, "error", "Expected an indented block after '" + prev.kw + "' (line " + prev.line + ")", "expected-indent")
        else stackW.push(w)
      } else {
        const top = stackW[stackW.length - 1]
        if (w > top) {
          rep.add(indStart, kwEnd, "error", "Unexpected indentation", "unexpected-indent")
          stackW.push(w)
        } else if (w < top) {
          while (stackW.length > 1 && stackW[stackW.length - 1] > w) stackW.pop()
          if (stackW[stackW.length - 1] !== w) {
            rep.add(indStart, kwEnd, "error", "Unindent does not match any outer indentation level", "bad-dedent")
            stackW.push(w)
          }
        }
      }

      if (code[0] === "@") { decorators.push(code.slice(1).trim()); prev = { opener: false, kw: "@" }; continue }

      while (blocks.length && blocks[blocks.length - 1].indent >= w) blocks.pop()
      for (const key of Object.keys(siblings)) if (Number(key) > w) { delete siblings[key]; delete tryAt[key] }
      const parent = blocks[blocks.length - 1]
      const lineNo = rep.lineAt(L.s) + 1

      // try without except/finally
      if (siblings[w] === "try" && kw !== "except" && kw !== "finally") {
        rep.add(tryAt[w].s, tryAt[w].e, "error", "'try' needs an 'except' or 'finally' block", "try-without-except")
      }
      // orphan else/elif/except/finally
      const ORPHAN = Object.assign(Object.create(null), { elif: ["if", "elif"], else: ["if", "elif", "for", "while", "try", "except"], except: ["try", "except"], finally: ["try", "except", "else"] })
      if (ORPHAN[kw] && !ORPHAN[kw].includes(siblings[w])) {
        const need = kw === "except" || kw === "finally" ? "try" : "if"
        rep.add(L.s, kwEnd, "error", "'" + kw + "' has no matching '" + need + "' at this indentation", "orphan-" + kw)
      }
      if (dead && w === dead.w && !(ORPHAN[kw])) {
        rep.add(L.s, Math.min(L.e, L.s + code.trimEnd().length), "warning", "Unreachable code: it follows a '" + dead.kw + "' statement", "unreachable")
        dead = null
      } else if (dead && w < dead.w) dead = null

      let opener = false
      if (BLOCK_KW.has(kw)) {
        const colon = findBlockColon(code, head[0].length)
        if (colon < 0) {
          const endTrim = code.replace(/\s+$/, "").length
          rep.add(L.s + endTrim - 1, L.s + endTrim, "error", "Missing ':' at the end of this '" + kw + "' line", "missing-colon")
          opener = true
        } else {
          opener = code.slice(colon + 1).trim() === ""
          const header = code.slice(head[0].length, colon)
          if ((kw === "if" || kw === "elif" || kw === "while") && !/\blambda\b/.test(header)) {
            const eq = findAssign(code, head[0].length, colon)
            if (eq >= 0) rep.add(L.s + eq, L.s + eq + 1, "error", "Use '==' to compare; a single '=' assigns a value", "assign-in-condition")
          }
          if (kw === "def") {
            const pm = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)?\(([^)]*)/.exec(code)
            if (pm) {
              const nameStart = L.s + code.indexOf(pm[1], 3)
              const key = (parent ? parent.id : 0) + ":" + pm[1]
              if (defsSeen[key] && !decorators.length && !defsSeen[key].decorated) {
                rep.add(nameStart, nameStart + pm[1].length, "warning", "'" + pm[1] + "' is already defined on line " + defsSeen[key].line, "redefinition")
              }
              defsSeen[key] = { line: lineNo, decorated: decorators.length > 0 }
              if (parent && parent.kind === "class" && !/^__(new|init_subclass|class_getitem)__$/.test(pm[1]) && !decorators.some((d) => /static/.test(d))) {
                const first = pm[2].split(",")[0].trim()
                if (first[0] !== "*" && !/^(self|cls|mcs|mcls|metacls|_)\b/.test(first)) {
                  rep.add(nameStart, nameStart + pm[1].length, "warning", "Method '" + pm[1] + "' should take 'self' as its first parameter", "missing-self")
                }
              }
              const params = code.slice(code.indexOf("(", head[0].length), colon)
              const mm = /[^=!<>:+\-*/%&|^@~]=\s*([[{])/.exec(params)
              if (mm) {
                const at = L.s + code.indexOf("(", head[0].length) + mm.index + mm[0].length - 1
                rep.add(at, at + 1, "warning", "Mutable default argument: it is shared between calls (use None and create it inside)", "mutable-default")
              }
            }
          } else if (kw === "class") {
            const cm = /^class\s+([A-Za-z_]\w*)/.exec(code)
            if (cm) {
              const key = (parent ? parent.id : 0) + ":" + cm[1]
              if (defsSeen[key] && !decorators.length && !defsSeen[key].decorated) rep.add(L.s + 6, L.s + 6 + cm[1].length, "warning", "'" + cm[1] + "' is already defined on line " + defsSeen[key].line, "redefinition")
              defsSeen[key] = { line: lineNo, decorated: decorators.length > 0 }
            }
          }
          if (kw === "except") {
            if (/^except\s*:/.test(code)) rep.add(L.s, kwEnd, "warning", "Bare 'except:' also catches KeyboardInterrupt and SystemExit; name the exception", "bare-except")
            if (/^except\s+[\w.]+\s*,\s*\w+\s*:/.test(code)) rep.add(L.s, L.s + colon, "warning", "Before Python 3.14 this must be 'except (A, B):' or 'except A as e:'", "py2-except")
          }
        }
        if (kw === "else" && /^else\s+if\b/.test(code)) rep.add(L.s, L.s + code.indexOf("if") + 2, "error", "Use 'elif' instead of 'else if'", "else-if")
      } else if ((kw === "match" || kw === "case") && /^(?:match|case)\s+\S.*:\s*$/.test(code) && !/^(?:match|case)\s*[=.,)]/.test(code)) opener = true
      else if (kw === "elseif" || kw === "elsif") rep.add(L.s, kwEnd, "error", "Use 'elif'", "else-if")
      else if (kw === "catch") rep.add(L.s, kwEnd, "error", "Python uses 'except' instead of 'catch'", "foreign-syntax")
      else if (kw === "foreach") rep.add(L.s, kwEnd, "error", "Use 'for item in items:'", "foreign-syntax")
      else if (kw === "switch") rep.add(L.s, kwEnd, "info", "Python has no 'switch'; use if/elif or match", "foreign-syntax")
      else if (kw === "function" && /^function\s+[A-Za-z_]\w*\s*\(/.test(code)) rep.add(L.s, kwEnd, "error", "Use 'def' to define a function", "foreign-syntax")
      else if (/^(let|var|const)\s+[A-Za-z_]\w*\s*(=|;|$)/.test(code)) rep.add(L.s, kwEnd, "error", "Python has no '" + kw + "': just write name = value", "foreign-syntax")
      else if (kw === "print") {
        const pm = /^print\s+(\S)/.exec(code)
        if (pm && /["'A-Za-z0-9_>-]/.test(pm[1])) {
          const word = /^print\s+([A-Za-z_]+)/.exec(code)
          if (!(word && /^(if|else|and|or|in|is|for)$/.test(word[1]))) rep.add(L.s, kwEnd, "error", "Missing parentheses in call to 'print': use print(...)", "py2-print")
        }
      }

      if (kw === "return" && !blocks.some((b) => b.kind === "def")) rep.add(L.s, kwEnd, "error", "'return' outside a function", "return-outside")
      if (kw === "break" || kw === "continue") {
        let ok = false
        for (let b = blocks.length - 1; b >= 0; b--) {
          if (blocks[b].kind === "for" || blocks[b].kind === "while") { ok = true; break }
          if (blocks[b].kind === "def" || blocks[b].kind === "class") break
        }
        if (!ok) rep.add(L.s, kwEnd, "error", "'" + kw + "' outside a loop", "break-outside")
      }

      // operators and values borrowed from other languages
      let m
      const re = /&&|\|\||===|!==|<>|=>|=<|(?:^|[^!=<>])!(?!=)|[A-Za-z_\])]\s*(?:\+\+|--)\s*$/g
      while ((m = re.exec(code))) {
        const t = m[0]
        const at = L.s + m.index + (m[0].length - m[0].trimStart().length)
        if (t === "&&") rep.add(at, at + 2, "error", "Use 'and' instead of '&&'", "foreign-operator")
        else if (t === "||") rep.add(at, at + 2, "error", "Use 'or' instead of '||'", "foreign-operator")
        else if (t === "===" || t === "!==") rep.add(at, at + 3, "error", "Use '" + t.slice(0, 2) + "' (Python has no " + t + ")", "foreign-operator")
        else if (t === "<>") rep.add(at, at + 2, "error", "Use '!=' instead of '<>'", "foreign-operator")
        else if (t === "=>") rep.add(at, at + 2, "error", "Use '>=' (or '->' for return annotations)", "foreign-operator")
        else if (t === "=<") rep.add(at, at + 2, "error", "Use '<='", "foreign-operator")
        else if (/\+\+|--/.test(t)) rep.add(L.s + m.index + t.search(/\+\+|--/), L.s + m.index + t.length, "error", "Python has no '++'/'--'; use 'x += 1'", "foreign-operator")
        else { const p = at + t.indexOf("!"); rep.add(p, p + 1, "error", "Use 'not' instead of '!'", "foreign-operator") }
      }
      const cmp = /(==|!=)\s*None\b/g
      while ((m = cmp.exec(code))) rep.add(L.s + m.index, L.s + m.index + m[0].length, "warning", "Compare to None with 'is None' / 'is not None'", "none-compare")
      const tf = /(==|!=)\s*(True|False)\b/g
      while ((m = tf.exec(code))) rep.add(L.s + m.index, L.s + m.index + m[0].length, "info", "Avoid comparing to " + m[2] + "; use the value directly", "bool-compare")
      const isLit = /\bis\s+(?:not\s+)?(?:["']|\d)/g
      while ((m = isLit.exec(code))) rep.add(L.s + m.index, L.s + m.index + 2, "warning", "'is' compares identity; use '==' to compare with a literal", "is-literal")
      const sh = /^([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)/.exec(code)
      if (sh && SHADOW.has(sh[1]) && !(parent && parent.kind === "class")) rep.add(L.s, L.s + sh[1].length, "info", "'" + sh[1] + "' shadows a built-in name", "shadow-builtin")

      if (kw === "try") tryAt[w] = { s: L.s, e: kwEnd }
      if (BLOCK_KW.has(kw) || kw === "") { /* tracked below */ }
      siblings[w] = BLOCK_KW.has(kw) ? kw : "stmt"
      if (opener) blocks.push({ indent: w, kind: kw, id: ++seq })
      if (kw === "return" || kw === "raise" || kw === "break" || kw === "continue") dead = { w, kw }
      prev = { opener, kw, line: lineNo }
      if (kw === "def" || kw === "class" || !BLOCK_KW.has(kw)) decorators = []
    }
    if (prev && prev.opener) {
      const L = lines[lines.length - 1]
      rep.add(L.s, Math.min(L.e, L.s + L.code.trimEnd().length), "error", "Expected an indented block after '" + prev.kw + "'", "expected-indent")
    }
    for (const key of Object.keys(tryAt)) if (siblings[key] === "try") rep.add(tryAt[key].s, tryAt[key].e, "error", "'try' needs an 'except' or 'finally' block", "try-without-except")

    semantics(rep, raw, lines)
  }

  function semantics(rep, text, lines) {
    const defined = new Set()
    const imports = []
    const uses = []
    let disable = /\bfrom\s+[\w.]+\s+import\s+\*|\bexec\s*\(|\bglobals\s*\(\s*\)|__getattr__/.test(text)
    const importRanges = []

    for (const L of lines) {
      const code = L.code
      let m
      if ((m = /^import\s+(.+)$/.exec(code))) {
        importRanges.push([L.s, L.e])
        const off = code.length - m[1].length
        const re = /([A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?/g
        let x
        while ((x = re.exec(m[1]))) {
          const name = x[2] || x[1].split(".")[0]
          defined.add(name)
          const s = L.s + off + x.index + (x[2] ? x[0].lastIndexOf(x[2]) : 0)
          imports.push({ name, s, e: s + (x[2] ? x[2].length : x[1].length) })
        }
        continue
      }
      if ((m = /^from\s+([.\w]+)\s+import\s+(.+)$/.exec(code))) {
        importRanges.push([L.s, L.e])
        const rest = m[2].replace(/[()]/g, " ")
        if (/\*/.test(rest)) disable = true
        const off = code.length - m[2].length
        const re = /([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?/g
        let x
        while ((x = re.exec(rest))) {
          const name = x[2] || x[1]
          defined.add(name)
          if (m[1] !== "__future__") {
            const s = L.s + off + x.index + (x[2] ? x[0].lastIndexOf(x[2]) : 0)
            imports.push({ name, s, e: s + name.length })
          }
        }
        continue
      }
      if (/^(?:match|case)\b.*:\s*$/.test(code) && !/^(?:match|case)\s*[=.(,)]/.test(code)) disable = true
      let x
      const defRe = /\b(?:def|class)\s+([A-Za-z_]\w*)/g
      while ((x = defRe.exec(code))) defined.add(x[1])
      const dp = /\bdef\s+[A-Za-z_]\w*\s*(?:\[[^\]]*\])?\s*\(/.exec(code)
      if (dp) {
        let depth = 1
        let j = dp.index + dp[0].length
        const st = j
        for (; j < code.length && depth; j++) { if (code[j] === "(") depth++; else if (code[j] === ")") depth-- }
        identsIn(code.slice(st, j - 1), 0, (name, _p, a) => { if (a !== "." && a !== "(" && a !== "[") defined.add(name) })
      }
      const lam = /\blambda\b([^:]*):/g
      while ((x = lam.exec(code))) identsIn(x[1], 0, (name) => defined.add(name))
      const fr = /\bfor\b([^:]*?)\bin\b/g
      while ((x = fr.exec(code))) identsIn(x[1], 0, (name) => defined.add(name))
      const asr = /\bas\s+\(?\s*([A-Za-z_]\w*)/g
      while ((x = asr.exec(code))) defined.add(x[1])
      const wal = /([A-Za-z_]\w*)\s*:=/g
      while ((x = wal.exec(code))) defined.add(x[1])
      if ((x = /^(?:global|nonlocal)\s+(.+)$/.exec(code))) identsIn(x[1], 0, (name) => defined.add(name))
      if ((x = /^([A-Za-z_]\w*)\s*:(?!=)/.exec(code)) && !KW.has(x[1])) defined.add(x[1])
      let from = 0
      for (;;) {
        const eq = findAssign(code, from, code.length)
        if (eq < 0) break
        identsIn(code.slice(from, eq), 0, (name, _p, a) => { if (a !== "." && a !== "(" && a !== "[" && !KW.has(name)) defined.add(name) })
        from = eq + 1
      }

      // uses
      let depth = 0
      for (let k = 0; k < code.length; k++) {
        const c = code[k]
        if (c === "(" || c === "[" || c === "{") { depth++; continue }
        if (c === ")" || c === "]" || c === "}") { depth--; continue }
        if (!/[A-Za-z_]/.test(c) || (k > 0 && isWord(code[k - 1])) || code[k - 1] === ".") continue
        let e = k + 1
        while (e < code.length && isWord(code[e])) e++
        const name = code.slice(k, e)
        const a = code[e]
        const before = code[k - 1]
        const startK = k
        k = e - 1
        if (before && (a === '"' || a === "'") && /^[rRbBuUfF]{1,2}$/.test(name)) continue
        if (a && a.charCodeAt(0) > 127) continue
        if (before && before.charCodeAt(0) > 127) continue
        if (KW.has(name)) continue
        if (depth > 0) {
          let q = e
          while (code[q] === " ") q++
          let p = startK - 1
          while (p >= 0 && code[p] === " ") p--
          if (code[q] === "=" && code[q + 1] !== "=" && (code[p] === "(" || code[p] === ",")) continue
        }
        uses.push({ name, s: L.s + startK, e: L.s + e })
      }
    }

    if (!/__all__/.test(text)) {
      let masked = text
      for (const [s, e] of importRanges) masked = masked.slice(0, s) + " ".repeat(e - s) + masked.slice(e)
      for (const imp of imports.slice(0, 300)) {
        if (!new RegExp("\\b" + imp.name + "\\b").test(masked)) rep.add(imp.s, imp.e, "warning", "'" + imp.name + "' is imported but never used", "unused-import")
      }
    }
    if (disable) return
    const known = new Set([...defined, ...BUILTINS])
    const count = {}
    const pool = [...known]
    const sugg = {}
    for (const u of uses) {
      if (known.has(u.name)) continue
      count[u.name] = (count[u.name] || 0) + 1
      if (count[u.name] > 3) continue
      if (FOREIGN[u.name]) { rep.add(u.s, u.e, "warning", "'" + u.name + "' is not Python: use " + FOREIGN[u.name], "foreign-literal"); continue }
      if (!(u.name in sugg)) sugg[u.name] = closest(u.name, pool)
      if (sugg[u.name]) rep.add(u.s, u.e, "warning", "'" + u.name + "' is not defined. Did you mean '" + sugg[u.name] + "'?", "undefined-name")
      else rep.add(u.s, u.e, "info", "'" + u.name + "' is not defined in this paste", "undefined-name")
    }
  }

  core.checkers.python = check
})(typeof window !== "undefined" ? window : globalThis)
