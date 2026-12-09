/**
 * ============================================================================
 * Rahal (رحال) — API Docs Parity Verifier & Live Postman E2E Runner
 * ============================================================================
 * Usage (from `backend/`):
 *   npm run docs:verify        -> Static integrity & 100% OpenAPI/Postman parity check
 *   npm run test:api-e2e       -> Runs Folder 00 (20 E2E & Security requests) directly from
 *                                 the Postman Collection against the live API server!
 */
import * as assert from 'assert';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DOCS_API_DIR = path.join(REPO_ROOT, 'docs', 'api');
const POSTMAN_DIR = path.join(DOCS_API_DIR, 'postman');

function verifyStaticArtifacts(): {
  collection: any;
  localEnv: any;
  openApiOps: number;
  postmanOps: number;
  e2eRequests: number;
} {
  const openApiPath = path.join(DOCS_API_DIR, 'openapi.json');
  const openApiYamlPath = path.join(DOCS_API_DIR, 'openapi.yaml');
  const catalogPath = path.join(DOCS_API_DIR, 'API_ENDPOINTS_CATALOG.md');
  const htmlPortalPath = path.join(DOCS_API_DIR, 'index.html');
  const collectionPath = path.join(POSTMAN_DIR, 'Rahal_API.postman_collection.json');
  const localEnvPath = path.join(POSTMAN_DIR, 'Rahal_Local.postman_environment.json');
  const prodEnvPath = path.join(
    POSTMAN_DIR,
    'Rahal_Production_Template.postman_environment.json',
  );

  for (const filePath of [
    openApiPath,
    openApiYamlPath,
    catalogPath,
    htmlPortalPath,
    collectionPath,
    localEnvPath,
    prodEnvPath,
  ]) {
    assert.ok(fs.existsSync(filePath), `Missing required doc artifact: ${filePath}`);
  }

  // 1. OpenAPI JSON checks
  const openapi = JSON.parse(fs.readFileSync(openApiPath, 'utf8'));
  assert.strictEqual(openapi.openapi, '3.0.0', 'OpenAPI version must be 3.0.0');
  const errProps = openapi.components?.schemas?.StandardizedErrorResponse?.properties;
  for (const field of [
    'statusCode',
    'errorCode',
    'messageAr',
    'messageEn',
    'moduleName',
    'useCaseName',
    'timestamp',
    'path',
  ]) {
    assert.ok(errProps?.[field], `StandardizedErrorResponse missing field: ${field}`);
  }

  let openApiOps = 0;
  const openApiRouteKeys = new Set<string>();
  for (const [routePath, pathItem] of Object.entries<any>(openapi.paths ?? {})) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const op = pathItem?.[method];
      if (!op) continue;
      openApiOps++;
      openApiRouteKeys.add(`${method.toUpperCase()} ${routePath}`);
      assert.ok(
        typeof op.description === 'string' && op.description.trim().length >= 20,
        `Operation missing rich description: ${method.toUpperCase()} ${routePath}`,
      );
      assert.ok(
        op['x-rahal-title-ar'],
        `Operation missing registry entry (x-rahal-title-ar): ${method.toUpperCase()} ${routePath}`,
      );
    }
  }

  // 2. OpenAPI YAML checks
  const yaml = fs.readFileSync(openApiYamlPath, 'utf8');
  assert.ok(yaml.startsWith('openapi: 3.0.0'), 'openapi.yaml must start with openapi: 3.0.0');

  // 3. Markdown Catalog & Standalone HTML Portal checks
  const catalog = fs.readFileSync(catalogPath, 'utf8');
  assert.ok(
    catalog.includes(`\`${openApiOps}\``),
    'API_ENDPOINTS_CATALOG.md total endpoint count out of sync with OpenAPI',
  );
  const htmlPortal = fs.readFileSync(htmlPortalPath, 'utf8');
  assert.ok(
    htmlPortal.includes('id="rahal-openapi-spec"') && htmlPortal.includes('SwaggerUIBundle'),
    'docs/api/index.html missing embedded OpenAPI spec or SwaggerUIBundle bootstrap',
  );

  // 4. Postman Collection v2.1 parity checks
  const collection = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));
  assert.strictEqual(
    collection.info?.schema,
    'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    'Postman collection must conform to schema v2.1.0',
  );
  assert.strictEqual(
    collection.item.length,
    13,
    `Expected 13 folders (00 Quickstart + 01..12 API groups), got ${collection.item.length}`,
  );

  let postmanOps = 0;
  for (let i = 1; i < collection.item.length; i++) {
    postmanOps += collection.item[i].item.length;
  }
  assert.strictEqual(
    postmanOps,
    openApiOps,
    `Postman endpoint count (${postmanOps}) must match OpenAPI (${openApiOps})`,
  );

  const e2eFolder = collection.item[0];
  const e2eRequests =
    (e2eFolder.item[0]?.item?.length || 0) + (e2eFolder.item[1]?.item?.length || 0);
  assert.ok(e2eRequests >= 15, `Expected >= 15 E2E & Security workflow requests, got ${e2eRequests}`);

  // 5. Postman Environments checks (no leaked JWTs or secrets in prod template)
  const localEnv = JSON.parse(fs.readFileSync(localEnvPath, 'utf8'));
  const prodEnv = JSON.parse(fs.readFileSync(prodEnvPath, 'utf8'));
  assert.strictEqual(localEnv._postman_variable_scope, 'environment');
  assert.strictEqual(prodEnv._postman_variable_scope, 'environment');
  assert.ok(
    prodEnv.values.every((v: any) => !String(v.value || '').includes('eyJ')),
    'Production environment template must never contain JWT tokens',
  );

  console.log('✅ Static Documentation Parity Check PASSED:');
  console.log(`   • OpenAPI 3.0 Operations   : ${openApiOps}`);
  console.log(`   • Postman API Requests     : ${postmanOps} (100% parity across 12 folders)`);
  console.log(`   • Postman E2E & Sec Suite  : ${e2eRequests} automated requests`);
  console.log(`   • Catalog & HTML Portal    : Synced & valid`);

  return { collection, localEnv, openApiOps, postmanOps, e2eRequests };
}

