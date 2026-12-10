import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import test from "node:test";

const ROOT_DIR = join(import.meta.dirname, "..");
const APP_DIR = join(ROOT_DIR, "app");

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    return d.isDirectory() ? walkFiles(p) : /\.(ts|tsx)$/.test(d.name) ? [p] : [];
  });
}

const files = walkFiles(APP_DIR).map((file) => ({ file, text: readFileSync(file, "utf8") }));
const show = (list: { file: string }[]) => list.map((f) => f.file.slice(APP_DIR.length)).join(", ");

test("every API route handler except the Auth.js one calls apiGuard with a rate-limit bucket", () => {
  const routes = files.filter((f) => /[\\/]api[\\/].*route\.ts$/.test(f.file) && !/[\\/]api[\\/]auth[\\/]/.test(f.file));
  assert.ok(routes.length >= 4, "found too few route handlers; the search is broken");
  const bad = routes.filter(
    (f) => !/apiGuard\(\s*req\s*,\s*["'](?:user|admin)["']\s*,\s*["'](?:ask|template|importDownload|logo|follow)["']/.test(f.text),
  );
  assert.deepEqual(bad, [], `Unguarded or un-rate-limited route handlers: ${show(bad)}`);
});

test("admin API route handlers require an admin via apiGuard(req, \"admin\", ...)", () => {
  const adminRoutes = files.filter((f) => /[\\/]api[\\/](?:imports|companies)[\\/].*route\.ts$/.test(f.file));
  assert.equal(adminRoutes.length, 3, "expected imports, company template and company logo routes");
  const bad = adminRoutes.filter((f) => !/apiGuard\(\s*req\s*,\s*["']admin["']/.test(f.text));
  assert.deepEqual(bad, [], `Admin route handlers not restricted to admin: ${show(bad)}`);
});

test("Auth.js route, proxy.ts, and auth.ts enforce bot protection and rate limits", () => {
  const authRoute = files.find((f) => /[\\/]api[\\/]auth[\\/].*route\.ts$/.test(f.file));
  assert.ok(authRoute, "app/api/auth/[...nextauth]/route.ts is missing");
  assert.equal((authRoute.text.match(/checkBotProtection\(/g) ?? []).length, 2, "Auth GET and POST must both run checkBotProtection");
  assert.equal((authRoute.text.match(/checkMultiRateLimit\(/g) ?? []).length, 2, "Auth GET and POST must both run checkMultiRateLimit");

  const proxyText = readFileSync(join(ROOT_DIR, "proxy.ts"), "utf8");
  assert.match(proxyText, /checkBotProtection\(/, "proxy.ts must run checkBotProtection on /api/*");
  assert.match(proxyText, /checkMultiRateLimit\(/, "proxy.ts must rate-limit unauthenticated /api/* probes");

  const authText = readFileSync(join(ROOT_DIR, "auth.ts"), "utf8");
  assert.equal(
    (authText.match(/verifyAndConsumeBotChallenge\(/g) ?? []).length,
    2,
    "Both credential providers in auth.ts must verify the single-use bot challenge inside authorize()",
  );
  assert.equal(
    (authText.match(/checkMultiRateLimit\(/g) ?? []).length,
    2,
    "Both credential providers in auth.ts must enforce rate limits inside authorize()",
  );
});

// A layout is not re-run when someone clicks between pages that share it, so each page must check for itself.
test("every dashboard page checks the user itself (or redirects, or hands off to a guarded component)", () => {
  const pages = files.filter((f) => /[\\/]\(app\)[\\/].*page\.tsx$/.test(f.file));
  assert.ok(pages.length >= 10, "found too few pages; the search is broken");
  const bad = pages.filter((f) => !/requireUser\(|redirect\(|SectorSales/.test(f.text));
  assert.deepEqual(bad, [], `Pages without a guard: ${show(bad)}`);
  const shared = readFileSync(join(APP_DIR, "..", "components", "SectorSales.tsx"), "utf8");
  assert.match(shared, /requireUser\(/, "SectorSales must guard itself");
});

test("every admin page goes through the shared Page wrapper, which checks the user", () => {
  const wrapper = readFileSync(join(APP_DIR, "..", "components", "admin", "Page.tsx"), "utf8");
  assert.match(wrapper, /requireAdmin\(\)/, "admin Page wrapper must require an admin");
  assert.doesNotMatch(wrapper, /requireUser\(\)/);
  const pages = files.filter((f) => /[\\/]admin[\\/].*page\.tsx$/.test(f.file));
  const bad = pages.filter((f) => !/<Page\b|redirect\(/.test(f.text) || /export\s+default\s+async\s+function/.test(f.text));
  assert.deepEqual(bad, [], `Admin pages outside or awaiting before the Page wrapper: ${show(bad)}`);
});

test("layouts stay synchronous at top level and guard any Suspense data loaders", () => {
  const layouts = files.filter((f) => /layout\.tsx$/.test(f.file));
  const asyncLayouts = layouts.filter((f) => /export\s+default\s+async\s+function/.test(f.text));
  assert.deepEqual(asyncLayouts, [], `Async default layout blocks prerendering: ${show(asyncLayouts)}`);
  const adminLayout = layouts.find((f) => /[\\/]admin[\\/]layout\.tsx$/.test(f.file))!;
  assert.match(adminLayout.text, /await\s+requireAdmin\(\)/, "admin layout Sidebar must require an admin");
  assert.doesNotMatch(adminLayout.text, /requireUser\(\)/);
  const appLayout = layouts.find((f) => /[\\/]\(app\)[\\/]layout\.tsx$/.test(f.file))!;
  assert.match(appLayout.text, /await\s+requireUser\(\)/, "app layout Toolbar must require a signed-in user");
});

test("every admin action requires an admin and specifies an upload or mutation rate-limit bucket", () => {
  const actions = files.filter((f) => /[\\/]admin[\\/]/.test(f.file) && /^\s*["']use server["']/.test(f.text));
  assert.ok(actions.some((f) => /[\\/]users[\\/]actions\.ts$/.test(f.file)), "app/admin/users/actions.ts is missing");
  const bad = actions.filter(
    (f) =>
      /await\s+requireUser\(/.test(f.text) ||
      /await\s+requireAdmin\(\s*\)/.test(f.text) ||
      !/await\s+requireAdmin\(\s*["'](?:upload|mutation)["']\s*\)/.test(f.text),
  );
  assert.deepEqual(bad, [], `Admin actions missing admin rate-limit kind: ${show(bad)}`);
});

test("every Server Actions file calls requireAdmin(\"upload\" | \"mutation\") in each exported action", () => {
  const actions = files.filter((f) => /^\s*["']use server["']/.test(f.text));
  assert.ok(actions.length >= 8, "found too few action files; the search is broken");
  const bad = actions.filter((f) => {
    const exported = (f.text.match(/export\s+async\s+function/g) ?? []).length;
    const guarded = (f.text.match(/await\s+requireAdmin\(\s*["'](?:upload|mutation)["']\s*\)/g) ?? []).length;
    return guarded < exported;
  });
  assert.deepEqual(bad, [], `Actions missing a rate-limited guard call: ${show(bad)}`);
});

test("inline use server functions call allowPublicAction (or requireUser/requireAdmin) in every inline action", () => {
  const allUi = [...files, ...walkFiles(join(ROOT_DIR, "components")).map((file) => ({ file, text: readFileSync(file, "utf8") }))];
  const inline = allUi.filter((f) => !/^\s*["']use server["']/.test(f.text) && /["']use server["']/.test(f.text));
  assert.ok(inline.length >= 3, "expected inline server actions on signin, no-access, and app layout");
  for (const entry of inline) {
    const actionCount = (entry.text.match(/["']use server["']/g) ?? []).length;
    const publicGuardCount = (entry.text.match(/await\s+allowPublicAction\(/g) ?? []).length;
    assert.equal(publicGuardCount, actionCount, `${entry.file} has inline server actions missing allowPublicAction()`);
  }
});

function hasDirective(text: string, directive: "use client" | "use server"): boolean {
  const body = text.replace(/^\uFEFF/, "").replace(/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/, "").trimStart();
  return body.startsWith(`"${directive}"`) || body.startsWith(`'${directive}'`);
}

function resolveLocalModule(fromFile: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? join(ROOT_DIR, specifier.slice(2))
    : specifier.startsWith(".")
      ? normalize(join(dirname(fromFile), specifier))
      : null;
  if (!base) return null;
  for (const suffix of ["", ".ts", ".tsx", join("", "index.ts"), join("", "index.tsx")]) {
    const candidate = base + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

test("no NEXT_PUBLIC_ variables or next.config.ts env inlining expose secrets to the browser", () => {
  const codeFiles = [
    ...walkFiles(APP_DIR),
    ...walkFiles(join(ROOT_DIR, "components")),
    ...walkFiles(join(ROOT_DIR, "hooks")),
    ...walkFiles(join(ROOT_DIR, "lib")).filter((f) => !f.endsWith(".test.ts")),
    join(ROOT_DIR, "auth.ts"),
    join(ROOT_DIR, "proxy.ts"),
    join(ROOT_DIR, "next.config.ts"),
  ];
  const publicEnvHits = codeFiles.filter((f) => readFileSync(f, "utf8").includes("NEXT_PUBLIC_")).map((f) => relative(ROOT_DIR, f));
  assert.deepEqual(publicEnvHits, [], `NEXT_PUBLIC_ variables found in: ${publicEnvHits.join(", ")}`);

  const nextConfig = readFileSync(join(ROOT_DIR, "next.config.ts"), "utf8");
  assert.doesNotMatch(nextConfig, /\benv\s*:/, "next.config.ts must not inline server env vars via env: {}");
});

test("client components and their transitive non-action imports never read process.env or server-only modules", () => {
  const roots = [
    ...walkFiles(APP_DIR),
    ...walkFiles(join(ROOT_DIR, "components")),
    ...walkFiles(join(ROOT_DIR, "hooks")),
    ...walkFiles(join(ROOT_DIR, "lib")).filter((f) => !f.endsWith(".test.ts")),
  ].filter((f) => hasDirective(readFileSync(f, "utf8"), "use client"));
  assert.ok(roots.length >= 25, "found too few client files; the search is broken");

  const serverOnlyFiles = new Set(
    [
      "auth.ts",
      "lib/pg.ts",
      "lib/db.ts",
      "lib/server-config.ts",
      "lib/ask-ai.ts",
      "lib/guard.ts",
      "lib/rate-limit.ts",
    ].map((p) => normalize(join(ROOT_DIR, p))),
  );
  const visited = new Set<string>(roots);
  const queue = [...roots];
  const violations: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const text = readFileSync(current, "utf8");
    if (hasDirective(text, "use server")) continue; // Server Actions compile to RPC stubs on the client

    const relCurrent = relative(ROOT_DIR, current);
    if (serverOnlyFiles.has(normalize(current))) {
      violations.push(`${relCurrent} is server-only`);
    }
    if (/\bprocess\.env\b/.test(text)) {
      violations.push(`${relCurrent} accesses process.env`);
    }

    const importPattern = /\b(?:import|export)\s+(?!type\b)(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g;
    for (const match of text.matchAll(importPattern)) {
      const specifier = match[1];
      if (specifier === "pg" || specifier === "crypto" || specifier === "node:crypto") {
        violations.push(`${relCurrent} imports server package ${specifier}`);
      }
      const target = resolveLocalModule(current, specifier);
      if (target && !visited.has(target)) {
        visited.add(target);
        queue.push(target);
      }
    }
  }
  assert.deepEqual(violations, [], `Client boundary violations: ${violations.join("; ")}`);
});

test("secret and SQL-identifier environment variables are read only inside lib/server-config.ts", () => {
  const secretVarPattern =
    /\bprocess\.env\.(?:PGPASSWORD|ANTHROPIC_API_KEY|AUTH_SECRET|AUTH_MICROSOFT_ENTRA_ID_SECRET|ADMIN_LOGIN_HASH|SALES_TABLE|SALES_PERIOD)\b/;
  const allowed = normalize(join(ROOT_DIR, "lib", "server-config.ts"));
  const appAndLibFiles = [
    ...walkFiles(APP_DIR),
    ...walkFiles(join(ROOT_DIR, "components")),
    ...walkFiles(join(ROOT_DIR, "hooks")),
    ...walkFiles(join(ROOT_DIR, "lib")).filter((f) => !f.endsWith(".test.ts")),
    join(ROOT_DIR, "auth.ts"),
    join(ROOT_DIR, "proxy.ts"),
  ];
  const offenders = appAndLibFiles
    .filter((f) => normalize(f) !== allowed && secretVarPattern.test(readFileSync(f, "utf8")))
    .map((f) => relative(ROOT_DIR, f));
  assert.deepEqual(offenders, [], `Direct secret/SQL process.env reads outside lib/server-config.ts: ${offenders.join(", ")}`);
});

test("uploaded files use private storage and never write to public/ or local disk", () => {
  const publicEntries = readdirSync(join(ROOT_DIR, "public"));
  assert.deepEqual(publicEntries, ["logo.webp", "manifest.webmanifest", "sw.js"], `Unexpected files in public/: ${publicEntries.join(", ")}`);

  const runtimeFiles = [
    ...walkFiles(APP_DIR),
    ...walkFiles(join(ROOT_DIR, "components")),
    ...walkFiles(join(ROOT_DIR, "hooks")),
    ...walkFiles(join(ROOT_DIR, "lib")).filter((f) => !f.endsWith(".test.ts")),
  ];
  const diskWriters = runtimeFiles
    .filter((f) => /\b(?:writeFile|writeFileSync|createWriteStream)\b/.test(readFileSync(f, "utf8")))
    .map((f) => relative(ROOT_DIR, f));
  assert.deepEqual(diskWriters, [], `Application modules writing to local filesystem: ${diskWriters.join(", ")}`);

  for (const relPath of [
    join("app", "api", "companies", "[id]", "logo", "route.ts"),
    join("app", "api", "imports", "[id]", "route.ts"),
  ]) {
    const routeText = readFileSync(join(ROOT_DIR, relPath), "utf8");
    assert.match(routeText, /X-Content-Type-Options["']?\s*:\s*["']nosniff["']/, `${relPath} must send nosniff`);
    assert.match(routeText, /Cache-Control["']?\s*:\s*["']private\b/, `${relPath} must disable shared caching`);
    assert.match(routeText, /Cross-Origin-Resource-Policy["']?\s*:\s*["']same-origin["']/, `${relPath} must restrict cross-origin embedding`);
  }
});

test("auth.ts passes a config object to NextAuth so proxy.ts exports a synchronous function", () => {
  const authText = readFileSync(join(ROOT_DIR, "auth.ts"), "utf8");
  assert.match(authText, /NextAuth\(\s*\{/, "NextAuth must receive an object so auth((req) => ...) in proxy.ts returns a function, not a Promise");
});

test("server modules never import lowercase helper functions from use-client modules", () => {
  const uiFiles = [...walkFiles(APP_DIR), ...walkFiles(join(ROOT_DIR, "components"))];
  const violations: string[] = [];
  for (const file of uiFiles) {
    const text = readFileSync(file, "utf8");
    if (hasDirective(text, "use client") || hasDirective(text, "use server")) continue;
    for (const match of text.matchAll(/\bimport\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g)) {
      const target = resolveLocalModule(file, match[2]);
      if (!target || !hasDirective(readFileSync(target, "utf8"), "use client")) continue;
      const specifiers = match[1]
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part && !part.startsWith("type "));
      for (const spec of specifiers) {
        const importedName = spec.split(/\s+as\s+/)[0].trim();
        if (/^[a-z]/.test(importedName)) {
          violations.push(`${relative(ROOT_DIR, file)} imports client helper "${importedName}" from ${relative(ROOT_DIR, target)}`);
        }
      }
    }
  }
  assert.deepEqual(violations, [], `Server modules calling client helpers: ${violations.join("; ")}`);
});
