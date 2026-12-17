/* MST Bin file types. Maps a file name (and, for YAML, the content) to a language and a "flavor"
   (for example docker-compose.yml is YAML with the "compose" flavor), defines the editor/viewer
   grammars for gitignore, Makefile and Caddyfile, and provides flavor-aware completions.
   window.MSTFiles = { fromName, flavorFor, yamlIndex, hint, context, FLAVOR_LABELS } */
(function (root) {
  "use strict"

  // ---------- file name -> language / flavor ----------
  const EXACT = {
    "dockerfile": { language: "dockerfile" },
    "containerfile": { language: "dockerfile" },
    "docker-compose.yml": { language: "yaml", flavor: "compose" },
    "docker-compose.yaml": { language: "yaml", flavor: "compose" },
    "compose.yml": { language: "yaml", flavor: "compose" },
    "compose.yaml": { language: "yaml", flavor: "compose" },
    "caddyfile": { language: "caddyfile" },
    "nginx.conf": { language: "nginx" },
    "nginx.config": { language: "nginx" },
    "makefile": { language: "makefile" },
    "gnumakefile": { language: "makefile" },
    ".editorconfig": { language: "ini", flavor: "editorconfig" },
    ".gitconfig": { language: "ini" },
    ".npmrc": { language: "ini" },
    ".yarnrc": { language: "plaintext" },
    ".pypirc": { language: "ini" },
    "pytest.ini": { language: "ini" },
    "tox.ini": { language: "ini" },
    "setup.cfg": { language: "ini" },
    "my.cnf": { language: "ini" },
    "php.ini": { language: "ini" },
    "package.json": { language: "json", flavor: "npm" },
    "tsconfig.json": { language: "json", flavor: "tsconfig" },
    "jsconfig.json": { language: "json", flavor: "tsconfig" },
    "composer.json": { language: "json" },
    "manifest.json": { language: "json" },
    ".eslintrc": { language: "json", flavor: "jsonc" },
    ".babelrc": { language: "json", flavor: "jsonc" },
    ".prettierrc": { language: "json", flavor: "jsonc" },
    ".swcrc": { language: "json", flavor: "jsonc" },
    "devcontainer.json": { language: "json", flavor: "jsonc" },
    "pyproject.toml": { language: "toml" },
    "cargo.toml": { language: "toml" },
    "cargo.lock": { language: "toml" },
    "poetry.lock": { language: "toml" },
    "netlify.toml": { language: "toml" },
    "rustfmt.toml": { language: "toml" },
    ".gitlab-ci.yml": { language: "yaml", flavor: "gitlab-ci" },
    ".travis.yml": { language: "yaml" },
    "chart.yaml": { language: "yaml", flavor: "helm-chart" },
    "values.yaml": { language: "yaml", flavor: "helm-values" },
    "values.yml": { language: "yaml", flavor: "helm-values" },
    "chart.yml": { language: "yaml", flavor: "helm-chart" },
    "action.yml": { language: "yaml", flavor: "github-action" },
    "action.yaml": { language: "yaml", flavor: "github-action" },
    "kustomization.yaml": { language: "yaml", flavor: "kubernetes" },
    "serverless.yml": { language: "yaml" },
    "pnpm-workspace.yaml": { language: "yaml" },
    ".pre-commit-config.yaml": { language: "yaml" },
    "mkdocs.yml": { language: "yaml" },
    "openapi.yaml": { language: "yaml" },
    "openapi.yml": { language: "yaml" },
    "readme": { language: "markdown" },
    "license": { language: "plaintext" },
    "codeowners": { language: "plaintext" },
    "procfile": { language: "plaintext" },
    "requirements.txt": { language: "plaintext" },
    "jenkinsfile": { language: "groovy", flavor: "jenkinsfile" },
    "terraform.tfvars": { language: "terraform" },
    ".terraform.lock.hcl": { language: "terraform" },
    "terragrunt.hcl": { language: "terraform" },
    "docker-bake.hcl": { language: "terraform" },
    "terraform.tfstate": { language: "json" },
    "build.gradle": { language: "groovy" },
    "settings.gradle": { language: "groovy" },
    "tiltfile": { language: "python" },
    "build.bazel": { language: "python" },
    "workspace": { language: "python" },
    "pipfile": { language: "toml" },
    "go.mod": { language: "plaintext" },
    "go.sum": { language: "plaintext" },
    ".nvmrc": { language: "plaintext" },
    ".node-version": { language: "plaintext" },
    ".python-version": { language: "plaintext" },
    ".tool-versions": { language: "plaintext" },
    "cmakelists.txt": { language: "plaintext" },
    ".yarnrc": { language: "plaintext" },
    ".npmrc": { language: "ini" },
    ".gitconfig": { language: "ini" },
    ".gitmodules": { language: "ini" },
    "setup.cfg": { language: "ini" },
    "tox.ini": { language: "ini" },
    "pytest.ini": { language: "ini" },
    ".flake8": { language: "ini" },
    ".pylintrc": { language: "ini" },
    ".coveragerc": { language: "ini" },
    "ansible.cfg": { language: "ini" },
    "my.cnf": { language: "ini" },
    "php.ini": { language: "ini" },
    "dependabot.yml": { language: "yaml" },
    "dependabot.yaml": { language: "yaml" },
    "azure-pipelines.yml": { language: "yaml" },
    "bitbucket-pipelines.yml": { language: "yaml" },
    ".drone.yml": { language: "yaml" },
    "cloudbuild.yaml": { language: "yaml" },
    "buildspec.yml": { language: "yaml" },
    "appveyor.yml": { language: "yaml" },
    "taskfile.yml": { language: "yaml" },
    "helmfile.yaml": { language: "yaml" },
    "playbook.yml": { language: "yaml" },
    "site.yml": { language: "yaml" },
    "composer.json": { language: "json" },
    "vercel.json": { language: "json" },
    "firebase.json": { language: "json" },
    "wrangler.toml": { language: "toml" },
    "fly.toml": { language: "toml" },
    "renovate.json": { language: "json", flavor: "jsonc" },
    "launch.json": { language: "json", flavor: "jsonc" },
    "tasks.json": { language: "json", flavor: "jsonc" },
    "settings.json": { language: "json", flavor: "jsonc" },
    "extensions.json": { language: "json", flavor: "jsonc" },
    "skaffold.yaml": { language: "yaml", flavor: "kubernetes" },
    ".gitkeep": { language: "plaintext" },
    ".keep": { language: "plaintext" },
    ".gitattributes": { language: "plaintext" },
    ".htaccess": { language: "plaintext" },
    "robots.txt": { language: "plaintext" },
    "crontab": { language: "plaintext" },
    "hosts": { language: "plaintext" },
    ".bashrc": { language: "bash" },
    ".bash_profile": { language: "bash" },
    ".bash_aliases": { language: "bash" },
    ".zshrc": { language: "bash" },
    ".zprofile": { language: "bash" },
    ".profile": { language: "bash" },
    "gemfile": { language: "ruby" },
    "rakefile": { language: "ruby" },
    "vagrantfile": { language: "ruby" },
    "podfile": { language: "ruby" },
    "brewfile": { language: "ruby" },
    "fastfile": { language: "ruby" },
    "gradlew": { language: "bash" },
    "mvnw": { language: "bash" }
  }

  const IGNORE_FILES = new Set([
    ".gitignore", ".dockerignore", ".npmignore", ".prettierignore", ".eslintignore", ".gcloudignore",
    ".slugignore", ".helmignore", ".vercelignore", ".hgignore", ".cfignore", ".ebignore", ".stylelintignore",
    ".terraformignore", ".bzrignore", ".containerignore", ".vscodeignore", ".funcignore", ".yarnignore"
  ])

  const EXT = {
    py: "python", pyw: "python", pyi: "python",
    js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
    ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
    html: "html", htm: "html", xhtml: "html", vue: "html", svelte: "html",
    css: "css", scss: "css", less: "css",
    json: "json", jsonc: { language: "json", flavor: "jsonc" }, json5: { language: "json", flavor: "jsonc" }, geojson: "json", webmanifest: "json", ndjson: "json", jsonl: "json", har: "json",
    sh: "bash", bash: "bash", zsh: "bash", ksh: "bash", fish: "bash", command: "bash",
    c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp", ino: "cpp",
    cs: "csharp", csx: "csharp", java: "java", go: "go", rs: "rust", kt: "kotlin", kts: "kotlin",
    swift: "swift", php: "php", rb: "ruby", rake: "ruby", gemspec: "ruby", lua: "lua", pl: "perl", pm: "perl",
    sql: "sql", psql: "sql", mysql: "sql",
    yml: "yaml", yaml: "yaml",
    xml: "xml", svg: "xml", xsd: "xml", xsl: "xml", xslt: "xml", plist: "xml", rss: "xml", atom: "xml", csproj: "xml", vbproj: "xml", fsproj: "xml", props: "xml", targets: "xml", resx: "xml", wsdl: "xml", pom: "xml",
    md: "markdown", markdown: "markdown", mdx: "markdown",
    ini: "ini", cfg: "ini", properties: "ini", conf: null, editorconfig: { language: "ini", flavor: "editorconfig" },
    toml: "toml", env: "env", log: "log", txt: "plaintext", text: "plaintext", csv: "plaintext", tsv: "plaintext",
    mk: "makefile", mak: "makefile", make: "makefile",
    caddyfile: "caddyfile", dockerfile: "dockerfile",
    gitignore: "gitignore", dockerignore: "gitignore",
    nginx: "nginx",
    tf: "terraform", tfvars: "terraform", hcl: "terraform", nomad: "terraform", pkr: "terraform",
    groovy: "groovy", gradle: "groovy", gvy: "groovy"
  }

  function norm(x) { return typeof x === "string" ? { language: x } : x }

  // Returns { language, flavor? } or null. Only the base name is used (no paths).
  function fromName(name) {
    const raw = String(name || "").trim().split(/[\\/]/).pop()
    if (!raw) return null
    const n = raw.toLowerCase()
    if (EXACT[n]) return Object.assign({}, EXACT[n])
    if (IGNORE_FILES.has(n)) return { language: "gitignore", flavor: n === ".dockerignore" || n === ".containerignore" ? "dockerignore" : "gitignore" }
    if (/^docker-compose[.\w-]*\.ya?ml$/.test(n) || /^compose[.\w-]*\.ya?ml$/.test(n)) return { language: "yaml", flavor: "compose" }
    if (/^dockerfile[.\w-]*$/.test(n) || /^[\w.-]+\.dockerfile$/.test(n)) return { language: "dockerfile" }
    if (/^\.env(\.|$)/.test(n) || /\.env$/.test(n) || /^env\.(example|sample|local|dev|prod)/.test(n)) return { language: "env" }
    if (/^(tsconfig|jsconfig)[.\w-]*\.json$/.test(n)) return { language: "json", flavor: "tsconfig" }
    if (/^\.(eslintrc|babelrc|prettierrc|stylelintrc|swcrc|mocharc)\.json$/.test(n) || /^\.(eslintrc|prettierrc|stylelintrc)\.ya?ml$/.test(n)) return { language: n.endsWith("json") ? "json" : "yaml", flavor: n.endsWith("json") ? "jsonc" : undefined }
    if (/^(k8s|kube|kubernetes|deployment|service|ingress|configmap|statefulset|daemonset|cronjob)[.\w-]*\.ya?ml$/.test(n)) return { language: "yaml", flavor: "kubernetes" }
    if (/^values[.\w-]*\.ya?ml$/.test(n)) return { language: "yaml", flavor: "helm-values" }
    if (/(^|[.-])gitlab-ci[.\w-]*\.ya?ml$/.test(n)) return { language: "yaml", flavor: "gitlab-ci" }
    if (/^jenkinsfile[.\w-]*$/.test(n) || /\.jenkinsfile$/.test(n)) return { language: "groovy", flavor: "jenkinsfile" }
    if (/\.tf\.json$/.test(n)) return { language: "json" }
    if (/^nginx[.\w-]*\.conf$/.test(n) || /\.nginx$/.test(n)) return { language: "nginx" }
    if (/^caddyfile[.\w-]*$/.test(n)) return { language: "caddyfile" }
    if (/^(?:[\w.-]+\.)?(?:ya?ml)$/.test(n) && /(^|[.-])(workflow|ci|actions?)([.-]|$)/.test(n)) return { language: "yaml", flavor: "github-actions" }
    const dot = n.lastIndexOf(".")
    if (dot > 0 || (dot === 0 && n.length > 1 && !n.slice(1).includes("."))) {
      const hit = EXT[n.slice(dot + 1)]
      if (hit) return norm(hit)
    }
    return null
  }

  // The flavor for the active file. Name wins; YAML content is sniffed when the name says nothing.
  function flavorFor(name, language, text) {
    const byName = fromName(name)
    if (byName && byName.flavor && byName.language === language) return byName.flavor
    if (language === "yaml") {
      const t = String(text || "").slice(0, 200000)
      if (/^services:\s*(#.*)?$/m.test(t) && !/^apiVersion:/m.test(t)) return "compose"
      if (/^on:\s*(#.*)?$|^on:\s*\S|^"on":/m.test(t) && /^jobs:\s*(#.*)?$/m.test(t)) return "github-actions"
      if (/^apiVersion:\s*\S/m.test(t) && /^kind:\s*\S/m.test(t)) return "kubernetes"
      if (/^stages:\s*(#.*)?$/m.test(t) && /^\s+script:/m.test(t)) return "gitlab-ci"
      if (/^runs:\s*(#.*)?$/m.test(t) && /^\s+using:\s*\S/m.test(t) && !/^jobs:/m.test(t)) return "github-action"
      if (/^apiVersion:\s*v[12]\s*$/m.test(t) && /^name:\s*\S/m.test(t) && /^version:\s*\S/m.test(t) && !/^kind:/m.test(t)) return "helm-chart"
    }
    if (language === "groovy" && /^\s*pipeline\s*\{/m.test(String(text || "").slice(0, 200000))) return "jenkinsfile"
    if (language === "json" && byName && byName.flavor === "jsonc") return "jsonc"
    return ""
  }

  const FLAVOR_LABELS = {
    compose: "Docker Compose", "github-actions": "GitHub Actions", kubernetes: "Kubernetes", "gitlab-ci": "GitLab CI",
    npm: "package.json", tsconfig: "tsconfig", jsonc: "JSON with comments", editorconfig: ".editorconfig",
    gitignore: ".gitignore", dockerignore: ".dockerignore",
    "github-action": "GitHub Action", "helm-chart": "Helm chart", "helm-values": "Helm values", jenkinsfile: "Jenkinsfile"
  }

  // ---------- YAML key index (positions without a full parser) ----------
  // Returns [{ line, col, indent, key, path }] for every "key:" in block mappings.
  function yamlIndex(lines, startLine) {
    const out = []
    const stack = []
    let blockIndent = -1
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (!l.trim() || /^\s*#/.test(l)) continue
      const lead = l.length - l.trimStart().length
      if (blockIndent >= 0) { if (lead > blockIndent) continue; blockIndent = -1 }
      let col = lead
      let rest = l.slice(lead)
      while (/^-\s+/.test(rest)) { const m = /^-\s+/.exec(rest)[0].length; col += m; rest = rest.slice(m) }
      if (rest === "-") continue
      const m = /^("[^"]*"|'[^']*'|[^\s#:'"{\[\]&*!|>%@`,][^#:]*?)\s*:(?:\s|$)/.exec(rest)
      if (!m) continue
      const key = m[1].replace(/^["']|["']$/g, "")
      while (stack.length && stack[stack.length - 1].col >= col) stack.pop()
      const path = stack.map((s) => s.key).concat(key)
      out.push({ line: i + (startLine || 0), col, indent: lead, key, path, len: m[1].length })
      stack.push({ col, key })
      if (/:\s*[|>][+-]?\d*\s*(#.*)?$/.test(rest)) blockIndent = lead < col ? lead : col - 1 < 0 ? 0 : col - 1
    }
    return out
  }

  // ---------- grammars for gitignore, Makefile, Caddyfile ----------
  if (root.hljs && typeof root.hljs.registerLanguage === "function") {
    if (!root.hljs.getLanguage("gitignore")) {
      root.hljs.registerLanguage("gitignore", (hljs) => ({
        name: "gitignore",
        aliases: ["dockerignore", "npmignore"],
        disableAutodetect: true,
        contains: [
          hljs.HASH_COMMENT_MODE,
          { className: "keyword", begin: /^!/ },
          { className: "meta", begin: /\*\*|[*?]|\[[^\]]*\]/ },
          { className: "string", begin: /^[^#!\s][^\s]*\/$/m },
          { className: "attr", begin: /^\//m }
        ]
      }))
    }
    if (!root.hljs.getLanguage("caddyfile")) {
      root.hljs.registerLanguage("caddyfile", (hljs) => ({
        name: "Caddyfile",
        aliases: ["caddy"],
        disableAutodetect: true,
        keywords: {
          keyword: "reverse_proxy file_server respond redir root encode handle handle_path route header log tls php_fastcgi rewrite try_files basic_auth basicauth import templates request_body uri vars map bind metrics skip_log abort error forward_auth handle_errors invoke method tracing acme_server",
          literal: "on off true false"
        },
        contains: [
          hljs.HASH_COMMENT_MODE,
          hljs.QUOTE_STRING_MODE,
          { className: "variable", begin: /\{[$\w.:\-\[\]]+\}/ },
          { className: "symbol", begin: /@[\w-]+/ },
          { className: "number", begin: /\b\d+(?:\.\d+)?(?:ms|s|m|h|KB|MB|GB)?\b/ },
          { className: "link", begin: /\bhttps?:\/\/[^\s{}]+/ }
        ]
      }))
    }
  }

  if (root.hljs && typeof root.hljs.registerLanguage === "function") {
    if (!root.hljs.getLanguage("terraform")) {
      root.hljs.registerLanguage("terraform", (hljs) => ({
        name: "Terraform",
        aliases: ["tf", "hcl", "tfvars"],
        disableAutodetect: true,
        keywords: {
          keyword: "resource data variable output locals module provider terraform moved import check removed dynamic for_each count depends_on lifecycle provisioner backend required_providers required_version for in if",
          literal: "true false null"
        },
        contains: [
          hljs.HASH_COMMENT_MODE,
          hljs.C_LINE_COMMENT_MODE,
          hljs.C_BLOCK_COMMENT_MODE,
          { className: "string", begin: /"/, end: /"/, contains: [{ className: "subst", begin: /\$\{/, end: /\}/, keywords: "var local module data each count path terraform self" }, { begin: /\\./ }] },
          { className: "string", begin: /<<-?\s*([A-Za-z_]\w*)/, end: /^\s*\1$/m },
          hljs.C_NUMBER_MODE,
          { className: "attr", begin: /^\s*[A-Za-z_][\w-]*(?=\s*=)/m }
        ]
      }))
    }
    if (!root.hljs.getLanguage("groovy")) {
      root.hljs.registerLanguage("groovy", (hljs) => ({
        name: "Groovy",
        aliases: ["gvy", "gradle", "jenkinsfile"],
        disableAutodetect: true,
        keywords: {
          keyword: "def class interface enum extends implements import package return if else for while do switch case default break continue try catch finally throw throws new in as instanceof static final private public protected abstract void pipeline agent stages stage steps post environment options parameters triggers tools when parallel matrix script",
          literal: "true false null",
          built_in: "sh bat echo checkout git node dir withCredentials credentials sleep timeout retry error archiveArtifacts junit input build"
        },
        contains: [
          hljs.C_LINE_COMMENT_MODE,
          hljs.C_BLOCK_COMMENT_MODE,
          { className: "string", begin: /'{3}/, end: /'{3}/ },
          { className: "string", begin: /"{3}/, end: /"{3}/, contains: [{ className: "subst", begin: /\$\{/, end: /\}/ }] },
          { className: "string", begin: /'/, end: /'/, contains: [{ begin: /\\./ }] },
          { className: "string", begin: /"/, end: /"/, contains: [{ className: "subst", begin: /\$\{/, end: /\}/ }, { className: "subst", begin: /\$\w+/ }, { begin: /\\./ }] },
          hljs.C_NUMBER_MODE,
          { className: "symbol", begin: /\b[A-Za-z_]\w*(?=\s*:)/ }
        ]
      }))
    }
  }

  if (root.CodeMirror && typeof root.CodeMirror.defineSimpleMode === "function") {
    const CM = root.CodeMirror
    if (!CM.modes.terraform) {
      CM.defineSimpleMode("terraform", {
        start: [
          { regex: /#.*|\/\/.*/, token: "comment" },
          { regex: /\/\*/, token: "comment", next: "comment" },
          { regex: /<<-?\s*[A-Za-z_]\w*\s*$/, token: "string", next: "heredoc" },
          { regex: /"/, token: "string", push: "str" },
          { regex: /(?:resource|data|variable|output|locals|module|provider|terraform|moved|import|check|removed|dynamic|lifecycle|provisioner|backend|required_providers)\b/, token: "keyword", sol: true },
          { regex: /(?:for_each|count|depends_on|for|in|if)\b/, token: "keyword" },
          { regex: /\b(?:true|false|null)\b/, token: "atom" },
          { regex: /\b(?:var|local|module|data|each|path|self)\.[\w.\[\]*-]*/, token: "variable-2" },
          { regex: /\b\d+(?:\.\d+)?\b/, token: "number" },
          { regex: /[A-Za-z_][\w-]*(?=\s*=[^=>])/, token: "attribute", sol: true },
          { regex: /[{}\[\]()]/, token: "bracket" }
        ],
        comment: [{ regex: /.*?\*\//, token: "comment", next: "start" }, { regex: /.*/, token: "comment" }],
        str: [
          { regex: /\$\{/, token: "variable-2", push: "interp" },
          { regex: /\\./, token: "string-2" },
          { regex: /"/, token: "string", pop: true },
          { regex: /[^"\\$]+|\$/, token: "string" }
        ],
        interp: [{ regex: /\}/, token: "variable-2", pop: true }, { regex: /[^}]+/, token: "variable-2" }],
        heredoc: [{ regex: /^\s*[A-Za-z_]\w*\s*$/, token: "string", next: "start" }, { regex: /.*/, token: "string" }],
        meta: { lineComment: "#" }
      })
      CM.defineMIME("text/x-terraform", "terraform")
    }
    if (!CM.modes.gitignore) {
      CM.defineSimpleMode("gitignore", {
        start: [
          { regex: /#.*/, token: "comment", sol: true },
          { regex: /!/, token: "keyword", sol: true },
          { regex: /\*\*|[*?]|\[[^\]\n]*\]/, token: "meta" },
          { regex: /\\./, token: "string-2" },
          { regex: /[^\s*?\[\\]+\/(?=\s|$)/, token: "string" },
          { regex: /[^\s*?\[\\]+/, token: null }
        ],
        meta: { lineComment: "#" }
      })
      CM.defineMIME("text/x-gitignore", "gitignore")
    }
    if (!CM.modes.makefile) {
      CM.defineSimpleMode("makefile", {
        start: [
          { regex: /#.*/, token: "comment" },
          { regex: /\$\$/, token: null },
          { regex: /\$[({]/, token: "variable-2", push: "ref" },
          { regex: /\$[@<^?*%+|]/, token: "variable-2" },
          { regex: /(?:\.PHONY|\.DEFAULT|\.SUFFIXES|\.PRECIOUS|\.SECONDARY|\.INTERMEDIATE|\.DELETE_ON_ERROR|\.ONESHELL|\.SILENT|\.NOTPARALLEL|\.DEFAULT_GOAL)\b/, token: "builtin", sol: true },
          { regex: /(?:ifeq|ifneq|ifdef|ifndef|else|endif|include|-include|sinclude|define|endef|export|unexport|override|vpath|private)\b/, token: "keyword", sol: true },
          { regex: /[\w.\-\/%$()]+(?=\s*(?:::?|[:+?!]?=)(?!=))/, token: "def", sol: true },
          { regex: /[:+?!]?=|::?/, token: "operator" },
          { regex: /"(?:[^\\"]|\\.)*"?/, token: "string" },
          { regex: /'[^']*'?/, token: "string" },
          { regex: /\b\d+\b/, token: "number" }
        ],
        ref: [
          { regex: /[)}]/, token: "variable-2", pop: true },
          { regex: /\$[({]/, token: "variable-2", push: "ref" },
          { regex: /[^)}$]+/, token: "variable-2" }
        ],
        meta: { lineComment: "#" }
      })
      CM.defineMIME("text/x-makefile", "makefile")
    }
    if (!CM.modes.caddyfile) {
      CM.defineSimpleMode("caddyfile", {
        start: [
          { regex: /#.*/, token: "comment" },
          { regex: /"(?:[^\\"]|\\.)*"?/, token: "string" },
          { regex: /`[^`]*`?/, token: "string" },
          { regex: /\{[$\w.:\-\[\]]+\}/, token: "variable-2" },
          { regex: /@[\w-]+/, token: "variable-3" },
          { regex: /[{}]/, token: "bracket" },
          { regex: /(?:reverse_proxy|file_server|respond|redir|root|encode|handle_path|handle_errors|handle|route|header|log|tls|php_fastcgi|rewrite|try_files|basic_auth|basicauth|import|templates|request_body|uri|vars|map|bind|metrics|skip_log|abort|error|forward_auth|invoke|method|tracing|acme_server)\b/, token: "keyword", sol: true },
          { regex: /\b(?:on|off|true|false)\b/, token: "atom" },
          { regex: /\b\d+(?:\.\d+)?(?:ms|s|m|h|KB|MB|GB)?\b/, token: "number" },
          { regex: /https?:\/\/[^\s{}]+/, token: "link" }
        ],
        meta: { lineComment: "#" }
      })
      CM.defineMIME("text/x-caddyfile", "caddyfile")
    }
  }

  // ---------- completions ----------
  const COMPOSE = {
    top: "name services networks volumes configs secrets include models",
    service: "image build container_name command entrypoint environment env_file ports expose volumes networks depends_on restart healthcheck deploy labels logging working_dir user hostname domainname privileged cap_add cap_drop devices dns dns_search extra_hosts links network_mode pid ipc tty stdin_open read_only stop_signal stop_grace_period ulimits tmpfs sysctls security_opt shm_size platform profiles pull_policy init mem_limit mem_reservation memswap_limit cpus cpu_shares cpuset configs secrets extends runtime scale group_add volumes_from develop attach annotations gpus external_links",
    build: "context dockerfile args target cache_from cache_to labels network platforms secrets ssh shm_size tags pull no_cache additional_contexts",
    healthcheck: "test interval timeout retries start_period start_interval disable",
    deploy: "replicas resources restart_policy placement update_config rollback_config mode labels endpoint_mode",
    "deploy.resources": "limits reservations",
    "deploy.restart_policy": "condition delay max_attempts window",
    logging: "driver options",
    depends_on: "condition restart required",
    networks: "driver driver_opts external name attachable internal ipam labels enable_ipv6",
    volumes: "driver driver_opts external name labels"
  }
  const GHA = {
    top: "name run-name on permissions env defaults concurrency jobs",
    job: "name runs-on needs if steps strategy env defaults outputs timeout-minutes container services permissions concurrency continue-on-error uses with secrets environment",
    step: "id if name uses run shell with env continue-on-error timeout-minutes working-directory",
    strategy: "matrix fail-fast max-parallel",
    permissions: "actions attestations checks contents deployments id-token issues discussions packages pages pull-requests repository-projects security-events statuses",
    on: "push pull_request pull_request_target workflow_dispatch workflow_call workflow_run schedule release issues issue_comment create delete fork watch repository_dispatch"
  }
  const K8S = {
    top: "apiVersion kind metadata spec data stringData type status rules subjects roleRef",
    metadata: "name namespace labels annotations generateName finalizers ownerReferences",
    spec: "replicas selector template strategy minReadySeconds revisionHistoryLimit containers initContainers volumes serviceAccountName restartPolicy nodeSelector tolerations affinity ports type clusterIP schedule jobTemplate rules tls backoffLimit completions parallelism",
    container: "name image imagePullPolicy command args ports env envFrom resources volumeMounts livenessProbe readinessProbe startupProbe securityContext workingDir lifecycle",
    resources: "limits requests",
    probe: "httpGet tcpSocket exec initialDelaySeconds periodSeconds timeoutSeconds successThreshold failureThreshold"
  }
  const GL_JOB = "script before_script after_script stage image services variables rules only except when allow_failure retry timeout needs dependencies artifacts cache environment tags extends coverage parallel trigger interruptible resource_group release secrets inherit"
  const VALUES = {
    "gitlab-ci": { when: "on_success on_failure always never manual delayed", stage: "build test deploy", image: "node:20 python:3.12 alpine:3.20 ubuntu:24.04 docker:27", policy: "pull push pull-push" },
    "github-action": { using: "composite docker node20 node24", shell: "bash pwsh python sh cmd powershell", required: "true false" },
    "helm-values": { pullPolicy: "Always IfNotPresent Never", type: "ClusterIP NodePort LoadBalancer" },
    compose: { restart: "no always on-failure unless-stopped", pull_policy: "always never missing build if_not_present", condition: "service_started service_healthy service_completed_successfully", network_mode: "host bridge none", driver: "bridge overlay local" },
    "github-actions": { "runs-on": "ubuntu-latest ubuntu-24.04 ubuntu-22.04 windows-latest macos-latest macos-14 self-hosted", shell: "bash pwsh python sh cmd powershell", uses: "actions/checkout@v4 actions/setup-node@v4 actions/setup-python@v5 actions/cache@v4 actions/upload-artifact@v4 actions/download-artifact@v4 docker/build-push-action@v6 docker/login-action@v3 docker/setup-buildx-action@v3 actions/setup-go@v5 actions/setup-java@v4" },
    kubernetes: { kind: "Deployment Service ConfigMap Secret Pod Namespace Ingress StatefulSet DaemonSet Job CronJob PersistentVolumeClaim ServiceAccount Role RoleBinding ClusterRole ClusterRoleBinding HorizontalPodAutoscaler NetworkPolicy", apiVersion: "v1 apps/v1 batch/v1 networking.k8s.io/v1 rbac.authorization.k8s.io/v1 autoscaling/v2", imagePullPolicy: "Always IfNotPresent Never", restartPolicy: "Always OnFailure Never", type: "ClusterIP NodePort LoadBalancer ExternalName Opaque" }
  }
  const DOCKER_INSTR = "FROM RUN CMD LABEL EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL".split(" ")
  const MAKE_WORDS = ".PHONY all clean install test build run lint format include -include define endef ifeq ifneq ifdef ifndef else endif export unexport override vpath .DEFAULT_GOAL .SILENT .ONESHELL".split(" ")
  const IGNORE_WORDS = "node_modules/ .env .env.local dist/ build/ out/ coverage/ __pycache__/ *.pyc *.log .DS_Store Thumbs.db .idea/ .vscode/ venv/ .venv/ target/ bin/ obj/ *.swp *.tmp .next/ .nuxt/ .cache/ .pytest_cache/ .mypy_cache/ .gradle/ vendor/ npm-debug.log* yarn-error.log *.egg-info/ tmp/ .terraform/ *.tfstate".split(" ")
  const CADDY_DIRECTIVES = "reverse_proxy file_server respond redir root encode handle handle_path route header log tls php_fastcgi rewrite try_files basic_auth import templates request_body uri vars map bind metrics skip_log abort error forward_auth handle_errors invoke method tracing".split(" ")
  const TF_WORDS = "resource data variable output locals module provider terraform required_providers required_version backend source version count for_each depends_on lifecycle provisioner dynamic content create_before_destroy prevent_destroy ignore_changes description default type sensitive validation condition error_message value nullable var. local. module. data. each.key each.value count.index path.module path.root terraform.workspace string number bool list map set object tuple any tags name region ami instance_type".split(" ")
  const JENKINS_WORDS = "pipeline agent any none label docker stages stage steps post always success failure unstable changed cleanup environment options parameters triggers tools when branch expression allOf anyOf not parallel matrix script sh bat echo checkout scm git dir withCredentials credentials sleep timeout retry error archiveArtifacts junit input build node def string booleanParam choice text password cron pollSCM buildDiscarder disableConcurrentBuilds skipDefaultCheckout timestamps".split(" ")
  const split = (s) => s.split(" ")

  function candidatesFor(flavor, path, atValue, valueKey) {
    if (atValue) return VALUES[flavor] && VALUES[flavor][valueKey] ? split(VALUES[flavor][valueKey]) : null
    const depth = path.length
    if (flavor === "compose") {
      if (depth === 0) return split(COMPOSE.top)
      if (path[0] === "services") {
        if (depth === 1) return null
        if (depth === 2) return split(COMPOSE.service)
        const sub = path[2]
        if (depth === 3 && COMPOSE[sub]) return split(COMPOSE[sub])
        if (depth === 4 && COMPOSE["deploy." + path[3]]) return split(COMPOSE["deploy." + path[3]])
        return null
      }
      if (depth === 2 && (path[0] === "networks" || path[0] === "volumes")) return split(COMPOSE[path[0]])
      return null
    }
    if (flavor === "github-actions") {
      if (depth === 0) return split(GHA.top)
      if (path[0] === "on" && depth === 1) return split(GHA.on)
      if (path[0] === "permissions" && depth === 1) return split(GHA.permissions)
      if (path[0] === "jobs") {
        if (depth === 2) return split(GHA.job)
        if (path[2] === "strategy" && depth === 3) return split(GHA.strategy)
        if (path[2] === "steps" || path[2] === "steps_") return split(GHA.step)
        if (depth === 3 && path[2] === "permissions") return split(GHA.permissions)
      }
      if (path[path.length - 1] === "steps" || (path[0] === "jobs" && path.indexOf("steps") >= 0 && path.length === path.indexOf("steps") + 1)) return split(GHA.step)
      return null
    }
    if (flavor === "gitlab-ci") {
      if (depth === 0) return split("stages variables default workflow include image services before_script after_script cache artifacts")
      if (depth === 1 && !/^(variables|default|workflow|include|cache|artifacts)$/.test(path[0])) return split(GL_JOB)
      if (depth === 2 && path[1] === "rules") return split("if changes exists when allow_failure variables")
      return null
    }
    if (flavor === "github-action") {
      if (depth === 0) return split("name author description inputs outputs runs branding")
      if (path[0] === "runs" && depth === 1) return split("using main pre post steps image entrypoint args env pre-entrypoint post-entrypoint")
      if (path[0] === "runs" && path[1] === "steps") return split(GHA.step)
      if (path[0] === "inputs" && depth === 2) return split("description required default deprecationMessage")
      if (path[0] === "outputs" && depth === 2) return split("description value")
      return null
    }
    if (flavor === "helm-chart") return depth === 0 ? split("apiVersion name version kubeVersion description type keywords home sources dependencies maintainers icon appVersion deprecated annotations") : null
    if (flavor === "helm-values") {
      if (depth === 0) return split("replicaCount image imagePullSecrets nameOverride fullnameOverride serviceAccount podAnnotations podLabels podSecurityContext securityContext service ingress resources livenessProbe readinessProbe autoscaling nodeSelector tolerations affinity env persistence")
      const last = path[depth - 1]
      if (last === "image") return split("repository tag pullPolicy")
      if (last === "service") return split("type port targetPort annotations")
      if (last === "ingress") return split("enabled className annotations hosts tls")
      if (last === "resources") return split("limits requests")
      if (last === "autoscaling") return split("enabled minReplicas maxReplicas targetCPUUtilizationPercentage targetMemoryUtilizationPercentage")
      if (last === "serviceAccount") return split("create automount annotations name")
      return null
    }
    if (flavor === "kubernetes") {
      if (depth === 0) return split(K8S.top)
      const last = path[depth - 1]
      if (last === "metadata") return split(K8S.metadata)
      if (last === "spec" || last === "template") return split(K8S.spec)
      if (last === "containers" || last === "initContainers") return split(K8S.container)
      if (last === "resources") return split(K8S.resources)
      if (/Probe$/.test(last)) return split(K8S.probe)
      return null
    }
    return null
  }

  // CodeMirror hint helper for YAML-based flavors.
  function yamlHint(cm, options) {
    const ctx = root.MSTFiles.context
    const flavor = flavorFor(ctx.name, "yaml", cm.getValue())
    if (flavor && candidatesFor(flavor, [], false)) {
      const cur = cm.getCursor()
      const line = cm.getLine(cur.line)
      const before = line.slice(0, cur.ch)
      let list = null
      let from = cur.ch
      const vm = /^(\s*(?:-\s+)*)([\w.-]+):\s+([^\s#]*)$/.exec(before)
      const km = /^(\s*(?:-\s+)*)([\w.-]*)$/.exec(before)
      if (vm) {
        const prefix = vm[3]
        const vals = candidatesFor(flavor, [], true, vm[2])
        if (vals) { list = vals.filter((v) => v.toLowerCase().startsWith(prefix.toLowerCase()) && v !== prefix); from = cur.ch - prefix.length }
      } else if (km) {
        const prefix = km[2]
        const indent = km[1].length
        // Parent path: walk up to lines with a smaller indent.
        const lines = []
        for (let i = 0; i <= cur.line; i++) lines.push(cm.getLine(i))
        lines[cur.line] = " ".repeat(indent) + "__x__:"
        const idx = yamlIndex(lines)
        const me = idx.filter((e) => e.line === cur.line)[0]
        const path = me ? me.path.slice(0, -1) : []
        const base = candidatesFor(flavor, path, false)
        if (base) {
          const siblings = new Set(idx.filter((e) => e.path.length === path.length + 1 && e.path.slice(0, -1).join("/") === path.join("/") && e.line !== cur.line).map((e) => e.key))
          list = base.filter((k) => !siblings.has(k) && k.toLowerCase().startsWith(prefix.toLowerCase()) && k !== prefix).map((k) => ({ text: k + ": ", displayText: k }))
          from = cur.ch - prefix.length
        }
      }
      if (list && list.length) return { list, from: root.CodeMirror.Pos(cur.line, from), to: cur }
    }
    return root.CodeMirror.hint.anyword ? root.CodeMirror.hint.anyword(cm, options) : null
  }

  function wordsHint(words, lineStartOnly, upper) {
    return function (cm, options) {
      const cur = cm.getCursor()
      const before = cm.getLine(cur.line).slice(0, cur.ch)
      const m = /([\w.@*!\-\/]*)$/.exec(before)
      const prefix = m ? m[1] : ""
      const head = before.slice(0, before.length - prefix.length)
      if (lineStartOnly && head.trim()) return root.CodeMirror.hint.anyword ? root.CodeMirror.hint.anyword(cm, options) : null
      const p = upper ? prefix.toUpperCase() : prefix.toLowerCase()
      const list = words.filter((w) => (upper ? w : w.toLowerCase()).startsWith(p) && w !== prefix)
      if (!list.length) return root.CodeMirror.hint.anyword ? root.CodeMirror.hint.anyword(cm, options) : null
      return { list, from: root.CodeMirror.Pos(cur.line, cur.ch - prefix.length), to: cur }
    }
  }

  const api = { fromName, flavorFor, yamlIndex, FLAVOR_LABELS, context: { name: "" }, candidatesFor }
  root.MSTFiles = api
  if (typeof module === "object" && module.exports) module.exports = api

  if (root.CodeMirror && root.CodeMirror.registerHelper) {
    const reg = (mode, fn) => root.CodeMirror.registerHelper("hint", mode, fn)
    reg("yaml", yamlHint)
    reg("dockerfile", wordsHint(DOCKER_INSTR, true, true))
    reg("makefile", wordsHint(MAKE_WORDS, true, false))
    reg("gitignore", wordsHint(IGNORE_WORDS, false, false))
    reg("caddyfile", wordsHint(CADDY_DIRECTIVES, true, false))
    reg("terraform", wordsHint(TF_WORDS, false, false))
    reg("groovy", wordsHint(JENKINS_WORDS, false, false))
    reg("nginx", function (cm, options) {
      const lists = root.MSTLint && root.MSTLint._core.lists
      return lists && lists.nginx ? wordsHint(lists.nginx, true, false)(cm, options) : (root.CodeMirror.hint.anyword ? root.CodeMirror.hint.anyword(cm, options) : null)
    })
  }

  // Merge extra extensions into the shared map used for download names.
  if (root.MSTLang && root.MSTLang.EXTENSIONS) Object.assign(root.MSTLang.EXTENSIONS, { gitignore: "gitignore", makefile: "mk", caddyfile: "caddy", terraform: "tf", groovy: "groovy" })
})(typeof window !== "undefined" ? window : globalThis)
