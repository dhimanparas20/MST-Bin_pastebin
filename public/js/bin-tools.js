// Download + markdown preview, shared by the editor (index.html) and viewer (paste.html).
//
// Pages expose their content through window.MSTBinContext:
//   ready()            -> bool, false while the paste is still locked
//   getText()          -> current paste text
//   getLanguage()      -> cached effective language (cheap; drives button visibility)
//   resolveLanguage()  -> optional, fresh effective language (used when an action runs)
//   getTitle()         -> title used as the default file name
//   getKey()           -> paste ID (fallback file name)
// and fire "mstbin:languagechange" on document when the language changes.
// Buttons opt in with data-bin-action="download" | "preview".
document.addEventListener("DOMContentLoaded", () => {
  const buttons = (action) => Array.from(document.querySelectorAll(`[data-bin-action="${action}"]`))
  if (!buttons("download").length && !buttons("preview").length) return

  // Internal language name -> file extension ("" = no extension, e.g. Dockerfile).
  const EXTENSIONS = {
    plaintext: "txt", python: "py", javascript: "js", typescript: "ts", html: "html",
    css: "css", json: "json", bash: "sh", c: "c", cpp: "cpp", csharp: "cs", java: "java",
    go: "go", rust: "rs", sql: "sql", yaml: "yaml", xml: "xml", markdown: "md", php: "php",
    ruby: "rb", kotlin: "kt", swift: "swift", lua: "lua", perl: "pl", dockerfile: "", nginx: "conf"
  }
  const COMMON_EXTENSIONS = [
    "txt", "md", "py", "js", "ts", "html", "css", "json", "sh", "c", "cpp", "cs", "java", "go",
    "rs", "sql", "yaml", "yml", "xml", "php", "rb", "kt", "swift", "lua", "pl", "conf", "log",
    "csv", "ini", "env"
  ]
  const PDF_LIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"
  const ICON_CLOSE = '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>'

  const ctx = () => window.MSTBinContext || null
  const isReady = () => { const c = ctx(); return !!(c && c.ready()) }
  const hasKnownExtension = (lang) => !!lang && lang !== "plaintext" && Object.prototype.hasOwnProperty.call(EXTENSIONS, lang)

  const sanitizeName = (value) => value
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/^\.+/, "")
    .slice(0, 100)
  const sanitizeExtension = (value) => value.replace(/^\.+/, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)

  function buildFilename(name, ext) {
    let base = sanitizeName(name.trim()) || "paste"
    const cleanExt = sanitizeExtension(ext)
    if (cleanExt && base.toLowerCase().endsWith("." + cleanExt)) base = base.slice(0, -(cleanExt.length + 1)) || "paste"
    return cleanExt ? `${base}.${cleanExt}` : base
  }

  function saveBlob(content, filename, type) {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.rel = "noopener"
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function makeOverlay(id, markup) {
    const overlay = document.createElement("div")
    overlay.id = id
    overlay.className = "bt-overlay"
    overlay.innerHTML = markup
    document.body.appendChild(overlay)
    return overlay
  }

  // ===== Download modal =====
  const inputClass = "bg-gray-800 text-white rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
  const downloadModal = makeOverlay("downloadModal", `
    <form class="bt-dialog glassmorphism-modal rounded-xl p-4 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="downloadTitle" tabindex="-1" autocomplete="off">
      <div class="flex items-center justify-between mb-3">
        <h2 id="downloadTitle" class="text-white text-base sm:text-lg font-bold">Download paste</h2>
        <button type="button" data-bt-close class="text-gray-400 hover:text-white p-1 focus:outline-none" title="Close (Esc)" aria-label="Close">${ICON_CLOSE}</button>
      </div>
      <label for="downloadName" class="block text-xs text-gray-400 mb-1 ml-1">File name</label>
      <input id="downloadName" type="text" maxlength="100" class="w-full ${inputClass} mb-3">
      <label for="downloadExt" class="block text-xs text-gray-400 mb-1 ml-1">Extension</label>
      <div class="flex items-center gap-2">
        <span class="text-gray-400 text-lg leading-none" aria-hidden="true">.</span>
        <input id="downloadExt" type="text" maxlength="10" list="downloadExtList" placeholder="txt" class="flex-1 min-w-0 ${inputClass}">
        <datalist id="downloadExtList">${COMMON_EXTENSIONS.map((e) => `<option value="${e}"></option>`).join("")}</datalist>
      </div>
      <p id="downloadNote" class="text-xs text-gray-400 mt-2 ml-1"></p>
      <p class="text-xs text-gray-300 mt-3 ml-1 break-all">Saves as: <code id="downloadResult" class="text-gray-100"></code></p>
      <div class="flex justify-end gap-2 mt-4">
        <button type="button" data-bt-close class="bg-gray-700 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded text-sm">Cancel</button>
        <button type="submit" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded text-sm">Download</button>
      </div>
    </form>`)
  const downloadForm = downloadModal.querySelector("form")
  const downloadName = downloadModal.querySelector("#downloadName")
  const downloadExt = downloadModal.querySelector("#downloadExt")
  const downloadNote = downloadModal.querySelector("#downloadNote")
  const downloadResult = downloadModal.querySelector("#downloadResult")
  let downloadText = ""

  function updateDownloadResult() {
    downloadResult.textContent = buildFilename(downloadName.value, downloadExt.value)
  }
  downloadName.addEventListener("input", updateDownloadResult)
  downloadExt.addEventListener("input", updateDownloadResult)

  function openDownload(opener) {
    const c = ctx()
    if (!c || !c.ready()) return
    const text = c.getText()
    if (!text || !text.trim()) { alert("There is nothing to download yet."); return }
    const lang = (c.resolveLanguage || c.getLanguage)()
    downloadText = text
    if (hasKnownExtension(lang)) {
      downloadExt.value = EXTENSIONS[lang]
      downloadNote.textContent = "Extension picked from the paste language. Change it if you need something else."
    } else {
      downloadExt.value = "txt"
      downloadNote.textContent = "Language not detected, so choose the extension yourself."
    }
    downloadName.value = lang === "dockerfile" ? "Dockerfile" : (c.getTitle() || c.getKey() || "paste")
    updateDownloadResult()
    openOverlay(downloadModal, opener, downloadName)
    downloadName.select()
  }

  downloadForm.addEventListener("submit", (e) => {
    e.preventDefault()
    const filename = buildFilename(downloadName.value, downloadExt.value)
    saveBlob(downloadText, filename, "text/plain;charset=utf-8")
    closeOverlay(downloadModal)
  })

  // ===== Markdown preview modal =====
  const previewModal = makeOverlay("mdPreviewModal", `
    <div class="bt-dialog bt-dialog-wide glassmorphism-modal rounded-xl" role="dialog" aria-modal="true" aria-labelledby="mdPreviewTitle" tabindex="-1">
      <div class="bt-header flex items-center gap-2 px-3 sm:px-5 py-3">
        <h2 id="mdPreviewTitle" class="text-white text-sm sm:text-lg font-bold truncate flex-1 min-w-0">Markdown preview</h2>
        <button id="mdPdfBtn" type="button" class="bg-blue-500 hover:bg-blue-600 disabled:opacity-60 text-white font-bold py-1.5 px-3 rounded text-xs sm:text-sm whitespace-nowrap flex-shrink-0">Download PDF</button>
        <button type="button" data-bt-close class="text-gray-400 hover:text-white p-1 focus:outline-none flex-shrink-0" title="Close (Esc)" aria-label="Close">${ICON_CLOSE}</button>
      </div>
      <p id="mdPreviewStatus" class="text-xs text-red-300 px-3 sm:px-5 hidden" role="status"></p>
      <div class="bt-scroll"><div id="mdPreviewBody" class="md-content md-body"></div></div>
    </div>`)
  const previewTitle = previewModal.querySelector("#mdPreviewTitle")
  const previewBody = previewModal.querySelector("#mdPreviewBody")
  const previewStatus = previewModal.querySelector("#mdPreviewStatus")
  const pdfBtn = previewModal.querySelector("#mdPdfBtn")
  let renderedHtml = ""
  let previewName = "markdown"
  let sanitizerReady = false

  function renderMarkdown(text) {
    if (!sanitizerReady) {
      // Links open in a new tab; images never send a referrer.
      DOMPurify.addHook("afterSanitizeAttributes", (node) => {
        if (node.tagName === "A" && node.getAttribute("href")) {
          node.setAttribute("target", "_blank")
          node.setAttribute("rel", "noopener noreferrer")
        }
        if (node.tagName === "IMG") node.setAttribute("referrerpolicy", "no-referrer")
      })
      sanitizerReady = true
    }
    return DOMPurify.sanitize(marked.parse(text, { gfm: true, async: false }))
  }

  function showPreviewStatus(message) {
    previewStatus.textContent = message
    previewStatus.classList.toggle("hidden", !message)
  }

  function openPreview(opener) {
    const c = ctx()
    if (!c || !c.ready()) return
    const text = c.getText()
    if (!text || !text.trim()) { alert("There is nothing to preview yet."); return }
    if (typeof marked === "undefined" || typeof DOMPurify === "undefined") {
      alert("The markdown renderer failed to load. Check your connection and reload the page.")
      return
    }
    renderedHtml = renderMarkdown(text)
    previewBody.innerHTML = renderedHtml
    if (typeof hljs !== "undefined") {
      previewBody.querySelectorAll("pre code").forEach((block) => {
        try { hljs.highlightElement(block) } catch (error) { /* unknown language: leave plain */ }
      })
    }
    previewName = c.getTitle() || c.getKey() || "markdown"
    previewTitle.textContent = c.getTitle() || "Markdown preview"
    showPreviewStatus("")
    openOverlay(previewModal, opener, previewModal.querySelector(".bt-dialog"))
    previewModal.querySelector(".bt-scroll").scrollTop = 0
  }

  let pdfLoad = null
  function ensurePdfLib() {
    if (window.html2pdf) return Promise.resolve()
    if (!pdfLoad) {
      pdfLoad = new Promise((resolve, reject) => {
        const script = document.createElement("script")
        script.src = PDF_LIB_URL
        script.onload = () => (window.html2pdf ? resolve() : reject(new Error("PDF library unavailable")))
        script.onerror = () => { script.remove(); reject(new Error("PDF library failed to load")) }
        document.head.appendChild(script)
      }).catch((error) => { pdfLoad = null; throw error })
    }
    return pdfLoad
  }

  async function downloadPdf() {
    if (!renderedHtml || pdfBtn.disabled) return
    const label = pdfBtn.textContent
    pdfBtn.disabled = true
    pdfBtn.textContent = "Preparing PDF..."
    showPreviewStatus("")
    // html2pdf clones the element it is given; the off-screen wrapper keeps it laid out but invisible.
    const wrapper = document.createElement("div")
    wrapper.className = "md-pdf-stage"
    const holder = document.createElement("div")
    holder.className = "md-content md-pdf"
    holder.innerHTML = renderedHtml
    wrapper.appendChild(holder)
    document.body.appendChild(wrapper)
    try {
      await ensurePdfLib()
      const scale = holder.scrollHeight > 12000 ? 1 : 2
      await window.html2pdf().set({
        margin: [12, 12, 12, 12],
        filename: buildFilename(previewName, "pdf"),
        image: { type: "jpeg", quality: 0.95 },
        html2canvas: { scale, useCORS: true, backgroundColor: "#ffffff", logging: false },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: ["pre", "blockquote", "img", "tr", "h1", "h2", "h3"] }
      }).from(holder).save()
    } catch (error) {
      showPreviewStatus("Could not create the PDF. Check your connection and try again.")
    } finally {
      wrapper.remove()
      pdfBtn.disabled = false
      pdfBtn.textContent = label
    }
  }
  pdfBtn.addEventListener("click", downloadPdf)

  // ===== Overlay helpers =====
  let lastOpener = null
  function openOverlay(overlay, opener, focusTarget) {
    lastOpener = opener || document.activeElement
    overlay.classList.add("is-open")
    if (focusTarget) focusTarget.focus()
  }
  function closeOverlay(overlay) {
    overlay.classList.remove("is-open")
    if (lastOpener && typeof lastOpener.focus === "function") lastOpener.focus()
    lastOpener = null
  }

  ;[downloadModal, previewModal].forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.closest("[data-bt-close]")) closeOverlay(overlay)
    })
  })

  // Capture phase so Esc closes only this dialog and not the page's own handlers.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return
    const open = [downloadModal, previewModal].find((overlay) => overlay.classList.contains("is-open"))
    if (!open) return
    e.preventDefault()
    e.stopImmediatePropagation()
    closeOverlay(open)
  }, true)

  // ===== Buttons =====
  buttons("download").forEach((btn) => btn.addEventListener("click", () => openDownload(btn)))
  buttons("preview").forEach((btn) => btn.addEventListener("click", () => openPreview(btn)))

  function refreshButtons() {
    const c = ctx()
    const ready = isReady()
    const markdown = ready && c.getLanguage() === "markdown"
    buttons("download").forEach((btn) => btn.classList.toggle("hidden", !ready))
    buttons("preview").forEach((btn) => btn.classList.toggle("hidden", !markdown))
  }
  document.addEventListener("mstbin:languagechange", refreshButtons)
  refreshButtons()
})
