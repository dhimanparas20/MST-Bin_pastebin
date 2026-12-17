/* Checks for Terraform, Groovy/Jenkinsfile, GitLab CI, GitHub action.yml and Helm files.
   Registers into MSTLint (lint-core.js). Conservative: errors only for things that are certainly wrong. */
;(function (root) {
  "use strict"
  const core = root.MSTLint._core
  const { scan, checkers, closest, libs } = core
  const flavors = (core.flavors = core.flavors || {})
  const F = () => root.MSTFiles
  const setOf = (s) => new Set(s.split(" "))
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v)
  const asArr = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])

  function mark(rep, idx, path, sev, msg, rule, fallbackKey) {
    const key = path.join("\u0000")
    let hit = idx.find((e) => e.path.join("\u0000") === key)
    if (!hit && fallbackKey) hit = idx.find((e) => e.key === fallbackKey)
    if (!hit && path.length > 1) { const k2 = path.slice(0, -1).join("\u0000"); hit = idx.find((e) => e.path.join("\u0000") === k2) }
    if (hit) rep.at(hit.line, hit.col, hit.col + hit.len, sev, msg, rule)
    else rep.at(0, 0, Math.max(1, Math.min(rep.lines[0].length, 12)), sev, msg, rule)
  }
  function unknownKey(rep, idx, path, key, known, what, rule) {
    if (/^x-/.test(key) || known.has(key)) return
    const s = closest(key, [...known])
    mark(rep, idx, path.concat(key), s ? "warning" : "info", "Unknown " + what + " '" + key + "'" + (s ? ". Did you mean '" + s + "'?" : ""), rule)
  }
  function loadYaml(text) {
    if (!libs.jsyaml) return null
    try { return libs.jsyaml.load(text) } catch (e) { return null }
  }

  // index of the "}" that closes the "{" at open (code has strings and comments blanked out)
  function matchBrace(code, open) {
    let d = 0
    for (let i = open; i < code.length; i++) {
      if (code[i] === "{") d++
      else if (code[i] === "}") { d--; if (!d) return i }
    }
    return -1
  }

  // ---------- Terraform / HCL ----------
  const TF_CFG = {
    line: ["#", "//"], block: [["/*", "*/"]],
    quotes: { '"': { esc: true, interp: ["${", "%{"] } },
    heredoc: { re: /<<(-?)[ \t]*()([A-Za-z_]\w*)/y, trimIf: "-" }
  }
  const TF_BLOCKS = setOf("resource data variable output locals module provider terraform moved import check removed")
  const TF_LABELS = { resource: 2, data: 2, variable: 1, output: 1, module: 1, provider: 1, locals: 0, terraform: 0, moved: 0, import: 0, check: 1, removed: 0 }

  checkers.terraform = function (rep, text) {
    const code = scan(rep, text, TF_CFG)
    const lines = code.split("\n")
    const tlines = text.split("\n")
    const seen = new Map()
    let depth = 0
    let off = 0
    for (let li = 0; li < lines.length; li++) {
      const cl = lines[li]
      if (depth === 0) {
        const m = /^([A-Za-z_][\w-]*)\s*[^={}\n]*\{/.exec(cl)
        const tm = /^([A-Za-z_][\w-]*)\s*((?:(?:"[^"\n]*"|[A-Za-z_][\w-]*)\s*)*)\{/.exec(tlines[li])
        if (m && tm) {
          const type = tm[1]
          const labels = (tm[2].match(/"[^"\n]*"|[A-Za-z_][\w-]*/g) || [])
          if (!TF_BLOCKS.has(type)) {
            const s = closest(type, [...TF_BLOCKS])
            rep.at(li, 0, type.length, s ? "warning" : "info", "Unknown block type '" + type + "'" + (s ? ". Did you mean '" + s + "'?" : ""), "tf-block")
          } else {
            const want = TF_LABELS[type]
            if (type !== "terraform" && labels.length !== want) rep.at(li, 0, type.length, "error", "'" + type + "' blocks need " + want + " label" + (want === 1 ? "" : "s") + ", found " + labels.length, "tf-labels")
            const id = type + " " + labels.join(" ")
            if (labels.length === want && want > 0) {
              if (seen.has(id)) rep.at(li, 0, type.length, "error", "Duplicate " + type + " " + labels.join(".").replace(/"/g, "") + " (first on line " + (seen.get(id) + 1) + ")", "tf-duplicate")
              else seen.set(id, li)
            }
            const open = off + cl.indexOf("{")
            const close = matchBrace(code, open)
            if (close > 0) {
              const body = code.slice(open + 1, close)
              if (type === "output" && !/^\s*value\s*=/m.test(body)) rep.at(li, 0, type.length, "error", "An output needs a 'value = ...'", "tf-output")
              if (type === "module" && !/^\s*source\s*=/m.test(body)) rep.at(li, 0, type.length, "error", "A module needs a 'source = ...'", "tf-module")
              if (type === "resource" && /^\s*count\s*=/m.test(body) && /^\s*for_each\s*=/m.test(body)) rep.at(li, 0, type.length, "error", "'count' and 'for_each' cannot be used together", "tf-count")
            }
          }
        }
      }
      for (const c of cl) { if (c === "{") depth++; else if (c === "}") depth = Math.max(0, depth - 1) }
      off += cl.length + 1
    }
    tlines.forEach((l, i) => {
      const q = /^\s*type\s*=\s*"(string|number|bool|list|map|set|any)"/.exec(l)
      if (q) rep.at(i, l.indexOf('"'), l.indexOf('"') + q[1].length + 2, "warning", "Quoted type is deprecated: write type = " + q[1] + " (without quotes)", "tf-type")
      const ip = /=\s*("\$\{[^"}]+\}")\s*$/.exec(l)
      if (ip) rep.at(i, l.lastIndexOf(ip[1]), l.lastIndexOf(ip[1]) + ip[1].length, "info", "Unnecessary interpolation: use the expression without \"${ }\"", "tf-interp")
    })
  }

  // ---------- Groovy (Jenkinsfile) ----------
  const GR_CFG = {
    line: ["//"], block: [["/*", "*/"]], triples: ['"""', "'''"], triEsc: true, triInterp: ["${"],
    quotes: { '"': { esc: true, interp: ["${"] }, "'": { esc: true } }
  }
  checkers.groovy = function (rep, text) { scan(rep, text, GR_CFG) }

  flavors.jenkinsfile = function (rep, text) {
    const before = rep.items.length
    const code = scan(rep, text, GR_CFG)
    rep.items.length = before // balance problems are already reported by the Groovy checker
    const tlines = text.split("\n")
    if (!/^\s*pipeline\s*\{/m.test(code)) {
      if (!/\bnode\s*(\(|\{)/.test(code)) rep.at(0, 0, Math.max(1, Math.min(tlines[0].length, 12)), "info", "No 'pipeline { }' (declarative) or 'node { }' (scripted) block found", "jenkins")
      return
    }
    const pm = /^[ \t]*pipeline\s*\{/m.exec(code)
    const pOpen = pm.index + pm[0].length - 1
    const pClose = matchBrace(code, pOpen)
    const body = pClose > 0 ? code.slice(pOpen + 1, pClose) : code.slice(pOpen + 1)
    const pLine = code.slice(0, pm.index).split("\n").length - 1
    if (!/(^|\n)\s*agent\b/.test(body)) rep.at(pLine, 0, 8, "error", "A declarative pipeline needs an 'agent' (for example: agent any)", "jenkins")
    if (!/(^|\n)\s*stages\s*\{/.test(body)) rep.at(pLine, 0, 8, "error", "A declarative pipeline needs a 'stages { }' block", "jenkins")
    const re = /\bstage\s*\(\s*(['"])([^'"\n]*)\1\s*\)\s*\{/g
    let m
    while ((m = re.exec(code))) {
      const open = m.index + m[0].length - 1
      const close = matchBrace(code, open)
      if (close < 0) continue
      const b = code.slice(open + 1, close)
      if (!/(^|\n)\s*(steps|stages|parallel|matrix)\s*\{/.test(b)) {
        const ln = code.slice(0, m.index).split("\n").length - 1
        const col = tlines[ln].indexOf("stage")
        const nm = /stage\s*\(\s*(['"])([^'"\n]*)\1/.exec(text.slice(m.index))
        rep.at(ln, Math.max(0, col), Math.max(0, col) + 5, "error", "Stage '" + (nm ? nm[2] : "") + "' needs a 'steps { }' block", "jenkins")
      }
    }
    // credentials written into the file
    tlines.forEach((l, i) => {
      const c = /\b(password|passwd|secret|token|apikey)\s*[:=]\s*(['"])[^'"$\s]{6,}\2/i.exec(l)
      if (c) rep.at(i, c.index, c.index + c[0].length, "warning", "Looks like a hard-coded secret. Use credentials('id') or withCredentials instead", "jenkins-secret")
    })
  }

  // ---------- GitLab CI ----------
  const GL_TOP = setOf("stages variables default workflow include image services before_script after_script cache artifacts spec")
  const GL_JOB = setOf("script before_script after_script stage image services variables rules only except when allow_failure retry timeout needs dependencies artifacts cache environment tags extends coverage parallel trigger interruptible resource_group release secrets inherit pages start_in manual_confirmation id_tokens dast_configuration identity hooks run")
  const GL_WHEN = setOf("on_success on_failure always never manual delayed")
  flavors["gitlab-ci"] = function (rep, text) {
    const doc = loadYaml(text)
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    const stages = Array.isArray(doc.stages) ? doc.stages.map(String) : ["build", "test", "deploy", ".pre", ".post"]
    if (!stages.includes(".pre")) stages.push(".pre")
    if (!stages.includes(".post")) stages.push(".post")
    const keys = Object.keys(doc)
    const jobs = keys.filter((k) => !GL_TOP.has(k) && isObj(doc[k]))
    keys.forEach((k) => {
      if (GL_TOP.has(k) || isObj(doc[k])) return
      unknownKey(rep, idx, [], k, GL_TOP, "top-level keyword", "gitlab")
    })
    jobs.forEach((jn) => {
      const j = doc[jn]
      const base = [jn]
      const hidden = jn.startsWith(".")
      if (!hidden) Object.keys(j).forEach((k) => unknownKey(rep, idx, base, k, GL_JOB, "job keyword", "gitlab"))
      if (!hidden && !("script" in j || "trigger" in j || "extends" in j || "run" in j || "release" in j)) mark(rep, idx, base, "error", "Job '" + jn + "' needs 'script' (or 'trigger' / 'extends')", "gitlab")
      if ("script" in j && isObj(j.script)) mark(rep, idx, base.concat("script"), "error", "'script' must be a command or a list of commands", "gitlab")
      if (!hidden && typeof j.stage === "string" && !stages.includes(j.stage)) {
        const s = closest(j.stage, stages)
        mark(rep, idx, base.concat("stage"), "error", "Stage '" + j.stage + "' is not listed in 'stages'" + (s ? ". Did you mean '" + s + "'?" : ""), "gitlab")
      }
      asArr(j.needs).forEach((n) => {
        const name = typeof n === "string" ? n : isObj(n) ? n.job : null
        if (name && !keys.includes(name)) mark(rep, idx, base.concat("needs"), "error", "'needs' refers to '" + name + "', which is not a job in this file", "gitlab")
      })
      asArr(j.extends).forEach((n) => { if (typeof n === "string" && !keys.includes(n)) mark(rep, idx, base.concat("extends"), "error", "'extends' refers to '" + n + "', which is not defined in this file", "gitlab") })
      if (typeof j.when === "string" && !GL_WHEN.has(j.when)) mark(rep, idx, base.concat("when"), "error", "Invalid 'when' value '" + j.when + "'. Use one of: " + [...GL_WHEN].join(", "), "gitlab")
      if ("only" in j || "except" in j) mark(rep, idx, base.concat("only" in j ? "only" : "except"), "info", "'only' / 'except' are legacy: prefer 'rules'", "gitlab")
    })
  }

  // ---------- GitHub action.yml (a reusable action, not a workflow) ----------
  flavors["github-action"] = function (rep, text) {
    const doc = loadYaml(text)
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    const TOP = setOf("name author description inputs outputs runs branding")
    Object.keys(doc).forEach((k) => unknownKey(rep, idx, [], k, TOP, "action key", "action"))
    ;["name", "description"].forEach((k) => { if (!doc[k]) rep.at(0, 0, 1, "error", "An action needs a '" + k + ":'", "action") })
    if (!isObj(doc.runs)) { rep.at(0, 0, 1, "error", "An action needs a 'runs:' section", "action"); return }
    const using = String(doc.runs.using || "")
    if (!using) mark(rep, idx, ["runs"], "error", "'runs' needs 'using' (composite, docker or node20)", "action")
    else if (!/^(composite|docker|node\d+)$/.test(using)) mark(rep, idx, ["runs", "using"], "error", "Unknown 'using' value '" + using + "'. Use composite, docker or node20", "action")
    if (/^node/.test(using) && !doc.runs.main) mark(rep, idx, ["runs"], "error", "A node action needs 'runs.main' (the entry file)", "action")
    if (using === "docker" && !doc.runs.image) mark(rep, idx, ["runs"], "error", "A docker action needs 'runs.image'", "action")
    if (using === "composite") {
      if (!Array.isArray(doc.runs.steps)) mark(rep, idx, ["runs"], "error", "A composite action needs 'runs.steps'", "action")
      else {
        const shells = idx.filter((e) => e.path[0] === "runs" && e.path[1] === "steps" && e.key === "run")
        doc.runs.steps.forEach((st, i) => {
          if (isObj(st) && st.run && !st.shell) {
            const h = shells[Math.min(i, shells.length - 1)]
            if (h) rep.at(h.line, h.col, h.col + h.len, "error", "Steps with 'run' in a composite action need a 'shell' (for example: shell: bash)", "action")
          }
        })
      }
      if (isObj(doc.outputs)) Object.keys(doc.outputs).forEach((o) => { if (isObj(doc.outputs[o]) && !doc.outputs[o].value) mark(rep, idx, ["outputs", o], "error", "Output '" + o + "' of a composite action needs a 'value'", "action") })
    }
    if (isObj(doc.inputs)) Object.keys(doc.inputs).forEach((i) => { if (isObj(doc.inputs[i]) && !doc.inputs[i].description) mark(rep, idx, ["inputs", i], "warning", "Input '" + i + "' has no 'description'", "action") })
  }

  // ---------- Helm ----------
  const CHART_KEYS = setOf("apiVersion name version kubeVersion description type keywords home sources dependencies maintainers icon appVersion deprecated annotations")
  flavors["helm-chart"] = function (rep, text) {
    const doc = loadYaml(text)
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    Object.keys(doc).forEach((k) => unknownKey(rep, idx, [], k, CHART_KEYS, "Chart.yaml key", "helm"))
    ;["apiVersion", "name", "version"].forEach((k) => { if (!doc[k]) rep.at(0, 0, 1, "error", "Chart.yaml needs '" + k + ":'", "helm") })
    if (doc.apiVersion && !/^v[12]$/.test(String(doc.apiVersion))) mark(rep, idx, ["apiVersion"], "error", "apiVersion must be v2 (Helm 3) or v1", "helm")
    if (doc.version !== undefined && !/^v?\d+\.\d+\.\d+([-+][\w.+-]+)?$/.test(String(doc.version))) mark(rep, idx, ["version"], "error", "'version' must be semantic (for example 0.1.0)", "helm")
    if (doc.type && !/^(application|library)$/.test(doc.type)) mark(rep, idx, ["type"], "error", "'type' must be 'application' or 'library'", "helm")
    if (typeof doc.appVersion === "number") mark(rep, idx, ["appVersion"], "warning", "Quote appVersion (\"" + doc.appVersion + "\"): unquoted numbers lose trailing zeros", "helm")
    if (typeof doc.name === "string" && !/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(doc.name)) mark(rep, idx, ["name"], "warning", "Chart names should be lowercase letters, numbers and dashes", "helm")
    asArr(doc.dependencies).forEach((d) => { if (isObj(d) && (!d.name || !d.version)) mark(rep, idx, ["dependencies"], "error", "A dependency needs 'name' and 'version'", "helm") })
  }

  flavors["helm-values"] = function (rep, text) {
    const doc = loadYaml(text)
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    ;(function walk(o, path) {
      Object.keys(o).forEach((k) => {
        const v = o[k]
        const p = path.concat(k)
        if (isObj(v)) walk(v, p)
        else if (/^(tag|version|appVersion)$/i.test(k) && typeof v === "number") mark(rep, idx, p, "warning", "Quote '" + k + "': YAML reads " + v + " as a number (1.10 becomes 1.1)", "helm-values")
        else if (/^(enabled|enable)$/i.test(k) && typeof v === "string" && /^(true|false)$/i.test(v)) mark(rep, idx, p, "info", "'" + k + "' is the string \"" + v + "\", not a boolean", "helm-values")
        else if (/^(replicaCount|replicas)$/i.test(k) && typeof v !== "number" && v !== null) mark(rep, idx, p, "warning", "'" + k + "' should be a number", "helm-values")
      })
    })(doc, [])
  }

  const names = { "github-action": "GitHub Action", "helm-chart": "Helm chart", "helm-values": "Helm values", jenkinsfile: "Jenkinsfile" }
  core.flavorNames = Object.assign(core.flavorNames || {}, names, { "gitlab-ci": "GitLab CI" })
})(typeof window !== "undefined" ? window : globalThis)
