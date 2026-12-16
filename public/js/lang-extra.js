// Extra formats: .env, INI, TOML and log files.
// - window.MSTLang.detect(sample) -> "env" | "ini" | "toml" | "log" | null (heuristics,
//   run before highlight.js auto-detection, which does not recognise these well).
// - Registers highlight.js grammars "env" and "log" (INI/TOML ship with highlight.js).
// - Registers CodeMirror simple modes "dotenv" and "log" when CodeMirror is present.
(function () {
  const LEVEL_RE = /^\s*[[(]?(?:TRACE|DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|ERR|FATAL|CRITICAL|SEVERE|CRIT|ALERT|EMERG)[\])]?[\s:|\-\]]/
  const TIMESTAMP_RES = [
    /^\S{0,6}\d{4}[-/.]\d{2}[-/.]\d{2}[ T]\d{2}:\d{2}/, // 2024-05-01 12:00 / [2024-05-01T12:00
    /^[A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}/, // syslog: May  1 12:00:00
    /^\S{0,2}\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\s/, // 12:00:00.123 msg
    /^\S+ \S+ \S+ \[\d{2}\/[A-Z][a-z]{2}\/\d{4}:\d{2}:\d{2}:\d{2}/, // nginx/apache access log
    /^\d{10}(?:\.\d+)?\s/ // epoch seconds
  ]

  function looksLikeLogLine(line) {
    if (LEVEL_RE.test(line)) return true
    return TIMESTAMP_RES.some((re) => re.test(line))
  }

  function detect(sample) {
    if (!sample) return null
    const lines = sample.split(/\r?\n/).slice(0, 400)
    const nonBlank = lines.filter((l) => l.trim())
    if (nonBlank.length < 2) return null

    // Logs: most lines start with a timestamp or a level marker.
    const logHits = nonBlank.filter(looksLikeLogLine).length
    if (nonBlank.length >= 2 && logHits / nonBlank.length >= 0.6) return "log"

    const content = nonBlank.filter((l) => !/^\s*[#;]/.test(l))
    if (content.length < 2) return null
    const isSection = (l) => /^\s*\[[^[\]\n]+\]\s*$/.test(l)
    const isArrayTable = (l) => /^\s*\[\[[^\]\n]+\]\]\s*$/.test(l)
    const envLine = (l) => /^(?:export\s+)?[A-Za-z_][A-Za-z0-9_.]*=/.test(l)
    const kvEq = (l) => /^\s*[A-Za-z0-9_.\-"']+\s*=\s*\S/.test(l)
    const kvColon = (l) => /^\s*[A-Za-z0-9_.\- ]+\s*:\s*\S/.test(l)
    const tomlValue = (l) => /=\s*(?:"[^"]*"|'[^']*'|"""|'''|\[.*|\{.*|true|false|[+-]?\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?|\d{4}-\d{2}-\d{2}\S*)\s*(?:#.*)?$/.test(l)

    const sections = content.filter(isSection).length
    const arrayTables = content.filter(isArrayTable).length
    const envCount = content.filter(envLine).length
    const kvLines = content.filter((l) => !isSection(l) && !isArrayTable(l) && kvEq(l))
    const tomlRatio = kvLines.length ? kvLines.filter(tomlValue).length / kvLines.length : 0

    // .env: every line is KEY=value (no space before "="), no sections.
    if (!sections && !arrayTables && envCount / content.length >= 0.9) {
      // TOML-style quoting with spaced "=" is handled below; plain KEY=value is dotenv.
      const spaced = content.filter((l) => /^\s*[A-Za-z0-9_.]+\s+=/.test(l)).length
      if (!spaced) return "env"
    }

    if (arrayTables) return "toml"

    if (sections) {
      const colonLines = content.filter((l) => !isSection(l) && !kvEq(l) && kvColon(l)).length
      const covered = (sections + kvLines.length + colonLines) / content.length
      if (covered >= 0.8) return tomlRatio === 1 && !colonLines ? "toml" : "ini"
      return null
    }

    if (kvLines.length / content.length >= 0.8 && tomlRatio === 1) return "toml"
    return null
  }

  // Internal language name -> file extension ("" = no extension, e.g. Dockerfile).
  const EXTENSIONS = {
    plaintext: "txt", python: "py", javascript: "js", typescript: "ts", html: "html",
    css: "css", json: "json", bash: "sh", c: "c", cpp: "cpp", csharp: "cs", java: "java",
    go: "go", rust: "rs", sql: "sql", yaml: "yaml", xml: "xml", markdown: "md", php: "php",
    ruby: "rb", kotlin: "kt", swift: "swift", lua: "lua", perl: "pl", dockerfile: "", nginx: "conf",
    ini: "ini", toml: "toml", env: "env", log: "log"
  }

  // Signs that a paste may hold credentials. Returns short human labels, never the
  // matched values. Used to suggest (not force) a password before saving.
  const SECRET_PATTERNS = [
    ["a private key", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
    ["an AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
    ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
    ["a Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
    ["a Stripe secret key", /\b[sr]k_live_[A-Za-z0-9]{16,}/],
    ["a Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
    ["an OpenAI-style API key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
    ["a JSON Web Token", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
    ["a connection string with a password", /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@[^\s/]+/i],
    ["a password, secret or token value", /(?:^|[\s"'{,])["']?[\w.-]*(?:pass(?:word|wd)?|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth)[\w.-]*["']?[ \t]*(?::|=(?!=))[ \t]*["']?(?!["']?[ \t]*(?:$|,|\}|null\b|none\b|false\b|true\b|<|\$\{|\{\{|changeme\b|your[_-]|xxx+|\*{3,}))[^\s"',]{4,}/im]
  ]

  function findSecrets(text, language) {
    const reasons = []
    const sample = String(text || "").slice(0, 200000)
    if (language === "env" || detect(sample.slice(0, 5000)) === "env") reasons.push("a .env file")
    SECRET_PATTERNS.forEach(([label, re]) => {
      if (re.test(sample) && reasons.indexOf(label) < 0) reasons.push(label)
    })
    return reasons
  }

  window.MSTLang = { detect, findSecrets, EXTENSIONS }

  // ===== highlight.js grammars =====
  if (window.hljs && typeof window.hljs.registerLanguage === "function") {
    if (!window.hljs.getLanguage("env")) {
      window.hljs.registerLanguage("env", (hljs) => ({
        name: "dotenv",
        aliases: ["dotenv"],
        contains: [
          hljs.HASH_COMMENT_MODE,
          { className: "keyword", begin: /^\s*export\b/ },
          {
            begin: /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.]*(?==)/,
            className: "attr",
            starts: {
              end: /$/,
              contains: [
                { className: "operator", begin: /^=/ },
                { className: "string", begin: /"/, end: /"/, contains: [hljs.BACKSLASH_ESCAPE, { className: "subst", begin: /\$\{/, end: /\}/ }] },
                { className: "string", begin: /'/, end: /'/ },
                { className: "subst", begin: /\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/ },
                { className: "literal", begin: /\b(?:true|false|yes|no|on|off|null)\b/ },
                { className: "number", begin: /\b\d+(?:\.\d+)?\b/ },
                { className: "comment", begin: /\s#/, end: /$/ }
              ]
            }
          }
        ]
      }))
    }
    if (!window.hljs.getLanguage("log")) {
      window.hljs.registerLanguage("log", () => ({
        name: "log",
        contains: [
          { className: "meta", begin: /\b\d{4}[-/.]\d{2}[-/.]\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?/ },
          { className: "meta", begin: /^[A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}/ },
          { className: "meta", begin: /\[\d{2}\/[A-Z][a-z]{2}\/\d{4}:\d{2}:\d{2}:\d{2}[^\]]*\]/ },
          { className: "meta", begin: /\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\b/ },
          { className: "deletion", begin: /\b(?:ERROR|ERR|FATAL|CRITICAL|SEVERE|CRIT|ALERT|EMERG|Exception|Traceback)\b/ },
          { className: "keyword", begin: /\b(?:WARN|WARNING)\b/ },
          { className: "title", begin: /\b(?:INFO|NOTICE)\b/ },
          { className: "comment", begin: /\b(?:DEBUG|TRACE)\b/ },
          { className: "string", begin: /"/, end: /"/, illegal: /\n/ },
          { className: "number", begin: /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/ },
          { className: "link", begin: /\bhttps?:\/\/[^\s"']+/ },
          { className: "number", begin: /\b\d+(?:\.\d+)?(?:ms|s|KB|MB|GB|%)?\b/ }
        ]
      }))
    }
  }

  // ===== CodeMirror simple modes =====
  if (window.CodeMirror && typeof window.CodeMirror.defineSimpleMode === "function") {
    if (!window.CodeMirror.modes.dotenv) {
      window.CodeMirror.defineSimpleMode("dotenv", {
        start: [
          { regex: /\s*#.*/, token: "comment", sol: true },
          { regex: /(\s*)(export)(\s+)/, token: [null, "keyword", null], sol: true },
          { regex: /[A-Za-z_][A-Za-z0-9_.]*(?==)/, token: "variable-2", sol: true },
          { regex: /[A-Za-z_][A-Za-z0-9_.]*(?==)/, token: "variable-2" },
          { regex: /=/, token: "operator" },
          { regex: /"(?:[^\\"]|\\.)*"?/, token: "string" },
          { regex: /'[^']*'?/, token: "string" },
          { regex: /\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/, token: "variable-3" },
          { regex: /\s#.*/, token: "comment" },
          { regex: /\b(?:true|false|yes|no|on|off|null)\b/, token: "atom" },
          { regex: /\b\d+(?:\.\d+)?\b/, token: "number" },
          { regex: /[^\s"'$#]+/, token: "string" }
        ],
        meta: { lineComment: "#" }
      })
      window.CodeMirror.defineMIME("text/x-dotenv", "dotenv")
    }
    if (!window.CodeMirror.modes.log) {
      window.CodeMirror.defineSimpleMode("log", {
        start: [
          { regex: /\d{4}[-/.]\d{2}[-/.]\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?/, token: "comment" },
          { regex: /[A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}/, token: "comment", sol: true },
          { regex: /\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/, token: "comment" },
          { regex: /\b(?:ERROR|ERR|FATAL|CRITICAL|SEVERE|CRIT|ALERT|EMERG|Exception|Traceback)\b/, token: "error" },
          { regex: /\b(?:WARN|WARNING)\b/, token: "keyword" },
          { regex: /\b(?:INFO|NOTICE)\b/, token: "def" },
          { regex: /\b(?:DEBUG|TRACE)\b/, token: "variable-3" },
          { regex: /"(?:[^\\"]|\\.)*"/, token: "string" },
          { regex: /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/, token: "number" },
          { regex: /https?:\/\/[^\s"']+/, token: "link" },
          { regex: /\b\d+(?:\.\d+)?(?:ms|s|KB|MB|GB|%)?\b/, token: "number" }
        ]
      })
      window.CodeMirror.defineMIME("text/x-log", "log")
    }
  }
})()
