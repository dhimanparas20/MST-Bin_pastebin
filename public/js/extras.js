// Shared by the editor (index.html) and the viewer (paste.html):
//   - "More" menu in the navbar (#moreMenuBtn / #moreMenu, items carry data-action)
//   - light/dark theme (localStorage "mstbin:theme"; <html data-theme="light">)
//   - recent pastes in this browser (localStorage "mstbin:recent", metadata only)
//   - compare (line diff) of the current text with another paste or pasted text
// Menu actions it does not handle itself are re-sent as a "mstbin:action" event
// (detail = action name) for the page script: fold-all, unfold-all, fork.
(function () {
  const THEME_KEY = "mstbin:theme"
  const RECENT_KEY = "mstbin:recent"
  const RECENT_MAX = 30
  const KEY_RE = /^[a-zA-Z0-9_-]{1,56}$/
  const ICON_CLOSE = '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>'

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : fallback
    } catch (e) { return fallback }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)) } catch (e) { /* storage full or blocked */ }
  }

  // ===== Theme =====
  const Theme = {
    get: () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"),
    set(theme) {
      if (theme === "light") document.documentElement.setAttribute("data-theme", "light")
      else document.documentElement.removeAttribute("data-theme")
      try { localStorage.setItem(THEME_KEY, theme) } catch (e) { /* ignore */ }
      document.dispatchEvent(new CustomEvent("mstbin:themechange", { detail: theme }))
    },
    toggle() { Theme.set(Theme.get() === "light" ? "dark" : "light") }
  }
  window.MSTTheme = Theme

  // ===== Recent pastes =====
  const Recent = {
    list() {
      const items = readJSON(RECENT_KEY, [])
      return Array.isArray(items) ? items.filter((i) => i && typeof i.key === "string" && KEY_RE.test(i.key)) : []
    },
    add(entry) {
      if (!entry || !KEY_RE.test(entry.key || "")) return
      const items = Recent.list()
      const old = items.find((i) => i.key === entry.key) || {}
      const merged = {
        key: entry.key,
        heading: String(entry.heading || old.heading || "").slice(0, 40),
        language: String(entry.language || old.language || "plaintext").slice(0, 20),
        files: entry.files || old.files || 1,
        created: !!(old.created || entry.created),
        at: Date.now()
      }
      writeJSON(RECENT_KEY, [merged].concat(items.filter((i) => i.key !== entry.key)).slice(0, RECENT_MAX))
    },
    remove(key) { writeJSON(RECENT_KEY, Recent.list().filter((i) => i.key !== key)) },
    clear() { writeJSON(RECENT_KEY, []) }
  }
  window.MSTRecent = Recent

  // ===== Line diff (Myers) =====
  const DIFF_MAX_EDITS = 2500

  // Returns [{type: "eq"|"del"|"add", text, a, b}] with 1-based line numbers (a: left, b: right).
  function diffLines(leftText, rightText) {
    const a = leftText.split("\n")
    const b = rightText.split("\n")
    let start = 0
    while (start < a.length && start < b.length && a[start] === b[start]) start++
    let endA = a.length
    let endB = b.length
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
    const A = a.slice(start, endA)
    const B = b.slice(start, endB)
    const middle = myers(A, B)

    const ops = []
    for (let i = 0; i < start; i++) ops.push({ type: "eq", text: a[i] })
    middle.forEach((op) => ops.push(op))
    for (let i = endA; i < a.length; i++) ops.push({ type: "eq", text: a[i] })
    let la = 0
    let lb = 0
    ops.forEach((op) => {
      if (op.type !== "add") op.a = ++la
      if (op.type !== "del") op.b = ++lb
    })
    return ops
  }

  function myers(a, b) {
    const N = a.length
    const M = b.length
    if (!N) return b.map((text) => ({ type: "add", text }))
    if (!M) return a.map((text) => ({ type: "del", text }))
    const max = Math.min(N + M, DIFF_MAX_EDITS)
    const offset = max + 1
    const v = new Int32Array(2 * max + 3)
    const trace = []
    let found = -1
    for (let d = 0; d <= max && found < 0; d++) {
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) ? v[offset + k + 1] : v[offset + k - 1] + 1
        let y = x - k
        while (x < N && y < M && a[x] === b[y]) { x++; y++ }
        v[offset + k] = x
        if (x >= N && y >= M) { found = d; break }
      }
      trace.push(v.slice(offset - d, offset + d + 1))
    }
    // Too different to diff line by line within the budget: show a full replace.
    if (found < 0) return a.map((text) => ({ type: "del", text })).concat(b.map((text) => ({ type: "add", text })))

    const ops = []
    let x = N
    let y = M
    for (let d = found; d > 0; d--) {
      const prev = trace[d - 1]
      const at = (k) => prev[k + d - 1]
      const k = x - y
      const prevK = (k === -d || (k !== d && at(k - 1) < at(k + 1))) ? k + 1 : k - 1
      const prevX = at(prevK)
      const prevY = prevX - prevK
      while (x > prevX && y > prevY) { ops.push({ type: "eq", text: a[x - 1] }); x--; y-- }
      if (x === prevX) { ops.push({ type: "add", text: b[y - 1] }); y-- } else { ops.push({ type: "del", text: a[x - 1] }); x-- }
    }
    while (x > 0 && y > 0) { ops.push({ type: "eq", text: a[x - 1] }); x--; y-- }
    return ops.reverse()
  }
  window.MSTDiff = { diffLines }

  // ===== UI (needs the DOM) =====
  document.addEventListener("DOMContentLoaded", () => {
    const ctx = () => window.MSTBinContext || null

    function makeOverlay(id, markup) {
      const overlay = document.createElement("div")
      overlay.id = id
      overlay.className = "bt-overlay"
      overlay.innerHTML = markup
      document.body.appendChild(overlay)
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay || e.target.closest("[data-x-close]")) closeOverlay(overlay)
      })
      return overlay
    }
    let lastOpener = null
    function openOverlay(overlay, opener, focusTarget) {
      lastOpener = opener || document.activeElement
      overlay.classList.add("is-open")
      if (focusTarget) focusTarget.focus()
    }
    function closeOverlay(overlay) {
      overlay.classList.remove("is-open")
      if (lastOpener && typeof lastOpener.focus === "function" && document.contains(lastOpener)) lastOpener.focus()
      lastOpener = null
    }

    // ----- More menu -----
    const menuBtn = document.getElementById("moreMenuBtn")
    const menu = document.getElementById("moreMenu")
    function setMenu(open) {
      if (!menu || !menuBtn) return
      menu.classList.toggle("hidden", !open)
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false")
      if (open) {
        refreshThemeItem()
        const first = menu.querySelector("[role=menuitem]:not(.hidden)")
        if (first) first.focus()
      }
    }
    const menuOpen = () => !!menu && !menu.classList.contains("hidden")
    if (menuBtn && menu) {
      menuBtn.addEventListener("click", (e) => { e.stopPropagation(); setMenu(!menuOpen()) })
      document.addEventListener("click", (e) => {
        if (menuOpen() && !menu.contains(e.target) && e.target !== menuBtn) setMenu(false)
      })
      menu.addEventListener("click", (e) => {
        const item = e.target.closest("[role=menuitem]")
        if (!item) return
        setMenu(false)
        runAction(item.getAttribute("data-action"), menuBtn)
      })
      menu.addEventListener("keydown", (e) => {
        const items = Array.from(menu.querySelectorAll("[role=menuitem]:not(.hidden)"))
        const i = items.indexOf(document.activeElement)
        if (e.key === "ArrowDown") { e.preventDefault(); (items[i + 1] || items[0]).focus() }
        if (e.key === "ArrowUp") { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus() }
      })
    }

    function refreshThemeItem() {
      const label = document.getElementById("themeMenuLabel")
      if (label) label.textContent = Theme.get() === "light" ? "Dark theme" : "Light theme"
    }
    document.addEventListener("mstbin:themechange", refreshThemeItem)

    function runAction(action, opener) {
      if (!action) return
      if (action === "theme") Theme.toggle()
      else if (action === "recent") openRecent(opener)
      else if (action === "compare") openCompare(opener)
      else if (action === "about") { /* the page's own #aboutBtn listener opens it */ }
      else document.dispatchEvent(new CustomEvent("mstbin:action", { detail: action }))
    }
    window.MSTRunAction = runAction

    // ----- Recent pastes dialog -----
    const recentModal = makeOverlay("recentModal", `
      <div class="bt-dialog glassmorphism-modal rounded-xl p-4 sm:p-6 recent-dialog" role="dialog" aria-modal="true" aria-labelledby="recentTitle" tabindex="-1">
        <div class="flex items-center justify-between mb-1">
          <h2 id="recentTitle" class="text-white text-base sm:text-lg font-bold">Recent pastes</h2>
          <button type="button" data-x-close class="text-gray-400 hover:text-white p-1 focus:outline-none" title="Close (Esc)" aria-label="Close">${ICON_CLOSE}</button>
        </div>
        <p class="text-xs text-gray-400 mb-3">Pastes you created or opened in this browser. Stored only on this device.</p>
        <ul id="recentList" class="space-y-2 recent-list"></ul>
        <div class="flex justify-between items-center mt-4">
          <button id="recentClear" type="button" class="text-xs text-red-300 hover:text-red-200 underline">Clear all</button>
          <button type="button" data-x-close class="bg-gray-700 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded text-sm">Close</button>
        </div>
      </div>`)
    const recentList = recentModal.querySelector("#recentList")
    const recentClear = recentModal.querySelector("#recentClear")

    function timeAgo(ms) {
      const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
      if (s < 60) return "just now"
      const m = Math.round(s / 60)
      if (m < 60) return `${m} min ago`
      const h = Math.round(m / 60)
      if (h < 24) return `${h} h ago`
      const d = Math.round(h / 24)
      return d < 30 ? `${d} d ago` : new Date(ms).toLocaleDateString()
    }

    function renderRecent() {
      const items = Recent.list()
      recentList.textContent = ""
      recentClear.classList.toggle("hidden", !items.length)
      if (!items.length) {
        const li = document.createElement("li")
        li.className = "text-sm text-gray-400 py-6 text-center"
        li.textContent = "No recent pastes yet."
        recentList.appendChild(li)
        return
      }
      items.forEach((item) => {
        const li = document.createElement("li")
        li.className = "recent-item rounded-lg flex items-stretch"
        const link = document.createElement("a")
        link.href = "/" + encodeURIComponent(item.key)
        link.className = "flex-1 min-w-0 px-3 py-2 block"
        const top = document.createElement("div")
        top.className = "flex items-center gap-2 flex-wrap"
        const key = document.createElement("code")
        key.className = "text-xs text-gray-200 break-all"
        key.textContent = item.key
        top.appendChild(key)
        const lang = document.createElement("span")
        lang.className = "px-1.5 py-0.5 text-xs font-mono bg-gray-700 text-gray-300 rounded"
        lang.textContent = item.files > 1 ? `${item.files} files` : item.language
        top.appendChild(lang)
        const kind = document.createElement("span")
        kind.className = "px-1.5 py-0.5 text-xs rounded " + (item.created ? "bg-blue-900 text-blue-200" : "bg-gray-800 text-gray-400")
        kind.textContent = item.created ? "created" : "viewed"
        top.appendChild(kind)
        link.appendChild(top)
        const meta = document.createElement("div")
        meta.className = "flex items-center justify-between gap-2 mt-1"
        const title = document.createElement("span")
        title.className = "text-sm text-white truncate"
        title.textContent = item.heading || "Untitled"
        const when = document.createElement("span")
        when.className = "text-xs text-gray-400 whitespace-nowrap"
        when.textContent = timeAgo(item.at || 0)
        meta.appendChild(title)
        meta.appendChild(when)
        link.appendChild(meta)
        li.appendChild(link)
        const del = document.createElement("button")
        del.type = "button"
        del.className = "px-3 text-gray-400 hover:text-red-300 focus:outline-none"
        del.title = "Remove from this list"
        del.setAttribute("aria-label", `Remove ${item.key} from recent pastes`)
        del.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>'
        del.addEventListener("click", () => { Recent.remove(item.key); renderRecent() })
        li.appendChild(del)
        recentList.appendChild(li)
      })
    }
    recentClear.addEventListener("click", () => {
      if (confirm("Clear the recent pastes list on this device? The pastes themselves are not deleted.")) {
        Recent.clear()
        renderRecent()
      }
    })
    function openRecent(opener) {
      renderRecent()
      openOverlay(recentModal, opener, recentModal.querySelector(".bt-dialog"))
    }

    // ----- Compare dialog -----
    const inputClass = "bg-gray-800 text-white rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
    const compareModal = makeOverlay("compareModal", `
      <div class="bt-dialog bt-dialog-wide glassmorphism-modal rounded-xl" role="dialog" aria-modal="true" aria-labelledby="compareTitle" tabindex="-1">
        <div class="bt-header flex items-center gap-2 px-3 sm:px-5 py-3">
          <h2 id="compareTitle" class="text-white text-sm sm:text-lg font-bold flex-1 min-w-0 truncate">Compare</h2>
          <button type="button" data-x-close class="text-gray-400 hover:text-white p-1 focus:outline-none flex-shrink-0" title="Close (Esc)" aria-label="Close">${ICON_CLOSE}</button>
        </div>
        <form id="compareForm" class="px-3 sm:px-5 py-3 space-y-2 compare-form" autocomplete="off">
          <div class="flex gap-4 text-sm text-gray-200" role="radiogroup" aria-label="Compare with">
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="radio" name="cmpSource" value="paste" checked> Another paste</label>
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="radio" name="cmpSource" value="text"> Pasted text</label>
          </div>
          <div id="cmpPasteRow" class="flex flex-wrap gap-2 items-center">
            <input id="cmpKey" type="text" maxlength="56" placeholder="paste ID or link" class="flex-1 min-w-0 ${inputClass}" aria-label="Paste ID to compare with">
            <input id="cmpPassword" type="password" maxlength="128" placeholder="password" class="hidden w-36 ${inputClass}" aria-label="Password of the other paste">
            <select id="cmpFile" class="hidden ${inputClass}" aria-label="File of the other paste"></select>
          </div>
          <textarea id="cmpText" rows="5" class="hidden w-full font-mono ${inputClass}" placeholder="Paste the text to compare with" aria-label="Text to compare with"></textarea>
          <div class="flex flex-wrap items-center gap-3">
            <button type="submit" class="bg-blue-500 hover:bg-blue-600 disabled:opacity-60 text-white font-bold py-1.5 px-4 rounded text-sm">Compare</button>
            <label class="flex items-center gap-1.5 text-xs text-gray-300 cursor-pointer"><input id="cmpChangesOnly" type="checkbox" checked> Changes only</label>
            <span id="cmpStats" class="text-xs text-gray-300"></span>
          </div>
          <p id="cmpNote" class="text-xs text-gray-400">Opening another paste counts as a view of it (a view-once paste is used up).</p>
          <p id="cmpError" class="text-xs text-red-300 hidden" role="alert"></p>
        </form>
        <div class="bt-scroll compare-scroll"><div id="cmpResult" class="diff-view"></div></div>
      </div>`)
    const cmpForm = compareModal.querySelector("#compareForm")
    const cmpKey = compareModal.querySelector("#cmpKey")
    const cmpPassword = compareModal.querySelector("#cmpPassword")
    const cmpFile = compareModal.querySelector("#cmpFile")
    const cmpText = compareModal.querySelector("#cmpText")
    const cmpPasteRow = compareModal.querySelector("#cmpPasteRow")
    const cmpNote = compareModal.querySelector("#cmpNote")
    const cmpError = compareModal.querySelector("#cmpError")
    const cmpStats = compareModal.querySelector("#cmpStats")
    const cmpResult = compareModal.querySelector("#cmpResult")
    const cmpChangesOnly = compareModal.querySelector("#cmpChangesOnly")
    const cmpTitle = compareModal.querySelector("#compareTitle")
    const cmpSubmit = cmpForm.querySelector("button[type=submit]")
    let otherFiles = null
    let otherKey = ""
    let lastOps = null

    const source = () => cmpForm.querySelector("input[name=cmpSource]:checked").value
    function syncSource() {
      const text = source() === "text"
      cmpPasteRow.classList.toggle("hidden", text)
      cmpNote.classList.toggle("hidden", text)
      cmpText.classList.toggle("hidden", !text)
      ;(text ? cmpText : cmpKey).focus()
    }
    cmpForm.querySelectorAll("input[name=cmpSource]").forEach((r) => r.addEventListener("change", syncSource))

    function showError(message) {
      cmpError.textContent = message
      cmpError.classList.toggle("hidden", !message)
    }

    function keyFromInput(value) {
      let v = value.trim()
      try {
        if (/^https?:\/\//i.test(v)) v = new URL(v).pathname.replace(/^\/+/, "").split("/")[0]
      } catch (e) { /* not a URL */ }
      return decodeURIComponent(v).replace(/\s+/g, "-")
    }

    function cell(tag, className, text) {
      const el = document.createElement(tag)
      if (className) el.className = className
      if (text !== undefined) el.textContent = text
      return el
    }

    function renderDiff() {
      cmpResult.textContent = ""
      if (!lastOps) return
      const changed = lastOps.map((op) => op.type !== "eq")
      const adds = lastOps.filter((op) => op.type === "add").length
      const dels = lastOps.filter((op) => op.type === "del").length
      cmpStats.textContent = adds || dels ? `−${dels} line${dels === 1 ? "" : "s"} only here · +${adds} only in the other` : "No differences"
      if (!adds && !dels) {
        cmpResult.appendChild(cell("p", "text-sm text-green-300 p-2", "The two texts are identical."))
        return
      }
      const CONTEXT = 3
      const show = lastOps.map((op, i) => {
        if (!cmpChangesOnly.checked || changed[i]) return true
        for (let j = Math.max(0, i - CONTEXT); j <= Math.min(lastOps.length - 1, i + CONTEXT); j++) if (changed[j]) return true
        return false
      })
      const table = cell("table", "diff-table")
      const tbody = document.createElement("tbody")
      let skipping = 0
      const flushSkip = () => {
        if (!skipping) return
        const tr = cell("tr", "diff-skip")
        const td = cell("td", "", `⋯ ${skipping} unchanged line${skipping === 1 ? "" : "s"}`)
        td.colSpan = 4
        tr.appendChild(td)
        tbody.appendChild(tr)
        skipping = 0
      }
      lastOps.forEach((op, i) => {
        if (!show[i]) { skipping++; return }
        flushSkip()
        const tr = cell("tr", "diff-" + op.type)
        tr.appendChild(cell("td", "diff-num", op.a ? String(op.a) : ""))
        tr.appendChild(cell("td", "diff-num", op.b ? String(op.b) : ""))
        tr.appendChild(cell("td", "diff-sign", op.type === "add" ? "+" : op.type === "del" ? "−" : ""))
        tr.appendChild(cell("td", "diff-text", op.text))
        tbody.appendChild(tr)
      })
      flushSkip()
      table.appendChild(tbody)
      cmpResult.appendChild(table)
    }
    cmpChangesOnly.addEventListener("change", renderDiff)

    function compareWith(otherText, label) {
      const c = ctx()
      const mine = c ? c.getText() : ""
      lastOps = window.MSTDiff.diffLines(mine, otherText)
      cmpTitle.textContent = `Compare: this paste ↔ ${label}`
      renderDiff()
    }

    function fillFileSelect(files) {
      cmpFile.textContent = ""
      files.forEach((f, i) => {
        const opt = document.createElement("option")
        opt.value = String(i)
        opt.textContent = `${f.name} (${f.language})`
        cmpFile.appendChild(opt)
      })
      const c = ctx()
      const mine = c && c.getFileName ? c.getFileName() : ""
      const same = files.findIndex((f) => f.name === mine)
      cmpFile.value = String(same >= 0 ? same : 0)
      cmpFile.classList.remove("hidden")
    }
    cmpFile.addEventListener("change", () => {
      if (otherFiles) compareWith(otherFiles[+cmpFile.value].data, `${otherKey} / ${otherFiles[+cmpFile.value].name}`)
    })

    cmpForm.addEventListener("submit", async (e) => {
      e.preventDefault()
      showError("")
      const c = ctx()
      if (!c || !c.ready()) { showError("Unlock this paste first."); return }
      if (source() === "text") {
        compareWith(cmpText.value, "pasted text")
        return
      }
      const key = keyFromInput(cmpKey.value)
      if (!KEY_RE.test(key)) { showError("Enter a valid paste ID."); return }
      cmpSubmit.disabled = true
      try {
        const res = await fetch("/api/access/" + encodeURIComponent(key), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cmpPassword.value ? { password: cmpPassword.value } : {})
        })
        const data = await res.json().catch(() => ({}))
        if (res.status === 403) {
          cmpPassword.classList.remove("hidden")
          showError(cmpPassword.value ? "Incorrect password." : "That paste is password protected. Enter its password.")
          cmpPassword.focus()
          return
        }
        if (!res.ok || !data.ok) { showError(data.error || "Could not load that paste."); return }
        otherKey = key
        if (data.files && data.files.length > 1) {
          otherFiles = data.files
          fillFileSelect(otherFiles)
          compareWith(otherFiles[+cmpFile.value].data, `${key} / ${otherFiles[+cmpFile.value].name}`)
        } else {
          otherFiles = null
          cmpFile.classList.add("hidden")
          compareWith(data.paste || "", key)
        }
      } catch (err) {
        showError("Network error. Try again.")
      } finally {
        cmpSubmit.disabled = false
      }
    })

    function openCompare(opener) {
      const c = ctx()
      if (!c || !c.ready()) { alert("Unlock this paste first."); return }
      showError("")
      openOverlay(compareModal, opener, null)
      syncSource()
    }

    // Esc closes only the topmost of these dialogs (capture phase, like bin-tools.js).
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return
      const open = [compareModal, recentModal].find((o) => o.classList.contains("is-open"))
      if (open) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeOverlay(open)
        return
      }
      if (menuOpen()) {
        e.preventDefault()
        e.stopImmediatePropagation()
        setMenu(false)
        if (menuBtn) menuBtn.focus()
      }
    }, true)

    refreshThemeItem()
  })
})()
