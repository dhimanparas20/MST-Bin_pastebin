/* MST Bin find / replace bar for the editor (PyCharm style).
   MSTFindBar.attach(editor, container) -> { open(replace), close(), next(), prev(), isOpen() }
   Options: Cc match case, W whole words, .* regular expression, AA preserve case.
   Replace uses $1, $&, $<name>, \n, \t in regex mode; plain text otherwise. */
(function (root) {
  "use strict"

  const MAX_MATCHES = 20000
  const MAX_MARKS = 1500
  const STORE = "mstbin:find"

  function attach(editor, container) {
    const state = { case: false, word: false, regex: false, preserve: false }
    try { Object.assign(state, JSON.parse(localStorage.getItem(STORE) || "{}")) } catch (e) { /* ignore */ }

    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n }
    const btn = (cls, text, title) => { const b = el("button", cls, text); b.type = "button"; b.title = title; b.setAttribute("aria-label", title); return b }

    const bar = el("div", "find-bar")
    bar.setAttribute("role", "search")
    bar.hidden = true
    const row1 = el("div", "find-row")
    const toggle = btn("find-btn find-toggle", "›", "Show replace")
    toggle.setAttribute("aria-expanded", "false")
    const findInput = el("input", "find-input")
    findInput.type = "text"
    findInput.placeholder = "Search"
    findInput.setAttribute("aria-label", "Search")
    findInput.spellcheck = false
    const optCase = btn("find-btn find-opt", "Cc", "Match case (Alt+C)")
    const optWord = btn("find-btn find-opt", "W", "Whole words (Alt+W)")
    const optRegex = btn("find-btn find-opt", ".*", "Regular expression (Alt+X)")
    const count = el("span", "find-count", "")
    count.setAttribute("role", "status")
    const prevBtn = btn("find-btn", "↑", "Previous match (Shift+Enter)")
    const nextBtn = btn("find-btn", "↓", "Next match (Enter)")
    const closeBtn = btn("find-btn", "✕", "Close (Esc)")
    row1.append(toggle, findInput, optCase, optWord, optRegex, count, prevBtn, nextBtn, closeBtn)

    const row2 = el("div", "find-row find-replace-row")
    const replaceInput = el("input", "find-input")
    replaceInput.type = "text"
    replaceInput.placeholder = "Replace"
    replaceInput.setAttribute("aria-label", "Replace with")
    replaceInput.spellcheck = false
    const optPreserve = btn("find-btn find-opt", "AA", "Preserve case")
    const replaceBtn = btn("find-btn find-action", "Replace", "Replace this match (Enter)")
    const replaceAllBtn = btn("find-btn find-action", "Replace all", "Replace all matches (Ctrl+Alt+Enter)")
    row2.append(replaceInput, optPreserve, replaceBtn, replaceAllBtn)
    bar.append(row1, row2)
    // Docked above the editor (a flex item) so it pushes the code down instead of covering it.
    container.parentNode.insertBefore(bar, container)

    let matches = []
    let current = -1
    let marks = []
    let currentMark = null
    let scrollbar = null
    let open = false
    let timer = null
    let capped = false

    const opts = [[optCase, "case"], [optWord, "word"], [optRegex, "regex"], [optPreserve, "preserve"]]
    function syncOpts() {
      opts.forEach(([b, k]) => { b.classList.toggle("is-on", !!state[k]); b.setAttribute("aria-pressed", state[k] ? "true" : "false") })
    }
    function saveOpts() { try { localStorage.setItem(STORE, JSON.stringify(state)) } catch (e) { /* ignore */ } }
    opts.forEach(([b, k]) => b.addEventListener("click", () => { state[k] = !state[k]; saveOpts(); syncOpts(); if (k !== "preserve") update(true); findInput.focus() }))
    syncOpts()

    function buildRegex() {
      const q = findInput.value
      if (!q) return null
      let src = state.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      if (state.word) src = "\\b(?:" + src + ")\\b"
      try { return new RegExp(src, "gm" + (state.case ? "" : "i")) } catch (e) { return { error: e.message } }
    }

    function clearMarks() {
      marks.forEach((m) => m.clear())
      marks = []
      if (currentMark) { currentMark.clear(); currentMark = null }
      if (scrollbar) { scrollbar.clear(); scrollbar = null }
    }

    function computeMatches(re) {
      const text = editor.getValue()
      const out = []
      capped = false
      re.lastIndex = 0
      let m
      while ((m = re.exec(text))) {
        if (m[0] === "") { re.lastIndex++; continue }
        out.push({ s: m.index, e: m.index + m[0].length, m })
        if (out.length >= MAX_MATCHES) { capped = true; break }
      }
      return out
    }

    function setCount(text, bad) {
      count.textContent = text
      count.classList.toggle("is-bad", !!bad)
      findInput.classList.toggle("is-bad", !!bad)
    }

    function showCurrent(scroll) {
      if (currentMark) { currentMark.clear(); currentMark = null }
      if (current < 0 || !matches[current]) return
      const mt = matches[current]
      const from = editor.posFromIndex(mt.s)
      const to = editor.posFromIndex(mt.e)
      currentMark = editor.markText(from, to, { className: "cm-find-current", inclusiveLeft: false, inclusiveRight: false })
      if (scroll) editor.scrollIntoView({ from, to }, 110)
      setCount(`${current + 1} of ${matches.length}${capped ? "+" : ""}`)
    }

    // pick = "cursor": nearest match at or after the caret; "keep": keep the current one when still valid.
    function update(pick) {
      clearTimeout(timer)
      clearMarks()
      matches = []
      const re = buildRegex()
      if (!re) { current = -1; setCount(""); return }
      if (re.error) { current = -1; setCount("Invalid regex", true); return }
      matches = computeMatches(re)
      if (!matches.length) { current = -1; setCount("0 results", findInput.value.length > 0); return }
      setCount(`${matches.length}${capped ? "+" : ""} results`)
      matches.slice(0, MAX_MARKS).forEach((mt) => {
        marks.push(editor.markText(editor.posFromIndex(mt.s), editor.posFromIndex(mt.e), { className: "cm-find-match" }))
      })
      try {
        const plain = new RegExp(re.source, re.flags.replace("g", ""))
        if (editor.showMatchesOnScrollbar) scrollbar = editor.showMatchesOnScrollbar(plain, false, "cm-find-scroll")
      } catch (e) { /* scrollbar marks are optional */ }
      if (pick === "cursor" || current < 0 || current >= matches.length) {
        const at = editor.indexFromPos(editor.getCursor("from"))
        let idx = matches.findIndex((mt) => mt.s >= at)
        if (idx < 0) idx = 0
        current = idx
      }
      showCurrent(pick === "cursor")
    }

    function scheduleUpdate() { clearTimeout(timer); timer = setTimeout(() => update("keep"), 180) }

    function go(dir) {
      if (!matches.length) { update("cursor"); return }
      if (current < 0) current = dir > 0 ? 0 : matches.length - 1
      else current = (current + dir + matches.length) % matches.length
      showCurrent(true)
    }

    function expand(m) {
      const rep = replaceInput.value
      let out
      if (!state.regex) out = rep
      else {
        out = rep.replace(/\\([nrt\\])|\$(\$|&|<(\w+)>|\d{1,2})/g, (all, esc, g, named) => {
          if (esc) return { n: "\n", r: "\r", t: "\t", "\\": "\\" }[esc]
          if (g === "$") return "$"
          if (g === "&") return m[0]
          if (named) return (m.groups && m.groups[named]) || ""
          return m[Number(g)] !== undefined ? m[Number(g)] : ""
        })
      }
      if (state.preserve) {
        const src = m[0]
        if (src && src === src.toUpperCase() && src !== src.toLowerCase()) out = out.toUpperCase()
        else if (src && src === src.toLowerCase() && src !== src.toUpperCase()) out = out.toLowerCase()
        else if (/^[A-Z][a-z]/.test(src)) out = out.charAt(0).toUpperCase() + out.slice(1)
      }
      return out
    }

    function replaceOne() {
      if (!matches.length) { update("cursor"); return }
      if (current < 0) current = 0
      const mt = matches[current]
      const text = expand(mt.m)
      const from = editor.posFromIndex(mt.s)
      const to = editor.posFromIndex(mt.e)
      editor.replaceRange(text, from, to, "+replace")
      editor.setCursor(editor.posFromIndex(mt.s + text.length))
      current = -1
      update("cursor")
    }

    function replaceAll() {
      const re = buildRegex()
      if (!re || re.error) return
      const list = computeMatches(re)
      if (!list.length) return
      editor.operation(() => {
        for (let i = list.length - 1; i >= 0; i--) {
          const mt = list[i]
          editor.replaceRange(expand(mt.m), editor.posFromIndex(mt.s), editor.posFromIndex(mt.e), "+replace")
        }
      })
      current = -1
      update("cursor")
      setCount(`Replaced ${list.length}${capped ? "+" : ""}`)
    }

    function setReplaceMode(on) {
      bar.classList.toggle("is-replace", on)
      if (open) editor.refresh()
      toggle.setAttribute("aria-expanded", on ? "true" : "false")
      toggle.textContent = on ? "⌄" : "›"
      toggle.title = on ? "Hide replace" : "Show replace"
    }

    function openBar(replaceMode) {
      const sel = editor.getSelection()
      if (sel && sel.length <= 200 && !/\n/.test(sel)) findInput.value = sel
      open = true
      bar.hidden = false
      editor.refresh()
      if (replaceMode !== undefined) setReplaceMode(!!replaceMode)
      findInput.focus()
      findInput.select()
      current = -1
      update("cursor")
      if (replaceMode && findInput.value) { replaceInput.focus(); replaceInput.select() }
    }

    function closeBar() {
      if (!open) return
      open = false
      bar.hidden = true
      editor.refresh()
      const mt = current >= 0 ? matches[current] : null
      clearMarks()
      if (mt) editor.setSelection(editor.posFromIndex(mt.s), editor.posFromIndex(mt.e))
      matches = []
      current = -1
      editor.focus()
    }

    toggle.addEventListener("click", () => { setReplaceMode(!bar.classList.contains("is-replace")); (bar.classList.contains("is-replace") ? replaceInput : findInput).focus() })
    nextBtn.addEventListener("click", () => go(1))
    prevBtn.addEventListener("click", () => go(-1))
    closeBtn.addEventListener("click", closeBar)
    replaceBtn.addEventListener("click", replaceOne)
    replaceAllBtn.addEventListener("click", replaceAll)
    findInput.addEventListener("input", () => { current = -1; update("cursor") })

    function onKey(e) {
      const alt = e.altKey && !e.ctrlKey && !e.metaKey
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeBar(); return }
      if (alt && /^[cwx]$/i.test(e.key)) {
        e.preventDefault()
        const k = { c: "case", w: "word", x: "regex" }[e.key.toLowerCase()]
        state[k] = !state[k]; saveOpts(); syncOpts(); update("keep")
        return
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.altKey) { e.preventDefault(); replaceAll(); return }
      if (e.key === "Enter") {
        e.preventDefault()
        if (e.target === replaceInput) replaceOne()
        else go(e.shiftKey ? -1 : 1)
        return
      }
      if (e.key === "F3") { e.preventDefault(); go(e.shiftKey ? -1 : 1) }
    }
    bar.addEventListener("keydown", onKey)

    editor.on("change", () => { if (open) scheduleUpdate() })
    editor.on("swapDoc", () => { if (open) { current = -1; update("cursor") } })

    // Ctrl+Shift+F / Ctrl+Shift+H from anywhere on the page (outside the editor's own key map).
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key.toLowerCase()
      const inEditor = editor.getWrapperElement().contains(e.target) || bar.contains(e.target)
      if (inEditor) return
      if (e.shiftKey && (k === "f" || k === "h")) { e.preventDefault(); openBar(k === "h") }
    })

    return {
      open: openBar,
      close: closeBar,
      next: () => (open ? go(1) : openBar(false)),
      prev: () => (open ? go(-1) : openBar(false)),
      isOpen: () => open
    }
  }

  root.MSTFindBar = { attach }
})(typeof window !== "undefined" ? window : globalThis)
