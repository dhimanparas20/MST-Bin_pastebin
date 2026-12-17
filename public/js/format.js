/* MST Bin auto-format. MSTFormat.format(text, language) resolves to the formatted text, or null when
   the language has no formatter, the code does not parse, or nothing would change.
   JSON and Python are built in; CSS, HTML, JS, TS, YAML and Markdown load Prettier on demand. */
(function (root) {
  "use strict"

  const BASE = "https://cdn.jsdelivr.net/npm/prettier@3.3.3/"
  const PARSERS = {
    javascript: { parser: "babel", plugins: ["babel", "estree"] },
    typescript: { parser: "typescript", plugins: ["typescript", "estree"] },
    css: { parser: "css", plugins: ["postcss"] },
    html: { parser: "html", plugins: ["html", "postcss", "babel", "estree"] },
    yaml: { parser: "yaml", plugins: ["yaml"] },
    markdown: { parser: "markdown", plugins: ["markdown"] }
  }
  const loads = {}

  function loadScript(url) {
    if (!loads[url]) {
      loads[url] = new Promise((resolve, reject) => {
        const s = document.createElement("script")
        s.src = url
        s.onload = resolve
        s.onerror = () => { delete loads[url]; s.remove(); reject(new Error("load failed")) }
        document.head.appendChild(s)
      })
    }
    return loads[url]
  }

  async function prettierFor(language) {
    const cfg = PARSERS[language]
    if (typeof document === "undefined" && !root.prettier) return null
    if (!root.prettier) await loadScript(BASE + "standalone.js")
    root.prettierPlugins = root.prettierPlugins || {}
    for (const p of cfg.plugins) if (!root.prettierPlugins[p]) await loadScript(BASE + "plugins/" + p + ".js")
    return { prettier: root.prettier, plugins: cfg.plugins.map((p) => root.prettierPlugins[p]), parser: cfg.parser }
  }

  // Pretty-prints valid JSON token by token, so numbers and strings keep their exact spelling.
  function formatJson(text) {
    try { JSON.parse(text) } catch (e) { return null }
    let out = ""
    let depth = 0
    const ind = () => "  ".repeat(depth)
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (c === '"') {
        let j = i + 1
        while (text[j] !== '"') j += text[j] === "\\" ? 2 : 1
        out += text.slice(i, j + 1)
        i = j
      } else if (c === "{" || c === "[") {
        let j = i + 1
        while (/\s/.test(text[j])) j++
        if (text[j] === (c === "{" ? "}" : "]")) { out += c + text[j]; i = j } else { depth++; out += c + "\n" + ind() }
      } else if (c === "}" || c === "]") { depth--; out += "\n" + ind() + c }
      else if (c === ",") out += ",\n" + ind()
      else if (c === ":") out += ": "
      else if (/\s/.test(c)) continue
      else out += c
    }
    return out + "\n"
  }

  // Safe whitespace clean-up for Python: tab indents become 4 spaces, trailing spaces go, at most
  // two blank lines in a row, one newline at the end. Text inside triple-quoted strings is untouched.
  function formatPython(text) {
    const lines = text.split("\n")
    const tabOnly = lines.some((l) => /^\t/.test(l)) && !lines.some((l) => /^( +\t|\t+ +\S)/.test(l))
    let inStr = null
    const out = []
    let blanks = 0
    for (let l of lines) {
      const wasIn = inStr
      let k = 0
      for (;;) {
        const m = /("""|''')/g
        m.lastIndex = k
        const hit = m.exec(l)
        if (!hit) break
        if (!inStr) inStr = hit[1]
        else if (inStr === hit[1]) inStr = null
        k = hit.index + 3
      }
      if (!wasIn) {
        if (tabOnly) l = l.replace(/^\t+/, (t) => "    ".repeat(t.length))
        l = l.replace(/[ \t]+$/, "")
        if (l === "") { blanks++; if (blanks > 2 && !inStr) continue } else blanks = 0
      }
      out.push(l)
    }
    while (out.length && out[out.length - 1] === "") out.pop()
    return out.join("\n") + "\n"
  }

  async function format(text, language) {
    if (!text.trim() || text.length > 300000) return null
    let result = null
    try {
      if (language === "json") result = formatJson(text)
      else if (language === "python") result = formatPython(text)
      else if (PARSERS[language]) {
        const p = await prettierFor(language)
        if (!p) return null
        result = await p.prettier.format(text, { parser: p.parser, plugins: p.plugins, tabWidth: 2 })
      }
    } catch (e) { return null }
    return result !== null && result !== text ? result : null
  }

  const api = { format, formatJson, formatPython, supports: (l) => l === "json" || l === "python" || !!PARSERS[l] }
  if (typeof module === "object" && module.exports) module.exports = api
  root.MSTFormat = api
})(typeof window !== "undefined" ? window : globalThis)