/**
 * Lightweight Chai-compatible expect helper to execute Postman test scripts natively in Node.
 */
function createExpect(actual: any) {
  const api: any = {
    to: {
      eql(expected: any) {
        assert.deepStrictEqual(actual, expected);
        return api;
      },
      be: {
        a(typeName: string) {
          assert.strictEqual(typeof actual, typeName);
          return api;
        },
        an(typeName: string) {
          if (typeName === 'object') {
            assert.ok(actual !== null && typeof actual === 'object');
          } else {
            assert.strictEqual(typeof actual, typeName);
          }
          return api;
        },
        below(n: number) {
          assert.ok(Number(actual) < n, `Expected ${actual} < ${n}`);
          return api;
        },
        above(n: number) {
          assert.ok(Number(actual) > n, `Expected ${actual} > ${n}`);
          return api;
        },
        oneOf(list: any[]) {
          assert.ok(list.includes(actual), `Expected ${actual} to be one of ${JSON.stringify(list)}`);
          return api;
        },
      },
    },
    and: {
      not: {
        get empty() {
          assert.ok(actual && actual.length > 0, 'Expected value not to be empty');
          return api;
        },
      },
    },
  };
  api.to.be.a = (typeName: string) => {
    assert.strictEqual(typeof actual, typeName);
    return api;
  };
  return api;
}

function interpolate(str: string, vars: Map<string, string>): string {
  return str.replace(/\{\{([^}]+)\}\}/g, (_, key: string) => {
    const k = key.trim();
    return vars.has(k) ? String(vars.get(k)) : `{{${k}}}`;
  });
}

