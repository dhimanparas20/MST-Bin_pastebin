document.addEventListener("DOMContentLoaded", () => {
  const pasteArea = document.getElementById("pasteArea")
  const lineNumbers = document.getElementById("lineNumbers")
  const languageSelect = document.getElementById("languageSelect")
  const languageStatus = document.getElementById("languageStatus")
  const wordWrap = document.getElementById("wordWrap")
  const customKeyInput = document.getElementById("customKey")
  const keyPrefixInput = document.getElementById("keyPrefix")
  const keyPreview = document.getElementById("keyPreview")
  const navPasteKey = document.getElementById("navPasteKey")
  const navPasteGo = document.getElementById("navPasteGo")
  const pastePassword = document.getElementById("pastePassword")
  const togglePassVis = document.getElementById("togglePassVis")
  const expiryValue = document.getElementById("expiryValue")
  const expiryUnit = document.getElementById("expiryUnit")
  const maxViewsValue = document.getElementById("maxViewsValue")

  // Sidebar elements
  const hamburgerBtn = document.getElementById("hamburgerBtn")
  const hamburgerIcon = document.getElementById("hamburgerIcon")
  const hamburgerCloseIcon = document.getElementById("hamburgerCloseIcon")
  const sidePanel = document.getElementById("sidePanel")
  const sidebarOverlay = document.getElementById("sidebarOverlay")
  const mainContent = document.getElementById("mainContent")
  const pageFooter = document.querySelector("footer")
  const saveBtnTop = document.getElementById("saveBtnTop")
  const saveBtnSide = document.getElementById("saveBtnSide")

  // Lock toggle elements
  const lockToggleSide = document.getElementById("lockToggleSide")
  const lockStatusSide = document.getElementById("lockStatusSide")
  const lockIconUnlockedSide = document.getElementById("lockIconUnlockedSide")
  const lockIconLockedSide = document.getElementById("lockIconLockedSide")
  const passwordSection = document.getElementById("passwordSection")
  const eyeOffIcon = document.getElementById("eyeOffIcon")
  const eyeOnIcon = document.getElementById("eyeOnIcon")

  // Expiry toggle elements
  const expiryToggleSide = document.getElementById("expiryToggleSide")
  const expiryStatusSide = document.getElementById("expiryStatusSide")
  const expirySection = document.getElementById("expirySection")

  // View once toggle
  const viewOnceToggleSide = document.getElementById("viewOnceToggleSide")
  const viewOnceStatusSide = document.getElementById("viewOnceStatusSide")

  let isLocked = false
  let isExpiryOn = false
  let isViewOnce = false
  let isMaxViewsOn = false
  let sidebarOpen = false

  const MODE_MAP = {
    plaintext: null,
    python: "text/x-python",
    javascript: "text/javascript",
    typescript: "text/typescript",
    html: "text/html",
    css: "text/css",
    json: "application/json",
    bash: "text/x-sh",
    c: "text/x-csrc",
    cpp: "text/x-c++src",
    csharp: "text/x-csharp",
    java: "text/x-java",
    go: "text/x-go",
    rust: "text/x-rustsrc",
    sql: "text/x-sql",
    yaml: "text/x-yaml",
    xml: "application/xml",
    markdown: "text/x-markdown",
    php: "text/x-php",
    ruby: "text/x-ruby",
    kotlin: "text/x-kotlin",
    swift: "text/x-swift",
    lua: "text/x-lua",
    perl: "text/x-perl",
    dockerfile: "text/x-dockerfile",
    nginx: "text/x-nginx-conf",
    ini: "text/x-ini",
    toml: "text/x-toml",
    env: "text/x-dotenv",
    log: "text/x-log",
    gitignore: "text/x-gitignore",
    makefile: "text/x-makefile",
    caddyfile: "text/x-caddyfile",
    terraform: "text/x-terraform",
    groovy: "text/x-groovy"
  }

  const DYNAMIC_MODES = {
    typescript: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/javascript/javascript.min.js",
    go: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/go/go.min.js",
    rust: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/rust/rust.min.js",
    kotlin: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/clike/clike.min.js",
    csharp: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/clike/clike.min.js",
    swift: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/swift/swift.min.js",
    lua: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/lua/lua.min.js",
    perl: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/perl/perl.min.js",
    dockerfile: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/dockerfile/dockerfile.min.js",
    nginx: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/nginx/nginx.min.js",
    ini: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/properties/properties.min.js",
    toml: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/toml/toml.min.js",
    groovy: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/groovy/groovy.min.js"
  }

  const HLJS_ALIAS_MAP = {
    "c++": "cpp", "c#": "csharp", "sh": "bash", "zsh": "bash", "shell": "bash",
    "js": "javascript", "ts": "typescript", "yml": "yaml", "rb": "ruby",
    "docker": "dockerfile", "cs": "csharp"
  }

  let currentLanguage = "auto"
  let effectiveLanguage = "plaintext"
  let activeLanguage = null
  let modeRequestId = 0
  const modeLoads = new Map()

  // Language-agnostic folding (indent based, see fold-ranges.js).
  function foldRange(cm, start) {
    const line = start.line
    const end = window.MSTFold.endFor((k) => cm.getLine(k), cm.lineCount(), line)
    if (end === null) return undefined
    return {
      from: CodeMirror.Pos(line, cm.getLine(line).length),
      to: CodeMirror.Pos(end, cm.getLine(end).length)
    }
  }

  const isLightTheme = () => document.documentElement.getAttribute("data-theme") === "light"
  const editorTheme = () => (isLightTheme() ? "default" : "monokai")

  const editor = CodeMirror.fromTextArea(pasteArea, {
    lineNumbers: true, theme: editorTheme(), mode: null,
    lineWrapping: wordWrap.checked, viewportMargin: 100,
    tabSize: 4, indentUnit: 4, indentWithTabs: false, autofocus: true,
    smartIndent: true, matchBrackets: true,
    gutters: ["CodeMirror-linenumbers", "CodeMirror-lint-markers", "CodeMirror-foldgutter"],
    foldGutter: { rangeFinder: foldRange },
    foldOptions: { rangeFinder: foldRange },
    hintOptions: { completeSingle: false },
    // normalizeKeyMap is required for the two-stroke Ctrl-K chords below.
    extraKeys: CodeMirror.normalizeKeyMap({
      "Ctrl-Space": "autocomplete", "Cmd-Space": "autocomplete",
      "Shift-Ctrl-K": "deleteLine", "Shift-Cmd-K": "deleteLine",
      "Ctrl-/": "toggleComment", "Cmd-/": "toggleComment",
      "Ctrl-K Ctrl-0": "foldAll", "Cmd-K Cmd-0": "foldAll",
      "Ctrl-K Ctrl-J": "unfoldAll", "Cmd-K Cmd-J": "unfoldAll",
      "F8": () => gotoProblem(1), "Shift-F8": () => gotoProblem(-1),
      "Shift-Alt-F": () => formatNow(),
      "Ctrl-F": () => findBar && findBar.open(false), "Cmd-F": () => findBar && findBar.open(false),
      "Shift-Ctrl-F": () => findBar && findBar.open(false), "Shift-Cmd-F": () => findBar && findBar.open(false),
      "Ctrl-H": () => findBar && findBar.open(true), "Cmd-Alt-F": () => findBar && findBar.open(true),
      // CodeMirror's default "replaceAll" would swallow the browser hard refresh; false lets it through.
      "Shift-Ctrl-R": false, "Shift-Cmd-R": false,
      "Shift-Ctrl-H": () => findBar && findBar.open(true), "Shift-Cmd-H": () => findBar && findBar.open(true),
      "F3": () => findBar && findBar.next(), "Shift-F3": () => findBar && findBar.prev(),
      "Esc": (cm) => (findBar && findBar.isOpen() ? findBar.close() : CodeMirror.Pass)
    })
  })
  const findBar = window.MSTFindBar ? window.MSTFindBar.attach(editor, document.getElementById("editorContainer")) : null

  // ===== CODE CHECKS (lint) AND AUTO-FORMAT =====
  const lintToggle = document.getElementById("lintToggle")
  const formatToggle = document.getElementById("formatToggle")
  const lintBar = document.getElementById("lintBar")
  const lintPill = document.getElementById("lintStatus")
  const lintPanel = document.getElementById("lintPanel")
  const prefOn = (key) => { try { return localStorage.getItem(key) !== "off" } catch (e) { return true } }
  const prefSet = (key, on) => { try { localStorage.setItem(key, on ? "on" : "off") } catch (e) { /* ignore */ } }
  let lintOn = prefOn("mstbin:lint")
  let formatOn = prefOn("mstbin:format")
  let lintIssues = []
  const SEV_ORDER = { error: 0, warning: 1, info: 2 }
  const SEV_LABEL = { error: "Error", warning: "Warning", info: "Hint" }

  function lintActive() {
    return lintOn && window.MSTLint && window.MSTLint.supports(effectiveLanguage)
  }

  function renderLintBar(note) {
    lintPanel.textContent = ""
    if (!lintActive()) { lintPill.classList.add("hidden"); lintPanel.classList.add("hidden"); lintIssues = []; return }
    lintPill.classList.remove("hidden")
    const counts = { error: 0, warning: 0, info: 0 }
    lintIssues.forEach((i) => { counts[i.severity]++ })
    lintPill.className = "lint-pill"
    if (note === "too-large") { lintPill.textContent = "Too large to check"; lintPill.classList.add("is-muted") }
    else if (!editor.getValue().trim()) { lintPill.textContent = "No problems"; lintPill.classList.add("is-ok") }
    else if (!lintIssues.length) { lintPill.textContent = "✓ No problems"; lintPill.classList.add("is-ok") }
    else {
      const bits = []
      if (counts.error) bits.push(`${counts.error} error${counts.error > 1 ? "s" : ""}`)
      if (counts.warning) bits.push(`${counts.warning} warning${counts.warning > 1 ? "s" : ""}`)
      if (counts.info) bits.push(`${counts.info} hint${counts.info > 1 ? "s" : ""}`)
      lintPill.textContent = bits.join(", ")
      lintPill.classList.add(counts.error ? "is-error" : counts.warning ? "is-warning" : "is-info")
    }
    const sorted = lintIssues.slice().sort((a, b) => a.from.line - b.from.line || a.from.ch - b.from.ch)
    sorted.forEach((issue) => {
      const row = document.createElement("button")
      row.type = "button"
      row.className = `lint-row lint-row-${issue.severity}`
      row.setAttribute("role", "option")
      const tag = document.createElement("span")
      tag.className = "lint-row-line"
      tag.textContent = `${issue.from.line + 1}:${issue.from.ch + 1}`
      const msg = document.createElement("span")
      msg.className = "lint-row-msg"
      msg.textContent = issue.message
      row.title = `${SEV_LABEL[issue.severity]}: ${issue.message}`
      row.append(tag, msg)
      row.addEventListener("click", () => {
        jumpToIssue(issue)
        setPanelOpen(false)
      })
      lintPanel.appendChild(row)
    })
    if (!sorted.length) lintPanel.classList.add("hidden")
  }

  function setPanelOpen(open) {
    const show = open && lintIssues.length > 0
    lintPanel.classList.toggle("hidden", !show)
    lintPill.setAttribute("aria-expanded", show ? "true" : "false")
  }
  lintPill.addEventListener("click", () => setPanelOpen(lintPanel.classList.contains("hidden")))

  function jumpToIssue(issue) {
    const from = CodeMirror.Pos(issue.from.line, issue.from.ch)
    editor.setCursor(from)
    editor.scrollIntoView({ from, to: from }, 80)
    editor.focus()
  }

  function gotoProblem(dir) {
    if (!lintIssues.length) return
    const sorted = lintIssues.slice().sort((a, b) => a.from.line - b.from.line || a.from.ch - b.from.ch)
    const cur = editor.getCursor()
    const after = (i) => i.from.line > cur.line || (i.from.line === cur.line && i.from.ch > cur.ch)
    let target
    if (dir > 0) target = sorted.find(after) || sorted[0]
    else target = sorted.slice().reverse().find((i) => !after(i) && !(i.from.line === cur.line && i.from.ch === cur.ch)) || sorted[sorted.length - 1]
    jumpToIssue(target)
  }

  function lintAnnotations(text, done) {
    const language = effectiveLanguage
    const flavor = window.MSTFiles ? window.MSTFiles.flavorFor(activeTab ? activeTab.name : "", language, text) : ""
    window.MSTLint.check(text, language, flavor).then((result) => {
      // A newer edit or language switch already changed the document: drop this answer.
      if (text !== editor.getValue() || language !== effectiveLanguage) { done([]); return }
      lintIssues = result.issues
      renderLintBar(result.note)
      done(result.issues.map((i) => ({
        from: CodeMirror.Pos(i.from.line, i.from.ch),
        to: CodeMirror.Pos(i.to.line, i.to.ch),
        severity: i.severity,
        message: i.message
      })))
    }).catch(() => done([]))
  }

  function applyLintState() {
    const wrapper = editor.getWrapperElement()
    const active = lintActive()
    const wasOff = wrapper.classList.contains("lint-off")
    wrapper.classList.toggle("lint-off", !active)
    // The lint gutter has a width: re-measure so text never slides under the line numbers.
    if (wasOff === active) editor.refresh()
    if (active) {
      if (!editor.state.lint) editor.setOption("lint", { getAnnotations: lintAnnotations, async: true, delay: 450, tooltips: true })
      else editor.performLint()
    } else {
      if (editor.state.lint) editor.setOption("lint", false)
      lintIssues = []
    }
    renderLintBar("")
  }

  lintToggle.checked = lintOn
  formatToggle.checked = formatOn
  lintToggle.addEventListener("change", () => { lintOn = lintToggle.checked; prefSet("mstbin:lint", lintOn); applyLintState() })
  formatToggle.addEventListener("change", () => { formatOn = formatToggle.checked; prefSet("mstbin:format", formatOn) })
  document.addEventListener("mstbin:languagechange", () => { if (window.MSTLint) applyLintState() })

  // Formats the active file. Returns true when the text changed. Code that has errors is left alone.
  async function formatDoc(doc, language, silent) {
    if (!window.MSTFormat || !window.MSTFormat.supports(language)) return false
    const text = doc.getValue()
    if (window.MSTLint && window.MSTLint.supports(language)) {
      const check = await window.MSTLint.check(text, language, window.MSTFiles ? window.MSTFiles.flavorFor(doc === editor.getDoc() && activeTab ? activeTab.name : (tabs.find((t) => t.doc === doc) || {}).name, language, text) : "")
      if (check.issues.some((i) => i.severity === "error")) {
        if (!silent) showFormatNote("Fix the errors first: code with errors is not reformatted.")
        return false
      }
    }
    const out = await window.MSTFormat.format(text, language)
    if (out === null || out === text) { if (!silent) showFormatNote("Nothing to format."); return false }
    if (doc === editor.getDoc()) {
      const cursor = editor.getCursor()
      const scroll = editor.getScrollInfo()
      editor.operation(() => {
        editor.replaceRange(out, { line: 0, ch: 0 }, { line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length })
        editor.setCursor(CodeMirror.Pos(Math.min(cursor.line, editor.lastLine()), cursor.ch))
      })
      editor.scrollTo(scroll.left, scroll.top)
    } else doc.setValue(out)
    if (!silent) showFormatNote("Formatted.")
    return true
  }

  let formatNoteTimer = null
  function showFormatNote(message) {
    languageStatus.textContent = message
    clearTimeout(formatNoteTimer)
    formatNoteTimer = setTimeout(() => setEditorMode(effectiveLanguage, true), 2500)
  }

  function formatNow() {
    if (!window.MSTFormat || !window.MSTFormat.supports(effectiveLanguage)) { showFormatNote("No formatter for this language."); return }
    formatDoc(editor.getDoc(), effectiveLanguage, false)
  }

  document.addEventListener("mstbin:themechange", () => editor.setOption("theme", editorTheme()))
  document.addEventListener("mstbin:action", (e) => {
    if (e.detail === "fold-all") editor.execCommand("foldAll")
    else if (e.detail === "unfold-all") editor.execCommand("unfoldAll")
  })

  wordWrap.addEventListener("change", () => {
    editor.setOption("lineWrapping", wordWrap.checked)
  })

  // CodeMirror doesn't auto-refresh when its container is resized by CSS/media
  // queries, so re-measure after the sidebar toggle animation finishes.
  let editorRefreshTimer = null
  function scheduleEditorRefresh() {
    clearTimeout(editorRefreshTimer)
    editorRefreshTimer = setTimeout(() => editor.refresh(), 320)
  }

  lineNumbers.style.display = "none"

  // highlight.js often mislabels ATX-style markdown (e.g. as "less"), so count
  // distinct markdown constructs: headings, lists, links, bold, fences, tables, quotes.
  function markdownSignals(sample) {
    const checks = [
      /^#{1,6}[ \t]+\S/m,
      /^[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/m,
      /\[[^\]\n]+\]\([^)\s]+\)/,
      /\*\*[^*\n]+\*\*/,
      /^```/m,
      /^\|.+\|[ \t]*\n\|?[ \t]*:?-{3,}/m,
      /^>[ \t]+\S/m
    ]
    return checks.reduce((count, re) => count + (re.test(sample) ? 1 : 0), 0)
  }

  // highlight.js scores short Python snippets as Java/Ruby/etc. Python's own constructs
  // (from..import, def/class/if/for headers ending in ":", elif/except) are reliable signals.
  const PY_STRONG = [
    /^from\s+[\w.]+\s+import\s+\S/m,
    /^\s*(?:async\s+)?def\s+\w+\s*\([^\n]*\)\s*(?:->[^\n:]+)?:\s*(?:#.*)?$/m,
    /^\s*class\s+\w+[^\n{;]*:\s*(?:#.*)?$/m,
    /^\s*(?:elif|except)\b[^\n{;]*:\s*(?:#.*)?$/m,
    /^\s*(?:else|try|finally)\s*:\s*(?:#.*)?$/m,
    /^\s*(?:if|while)\s+[^\n{;]*(?:==|!=|<=|>=|\bnot\b|\band\b|\bor\b|\bin\b|\bis\b|\w\([^)\n]*\))[^\n{;]*:\s*(?:#.*)?$/m,
    /^\s*for\s+\w+(?:\s*,\s*\w+)*\s+in\s+[^\n{;]+:\s*(?:#.*)?$/m,
    /^\s*with\s+[^\n{;]+\sas\s+\w+\s*:\s*$/m
  ]
  const PY_WEAK = [/^import\s+[\w.]+(?:\s+as\s+\w+)?\s*$/m, /\bprint\s*\(/, /\b(?:None|True|False)\b/, /\bself\b/, /^\s*pass\s*$/m, /\bf["'][^"'\n]*\{/]
  // A Dockerfile starts with FROM (optionally after ARG/comments) and then uses other instructions.
  function looksLikeDockerfile(sample) {
    const body = sample.replace(/^(?:[ \t]*(?:#[^\n]*|ARG[ \t][^\n]*)?\n)*/i, "")
    const m = /^[ \t]*FROM[ \t]+\S+[^\n]*(?:\n|$)/i.exec(body)
    if (!m || /\bimport\b/.test(m[0])) return false
    const rest = body.slice(m[0].length)
    return !rest.trim() || /^[ \t]*(?:RUN|CMD|COPY|ADD|ENV|WORKDIR|EXPOSE|ENTRYPOINT|LABEL|USER|VOLUME|HEALTHCHECK|ARG|SHELL|STOPSIGNAL|ONBUILD|FROM)[ \t]/im.test(rest)
  }
  function looksLikePython(sample) {
    if (/^\s*(?:function|const|let|var)\s|=>|^\s*#include\b/m.test(sample)) return false
    if (PY_STRONG.some((re) => re.test(sample))) return true
    return PY_WEAK.filter((re) => re.test(sample)).length >= 2 && !/[;{]\s*$/m.test(sample)
  }

  function detectLanguage(code, name) {
    // A recognised file name (docker-compose.yml, Caddyfile, .env, ...) decides the type.
    const named = name && window.MSTFiles ? window.MSTFiles.fromName(name) : null
    if (named && MODE_MAP.hasOwnProperty(named.language)) return named.language
    if (!code || !code.trim()) return null
    const sample = code.substring(0, 5000)
    // Structural checks that are certain: valid JSON, an HTML document or block.
    const trimmed = sample.trim()
    if (/^[\[{]/.test(trimmed)) { try { JSON.parse(trimmed); return "json" } catch (e) { /* not JSON */ } }
    if (/^<!doctype html/i.test(trimmed) || (/^<(?:html|head|body|div|section|main|nav|header|footer|form|table|ul|ol|p|h[1-6])\b[^>]*>/i.test(trimmed) && /<\/[a-z]/i.test(trimmed))) return "html"
    if (looksLikeDockerfile(sample)) return "dockerfile"
    // .env / INI / TOML / logs: highlight.js does not tell these apart reliably.
    const extra = window.MSTLang ? window.MSTLang.detect(sample) : null
    if (extra) return extra
    if (markdownSignals(sample) >= 3) return "markdown"
    if (looksLikePython(sample)) return "python"
    const result = hljs.highlightAuto(sample)
    if (result.relevance >= 3 && result.language) {
      let lang = HLJS_ALIAS_MAP[result.language] || result.language
      // highlight.js often scores short JavaScript as CSS; CSS has no keywords
      // like these and real CSS has "property: value;" declarations.
      if (lang === "css" && result.secondBest && result.secondBest.language === "javascript" &&
          /\b(?:function|const|let|var|return|console\.\w+|=>)\b|=>/.test(sample) &&
          !/[{;]\s*[a-z-]+\s*:\s*[^;{}]+;/.test(sample)) lang = "javascript"
      if (MODE_MAP.hasOwnProperty(lang)) return lang
    }
    return null
  }

  async function setEditorMode(language, statusOnly) {
    effectiveLanguage = language
    if (!statusOnly) document.dispatchEvent(new Event("mstbin:languagechange"))
    const optEl = languageSelect.querySelector(`option[value="${language}"]`)
    const label = optEl ? optEl.textContent : language
    const flavor = window.MSTFiles ? window.MSTFiles.flavorFor(activeTab ? activeTab.name : "", language, editor.getValue()) : ""
    const flavorLabel = flavor && window.MSTFiles.FLAVOR_LABELS[flavor] ? ` (${window.MSTFiles.FLAVOR_LABELS[flavor]})` : ""
    const badge = document.getElementById("langBadge")
    if (badge) {
      badge.textContent = (currentLanguage === "auto" ? "Auto: " : "") + label + flavorLabel
      badge.classList.toggle("is-auto", currentLanguage === "auto")
    }
    languageStatus.textContent = currentLanguage === "auto"
      ? (language === "plaintext" ? "Auto-detecting as you type" : `Detected: ${label}${flavorLabel}`)
      : `Live highlighting: ${label}${flavorLabel}`
    if (activeLanguage === language) return
    activeLanguage = language
    const requestId = ++modeRequestId
    editor.closeHint()
    editor.setOption("autoCloseBrackets", language !== "plaintext")
    editor.setOption("autoCloseTags", language === "html" || language === "xml")
    const mime = MODE_MAP[language]
    editor.setOption("mode", null)
    if (!mime) return
    try {
      const modeName = CodeMirror.resolveMode(mime).name
      if (!CodeMirror.modes.hasOwnProperty(modeName)) {
        const scriptUrl = DYNAMIC_MODES[language]
        if (!scriptUrl) throw new Error("Language mode unavailable")
        if (!modeLoads.has(scriptUrl)) {
          modeLoads.set(scriptUrl, new Promise((resolve, reject) => {
            const script = document.createElement("script")
            script.src = scriptUrl
            script.onload = resolve
            script.onerror = () => {
              modeLoads.delete(scriptUrl)
              script.remove()
              reject(new Error("Language mode failed to load"))
            }
            document.head.appendChild(script)
          }))
        }
        await modeLoads.get(scriptUrl)
        if (!CodeMirror.modes.hasOwnProperty(CodeMirror.resolveMode(mime).name)) {
          modeLoads.delete(scriptUrl)
          throw new Error("Language mode unavailable")
        }
      }
      // A slower mode download must not override a newer language selection.
      if (requestId === modeRequestId) editor.setOption("mode", mime)
    } catch (error) {
      if (requestId === modeRequestId) {
        activeLanguage = null
        languageStatus.textContent = `Could not load ${label}. Select the language again to retry.`
      }
    }
  }

  function autoDetectAndSwitch() {
    const code = editor.getValue()
    const detected = detectLanguage(code, activeTab ? activeTab.name : "")
    setEditorMode(detected || "plaintext")
  }

  languageSelect.addEventListener("change", () => {
    clearTimeout(pasteDetectTimer)
    currentLanguage = languageSelect.value
    if (currentLanguage === "auto") autoDetectAndSwitch()
    else setEditorMode(currentLanguage)
    editor.focus()
  })

  let pasteDetectTimer = null
  editor.on("change", () => {
    if (currentLanguage === "auto") {
      clearTimeout(pasteDetectTimer)
      pasteDetectTimer = setTimeout(autoDetectAndSwitch, 600)
    }
  })

  editor.on("inputRead", (cm, change) => {
    if (change.origin !== "+input" || cm.state.completionActive || activeLanguage === "plaintext") return
    const cursor = cm.getCursor()
    const beforeCursor = cm.getLine(cursor.line).slice(0, cursor.ch)
    const token = cm.getTokenAt(cursor)
    if (token.type && token.type.includes("comment")) return
    if (change.text.length === 1 && /(?:[\w$]{2,}|[.<])$/.test(beforeCursor)) {
      cm.showHint({ completeSingle: false })
    }
  })

  // ===== FILE TABS (multi-file pastes) =====
  // Each tab owns a CodeMirror.Doc; the editor swaps docs on tab change. The globals
  // currentLanguage / effectiveLanguage always describe the active tab.
  const MAX_FILES = 10
  const fileTabsEl = document.getElementById("fileTabs")
  const EXTENSIONS = (window.MSTLang && window.MSTLang.EXTENSIONS) || {}
  const tabs = []
  const fileNameInput = document.getElementById("fileNameInput")
  const fileNameHint = document.getElementById("fileNameHint")
  let activeTab = null
  let renamingTab = null

  const validChoice = (choice) => (choice === "auto" || MODE_MAP.hasOwnProperty(choice) ? choice : "auto")
  const cleanFileName = (name) => String(name || "").replace(/[^\w.\-+@() ]/g, "").trim().slice(0, 60)
  const tabChoice = (tab) => (tab === activeTab ? currentLanguage : tab.choice)
  const tabEffective = (tab) => (tab === activeTab ? effectiveLanguage : tab.effective)

  function tabDisplayName(tab) {
    if (tab.name) return tab.name
    const lang = tabEffective(tab)
    if (lang === "dockerfile") return "Dockerfile"
    const ext = EXTENSIONS[lang]
    return `file${tabs.indexOf(tab) + 1}${ext ? "." + ext : ".txt"}`
  }

  function resolveTabLanguage(tab) {
    const choice = tabChoice(tab)
    return choice === "auto" ? (detectLanguage(tab.doc.getValue(), tab.name) || "plaintext") : choice
  }

  function newTab(text, choice, name, doc) {
    const tab = { name: cleanFileName(name), choice: validChoice(choice), effective: "plaintext", doc: doc || CodeMirror.Doc(text || "", null) }
    tab.effective = tab.choice === "auto" ? (detectLanguage(tab.doc.getValue(), tab.name) || "plaintext") : tab.choice
    return tab
  }

  function switchTab(tab) {
    if (!tab || tab === activeTab) return
    if (activeTab) {
      activeTab.choice = currentLanguage
      activeTab.effective = effectiveLanguage
    }
    clearTimeout(pasteDetectTimer)
    activeTab = tab
    editor.swapDoc(tab.doc)
    currentLanguage = tab.choice
    languageSelect.value = currentLanguage
    // Drop pending mode downloads for the previous doc and re-apply this doc's mode.
    activeLanguage = null
    modeRequestId++
    if (currentLanguage === "auto") autoDetectAndSwitch()
    else setEditorMode(currentLanguage)
    renderTabs()
    editor.focus()
  }

  function addTab(text, choice, name) {
    if (tabs.length >= MAX_FILES) { alert(`A paste can have at most ${MAX_FILES} files.`); return null }
    const tab = newTab(text, choice, name)
    tabs.push(tab)
    return tab
  }

  function closeTab(tab) {
    if (tabs.length < 2) return
    const text = tab.doc.getValue()
    if (text.trim() && !confirm(`Remove "${tabDisplayName(tab)}" and its content?`)) return
    const index = tabs.indexOf(tab)
    tabs.splice(index, 1)
    if (tab === activeTab) {
      activeTab = null
      switchTab(tabs[Math.min(index, tabs.length - 1)])
    } else {
      renderTabs()
    }
    scheduleDraft()
  }

  function startRename(tab, label) {
    renamingTab = tab
    const input = document.createElement("input")
    input.type = "text"
    input.maxLength = 60
    input.className = "file-tab-rename"
    input.value = tab.name || tabDisplayName(tab)
    input.setAttribute("aria-label", "File name")
    label.replaceWith(input)
    input.focus()
    input.select()
    let done = false
    const finish = (commit) => {
      if (done) return
      done = true
      if (commit) tab.name = cleanFileName(input.value)
      renamingTab = null
      renderTabs()
      if (commit && tab === activeTab) onNameChanged()
      else scheduleDraft()
      editor.focus()
    }
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); finish(true) }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false) }
    })
    input.addEventListener("blur", () => finish(true))
  }

  function renderTabs() {
    if (!fileTabsEl || renamingTab) return
    fileTabsEl.textContent = ""
    const multi = tabs.length > 1
    fileTabsEl.classList.toggle("is-multi", multi)
    if (multi) {
      tabs.forEach((tab) => {
        const chip = document.createElement("div")
        chip.className = "file-tab" + (tab === activeTab ? " is-active" : "")
        const label = document.createElement("button")
        label.type = "button"
        label.className = "file-tab-label"
        label.setAttribute("role", "tab")
        label.setAttribute("aria-selected", tab === activeTab ? "true" : "false")
        label.title = "Click to open, double-click to rename"
        label.textContent = tabDisplayName(tab)
        label.addEventListener("click", () => switchTab(tab))
        label.addEventListener("dblclick", () => startRename(tab, label))
        chip.appendChild(label)
        const close = document.createElement("button")
        close.type = "button"
        close.className = "file-tab-close"
        close.title = "Remove file"
        close.setAttribute("aria-label", `Remove ${tabDisplayName(tab)}`)
        close.textContent = "\u00D7"
        close.addEventListener("click", () => closeTab(tab))
        chip.appendChild(close)
        fileTabsEl.appendChild(chip)
      })
    }
    const add = document.createElement("button")
    add.type = "button"
    add.className = "file-tab-add"
    add.textContent = multi ? "+" : "+ Add file"
    add.title = `Add another file to this paste (max ${MAX_FILES})`
    add.setAttribute("aria-label", "Add file")
    add.disabled = tabs.length >= MAX_FILES
    add.addEventListener("click", () => {
      const tab = addTab("", "auto", "")
      if (tab) { switchTab(tab); scheduleDraft() }
    })
    fileTabsEl.appendChild(add)
    syncFileName()
  }

  // The File name field mirrors the active tab's name; a recognised name picks the file type.
  function syncFileName() {
    if (!fileNameInput || !activeTab) return
    if (document.activeElement !== fileNameInput) fileNameInput.value = activeTab.name || ""
    if (window.MSTFiles) window.MSTFiles.context.name = activeTab.name || ""
    updateFileHint()
  }
  function updateFileHint() {
    if (!fileNameHint || !activeTab) return
    const named = window.MSTFiles && activeTab.name ? window.MSTFiles.fromName(activeTab.name) : null
    if (!activeTab.name) { fileNameHint.textContent = ""; return }
    if (!named) { fileNameHint.textContent = "Not a known file name: using the selected language."; return }
    const opt = languageSelect.querySelector(`option[value="${named.language}"]`)
    const what = (named.flavor && window.MSTFiles.FLAVOR_LABELS[named.flavor]) || (opt ? opt.textContent : named.language)
    fileNameHint.textContent = currentLanguage === "auto" ? `Recognised: ${what}` : `Recognised as ${what}. Auto Detect is off, so the language you picked is used.`
  }
  let nameTimer = null
  function onNameChanged() {
    if (window.MSTFiles && activeTab) window.MSTFiles.context.name = activeTab.name || ""
    updateFileHint()
    renderTabs()
    scheduleDraft()
    clearTimeout(nameTimer)
    nameTimer = setTimeout(() => {
      if (currentLanguage === "auto") autoDetectAndSwitch()
      else document.dispatchEvent(new Event("mstbin:languagechange"))
    }, 250)
  }
  if (fileNameInput) {
    fileNameInput.addEventListener("input", () => { if (activeTab) { activeTab.name = cleanFileName(fileNameInput.value); onNameChanged() } })
    fileNameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); editor.focus() } })
  }

  // Replace all tabs, e.g. from a restored draft or "Edit as new".
  function loadTabs(items, activeIndex) {
    const list = (items || []).filter((it) => it && typeof it.text === "string").slice(0, MAX_FILES)
    if (!list.length) return false
    tabs.length = 0
    activeTab = null
    list.forEach((it) => tabs.push(newTab(it.text, it.choice, it.name)))
    switchTab(tabs[activeIndex >= 0 && activeIndex < tabs.length ? activeIndex : 0])
    return true
  }

  tabs.push(newTab("", "auto", "", editor.getDoc()))
  activeTab = tabs[0]
  document.addEventListener("mstbin:languagechange", renderTabs)

  autoDetectAndSwitch()
  renderTabs()

  // Read by bin-tools.js (download + markdown preview) and extras.js (compare).
  window.MSTBinContext = {
    ready: () => true,
    getText: () => editor.getValue(),
    getLanguage: () => effectiveLanguage,
    resolveLanguage: () => (currentLanguage === "auto" ? (detectLanguage(editor.getValue(), activeTab ? activeTab.name : "") || "plaintext") : currentLanguage),
    getTitle: () => (document.getElementById("pasteHeading").value || "").trim(),
    getFileName: () => (tabs.length > 1 ? tabDisplayName(activeTab) : ""),
    getKey: () => ""
  }

  // ===== SIDEBAR TOGGLE =====
  function openSidebar() {
    sidebarOpen = true
    sidePanel.style.transform = "translateX(0)"
    hamburgerIcon.classList.add("hidden")
    hamburgerCloseIcon.classList.remove("hidden")
    if (window.innerWidth < 640) {
      sidebarOverlay.classList.remove("hidden")
    } else {
      mainContent.style.marginRight = "288px"
      if (pageFooter) pageFooter.style.marginRight = "288px"
    }
    saveBtnTop.classList.add("hidden")
    saveBtnSide.classList.remove("hidden")
    scheduleEditorRefresh()
  }

  function closeSidebar() {
    sidebarOpen = false
    sidePanel.style.transform = "translateX(100%)"
    hamburgerIcon.classList.remove("hidden")
    hamburgerCloseIcon.classList.add("hidden")
    sidebarOverlay.classList.add("hidden")
    mainContent.style.marginRight = "0"
    if (pageFooter) pageFooter.style.marginRight = "0"
    saveBtnTop.classList.remove("hidden")
    saveBtnSide.classList.add("hidden")
    scheduleEditorRefresh()
  }

  hamburgerBtn.addEventListener("click", () => {
    if (sidebarOpen) closeSidebar()
    else openSidebar()
  })

  sidebarOverlay.addEventListener("click", closeSidebar)

  // Default: open on desktop, closed on mobile
  if (window.innerWidth >= 640) {
    openSidebar()
  } else {
    closeSidebar()
  }

  window.addEventListener("resize", () => {
    if (window.innerWidth >= 640 && !sidebarOpen) {
      openSidebar()
    } else if (window.innerWidth < 640 && sidebarOpen) {
      closeSidebar()
    }
    scheduleEditorRefresh()
  })

  // ===== LOCK TOGGLE =====
  lockToggleSide.addEventListener("click", () => {
    isLocked = !isLocked
    if (isLocked) {
      passwordSection.classList.remove("hidden")
      lockIconUnlockedSide.classList.add("hidden")
      lockIconLockedSide.classList.remove("hidden")
      lockStatusSide.textContent = "on"
      lockStatusSide.classList.add("text-red-400")
      lockStatusSide.classList.remove("text-gray-500")
      pastePassword.focus()
    } else {
      passwordSection.classList.add("hidden")
      lockIconUnlockedSide.classList.remove("hidden")
      lockIconLockedSide.classList.add("hidden")
      lockStatusSide.textContent = "off"
      lockStatusSide.classList.remove("text-red-400")
      lockStatusSide.classList.add("text-gray-500")
      pastePassword.value = ""
    }
  })

  // ===== EYE TOGGLE =====
  togglePassVis.addEventListener("click", () => {
    if (pastePassword.type === "password") {
      pastePassword.type = "text"
      eyeOffIcon.classList.add("hidden")
      eyeOnIcon.classList.remove("hidden")
    } else {
      pastePassword.type = "password"
      eyeOffIcon.classList.remove("hidden")
      eyeOnIcon.classList.add("hidden")
    }
  })

  // ===== EXPIRY TOGGLE =====
  expiryToggleSide.addEventListener("click", () => {
    isExpiryOn = !isExpiryOn
    if (isExpiryOn) {
      expirySection.classList.remove("hidden")
      expiryStatusSide.textContent = "on"
      expiryStatusSide.classList.add("text-blue-400")
      expiryStatusSide.classList.remove("text-gray-500")
    } else {
      expirySection.classList.add("hidden")
      expiryStatusSide.textContent = "off"
      expiryStatusSide.classList.remove("text-blue-400")
      expiryStatusSide.classList.add("text-gray-500")
    }
  })

  // ===== VIEW ONCE TOGGLE =====
  viewOnceToggleSide.addEventListener("click", () => {
    isViewOnce = !isViewOnce
    if (isViewOnce) {
      viewOnceStatusSide.textContent = "on"
      viewOnceStatusSide.classList.add("text-yellow-400")
      viewOnceStatusSide.classList.remove("text-gray-500")
    } else {
      viewOnceStatusSide.textContent = "off"
      viewOnceStatusSide.classList.remove("text-yellow-400")
      viewOnceStatusSide.classList.add("text-gray-500")
    }
  })

  // ===== MAX VIEWS TOGGLE =====
  const maxViewsToggleSide = document.getElementById("maxViewsToggleSide")
  const maxViewsStatusSide = document.getElementById("maxViewsStatusSide")
  const maxViewsSection = document.getElementById("maxViewsSection")

  maxViewsToggleSide.addEventListener("click", () => {
    isMaxViewsOn = !isMaxViewsOn
    if (isMaxViewsOn) {
      maxViewsSection.classList.remove("hidden")
      maxViewsStatusSide.textContent = "on"
      maxViewsStatusSide.classList.add("text-blue-300")
      maxViewsStatusSide.classList.remove("text-gray-500")
      maxViewsValue.focus()
    } else {
      maxViewsSection.classList.add("hidden")
      maxViewsStatusSide.textContent = "off"
      maxViewsStatusSide.classList.remove("text-blue-300")
      maxViewsStatusSide.classList.add("text-gray-500")
    }
  })

  // ===== ID PREFIX =====
  // "_" is the separator, so prefixes allow only letters, digits and "-".
  const PREFIX_RE = /^[a-zA-Z0-9-]{1,15}$/
  const normalizePrefix = (value) => value.trim().replace(/\s+/g, "-").replace(/_+$/, "")

  function updateKeyPreview() {
    const prefix = normalizePrefix(keyPrefixInput.value)
    const customKey = customKeyInput.value.trim().replace(/\s+/g, "-")
    if (!prefix) {
      keyPreview.classList.add("hidden")
      return
    }
    keyPreview.classList.remove("hidden")
    if (!PREFIX_RE.test(prefix)) {
      keyPreview.textContent = "Use letters, numbers or - (max 15)."
      keyPreview.classList.add("text-red-400")
      return
    }
    keyPreview.classList.remove("text-red-400")
    keyPreview.textContent = `ID: ${prefix}_${customKey || "<random>"}`
  }

  keyPrefixInput.addEventListener("input", () => {
    const start = keyPrefixInput.selectionStart
    const after = keyPrefixInput.value.replace(/\s+/g, "-")
    if (after !== keyPrefixInput.value) {
      keyPrefixInput.value = after
      keyPrefixInput.setSelectionRange(start, start)
    }
    updateKeyPreview()
  })
  customKeyInput.addEventListener("input", updateKeyPreview)

  // ===== SPACE VALIDATION HELPER =====
  function hasSpaces(val) { return val.includes(" ") }

  // ===== SAVE =====
  let isSaving = false
  // skipSecretCheck is true only from the "Save without password" button
  // (click listeners pass an Event, which must not count).
  let formattingBeforeSave = false
  function savePaste(skipSecretCheck) {
    if (isSaving || secretPromptOpen() || formattingBeforeSave) return
    if (formatOn && window.MSTFormat) {
      formattingBeforeSave = true
      Promise.all(tabs.map((tab) => formatDoc(tab.doc, resolveTabLanguage(tab), true).catch(() => false)))
        .then(() => { formattingBeforeSave = false; doSave(skipSecretCheck) })
      return
    }
    doSave(skipSecretCheck)
  }

  function doSave(skipSecretCheck) {
    if (isSaving || secretPromptOpen()) return
    const data = editor.getValue()
    const headingInput = document.getElementById("pasteHeading")
    const descriptionInput = document.getElementById("pasteDescription")
    let heading = headingInput.value.trim().slice(0, 40)
    const description = (descriptionInput ? descriptionInput.value.trim() : "").slice(0, 100)
    let customKey = customKeyInput.value.trim()
    const prefix = normalizePrefix(keyPrefixInput.value)

    const multi = tabs.length > 1
    if (!multi && !data.trim()) { alert("Please enter some text before saving."); return }
    if (!heading) heading = (!multi && activeTab && activeTab.name) || "My Paste"

    if (customKey) {
      customKey = customKey.replace(/\s+/g, "-")
      customKeyInput.value = customKey
      if (!/^[a-zA-Z0-9_-]{4,40}$/.test(customKey)) { alert("Custom key must be 4-40 characters (a-z, A-Z, 0-9, -, _)"); return }
    }
    if (prefix && !PREFIX_RE.test(prefix)) { alert("Prefix must be 1-15 characters (a-z, A-Z, 0-9, -)"); return }

    let lang = currentLanguage
    if (lang === "auto") { const detected = detectLanguage(data, activeTab ? activeTab.name : ""); lang = detected || "plaintext" }

    let body
    if (multi) {
      const files = tabs.map((tab) => ({ name: tabDisplayName(tab), language: resolveTabLanguage(tab), data: tab.doc.getValue() }))
      const empty = files.findIndex((f) => !f.data.trim())
      if (empty >= 0) {
        alert(`"${files[empty].name}" is empty. Add some text or remove that file.`)
        switchTab(tabs[empty])
        return
      }
      body = { files, heading, language: files[0].language }
    } else {
      body = { data, heading, language: lang }
    }
    if (customKey) body.custom_key = customKey
    if (prefix) body.prefix = prefix
    if (description) body.description = description

    if (isLocked) {
      const pw = pastePassword.value.trim()
      if (pw) {
        if (hasSpaces(pw)) { alert("Password must not contain spaces"); return }
        body.password = pw
      }
    }

    if (isExpiryOn) {
      const val = parseInt(expiryValue.value)
      if (isNaN(val) || val < 1) { alert("Please enter a valid expiry value"); return }
      body.expiry_value = val
      body.expiry_unit = expiryUnit.value
    }

    if (isViewOnce) body.view_once = true
    if (isMaxViewsOn) {
      const mv = parseInt(maxViewsValue.value)
      if (isNaN(mv) || mv < 1) { alert("Please enter a valid view count"); return }
      body.max_views = mv
    }

    // Looks like credentials and no password: suggest one (the user may still save).
    if (!body.password && skipSecretCheck !== true && window.MSTLang && window.MSTLang.findSecrets) {
      const reasons = []
      const parts = body.files || [{ name: "", language: body.language, data: body.data }]
      parts.forEach((f) => {
        window.MSTLang.findSecrets(f.data, f.language).forEach((r) => {
          const label = body.files ? `${r} (${f.name})` : r
          if (reasons.indexOf(label) < 0) reasons.push(label)
        })
      })
      if (reasons.length) {
        showSecretPrompt(reasons, isLocked && !pastePassword.value.trim())
        return
      }
    }

    isSaving = true
    const originalSideText = saveBtnSide.innerHTML
    const originalTopText = saveBtnTop.innerHTML
    saveBtnSide.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Saving...'
    saveBtnSide.disabled = true
    saveBtnTop.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Saving...'
    saveBtnTop.disabled = true

    fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((response) => response.json())
      .then((result) => {
        if (result.url) {
          const savedKey = decodeURIComponent(result.url.split("/").pop() || "")
          if (window.MSTRecent) window.MSTRecent.add({ key: savedKey, heading, language: body.language, files: tabs.length, created: true })
          clearDraft()
          // The server remembers this browser created the paste, so the
          // redirect does not count as a view.
          window.location.href = result.url
        } else {
          isSaving = false
          saveBtnSide.innerHTML = originalSideText
          saveBtnSide.disabled = false
          saveBtnTop.innerHTML = originalTopText
          saveBtnTop.disabled = false
          alert(result.error || "Error saving paste. Please try again.")
        }
      })
      .catch(() => {
        isSaving = false
        saveBtnSide.innerHTML = originalSideText
        saveBtnSide.disabled = false
        saveBtnTop.innerHTML = originalTopText
        saveBtnTop.disabled = false
        alert("Error saving paste. Please try again.")
      })
  }

  // ===== SECRET WARNING =====
  const secretModal = document.createElement("div")
  secretModal.id = "secretModal"
  secretModal.className = "bt-overlay"
  secretModal.innerHTML = `
    <div class="bt-dialog glassmorphism-modal rounded-xl p-5 sm:p-6" role="alertdialog" aria-modal="true" aria-labelledby="secretTitle" aria-describedby="secretBody" tabindex="-1">
      <div class="flex items-start gap-3 mb-3">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-7 w-7 text-yellow-300 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
        <div>
          <h2 id="secretTitle" class="text-white text-base sm:text-lg font-bold">This paste may contain secrets</h2>
          <p id="secretBody" class="text-gray-300 text-sm mt-1">Anyone with the link can read it. It looks like it contains:</p>
        </div>
      </div>
      <ul id="secretReasons" class="text-sm text-yellow-300 list-disc pl-6 mb-3 space-y-0.5"></ul>
      <p id="secretHint" class="text-gray-400 text-xs mb-4">Locking it with a password also encrypts it with that password.</p>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" id="secretCancel" class="bg-gray-700 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded text-sm">Cancel</button>
        <button type="button" id="secretSaveAnyway" class="bg-gray-700 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded text-sm">Save without password</button>
        <button type="button" id="secretLock" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded text-sm">Lock with password</button>
      </div>
    </div>`
  document.body.appendChild(secretModal)
  const secretReasons = secretModal.querySelector("#secretReasons")
  const secretHint = secretModal.querySelector("#secretHint")
  let secretOpener = null

  function secretPromptOpen() { return secretModal.classList.contains("is-open") }

  function showSecretPrompt(reasons, lockOnButEmpty) {
    secretReasons.textContent = ""
    reasons.slice(0, 8).forEach((r) => {
      const li = document.createElement("li")
      li.textContent = r
      secretReasons.appendChild(li)
    })
    secretHint.textContent = lockOnButEmpty
      ? "Lock is on but the password is empty, so it would be saved unlocked."
      : "Locking it with a password also encrypts it with that password."
    secretOpener = document.activeElement
    secretModal.classList.add("is-open")
    secretModal.querySelector("#secretLock").focus()
  }

  function closeSecretPrompt(restoreFocus) {
    secretModal.classList.remove("is-open")
    if (restoreFocus && secretOpener && document.contains(secretOpener)) secretOpener.focus()
    secretOpener = null
  }

  secretModal.querySelector("#secretCancel").addEventListener("click", () => closeSecretPrompt(true))
  secretModal.querySelector("#secretSaveAnyway").addEventListener("click", () => {
    closeSecretPrompt(false)
    savePaste(true)
  })
  secretModal.querySelector("#secretLock").addEventListener("click", () => {
    closeSecretPrompt(false)
    if (!sidebarOpen) openSidebar()
    if (!isLocked) lockToggleSide.click()
    setTimeout(() => {
      passwordSection.scrollIntoView({ block: "center" })
      pastePassword.focus()
    }, 320)
  })
  secretModal.addEventListener("click", (e) => { if (e.target === secretModal) closeSecretPrompt(true) })
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && secretPromptOpen()) {
      e.preventDefault()
      e.stopImmediatePropagation()
      closeSecretPrompt(true)
    }
  }, true)

  saveBtnSide.addEventListener("click", savePaste)
  saveBtnTop.addEventListener("click", savePaste)

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); savePaste() }
    if ((e.ctrlKey || e.metaKey) && (e.key === "n" || e.key === "N")) {
      e.preventDefault()
      window.location.href = "/"
    }
    if (e.key === "Escape" && sidebarOpen && window.innerWidth < 640) {
      closeSidebar()
    }
  })

  // ===== LOAD PASTE (navbar) =====
  function loadPaste() {
    let key = navPasteKey.value.trim()
    if (!key) return
    key = key.replace(/\s+/g, "-")
    navPasteKey.value = key
    window.location.href = "/" + encodeURIComponent(key)
  }
  if (navPasteGo) navPasteGo.addEventListener("click", loadPaste)
  if (navPasteKey) {
    navPasteKey.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); loadPaste() }
    })
  }

  // Live-normalize spaces → hyphens in custom key field
  if (customKeyInput) {
    customKeyInput.addEventListener("input", () => {
      const start = customKeyInput.selectionStart
      const before = customKeyInput.value
      const after = before.replace(/\s+/g, "-")
      if (before !== after) {
        customKeyInput.value = after
        const pos = Math.min(start, after.length)
        customKeyInput.setSelectionRange(pos, pos)
      }
    })
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement && document.activeElement.tagName
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
      if (!typing && navPasteKey && document.activeElement !== navPasteKey) {
        e.preventDefault()
        navPasteKey.focus()
        navPasteKey.select()
      }
    }
  })

  // ===== Ctrl+V anywhere focuses editor =====
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "v") {
      const activeEl = document.activeElement
      if (!activeEl || activeEl === document.body || activeEl.tagName === "BODY" || activeEl.tagName === "HTML") {
        e.preventDefault()
        editor.focus()
        editor.getDoc().replaceSelection("")
        navigator.clipboard.readText().then(text => {
          editor.getDoc().replaceSelection(text)
        }).catch(() => {})
      }
    }
  })

  // ===== Ctrl+A in editor =====
  editor.on("keydown", (editor, event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "a") {
      const doc = editor.getDoc()
      doc.setSelection({ line: 0, ch: 0 }, { line: doc.lastLine(), ch: doc.getLine(doc.lastLine()).length })
    }
  })

  // ===== DRAFT AUTOSAVE =====
  // One unsaved draft per browser (localStorage). Passwords are never stored.
  const DRAFT_KEY = "mstbin:draft"
  const FORK_KEY = "mstbin:fork"
  const draftBanner = document.getElementById("draftBanner")
  const headingInput = document.getElementById("pasteHeading")
  const descriptionInput = document.getElementById("pasteDescription")
  let draftTimer = null
  let draftSuspended = false

  function collectDraft() {
    return {
      v: 1,
      at: Date.now(),
      heading: headingInput.value,
      description: descriptionInput ? descriptionInput.value : "",
      customKey: customKeyInput.value,
      prefix: keyPrefixInput.value,
      active: tabs.indexOf(activeTab),
      tabs: tabs.map((tab) => ({ name: tab.name, choice: tabChoice(tab), text: tab.doc.getValue() }))
    }
  }
  const draftHasContent = (d) => !!(d && Array.isArray(d.tabs) && d.tabs.some((t) => t && typeof t.text === "string" && t.text.trim()))

  function readDraft() {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") } catch (e) { return null }
  }
  function saveDraftNow() {
    if (draftSuspended || isSaving) return
    const draft = collectDraft()
    try {
      if (draftHasContent(draft)) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
      else localStorage.removeItem(DRAFT_KEY)
    } catch (e) { /* storage full or blocked */ }
  }
  function scheduleDraft() {
    clearTimeout(draftTimer)
    draftTimer = setTimeout(saveDraftNow, 700)
  }
  function clearDraft() {
    clearTimeout(draftTimer)
    try { localStorage.removeItem(DRAFT_KEY) } catch (e) { /* ignore */ }
  }

  editor.on("change", scheduleDraft)
  ;[headingInput, descriptionInput, customKeyInput, keyPrefixInput].forEach((el) => {
    if (el) el.addEventListener("input", scheduleDraft)
  })
  window.addEventListener("pagehide", saveDraftNow)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveDraftNow() })

  function timeAgo(ms) {
    const mins = Math.round((Date.now() - ms) / 60000)
    if (mins < 1) return "just now"
    if (mins < 60) return `${mins} min ago`
    const hours = Math.round(mins / 60)
    if (hours < 24) return `${hours} h ago`
    return new Date(ms).toLocaleString()
  }

  function showBanner(message, actions) {
    if (!draftBanner) return
    draftBanner.textContent = ""
    const text = document.createElement("span")
    text.className = "draft-banner-text"
    text.textContent = message
    draftBanner.appendChild(text)
    actions.forEach(([label, primary, handler]) => {
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = primary ? "draft-btn draft-btn-primary" : "draft-btn"
      btn.textContent = label
      btn.addEventListener("click", handler)
      draftBanner.appendChild(btn)
    })
    draftBanner.classList.remove("hidden")
  }
  const hideBanner = () => { if (draftBanner) draftBanner.classList.add("hidden") }

  function applyFields(fields) {
    headingInput.value = String(fields.heading || "").slice(0, 40)
    if (descriptionInput) descriptionInput.value = String(fields.description || "").slice(0, 100)
    if (typeof fields.customKey === "string") customKeyInput.value = fields.customKey.slice(0, 40)
    if (typeof fields.prefix === "string") keyPrefixInput.value = fields.prefix.slice(0, 15)
    updateKeyPreview()
  }

  function offerDraft(draft) {
    draftSuspended = true
    const files = draft.tabs.filter((t) => t && typeof t.text === "string")
    const lines = files.reduce((n, t) => n + t.text.split("\n").length, 0)
    const what = files.length > 1 ? `${files.length} files, ${lines} lines` : `${lines} line${lines === 1 ? "" : "s"}`
    showBanner(`Unsaved draft from ${timeAgo(draft.at || Date.now())} (${what}).`, [
      ["Restore", true, () => {
        const typed = tabs.some((t) => t.doc.getValue().trim())
        if (typed && !confirm("Replace what you have typed with the draft?")) return
        applyFields(draft)
        loadTabs(files, draft.active)
        hideBanner()
        draftSuspended = false
        saveDraftNow()
      }],
      ["Discard", false, () => {
        hideBanner()
        draftSuspended = false
        clearDraft()
        saveDraftNow()
        editor.focus()
      }]
    ])
  }

  // ===== EDIT AS NEW (fork from the viewer) =====
  function readFork() {
    try {
      const raw = localStorage.getItem(FORK_KEY)
      localStorage.removeItem(FORK_KEY)
      const fork = raw ? JSON.parse(raw) : null
      if (!fork || !Array.isArray(fork.files) || !fork.files.length) return null
      if (Date.now() - (fork.at || 0) > 10 * 60 * 1000) return null
      return fork
    } catch (e) { return null }
  }

  const fork = readFork()
  if (fork) {
    applyFields({ heading: fork.heading, description: fork.description })
    const multiFork = fork.files.length > 1
    loadTabs(fork.files.map((f) => ({
      name: multiFork ? f.name : "",
      choice: f.language && f.language !== "plaintext" ? f.language : "auto",
      text: String(f.data || "")
    })), 0)
    showBanner(`Editing a copy of ${fork.key || "a paste"}. Saving creates a new paste; the original is unchanged.`, [
      ["OK", true, hideBanner]
    ])
    setTimeout(hideBanner, 8000)
    scheduleDraft()
  } else {
    const draft = readDraft()
    if (draftHasContent(draft)) offerDraft(draft)
  }

  // ===== MARGIN UPDATE =====
  function updateMainPadding() {
    const navbar = document.getElementById("navbar")
    const mc = document.getElementById("mainContent")
    mc.style.paddingTop = navbar.offsetHeight + "px"
  }
  window.addEventListener("load", updateMainPadding)
  window.addEventListener("resize", () => { updateMainPadding() })
  updateMainPadding()
})
