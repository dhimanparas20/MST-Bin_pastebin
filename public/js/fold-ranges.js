// Language-agnostic fold ranges shared by the editor (CodeMirror) and the viewer.
// A line is foldable when the next non-blank line is indented deeper. The fold
// ends at the last deeper line, plus a closing line ("}", "]", ")", "</tag>",
// "end", "fi", ...) at the same indent as the opener.
(function () {
  const CLOSER = /^(?:end\b|fi\b|done\b|esac\b|[}\])]|<\/)/

  function indentOf(text) {
    let width = 0
    for (let i = 0; i < text.length; i++) {
      const ch = text.charAt(i)
      if (ch === " ") width += 1
      else if (ch === "\t") width += 4
      else return width
    }
    return -1 // blank line
  }

  // INI/TOML section header at column 0: "[name]" or "[[name]]".
  const SECTION = /^\[{1,2}[A-Za-z0-9_.\-" ]+\]{1,2}\s*$/

  // A section folds until the last non-blank line before the next header.
  function sectionEnd(lineAt, count, i) {
    let last = null
    for (let k = i + 1; k < count; k++) {
      const text = lineAt(k)
      if (SECTION.test(text)) break
      if (text.trim()) last = k
    }
    return last
  }

  // lineAt(k) returns the text of line k. Returns the last line index hidden
  // when folding line i, or null when line i is not foldable.
  function endFor(lineAt, count, i) {
    const base = indentOf(lineAt(i))
    if (base < 0) return null
    let k = i + 1
    while (k < count && indentOf(lineAt(k)) < 0) k++
    if (k >= count || indentOf(lineAt(k)) <= base) {
      return base === 0 && SECTION.test(lineAt(i)) ? sectionEnd(lineAt, count, i) : null
    }
    let last = k
    for (k = k + 1; k < count; k++) {
      const ind = indentOf(lineAt(k))
      if (ind < 0) continue
      if (ind <= base) break
      last = k
    }
    let next = last + 1
    while (next < count && indentOf(lineAt(next)) < 0) next++
    if (next < count && indentOf(lineAt(next)) === base && CLOSER.test(lineAt(next).trim())) {
      last = next
    }
    return last
  }

  window.MSTFold = { endFor }
})()
