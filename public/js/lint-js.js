/* MST Bin code checker: JavaScript (acorn syntax + logic checks) and TypeScript (syntax). */
(function (root) {
  "use strict"
  const core = root.MSTLint.core || root.MSTLint._core
  const { libs, closest, Report, scan, CFG } = core

  const GLOBALS = new Set(("Object Function Array Number Boolean String Symbol BigInt Math Date RegExp JSON Promise Proxy Reflect Map Set WeakMap WeakSet WeakRef FinalizationRegistry Error TypeError RangeError SyntaxError ReferenceError EvalError URIError AggregateError ArrayBuffer SharedArrayBuffer DataView Atomics Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array Intl globalThis undefined NaN Infinity eval isFinite isNaN parseFloat parseInt decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape arguments " +
    "window self document navigator location history screen console alert confirm prompt fetch Request Response Headers URL URLSearchParams FormData Blob File FileReader XMLHttpRequest WebSocket EventSource Worker setTimeout setInterval clearTimeout clearInterval requestAnimationFrame cancelAnimationFrame requestIdleCallback queueMicrotask structuredClone localStorage sessionStorage indexedDB crypto performance Event CustomEvent EventTarget AbortController AbortSignal MutationObserver IntersectionObserver ResizeObserver Node Element HTMLElement HTMLInputElement HTMLCanvasElement Document DocumentFragment NodeList CSS DOMParser XMLSerializer Image Audio Option atob btoa matchMedia getComputedStyle open close print postMessage addEventListener removeEventListener dispatchEvent TextEncoder TextDecoder Notification BroadcastChannel MessageChannel ImageData Path2D OffscreenCanvas customElements ShadowRoot KeyboardEvent MouseEvent TouchEvent PointerEvent InputEvent FocusEvent DOMException innerWidth innerHeight scrollX scrollY devicePixelRatio " +
    "require module exports process Buffer global __dirname __filename setImmediate clearImmediate describe it test expect beforeEach afterEach beforeAll afterAll jest vi").split(" "))
  const MEMBERS = {
    console: "log warn error info debug table dir dirxml trace group groupCollapsed groupEnd time timeEnd timeLog assert clear count countReset profile profileEnd timeStamp",
    Math: "abs acos acosh asin asinh atan atan2 atanh cbrt ceil clz32 cos cosh exp expm1 floor fround hypot imul log log10 log1p log2 max min pow random round sign sin sinh sqrt tan tanh trunc E LN10 LN2 LOG10E LOG2E PI SQRT1_2 SQRT2",
    JSON: "parse stringify rawJSON isRawJSON",
    Object: "assign create defineProperties defineProperty entries freeze fromEntries getOwnPropertyDescriptor getOwnPropertyDescriptors getOwnPropertyNames getOwnPropertySymbols getPrototypeOf groupBy hasOwn is isExtensible isFrozen isSealed keys preventExtensions seal setPrototypeOf values prototype name length",
    Array: "from fromAsync isArray of prototype name length",
    Number: "EPSILON MAX_SAFE_INTEGER MAX_VALUE MIN_SAFE_INTEGER MIN_VALUE NEGATIVE_INFINITY NaN POSITIVE_INFINITY isFinite isInteger isNaN isSafeInteger parseFloat parseInt prototype",
    Promise: "all allSettled any race reject resolve withResolvers try prototype"
  }
  for (const k of Object.keys(MEMBERS)) MEMBERS[k] = MEMBERS[k].split(" ")
  const TYPEOF = ["undefined", "object", "boolean", "number", "string", "function", "symbol", "bigint"]

  function looksLikeJsx(t) {
    return /<\/[A-Za-z][\w.]*\s*>|\/>/.test(t) && /(?:return|=>|=|\()\s*\(?\s*<[A-Za-z>]/.test(t)
  }

  function reportAcorn(rep, text, e) {
    const n = text.length
    let pos = e.pos != null ? e.pos : 0
    let msg = String(e.message).replace(/\s*\(\d+:\d+\)\s*$/, "")
    let len = 1
    if (pos >= n || !text.slice(pos).trim()) {
      const tmp = new Report(text)
      scan(tmp, text, CFG.javascript)
      if (tmp.items.length) { for (const it of tmp.items) rep.items.push(it); return }
      pos = Math.max(0, text.trimEnd().length - 1)
      msg = "Unexpected end of input: a bracket, quote or block is probably left open"
    } else if (/^Unexpected token/.test(msg)) {
      const m = /^\S+/.exec(text.slice(pos, pos + 20))
      if (m) { len = Math.min(m[0].length, 12); msg = "Unexpected token '" + m[0].slice(0, 12) + "'" }
    }
    rep.add(pos, pos + len, "error", msg, "syntax")
  }

  function unwrap(n) { while (n && n.type === "ParenthesizedExpression") n = n.expression; return n }

  function semantics(rep, text, ast) {
    const declared = new Map()
    const declSites = new Set()
    const refs = []
    const assigns = []
    const exported = new Set()
    const stack = [[ast, null, ""]]
    const addDecl = (id, kind) => {
      if (!id || id.type !== "Identifier") return
      declSites.add(id)
      if (!declared.has(id.name)) declared.set(id.name, [])
      declared.get(id.name).push(kind)
    }
    function bind(p, kind) {
      if (!p) return
      if (p.type === "Identifier") addDecl(p, kind)
      else if (p.type === "ObjectPattern") for (const pr of p.properties) bind(pr.type === "RestElement" ? pr.argument : pr.value, kind)
      else if (p.type === "ArrayPattern") for (const el of p.elements) bind(el, kind)
      else if (p.type === "AssignmentPattern") bind(p.left, kind)
      else if (p.type === "RestElement") bind(p.argument, kind)
    }
    const lineEnd = (pos) => { const e = text.indexOf("\n", pos); return e < 0 ? text.length : e }
    const members = []
    const declNodes = []

    function checkBody(list) {
      let dead = false
      for (const st of list) {
        if (dead && st.type !== "FunctionDeclaration" && st.type !== "EmptyStatement" && !(st.type === "VariableDeclaration" && st.kind === "var" && st.declarations.every((d) => !d.init))) {
          rep.add(st.start, Math.min(st.end, lineEnd(st.start)), "warning", "Unreachable code", "unreachable")
          return
        }
        if (/^(Return|Throw|Break|Continue)Statement$/.test(st.type)) dead = true
      }
    }

    while (stack.length) {
      const [node, parent, key] = stack.pop()
      const t = node.type
      if (t === "Identifier") {
        if (declSites.has(node)) continue
        if (parent) {
          const pt = parent.type
          if (pt === "MemberExpression" && key === "property" && !parent.computed) continue
          if ((pt === "Property" || pt === "MethodDefinition" || pt === "PropertyDefinition") && key === "key" && !parent.computed) continue
          if ((pt === "LabeledStatement" || pt === "BreakStatement" || pt === "ContinueStatement") && key === "label") continue
          if (pt === "ImportSpecifier" && key === "imported") continue
          if (pt === "ExportSpecifier" && key === "exported") continue
          if (pt === "MetaProperty") continue
        }
        refs.push({ node, parent })
        continue
      }
      switch (t) {
        case "VariableDeclaration":
          for (const d of node.declarations) { bind(d.id, node.kind); if (d.id.type === "Identifier") declNodes.push({ id: d.id, kind: node.kind }) }
          break
        case "FunctionDeclaration": bind(node.id, "function"); for (const p of node.params) bind(p, "param"); break
        case "FunctionExpression": if (node.id) bind(node.id, "fname"); for (const p of node.params) bind(p, "param"); break
        case "ArrowFunctionExpression": for (const p of node.params) bind(p, "param"); break
        case "ClassDeclaration": bind(node.id, "class"); break
        case "ClassExpression": if (node.id) bind(node.id, "cname"); break
        case "CatchClause": bind(node.param, "catch"); break
        case "ImportSpecifier": case "ImportDefaultSpecifier": case "ImportNamespaceSpecifier":
          bind(node.local, "import"); declNodes.push({ id: node.local, kind: "import" }); break
        case "ExportNamedDeclaration":
          if (node.declaration) {
            if (node.declaration.declarations) for (const d of node.declaration.declarations) { if (d.id.type === "Identifier") exported.add(d.id.name) }
            else if (node.declaration.id) exported.add(node.declaration.id.name)
          }
          for (const sp of node.specifiers || []) exported.add(sp.local.name)
          break
        case "ExportDefaultDeclaration": if (node.declaration && node.declaration.type === "Identifier") exported.add(node.declaration.name); break
        case "AssignmentExpression":
          if (node.left.type === "Identifier") assigns.push(node.left)
          if (node.operator === "=" && node.left.type === "Identifier" && node.right.type === "Identifier" && node.left.name === node.right.name) rep.add(node.start, node.end, "warning", "'" + node.left.name + "' is assigned to itself", "self-assign")
          break
        case "UpdateExpression": if (node.argument.type === "Identifier") assigns.push(node.argument); break
        case "IfStatement": case "WhileStatement": case "DoWhileStatement": case "ForStatement": case "ConditionalExpression":
          if (node.test && node.test.type === "AssignmentExpression" && node.test.operator === "=" && (t === "IfStatement" || t === "ConditionalExpression") && /^(Literal|Identifier|MemberExpression)$/.test(node.test.right.type)) rep.add(node.test.start, node.test.end, "warning", "Assignment inside a condition: did you mean '==='?", "cond-assign")
          break
        case "BinaryExpression": {
          const l = unwrap(node.left)
          const r = unwrap(node.right)
          const op = node.operator
          if (/^[=!]==?$/.test(op)) {
            const isNaNNode = (x) => (x.type === "Identifier" && x.name === "NaN") || (x.type === "MemberExpression" && x.object.name === "Number" && x.property.name === "NaN")
            if (isNaNNode(l) || isNaNNode(r)) rep.add(node.start, node.end, "warning", "Nothing equals NaN: use Number.isNaN(x)", "use-isnan")
            for (const [a, b] of [[l, r], [r, l]]) {
              if (a.type === "UnaryExpression" && a.operator === "typeof" && b.type === "Literal" && typeof b.value === "string" && !TYPEOF.includes(b.value)) {
                const s = closest(b.value, TYPEOF)
                rep.add(b.start, b.end, "warning", "Invalid typeof value '" + b.value + "'" + (s ? ". Did you mean '" + s + "'?" : ""), "valid-typeof")
              }
            }
            if (op === "==" || op === "!=") {
              const isNull = (x) => x.type === "Literal" && x.value === null && !x.regex
              if (!isNull(l) && !isNull(r)) {
                const at = text.indexOf(op, l.end)
                if (at >= 0 && at < r.start) rep.add(at, at + op.length, "info", "Prefer '" + op + "=' (strict comparison, no type coercion)", "eqeqeq")
              }
            }
          }
          break
        }
        case "ObjectExpression": {
          const seen = new Set()
          for (const p of node.properties) {
            if (p.type !== "Property" || p.computed || p.kind !== "init") continue
            const name = p.key.type === "Identifier" ? p.key.name : p.key.type === "Literal" ? String(p.key.value) : null
            if (name === null) continue
            if (seen.has(name)) rep.add(p.key.start, p.key.end, "warning", "Duplicate key '" + name + "': the later value wins", "dupe-keys")
            seen.add(name)
          }
          break
        }
        case "MemberExpression":
          if (!node.computed && node.object.type === "Identifier" && MEMBERS[node.object.name]) members.push(node)
          break
        case "DebuggerStatement": rep.add(node.start, node.end, "info", "Remove 'debugger' before sharing", "debugger"); break
        case "Program": case "BlockStatement": case "StaticBlock": checkBody(node.body); break
        case "SwitchCase": checkBody(node.consequent); break
      }
      for (const k in node) {
        if (k === "type" || k === "start" || k === "end") continue
        const v = node[k]
        if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === "string") stack.push([x, node, k]) }
        else if (v && typeof v.type === "string") stack.push([v, node, k])
      }
    }

    // const reassignment (only when the name is declared exactly once in the whole paste)
    for (const id of assigns) {
      const kinds = declared.get(id.name)
      if (kinds && kinds.length === 1 && kinds[0] === "const") rep.add(id.start, id.end, "error", "Assignment to constant variable '" + id.name + "'", "const-assign")
    }
    for (const m of members) {
      const obj = m.object.name
      if (declared.has(obj)) continue
      const name = m.property.name
      if (MEMBERS[obj].includes(name)) continue
      const s = closest(name, MEMBERS[obj])
      if (s) rep.add(m.property.start, m.property.end, "warning", "'" + obj + "." + name + "' does not exist. Did you mean '" + s + "'?", "unknown-member")
    }
    // undefined names
    const pool = [...declared.keys(), ...GLOBALS]
    const counts = {}
    const sugg = {}
    for (const r of refs) {
      const name = r.node.name
      if (declared.has(name) || GLOBALS.has(name)) continue
      if (r.parent && r.parent.type === "UnaryExpression" && r.parent.operator === "typeof") continue
      counts[name] = (counts[name] || 0) + 1
      if (counts[name] > 3) continue
      if (!(name in sugg)) sugg[name] = closest(name, pool)
      if (sugg[name]) rep.add(r.node.start, r.node.end, "warning", "'" + name + "' is not defined. Did you mean '" + sugg[name] + "'?", "no-undef")
      else rep.add(r.node.start, r.node.end, "info", "'" + name + "' is not defined in this paste", "no-undef")
    }
    // unused variables and imports
    const used = new Set(refs.map((r) => r.node.name))
    for (const d of declNodes) {
      const name = d.id.name
      if (used.has(name) || exported.has(name) || name[0] === "_" || declared.get(name).length !== 1) continue
      rep.add(d.id.start, d.id.end, "info", "'" + name + "' is declared but never used", "no-unused-vars")
    }
  }

  function checkJavascript(rep, text) {
    const acorn = libs.acorn
    if (!acorn) { scan(rep, text, CFG.javascript); return }
    const base = { ecmaVersion: "latest", allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true, allowImportExportEverywhere: true, preserveParens: true, allowSuperOutsideMethod: true }
    let ast = null
    let errM = null
    try { ast = acorn.parse(text, Object.assign({ sourceType: "module" }, base)) } catch (e) { errM = e }
    if (!ast) { try { ast = acorn.parse(text, Object.assign({ sourceType: "script" }, base)) } catch (e) { /* keep module error */ } }
    if (!ast) {
      if (looksLikeJsx(text)) return
      reportAcorn(rep, text, errM)
      return
    }
    semantics(rep, text, ast)
  }

  function checkTypescript(rep, text) {
    const ts = libs.ts
    if (!ts || !ts.transpileModule) { scan(rep, text, CFG.typescript); return }
    const out = ts.transpileModule(text, { reportDiagnostics: true, fileName: "paste.ts", compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, isolatedModules: true } })
    if (looksLikeJsx(text)) return
    for (const d of out.diagnostics || []) {
      if (d.start === undefined) continue
      rep.add(d.start, d.start + (d.length || 1), "error", ts.flattenDiagnosticMessageText(d.messageText, " "), "ts" + d.code)
    }
  }

  core.checkers.javascript = checkJavascript
  core.checkers.typescript = checkTypescript
  core.jsSemantics = { looksLikeJsx }
})(typeof window !== "undefined" ? window : globalThis)
