/* MST Bin code checker for famous config files: gitignore/dockerignore, Makefile, Caddyfile,
   plus "flavors" (extra rules on top of a base language): Docker Compose, GitHub Actions,
   Kubernetes, package.json, tsconfig, .editorconfig. */
(function (root) {
  "use strict"
  const core = root.MSTLint._core
  const { scan, checkers, closest, libs, isWord } = core
  const flavors = (core.flavors = core.flavors || {})
  const F = () => root.MSTFiles

  // ---------- .gitignore / .dockerignore ----------
  checkers.gitignore = function (rep, text) {
    const seen = new Map()
    const ignoredDirs = []
    const docker = rep.flavor === "dockerignore"
    rep.lines.forEach((raw, ln) => {
      const l = raw.replace(/\r$/, "")
      if (!l.trim() || l[0] === "#") return
      const lead = /^\s+/.exec(l)
      if (lead && !/\\ /.test(l)) rep.at(ln, 0, lead[0].length, "info", "Leading spaces are part of the pattern in this file", "ignore")
      let p = l.replace(/(?<!\\)\s+$/, "")
      if (p.length !== l.length) rep.at(ln, p.length, l.length, "info", "Trailing spaces are ignored unless escaped with a backslash", "ignore")
      const hashAt = /\S\s+#/.exec(p)
      if (hashAt) rep.at(ln, hashAt.index + 1, p.length, "warning", "Comments must be on their own line: this '#' is part of the pattern", "ignore")
      if (/^\.\//.test(p) || /^!\.\//.test(p)) rep.at(ln, p.indexOf("./"), p.indexOf("./") + 2, "warning", "Patterns starting with './' never match; remove it", "ignore")
      if (/\\(?![ #!*?\[\]\\])/.test(p) && !/\\ /.test(p)) {
        const i = p.search(/\\(?![ #!*?\[\]\\])/)
        rep.at(ln, i, i + 1, "warning", "Use '/' as the path separator, not '\\'", "ignore")
      }
      const star = /[^*\/!]\*\*|\*\*[^*\/]/.exec(p)
      if (star) rep.at(ln, star.index, star.index + 3, "info", "'**' only works as a whole path segment (a/**/b, **/a, a/**)", "ignore")
      if (/^!\s*$/.test(p)) { rep.at(ln, 0, 1, "error", "A '!' needs a pattern after it", "ignore"); return }
      const neg = p[0] === "!"
      const body = neg ? p.slice(1) : p
      if (seen.has(p)) rep.at(ln, 0, p.length, "warning", "Duplicate pattern (first on line " + (seen.get(p) + 1) + ")", "ignore")
      else seen.set(p, ln)
      if (!neg && /\/$/.test(body) && !/[*?\[]/.test(body)) ignoredDirs.push(body.replace(/^\//, ""))
      if (neg && !docker) {
        const target = body.replace(/^\//, "")
        const parent = ignoredDirs.find((d) => target.startsWith(d) && target.length > d.length)
        if (parent) rep.at(ln, 0, p.length, "warning", "Git cannot re-include a file when its parent directory '" + parent + "' is ignored; ignore its contents ('" + parent + "*') instead", "ignore")
      }
      if (/\[[^\]]*$/.test(body) && !/\\\[/.test(body)) rep.at(ln, p.indexOf("["), p.length, "error", "Bracket expression is never closed: ']' is missing", "ignore")
    })
  }

  // ---------- Makefile ----------
  checkers.makefile = function (rep, text) {
    const code = scan(rep, text, { line: ["#"], quotes: {} })
    const lines = code.split("\n")
    let inRule = false
    const targets = new Map()
    const phony = []
    const blocks = []
    let defineOpen = null
    lines.forEach((l, ln) => {
      const raw = rep.lines[ln]
      if (defineOpen) {
        if (/^\s*endef\b/.test(l)) defineOpen = null
        return
      }
      if (!l.trim()) return
      const t = l.trim()
      let m
      if ((m = /^(ifeq|ifneq|ifdef|ifndef)\b/.exec(t))) { blocks.push({ ln, w: m[1], col: l.indexOf(m[1]) }); return }
      if (/^else\b/.test(t)) { if (!blocks.length) rep.at(ln, l.indexOf("else"), l.indexOf("else") + 4, "error", "'else' without a matching ifeq/ifdef", "make"); return }
      if (/^endif\b/.test(t)) { if (!blocks.length) rep.at(ln, l.indexOf("endif"), l.indexOf("endif") + 5, "error", "'endif' without a matching ifeq/ifdef", "make"); else blocks.pop(); return }
      if (/^define\b/.test(t)) { defineOpen = { ln }; return }
      if (/^endef\b/.test(t)) { rep.at(ln, l.indexOf("endef"), l.indexOf("endef") + 5, "error", "'endef' without a matching define", "make"); return }
      if (/^\t/.test(raw)) {
        if (!inRule) { rep.at(ln, 0, 1, "error", "A tab-indented line must belong to a rule (a 'target:' line comes first)", "make"); return }
        const re = /\$(?![@<^?*%+|$({])([A-Za-z_]\w+)/g
        let v
        while ((v = re.exec(raw))) rep.at(ln, v.index, v.index + v[0].length, "warning", "make reads $" + v[1][0] + " as the one-letter variable '" + v[1][0] + "'. Write $(" + v[1] + ") for a make variable or $$" + v[1] + " for a shell variable", "make-var")
        return
      }
      if (/^ +\S/.test(raw) && inRule && !/^\s*[\w.-]+\s*[:+?!]?=/.test(raw) && !/^\s*(ifeq|ifneq|ifdef|ifndef|else|endif|include|-include)\b/.test(raw)) {
        const sp = /^ +/.exec(raw)[0].length
        rep.at(ln, 0, sp, "error", "Recipe lines must start with a tab, not spaces ('missing separator')", "make-tab")
        return
      }
      if ((m = /^\.PHONY\s*:\s*(.*)$/.exec(t))) { m[1].split(/\s+/).filter(Boolean).forEach((x) => phony.push({ name: x, ln })); inRule = true; return }
      if ((m = /^([^\s:#=][^:=#]*?)\s*(::?)(?!=)(.*)$/.exec(t)) && !/^[\w.-]+\s*[:+?!]?=/.test(t)) {
        inRule = true
        const names = m[1].split(/\s+/)
        names.forEach((nm) => {
          if (/[$%*?]/.test(nm) || nm[0] === ".") return
          if (targets.has(nm) && m[2] === ":") rep.at(ln, l.indexOf(nm), l.indexOf(nm) + nm.length, "warning", "Target '" + nm + "' is already defined on line " + (targets.get(nm) + 1) + "; the recipes are not merged", "make")
          else targets.set(nm, ln)
        })
        return
      }
      if (/^[\w.-]+\s*[:+?!]?=/.test(t) || /^(export|unexport|override|include|-include|sinclude|vpath|private)\b/.test(t)) { inRule = false; return }
      if (/^[\w.-]+\s*$/.test(t) && !/^(all|clean)$/.test(t)) {
        rep.at(ln, l.indexOf(t), l.indexOf(t) + t.length, "error", "Missing separator: expected 'target:' or 'VAR = value' here", "make")
        return
      }
      if (!/^[%\w.$()\/-]+\s*:/.test(t) && !/^\s*[\w.-]+\s*[:+?!]?=/.test(t)) {
        rep.at(ln, l.indexOf(t[0]), l.length, "error", "Missing separator: expected 'target:' or 'VAR = value'", "make")
      }
    })
    blocks.forEach((b) => rep.at(b.ln, b.col, b.col + b.w.length, "error", "'" + b.w + "' is never closed: an 'endif' is missing", "make"))
    if (defineOpen) rep.at(defineOpen.ln, 0, 6, "error", "'define' is never closed: an 'endef' is missing", "make")
    phony.forEach((p) => { if (!targets.has(p.name)) rep.at(p.ln, rep.lines[p.ln].indexOf(p.name), rep.lines[p.ln].indexOf(p.name) + p.name.length, "info", ".PHONY target '" + p.name + "' has no rule in this file", "make") })
    // unclosed $( or ${
    const open = /\$[({]/g
    let om
    while ((om = open.exec(code))) {
      const closeCh = om[0][1] === "(" ? ")" : "}"
      let depth = 1
      let j = om.index + 2
      for (; j < code.length && depth; j++) {
        const c = code[j]
        if (c === om[0][1]) depth++
        else if (c === closeCh) depth--
        else if (c === "\n") break
      }
      if (depth) rep.add(om.index, om.index + 2, "error", "'" + om[0] + "' is never closed: '" + closeCh + "' is missing", "make")
    }
  }

  // ---------- Caddyfile ----------
  const CADDY = "reverse_proxy file_server respond redir root encode handle handle_path route header log tls php_fastcgi rewrite try_files basic_auth basicauth import templates request_body uri vars map bind metrics skip_log abort error forward_auth handle_errors invoke method tracing acme_server request_header response_header header_up header_down transport health_uri lb_policy to dns acme_dns email admin debug auto_https servers storage order grace_period log_credentials on_demand_tls default_sni local_certs skip_install_trust ocsp_stapling metrics persist_config".split(" ")
  checkers.caddyfile = function (rep, text) {
    const code = scan(rep, text, { line: ["#"], quotes: { '"': { esc: true }, "`": { multi: true } } })
    const lines = code.split("\n")
    let depth = 0
    const opens = []
    let offset = 0
    lines.forEach((l, ln) => {
      const t = l.trim()
      const lead = l.length - l.trimStart().length
      if (t) {
        const first = /^[^\s{}]+/.exec(t)
        const w = first ? first[0] : ""
        if (depth >= 1 && w && /^[a-z_]+$/.test(w) && !CADDY.includes(w)) {
          const s = closest(w, CADDY)
          if (s) rep.at(ln, lead, lead + w.length, "warning", "Unknown directive '" + w + "'. Did you mean '" + s + "'?", "caddy")
        }
        if (depth >= 1 && /^reverse_proxy\s*(\{|$)/.test(t) && !/\{/.test(t)) rep.at(ln, lead, lead + 13, "error", "reverse_proxy needs at least one upstream (for example localhost:8080)", "caddy")
        if (depth >= 1 && /^redir\s*$/.test(t)) rep.at(ln, lead, lead + 5, "error", "redir needs a destination", "caddy")
        if (depth >= 1 && /^respond\s*$/.test(t)) rep.at(ln, lead, lead + 7, "info", "respond with no arguments sends an empty 200 response", "caddy")
        if (depth === 0 && !/^[{@(]/.test(t) && /^import\b/.test(t) === false && /^[a-z_]+$/.test(w) && CADDY.includes(w)) {
          rep.at(ln, lead, lead + w.length, "warning", "Directive '" + w + "' must be inside a site block (address { ... })", "caddy")
        }
      }
      for (let i = 0; i < l.length; i++) {
        const c = l[i]
        if (c === "{") {
          if (l[i + 1] !== undefined && /[\w$.:]/.test(l[i + 1]) && /\}/.test(l.slice(i)) && /^[$\w.:\-\[\]]+\}/.test(l.slice(i + 1))) { i += l.slice(i).indexOf("}"); continue }
          depth++; opens.push({ ln, col: i })
        } else if (c === "}") {
          if (!depth) rep.at(ln, i, i + 1, "error", "Unexpected '}': no block is open", "caddy")
          else { depth--; opens.pop() }
        }
      }
      offset += l.length + 1
    })
    opens.forEach((o) => rep.at(o.ln, o.col, o.col + 1, "error", "'{' is never closed: a '}' is missing", "caddy"))
    const mixed = rep.lines.some((l) => /^\t/.test(l)) && rep.lines.some((l) => /^ +\S/.test(l))
    if (mixed) rep.at(0, 0, Math.min(1, rep.lines[0].length) || 1, "info", "Mixed tabs and spaces. Run 'caddy fmt' style: use tabs for indentation", "caddy")
  }

  // ---------- flavors ----------
  function locate(rep, idx, path) {
    const key = path.join("\u0000")
    const hit = idx.find((e) => e.path.join("\u0000") === key)
    return hit || null
  }
  function mark(rep, idx, path, sev, msg, rule, fallbackKey) {
    let hit = locate(rep, idx, path)
    if (!hit && fallbackKey) hit = idx.find((e) => e.key === fallbackKey)
    if (!hit && path.length > 1) hit = locate(rep, idx, path.slice(0, -1))
    if (hit) rep.at(hit.line, hit.col, hit.col + hit.len, sev, msg, rule)
    else rep.at(0, 0, Math.max(1, Math.min(rep.lines[0].length, 12)), sev, msg, rule)
  }
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v)
  const asArr = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])
  function unknownKey(rep, idx, path, key, known, what, rule) {
    if (/^x-/.test(key) || known.has(key)) return
    const s = closest(key, [...known])
    mark(rep, idx, path.concat(key), s ? "warning" : "info", "Unknown " + what + " '" + key + "'" + (s ? ". Did you mean '" + s + "'?" : ""), rule)
  }
  const setOf = (s) => new Set(s.split(" "))

  flavors.compose = function (rep, text) {
    if (!libs.jsyaml) return
    let doc
    try { doc = libs.jsyaml.load(text) } catch (e) { return }
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    const TOP = setOf("version name services networks volumes configs secrets include models")
    const SVC = setOf("image build container_name command entrypoint environment env_file ports expose volumes networks depends_on restart healthcheck deploy labels logging working_dir user hostname domainname privileged cap_add cap_drop devices dns dns_search dns_opt extra_hosts links external_links network_mode pid ipc uts tty stdin_open read_only stop_signal stop_grace_period ulimits tmpfs sysctls security_opt shm_size platform profiles pull_policy init mem_limit mem_reservation memswap_limit mem_swappiness cpus cpu_shares cpu_count cpu_percent cpu_period cpu_quota cpuset configs secrets extends runtime scale group_add volumes_from develop attach annotations gpus provider models cgroup cgroup_parent blkio_config credential_spec device_cgroup_rules isolation mac_address oom_kill_disable oom_score_adj pids_limit userns_mode storage_opt post_start pre_stop use_api_socket")
    Object.keys(doc).forEach((k) => unknownKey(rep, idx, [], k, TOP, "top-level key", "compose"))
    if ("version" in doc) mark(rep, idx, ["version"], "info", "The top-level 'version' is obsolete in Compose v2 and is ignored; you can delete it", "compose")
    const services = doc.services
    if (!isObj(services)) {
      if (!doc.include) rep.at(0, 0, 1, "warning", "A Compose file needs a 'services:' section", "compose")
      return
    }
    const names = Object.keys(services)
    const defNetworks = new Set(isObj(doc.networks) ? Object.keys(doc.networks) : [])
    const defVolumes = new Set(isObj(doc.volumes) ? Object.keys(doc.volumes) : [])
    const hostPorts = new Map()
    names.forEach((name) => {
      const s = services[name]
      const base = ["services", name]
      if (!isObj(s)) { mark(rep, idx, base, "error", "Service '" + name + "' must be a mapping of settings", "compose"); return }
      Object.keys(s).forEach((k) => unknownKey(rep, idx, base, k, SVC, "service setting", "compose"))
      if (!s.image && !s.build && !s.extends && !s.provider && !s.models) mark(rep, idx, base, "error", "Service '" + name + "' needs an 'image' or a 'build'", "compose")
      if (typeof s.image === "string" && !/@sha256:/.test(s.image)) {
        const tag = s.image.split("/").pop()
        if (!tag.includes(":") && !/\$\{/.test(s.image)) mark(rep, idx, base.concat("image"), "info", "No tag on '" + s.image + "': it defaults to 'latest'. Pin a version", "compose")
        else if (/:latest$/.test(tag)) mark(rep, idx, base.concat("image"), "info", "Avoid ':latest'; pin a version for reproducible deploys", "compose")
      }
      if (s.restart !== undefined && !/^(no|always|unless-stopped|on-failure(:\d+)?)$/.test(String(s.restart))) {
        mark(rep, idx, base.concat("restart"), "error", "Invalid restart policy '" + s.restart + "'. Use no, always, on-failure or unless-stopped", "compose")
      }
      asArr(s.ports).forEach((p) => {
        if (isObj(p)) return
        const str = String(p)
        if (!/^(\[?[0-9a-fA-F.:]+\]?:)?(\d+(-\d+)?:)?\d+(-\d+)?(\/(tcp|udp|sctp))?$/.test(str) && !/\$\{/.test(str)) { mark(rep, idx, base.concat("ports"), "error", "Invalid port mapping '" + str + "'. Use HOST:CONTAINER, for example \"8080:80\"", "compose"); return }
        const parts = str.replace(/\/\w+$/, "").split(":")
        if (parts.length >= 2) {
          const host = parts[parts.length - 2]
          const key = host + (/\/udp/.test(str) ? "/udp" : "")
          if (hostPorts.has(key) && hostPorts.get(key) !== name) mark(rep, idx, base.concat("ports"), "error", "Host port " + host + " is already published by service '" + hostPorts.get(key) + "'", "compose")
          else hostPorts.set(key, name)
        }
      })
      const deps = isObj(s.depends_on) ? Object.keys(s.depends_on) : asArr(s.depends_on)
      deps.forEach((d) => {
        if (typeof d === "string" && !names.includes(d)) mark(rep, idx, base.concat("depends_on"), "error", "depends_on refers to '" + d + "', which is not a service in this file", "compose")
        if (d === name) mark(rep, idx, base.concat("depends_on"), "error", "A service cannot depend on itself", "compose")
      })
      const nets = isObj(s.networks) ? Object.keys(s.networks) : asArr(s.networks)
      nets.forEach((n) => { if (typeof n === "string" && n !== "default" && !defNetworks.has(n) && !/\$\{/.test(n)) mark(rep, idx, base.concat("networks"), "error", "Network '" + n + "' is used here but not defined under top-level 'networks'", "compose") })
      asArr(s.volumes).forEach((v) => {
        let src = null
        if (typeof v === "string") { const parts = v.split(":"); if (parts.length >= 2) src = parts[0] }
        else if (isObj(v) && v.type === "volume") src = v.source
        if (src && /^[A-Za-z0-9][\w.-]*$/.test(src) && !defVolumes.has(src) && !/\$\{/.test(src)) mark(rep, idx, base.concat("volumes"), "error", "Named volume '" + src + "' is used here but not defined under top-level 'volumes'", "compose")
      })
      if (Array.isArray(s.environment)) {
        s.environment.forEach((e) => { if (isObj(e)) mark(rep, idx, base.concat("environment"), "error", "Environment list items must be KEY=value strings. Use '- KEY=value' or switch the whole list to a mapping", "compose") })
      }
      if (isObj(s.healthcheck) && !s.healthcheck.test && !s.healthcheck.disable) mark(rep, idx, base.concat("healthcheck"), "warning", "healthcheck needs a 'test' command", "compose")
    })
    rep.lines.forEach((l, ln) => {
      const m = /^\s*-\s+(\d{1,2}:\d{1,2})\s*(#.*)?$/.exec(l)
      if (m && Number(m[1].split(":")[0]) <= 59 && Number(m[1].split(":")[1]) <= 59) {
        const at = l.indexOf(m[1])
        rep.at(ln, at, at + m[1].length, "warning", "Quote port mappings (\"" + m[1] + "\"): unquoted xx:yy can be read as a base-60 number", "compose-port-quote")
      }
    })
  }

  const GHA_EVENTS = setOf("push pull_request pull_request_target workflow_dispatch workflow_call workflow_run schedule release issues issue_comment create delete fork watch repository_dispatch discussion discussion_comment deployment deployment_status check_run check_suite label milestone page_build project project_card project_column public registry_package status merge_group branch_protection_rule gollum pull_request_review pull_request_review_comment")
  flavors["github-actions"] = function (rep, text) {
    if (!libs.jsyaml) return
    let doc
    try { doc = libs.jsyaml.load(text) } catch (e) { return }
    if (!isObj(doc)) return
    const idx = F().yamlIndex(rep.lines)
    const onKey = "on" in doc ? "on" : "true" in doc ? "true" : null
    const TOP = setOf("name run-name on permissions env defaults concurrency jobs")
    Object.keys(doc).forEach((k) => { if (k !== "true") unknownKey(rep, idx, [], k, TOP, "workflow key", "gha") })
    if (!onKey) rep.at(0, 0, 1, "error", "A workflow needs an 'on:' section that says when it runs", "gha")
    else {
      const ev = doc[onKey]
      const evs = typeof ev === "string" ? [ev] : Array.isArray(ev) ? ev : isObj(ev) ? Object.keys(ev) : []
      evs.forEach((e) => { if (typeof e === "string" && !GHA_EVENTS.has(e)) { const s = closest(e, [...GHA_EVENTS]); mark(rep, idx, [onKey, e], "warning", "Unknown event '" + e + "'" + (s ? ". Did you mean '" + s + "'?" : ""), "gha") } })
    }
    if (!isObj(doc.jobs)) { rep.at(0, 0, 1, "error", "A workflow needs a 'jobs:' section", "gha"); return }
    const JOB = setOf("name runs-on needs if steps strategy env defaults outputs timeout-minutes container services permissions concurrency continue-on-error uses with secrets environment")
    const STEP = setOf("id if name uses run shell with env continue-on-error timeout-minutes working-directory")
    const jobNames = Object.keys(doc.jobs)
    jobNames.forEach((jn) => {
      const j = doc.jobs[jn]
      const base = ["jobs", jn]
      if (!isObj(j)) { mark(rep, idx, base, "error", "Job '" + jn + "' must be a mapping", "gha"); return }
      Object.keys(j).forEach((k) => unknownKey(rep, idx, base, k, JOB, "job key", "gha"))
      if (!j["runs-on"] && !j.uses) mark(rep, idx, base, "error", "Job '" + jn + "' needs 'runs-on' (the machine it runs on)", "gha")
      if (!j.steps && !j.uses) mark(rep, idx, base, "error", "Job '" + jn + "' needs 'steps'", "gha")
      asArr(j.needs).forEach((n) => { if (typeof n === "string" && !jobNames.includes(n)) mark(rep, idx, base.concat("needs"), "error", "'needs' refers to '" + n + "', which is not a job in this workflow", "gha") })
      if (Array.isArray(j.steps)) {
        const stepKeys = (i) => Object.keys(j.steps[i] || {})
        j.steps.forEach((st, i) => {
          if (!isObj(st)) return
          const where = (k) => {
            const lines = idx.filter((e) => e.path[0] === "jobs" && e.path[1] === jn && e.path[2] === "steps" && e.key === k)
            return lines.length ? lines[Math.min(i, lines.length - 1)] : null
          }
          if (!st.uses && !st.run) {
            const h = where(stepKeys(i)[0]) || locate(rep, idx, base.concat("steps"))
            if (h) rep.at(h.line, h.col, h.col + h.len, "error", "A step needs either 'uses' (an action) or 'run' (a command)", "gha")
          }
          if (st.uses && st.run) { const h = where("uses"); if (h) rep.at(h.line, h.col, h.col + h.len, "error", "A step cannot have both 'uses' and 'run'", "gha") }
          Object.keys(st).forEach((k) => { if (!STEP.has(k)) { const h = where(k); const sg = closest(k, [...STEP]); if (h) rep.at(h.line, h.col, h.col + h.len, sg ? "warning" : "info", "Unknown step key '" + k + "'" + (sg ? ". Did you mean '" + sg + "'?" : ""), "gha") } })
          if (typeof st.uses === "string" && !/^\.\/|^docker:\/\//.test(st.uses) && !/@/.test(st.uses)) { const h = where("uses"); if (h) rep.at(h.line, h.col, h.col + h.len, "error", "'" + st.uses + "' needs a version: write " + st.uses + "@v1 (a tag, branch or SHA)", "gha") }
        })
      }
    })
  }

  const K8S_API = { Deployment: "apps/v1", StatefulSet: "apps/v1", DaemonSet: "apps/v1", ReplicaSet: "apps/v1", Service: "v1", ConfigMap: "v1", Secret: "v1", Pod: "v1", Namespace: "v1", PersistentVolumeClaim: "v1", PersistentVolume: "v1", ServiceAccount: "v1", Ingress: "networking.k8s.io/v1", NetworkPolicy: "networking.k8s.io/v1", Job: "batch/v1", CronJob: "batch/v1", Role: "rbac.authorization.k8s.io/v1", RoleBinding: "rbac.authorization.k8s.io/v1", ClusterRole: "rbac.authorization.k8s.io/v1", ClusterRoleBinding: "rbac.authorization.k8s.io/v1" }
  flavors.kubernetes = function (rep, text) {
    if (!libs.jsyaml) return
    // Split into documents on '---' lines so positions stay right.
    const docs = []
    let start = 0
    rep.lines.forEach((l, ln) => { if (/^---\s*(#.*)?$/.test(l)) { docs.push([start, ln]); start = ln + 1 } })
    docs.push([start, rep.lines.length])
    docs.forEach(([a, b]) => {
      const chunk = rep.lines.slice(a, b).join("\n")
      if (!chunk.trim()) return
      let doc
      try { doc = libs.jsyaml.load(chunk) } catch (e) { return }
      if (!isObj(doc)) return
      const idx = F().yamlIndex(rep.lines.slice(a, b), a)
      const at = (path, sev, msg) => mark(rep, idx, path, sev, msg, "k8s")
      if (!doc.apiVersion) at(["kind"], "error", "Missing 'apiVersion'")
      if (!doc.kind) { at(["apiVersion"], "error", "Missing 'kind' (for example Deployment or Service)"); return }
      const want = K8S_API[doc.kind]
      if (want && doc.apiVersion && doc.apiVersion !== want) {
        const old = /^(extensions\/v1beta1|apps\/v1beta[12]|networking\.k8s\.io\/v1beta1|batch\/v1beta1)$/.test(doc.apiVersion)
        at(["apiVersion"], "error", old ? "'" + doc.apiVersion + "' was removed from Kubernetes. Use '" + want + "' for " + doc.kind : doc.kind + " uses apiVersion '" + want + "', not '" + doc.apiVersion + "'")
      }
      if (!isObj(doc.metadata) || !(doc.metadata.name || doc.metadata.generateName)) at(["metadata"], "error", "Missing 'metadata.name'")
      else if (typeof doc.metadata.name === "string" && !/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(doc.metadata.name)) at(["metadata", "name"], "error", "Invalid name '" + doc.metadata.name + "': use lowercase letters, digits, '-' and '.'")
      const podSpec = doc.kind === "Pod" ? doc.spec : doc.kind === "CronJob" ? doc.spec && doc.spec.jobTemplate && doc.spec.jobTemplate.spec && doc.spec.jobTemplate.spec.template && doc.spec.jobTemplate.spec.template.spec : doc.spec && doc.spec.template && doc.spec.template.spec
      if (["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet"].includes(doc.kind)) {
        const sel = doc.spec && doc.spec.selector && doc.spec.selector.matchLabels
        const lab = doc.spec && doc.spec.template && doc.spec.template.metadata && doc.spec.template.metadata.labels
        if (!doc.spec) at(["kind"], "error", doc.kind + " needs a 'spec'")
        else if (!doc.spec.selector) at(["spec"], "error", "spec.selector is required for a " + doc.kind)
        else if (isObj(sel) && isObj(lab)) {
          const bad = Object.keys(sel).find((k) => lab[k] !== sel[k])
          if (bad) at(["spec", "selector"], "error", "selector.matchLabels '" + bad + "' does not match the pod template labels, so the " + doc.kind + " would never find its pods")
        }
      }
      if (isObj(podSpec)) {
        asArr(podSpec.containers).forEach((c) => {
          if (!isObj(c)) return
          if (!c.name) at(["spec", "containers"], "error", "Every container needs a 'name'")
          if (!c.image) at(["spec", "containers"], "error", "Container '" + (c.name || "?") + "' needs an 'image'")
          else if (typeof c.image === "string" && !/@sha256:/.test(c.image) && (!c.image.split("/").pop().includes(":") || /:latest$/.test(c.image))) {
            const h = idx.find((e) => e.key === "image")
            if (h) rep.at(h.line, h.col, h.col + h.len, "info", "Pin the image tag: ':latest' (or no tag) makes rollouts unpredictable", "k8s")
          }
          asArr(c.ports).forEach((p) => { if (isObj(p) && (p.containerPort < 1 || p.containerPort > 65535)) at(["spec", "containers"], "error", "containerPort " + p.containerPort + " is out of range (1-65535)") })
        })
        if (podSpec.containers === undefined) at(["spec"], "error", "A pod spec needs 'containers'")
      }
      if (doc.kind === "Secret" && isObj(doc.data)) {
        Object.keys(doc.data).forEach((k) => { if (typeof doc.data[k] === "string" && !/^[A-Za-z0-9+/=\s]*$/.test(doc.data[k])) at(["data", k], "error", "Secret 'data' values must be base64. Use 'stringData' for plain text") })
      }
    })
  }

  const NPM_TOP = setOf("name version description keywords homepage bugs license author contributors maintainers funding files main browser bin man directories repository scripts config dependencies devDependencies peerDependencies peerDependenciesMeta optionalDependencies bundledDependencies bundleDependencies engines engineStrict os cpu libc private publishConfig workspaces type exports imports module types typings sideEffects packageManager overrides resolutions volta jest eslintConfig prettier babel browserslist lint-staged husky nyc ava mocha stylelint unpkg jsdelivr style sass umd:main jsnext:main react-native deprecated")
  function findJsonKey(rep, key, within) {
    const re = new RegExp('"' + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"\\s*:')
    for (let ln = 0; ln < rep.lines.length; ln++) {
      if (within && ln < within) continue
      const m = re.exec(rep.lines[ln])
      if (m) return { ln, col: m.index, len: key.length + 2 }
    }
    return null
  }
  function jsonMark(rep, key, sev, msg, rule, within) {
    const h = findJsonKey(rep, key, within) || { ln: 0, col: 0, len: 1 }
    rep.at(h.ln, h.col, h.col + h.len, sev, msg, rule)
  }
  flavors.npm = function (rep, text) {
    let doc
    try { doc = JSON.parse(text) } catch (e) { return }
    if (!isObj(doc)) return
    Object.keys(doc).forEach((k) => { if (!NPM_TOP.has(k) && !/^_|^x-/.test(k) && !["dependancies", "devDependancies", "script"].includes(k)) { const s = closest(k, [...NPM_TOP]); if (s) jsonMark(rep, k, "warning", "Unknown package.json field '" + k + "'. Did you mean '" + s + "'?", "npm") } })
    if (!doc.private && !doc.name) rep.at(0, 0, 1, "info", "package.json has no 'name' (needed to publish)", "npm")
    if (typeof doc.name === "string" && !/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(doc.name)) jsonMark(rep, "name", "error", "Invalid package name '" + doc.name + "': use lowercase letters, digits, '-', '_', '.'", "npm")
    if (typeof doc.version === "string" && !/^\d+\.\d+\.\d+(-[\w.]+)?(\+[\w.]+)?$/.test(doc.version)) jsonMark(rep, "version", "error", "'" + doc.version + "' is not a valid semver version (like 1.2.3)", "npm")
    if (isObj(doc.scripts)) Object.keys(doc.scripts).forEach((k) => { if (typeof doc.scripts[k] !== "string") jsonMark(rep, k, "error", "Script '" + k + "' must be a string command", "npm") })
    ;["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].forEach((sec) => {
      if (!isObj(doc[sec])) return
      Object.keys(doc[sec]).forEach((k) => {
        if (typeof doc[sec][k] !== "string") jsonMark(rep, k, "error", "Version of '" + k + "' must be a string", "npm")
        else if (doc[sec][k] === "" || /\s{2,}/.test(doc[sec][k])) jsonMark(rep, k, "warning", "'" + k + "' has an empty or odd version range", "npm")
      })
    })
    if (isObj(doc.dependencies) && isObj(doc.devDependencies)) Object.keys(doc.dependencies).forEach((k) => { if (k in doc.devDependencies) jsonMark(rep, k, "warning", "'" + k + "' is listed in both dependencies and devDependencies", "npm") })
    if (doc.main && typeof doc.main !== "string") jsonMark(rep, "main", "error", "'main' must be a string path", "npm")
    ;["dependancies", "devDependancies", "script"].forEach((typo) => { if (typo in doc) jsonMark(rep, typo, "error", "Misspelled field '" + typo + "'", "npm") })
  }

  const TS_OPTS = setOf("target module moduleResolution lib jsx strict noImplicitAny strictNullChecks strictFunctionTypes strictBindCallApply strictPropertyInitialization noImplicitThis useUnknownInCatchVariables alwaysStrict noUnusedLocals noUnusedParameters exactOptionalPropertyTypes noImplicitReturns noFallthroughCasesInSwitch noUncheckedIndexedAccess noImplicitOverride noPropertyAccessFromIndexSignature allowUnusedLabels allowUnreachableCode esModuleInterop allowSyntheticDefaultImports forceConsistentCasingInFileNames skipLibCheck skipDefaultLibCheck declaration declarationMap emitDeclarationOnly sourceMap inlineSourceMap inlineSources outDir outFile rootDir rootDirs baseUrl paths types typeRoots resolveJsonModule allowJs checkJs maxNodeModuleJsDepth isolatedModules verbatimModuleSyntax importHelpers downlevelIteration noEmit noEmitOnError removeComments preserveConstEnums composite incremental tsBuildInfoFile experimentalDecorators emitDecoratorMetadata useDefineForClassFields jsxFactory jsxFragmentFactory jsxImportSource importsNotUsedAsValues preserveValueImports allowImportingTsExtensions moduleDetection customConditions resolvePackageJsonExports resolvePackageJsonImports noLib noResolve stripInternal pretty diagnostics listFiles listEmittedFiles traceResolution charset keyofStringsOnly newLine suppressImplicitAnyIndexErrors disableSizeLimit plugins allowArbitraryExtensions erasableSyntaxOnly rewriteRelativeImportExtensions")
  const TS_TOP = setOf("compilerOptions include exclude files extends references compileOnSave watchOptions typeAcquisition ts-node")
  flavors.tsconfig = function (rep, text) {
    // comments and trailing commas are allowed here; strip them to read the structure
    let doc
    try { doc = JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || "").replace(/,(\s*[}\]])/g, "$1")) } catch (e) { return }
    if (!isObj(doc)) return
    Object.keys(doc).forEach((k) => { if (!TS_TOP.has(k)) { const s = closest(k, [...TS_TOP]); jsonMark(rep, k, s ? "warning" : "info", "Unknown tsconfig field '" + k + "'" + (s ? ". Did you mean '" + s + "'?" : ""), "tsconfig") } })
    const co = doc.compilerOptions
    if (!isObj(co)) return
    const BOOL = setOf("strict noImplicitAny strictNullChecks noUnusedLocals noUnusedParameters esModuleInterop skipLibCheck declaration sourceMap noEmit resolveJsonModule allowJs checkJs isolatedModules incremental composite forceConsistentCasingInFileNames experimentalDecorators emitDecoratorMetadata downlevelIteration removeComments")
    Object.keys(co).forEach((k) => {
      if (!TS_OPTS.has(k)) { const s = closest(k, [...TS_OPTS]); jsonMark(rep, k, s ? "warning" : "info", "Unknown compiler option '" + k + "'" + (s ? ". Did you mean '" + s + "'?" : ""), "tsconfig"); return }
      if (BOOL.has(k) && typeof co[k] !== "boolean") jsonMark(rep, k, "error", "'" + k + "' must be true or false (not " + JSON.stringify(co[k]) + ")", "tsconfig")
    })
    if (typeof co.target === "string" && !/^(es3|es5|es6|es2015|es2016|es2017|es2018|es2019|es2020|es2021|es2022|es2023|es2024|esnext)$/i.test(co.target)) jsonMark(rep, "target", "error", "Invalid target '" + co.target + "'. Use es5, es2015 ... es2024 or esnext", "tsconfig")
    if (typeof co.module === "string" && !/^(none|commonjs|amd|system|umd|es6|es2015|es2020|es2022|esnext|node16|node18|nodenext|preserve)$/i.test(co.module)) jsonMark(rep, "module", "error", "Invalid module '" + co.module + "'", "tsconfig")
    if (co.lib !== undefined && !Array.isArray(co.lib)) jsonMark(rep, "lib", "error", "'lib' must be an array of strings", "tsconfig")
    if (co.paths && !co.baseUrl && !/moduleResolution/.test(JSON.stringify(co)) && false) jsonMark(rep, "paths", "info", "'paths' usually needs 'baseUrl'", "tsconfig")
  }
  flavors.jsonc = function () { /* comments and trailing commas are allowed: handled by the JSON checker */ }

  const EC_KEYS = { root: /^(true|false)$/i, indent_style: /^(tab|space)$/i, indent_size: /^(\d+|tab)$/i, tab_width: /^\d+$/, end_of_line: /^(lf|cr|crlf)$/i, charset: /^(latin1|utf-8|utf-8-bom|utf-16be|utf-16le)$/i, trim_trailing_whitespace: /^(true|false)$/i, insert_final_newline: /^(true|false)$/i, max_line_length: /^(\d+|off)$/i, quote_type: /^(single|double|auto)$/i }
  flavors.editorconfig = function (rep) {
    let inSection = false
    rep.lines.forEach((l, ln) => {
      const t = l.trim()
      if (!t || /^[#;]/.test(t)) return
      if (t[0] === "[") { inSection = true; return }
      const m = /^([^=:]+?)\s*[=:]\s*(.*)$/.exec(t)
      if (!m) return
      const k = m[1].trim().toLowerCase()
      const col = l.indexOf(m[1].trim())
      if (!EC_KEYS[k]) {
        const s = closest(k, Object.keys(EC_KEYS))
        if (s) rep.at(ln, col, col + k.length, "warning", "Unknown EditorConfig property '" + k + "'. Did you mean '" + s + "'?", "editorconfig")
        return
      }
      if (k === "root" && inSection) rep.at(ln, col, col + k.length, "error", "'root' must be in the preamble, before the first [section]", "editorconfig")
      const val = m[2].replace(/\s+[#;].*$/, "").trim()
      if (!EC_KEYS[k].test(val)) { const at = l.indexOf(val, col + k.length); rep.at(ln, at, at + val.length, "error", "'" + val + "' is not a valid value for " + k, "editorconfig") }
    })
  }

  // human label for the status line
  core.flavorNames = { compose: "Docker Compose", "github-actions": "GitHub Actions", kubernetes: "Kubernetes", npm: "package.json", tsconfig: "tsconfig", jsonc: "JSON with comments", editorconfig: ".editorconfig", gitignore: ".gitignore", dockerignore: ".dockerignore" }
})(typeof window !== "undefined" ? window : globalThis)
