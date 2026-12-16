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
    nginx: "text/x-nginx-conf"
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
    nginx: "https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/nginx/nginx.min.js"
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

  const editor = CodeMirror.fromTextArea(pasteArea, {
    lineNumbers: true, theme: "monokai", mode: null,
    lineWrapping: wordWrap.checked, viewportMargin: 100,
    tabSize: 4, indentUnit: 4, indentWithTabs: false, autofocus: true,
    smartIndent: true, matchBrackets: true,
    gutters: ["CodeMirror-linenumbers", "CodeMirror-foldgutter"],
    foldGutter: { rangeFinder: foldRange },
    hintOptions: { completeSingle: false },
    extraKeys: {
      "Ctrl-Space": "autocomplete", "Cmd-Space": "autocomplete",
      "Shift-Ctrl-K": "deleteLine", "Shift-Cmd-K": "deleteLine",
      "Ctrl-/": "toggleComment", "Cmd-/": "toggleComment"
    }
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

  function detectLanguage(code) {
    if (!code || !code.trim()) return null
    const sample = code.substring(0, 5000)
    if (markdownSignals(sample) >= 3) return "markdown"
    const result = hljs.highlightAuto(sample)
    if (result.relevance >= 3 && result.language) {
      const lang = HLJS_ALIAS_MAP[result.language] || result.language
      if (MODE_MAP.hasOwnProperty(lang)) return lang
    }
    return null
  }

  async function setEditorMode(language) {
    effectiveLanguage = language
    document.dispatchEvent(new Event("mstbin:languagechange"))
    const label = languageSelect.querySelector(`option[value="${language}"]`).textContent
    languageStatus.textContent = currentLanguage === "auto"
      ? (language === "plaintext" ? "Auto-detecting as you type" : `Detected: ${label}`)
      : `Live highlighting: ${label}`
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
    const detected = detectLanguage(code)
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

  autoDetectAndSwitch()

  // Read by bin-tools.js (download + markdown preview).
  window.MSTBinContext = {
    ready: () => true,
    getText: () => editor.getValue(),
    getLanguage: () => effectiveLanguage,
    resolveLanguage: () => (currentLanguage === "auto" ? (detectLanguage(editor.getValue()) || "plaintext") : currentLanguage),
    getTitle: () => (document.getElementById("pasteHeading").value || "").trim(),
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
  function savePaste() {
    if (isSaving) return
    const data = editor.getValue()
    const headingInput = document.getElementById("pasteHeading")
    const descriptionInput = document.getElementById("pasteDescription")
    let heading = headingInput.value.trim().slice(0, 40)
    const description = (descriptionInput ? descriptionInput.value.trim() : "").slice(0, 100)
    let customKey = customKeyInput.value.trim()
    const prefix = normalizePrefix(keyPrefixInput.value)

    if (!data.trim()) { alert("Please enter some text before saving."); return }
    if (!heading) heading = "My Paste"

    if (customKey) {
      customKey = customKey.replace(/\s+/g, "-")
      customKeyInput.value = customKey
      if (!/^[a-zA-Z0-9_-]{4,40}$/.test(customKey)) { alert("Custom key must be 4-40 characters (a-z, A-Z, 0-9, -, _)"); return }
    }
    if (prefix && !PREFIX_RE.test(prefix)) { alert("Prefix must be 1-15 characters (a-z, A-Z, 0-9, -)"); return }

    let lang = currentLanguage
    if (lang === "auto") { const detected = detectLanguage(data); lang = detected || "plaintext" }

    const body = { data, heading, language: lang }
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