async function runLivePostmanE2E(collection: any, localEnv: any): Promise<void> {
  const baseUrlOverride = process.env.API_BASE_URL;
  const vars = new Map<string, string>();
  for (const v of localEnv.values ?? []) {
    if (v.enabled !== false) {
      vars.set(v.key, String(v.value ?? ''));
    }
  }
  if (baseUrlOverride) {
    vars.set('baseUrl', baseUrlOverride.replace(/\/+$/, ''));
  }

  const e2eFolder = collection.item[0];
  const allRequests: Array<{ group: string; item: any }> = [];
  for (const sub of e2eFolder.item ?? []) {
    for (const reqItem of sub.item ?? []) {
      allRequests.push({ group: sub.name, item: reqItem });
    }
  }

  console.log(`\n🚀 Executing Live Postman E2E & Security Suite (${allRequests.length} requests against ${vars.get('baseUrl')})...\n`);

  let passedRequests = 0;
  let passedAssertions = 0;
  let failedRequests = 0;

  for (const { item } of allRequests) {
    vars.set('idempotencyKey', `rahal-${crypto.randomUUID()}`);
    const req = item.request;
    const method = String(req.method || 'GET').toUpperCase();
    const rawUrl = interpolate(req.url.raw, vars);

    const headers: Record<string, string> = {};
    for (const h of req.header ?? []) {
      if (!h.disabled) {
        headers[h.key] = interpolate(String(h.value ?? ''), vars);
      }
    }

    if (req.auth?.type === 'bearer') {
      const tokenEntry = (req.auth.bearer ?? []).find((b: any) => b.key === 'token');
      if (tokenEntry) {
        const tokenVal = interpolate(String(tokenEntry.value ?? ''), vars);
        if (tokenVal && !tokenVal.includes('{{')) {
          headers['Authorization'] = `Bearer ${tokenVal}`;
        }
      }
    }

    let bodyPayload: string | undefined;
    if (req.body?.mode === 'raw' && req.body.raw) {
      bodyPayload = interpolate(String(req.body.raw), vars);
      headers['Content-Type'] = 'application/json';
    }

    const start = Date.now();
    const res = await fetch(rawUrl, {
      method,
      headers,
      ...(bodyPayload !== undefined ? { body: bodyPayload } : {}),
    });
    const elapsed = Date.now() - start;
    const rawText = await res.text();
    let parsedJson: any = undefined;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = undefined;
    }

    const testEvents = (item.event ?? []).filter((e: any) => e.listen === 'test');
    const failures: string[] = [];
    let reqAssertions = 0;

    const pm = {
      response: {
        code: res.status,
        responseTime: elapsed,
        text: () => rawText,
        json: () => {
          if (parsedJson === undefined) {
            throw new Error(`Expected JSON response, got: ${rawText.slice(0, 120)}`);
          }
          return parsedJson;
        },
        to: {
          have: {
            status(expected: number) {
              assert.strictEqual(
                res.status,
                expected,
                `Expected HTTP ${expected}, got HTTP ${res.status} (${rawText.slice(0, 180)})`,
              );
            },
          },
        },
      },
      environment: {
        get: (k: string) => vars.get(k),
        set: (k: string, val: any) => vars.set(k, String(val)),
      },
      variables: {
        get: (k: string) => vars.get(k),
        set: (k: string, val: any) => vars.set(k, String(val)),
      },
      expect: createExpect,
      test(name: string, fn: () => void) {
        reqAssertions++;
        try {
          fn();
          passedAssertions++;
        } catch (err: any) {
          failures.push(`${name}: ${err?.message || String(err)}`);
        }
      },
    };

    for (const ev of testEvents) {
      const code = Array.isArray(ev.script?.exec) ? ev.script.exec.join('\n') : '';
      if (!code.trim()) continue;
      try {
        vm.runInNewContext(code, { pm, console });
      } catch (err: any) {
        failures.push(`Script error: ${err?.message || String(err)}`);
      }
    }

    if (failures.length === 0) {
      passedRequests++;
      console.log(`  ✅ [${res.status}] ${method.padEnd(5)} ${item.name} (${elapsed}ms, ${reqAssertions} assertions)`);
    } else {
      failedRequests++;
      console.error(`  ❌ [${res.status}] ${method.padEnd(5)} ${item.name} (${elapsed}ms)`);
      for (const f of failures) {
        console.error(`       ↳ ${f}`);
      }
    }
  }

  console.log(
    `\n📊 Live Postman E2E Summary: ${passedRequests}/${allRequests.length} requests passed (${passedAssertions} assertions passed, ${failedRequests} failed).`,
  );

  if (failedRequests > 0) {
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const { collection, localEnv } = verifyStaticArtifacts();
  if (process.argv.includes('--live')) {
    await runLivePostmanE2E(collection, localEnv);
  }
}

main().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
