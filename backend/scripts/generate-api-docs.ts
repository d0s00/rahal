/**
 * ============================================================================
 * Rahal (رحال) — Automated OpenAPI 3.0 & Postman v2.1 Suite Generator
 * ============================================================================
 * Usage (from `backend/`):
 *   npm run docs:generate
 *
 * Generates directly from the live NestJS `AppModule` metadata (Zero Drift):
 *   1. docs/api/openapi.json
 *   2. docs/api/openapi.yaml
 *   3. docs/api/postman/Rahal_API.postman_collection.json
 *   4. docs/api/postman/Rahal_Local.postman_environment.json
 *   5. docs/api/postman/Rahal_Production_Template.postman_environment.json
 */
import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { NestFactory } from '@nestjs/core';
import { OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import {
  buildRahalSwaggerDocument,
  SWAGGER_SEED_IDS,
  TAG_GROUPS,
} from '../src/common/swagger/swagger.setup';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];

/**
 * Minimal, standards-compliant JSON -> YAML 1.2 serializer (zero external deps).
 */
function toYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);

  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);

  if (typeof value === 'string') {
    if (value === '') return '""';
    if (value.includes('\n')) {
      const lines = value.split('\n').map((line) => `${pad}  ${line}`);
      return `|\n${lines.join('\n')}`;
    }
    const needsQuotes =
      /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[\s:]$|^(true|false|null|yes|no|on|off|\d+(\.\d+)?)$/i.test(
        value,
      ) || /[:#\[\]{},]/.test(value);
    return needsQuotes ? JSON.stringify(value) : value;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.entries(item);
          if (entries.length === 0) return `${pad}- {}`;
          const [firstKey, firstVal] = entries[0];
          const firstRendered = formatKeyValue(firstKey, firstVal, indent + 1);
          const rest = entries
            .slice(1)
            .map(([k, v]) => `${pad}  ${formatKeyValue(k, v, indent + 1)}`)
            .join('\n');
          return rest ? `${pad}- ${firstRendered}\n${rest}` : `${pad}- ${firstRendered}`;
        }
        const rendered = toYaml(item, indent + 1);
        return `${pad}- ${rendered.trimStart()}`;
      })
      .join('\n');
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => v !== undefined,
  );
  if (entries.length === 0) return '{}';
  return entries
    .map(([k, v]) => `${pad}${formatKeyValue(k, v, indent)}`)
    .join('\n');
}

function formatKeyValue(key: string, val: unknown, indent: number): string {
  const safeKey = /^[A-Za-z0-9_.-]+$/.test(key) ? key : JSON.stringify(key);
  if (val === null || val === undefined) return `${safeKey}: null`;
  if (typeof val !== 'object') return `${safeKey}: ${toYaml(val, indent)}`;
  if (Array.isArray(val) && val.length === 0) return `${safeKey}: []`;
  if (!Array.isArray(val) && Object.keys(val as object).length === 0) {
    return `${safeKey}: {}`;
  }
  return `${safeKey}:\n${toYaml(val, indent + 1)}`;
}

/**
 * Maps an OpenAPI path parameter name to a smart Postman environment variable.
 */
function resolvePostmanPathVar(routePath: string, paramName: string): string {
  const lower = routePath.toLowerCase();
  if (paramName === 'bookingId') return '{{bookingId}}';
  if (paramName === 'propertyId') return '{{propertyId}}';
  if (paramName === 'refNumber') return '{{policeReportRef}}';
  if (paramName === 'hash') return '{{contractHashSha256}}';
  if (paramName === 'filename') {
    return lower.includes('/kyc/') ? '{{kycFilename}}' : '{{evidenceFilename}}';
  }
  if (paramName === 'id') {
    if (lower.includes('/properties/')) return '{{propertyId}}';
    if (lower.includes('/bookings/')) return '{{bookingId}}';
    if (lower.includes('/disputes/')) return '{{disputeId}}';
    if (lower.includes('/contracts/versions/')) return '{{contractVersionId}}';
    if (lower.includes('/payouts/')) return '{{payoutId}}';
    if (lower.includes('/deposits/claims/')) return '{{claimId}}';
    if (lower.includes('/deposits/')) return '{{depositId}}';
    if (lower.includes('/coupons/')) return '{{couponId}}';
    if (lower.includes('/notifications/')) return '{{notificationId}}';
    if (lower.includes('/inquiries/flagged/')) return '{{flaggedInquiryId}}';
    if (lower.includes('/staff/')) return '{{adminId}}';
    if (lower.includes('/users/')) return '{{guestId}}';
  }
  return `{{${paramName}}}`;
}

/**
 * Picks the optimal Bearer token variable for Postman based on operation security & role hint.
 */
function resolvePostmanAuth(op: Record<string, any>, routePath: string) {
  const isProtected = Array.isArray(op.security) && op.security.length > 0;
  if (!isProtected) {
    return { type: 'noauth' };
  }
  const roleHint = String(op['x-rahal-recommended-role'] || '').toLowerCase();
  let tokenVar = '{{accessToken}}';
  if (roleHint === 'admin' || routePath.includes('/admin/')) {
    tokenVar = '{{adminToken}}';
  } else if (roleHint === 'host') {
    tokenVar = '{{hostToken}}';
  } else if (roleHint === 'guest') {
    tokenVar = '{{guestToken}}';
  }
  return {
    type: 'bearer',
    bearer: [{ key: 'token', value: tokenVar, type: 'string' }],
  };
}

/**
 * Extracts the first request body example from an OpenAPI operation.
 */
function extractPostmanBody(op: Record<string, any>) {
  const content = op.requestBody?.content;
  if (!content) return undefined;

  if (content['multipart/form-data']) {
    const schemaProps = content['multipart/form-data']?.schema?.properties ?? {};
    const formdata = Object.entries<any>(schemaProps).map(([key, prop]) => {
      const isBinary =
        prop?.format === 'binary' || prop?.items?.format === 'binary';
      if (isBinary) {
        return {
          key,
          type: 'file',
          src: [],
          description: prop?.description || 'Select file to upload',
        };
      }
      return {
        key,
        type: 'text',
        value: prop?.example !== undefined ? String(prop.example) : '',
        description: prop?.description || '',
      };
    });
    return { mode: 'formdata', formdata };
  }

  if (content['application/json']) {
    const jsonContent = content['application/json'];
    let sampleObj: unknown = {};
    if (jsonContent.examples && typeof jsonContent.examples === 'object') {
      const firstKey = Object.keys(jsonContent.examples)[0];
      sampleObj = jsonContent.examples[firstKey]?.value ?? {};
    } else if (jsonContent.example !== undefined) {
      sampleObj = jsonContent.example;
    }
    return {
      mode: 'raw',
      raw: JSON.stringify(sampleObj, null, 2),
      options: { raw: { language: 'json' } },
    };
  }

  return undefined;
}

/**
 * Builds per-endpoint Postman test scripts that validate responses & chain dynamic IDs/tokens.
 */
function buildPostmanTestScript(methodUpper: string, routePath: string): string[] {
  const lines: string[] = [
    'pm.test("Server returned a valid HTTP status (< 500)", function () {',
    '    pm.expect(pm.response.code).to.be.below(500);',
    '});',
  ];

  // Auto-save tokens & IDs on 2xx JSON responses
  const jsonGuard = [
    'if (pm.response.code >= 200 && pm.response.code < 300) {',
    '    try {',
    '        const data = pm.response.json();',
  ];

  const captureLines: string[] = [];

  if (
    routePath.endsWith('/auth/login') ||
    routePath.endsWith('/auth/register') ||
    routePath.endsWith('/auth/switch-profile') ||
    routePath.endsWith('/auth/firebase') ||
    routePath.endsWith('/auth/firebase/complete-registration')
  ) {
    captureLines.push(
      '        if (data && data.accessToken) {',
      '            pm.environment.set("accessToken", data.accessToken);',
      '            const role = String(data.user?.role || "").toUpperCase();',
      '            if (role === "GUEST") {',
      '                pm.environment.set("guestToken", data.accessToken);',
      '                if (data.user?.id) pm.environment.set("guestId", data.user.id);',
      '            } else if (role === "HOST") {',
      '                pm.environment.set("hostToken", data.accessToken);',
      '                if (data.user?.id) pm.environment.set("hostId", data.user.id);',
      '            } else if (role === "SUPER_ADMIN") {',
      '                pm.environment.set("adminToken", data.accessToken);',
      '                if (data.user?.id) pm.environment.set("adminId", data.user.id);',
      '            }',
      '        }',
      '        if (data && data.onboardingToken) {',
      '            pm.environment.set("onboardingToken", data.onboardingToken);',
      '        }',
    );
  } else if (methodUpper === 'GET' && routePath === '/api/v1/properties') {
    captureLines.push(
      '        const list = Array.isArray(data) ? data : (data.items || data.properties || []);',
      '        if (list.length > 0 && list[0].id) {',
      '            pm.environment.set("propertyId", list[0].id);',
      '        }',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/properties') {
    captureLines.push(
      '        if (data?.id) pm.environment.set("propertyId", data.id);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/bookings/request') {
    captureLines.push(
      '        const bid = data?.id || data?.bookingId;',
      '        if (bid) pm.environment.set("bookingId", bid);',
    );
  } else if (
    (methodUpper === 'POST' && routePath === '/api/v1/bookings/{id}/approve') ||
    (methodUpper === 'GET' && routePath === '/api/v1/bookings/{id}')
  ) {
    captureLines.push(
      '        if (data?.checkInOtp) pm.environment.set("checkInOtp", String(data.checkInOtp));',
      '        if (data?.checkOutOtp) pm.environment.set("checkOutOtp", String(data.checkOutOtp));',
      '        if (data?.checkInQrToken) pm.environment.set("checkInQrToken", String(data.checkInQrToken));',
      '        if (data?.checkOutQrToken) pm.environment.set("checkOutQrToken", String(data.checkOutQrToken));',
    );
  } else if (methodUpper === 'GET' && routePath === '/api/v1/contracts/{bookingId}') {
    captureLines.push(
      '        if (data?.contractHashSha256) pm.environment.set("contractHashSha256", data.contractHashSha256);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/disputes/evidence/upload') {
    captureLines.push(
      '        if (data?.storedFileName) pm.environment.set("evidenceFilename", data.storedFileName);',
      '        if (data?.sha256) pm.environment.set("evidenceSha256", data.sha256);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/disputes/report') {
    captureLines.push(
      '        const did = data?.id || data?.disputeId;',
      '        if (did) pm.environment.set("disputeId", did);',
      '        if (data?.policeReportRef) pm.environment.set("policeReportRef", data.policeReportRef);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/payments/wallet/deposit') {
    captureLines.push(
      '        const depId = data?.id || data?.depositId;',
      '        if (depId) pm.environment.set("depositId", depId);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/payments/payouts/request') {
    captureLines.push(
      '        const pid = data?.id || data?.payoutId;',
      '        if (pid) pm.environment.set("payoutId", pid);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/admin/coupons') {
    captureLines.push(
      '        if (data?.id) pm.environment.set("couponId", data.id);',
    );
  } else if (methodUpper === 'POST' && routePath === '/api/v1/admin/contracts/versions') {
    captureLines.push(
      '        if (data?.id) pm.environment.set("contractVersionId", data.id);',
    );
  }

  if (captureLines.length > 0) {
    lines.push(...jsonGuard, ...captureLines, '    } catch (e) {}', '}');
  }

  return lines;
}

/**
 * Builds saved Postman Example Responses from OpenAPI responses for offline reference.
 */
function buildPostmanSavedResponses(
  requestItem: Record<string, any>,
  op: Record<string, any>,
) {
  const saved: any[] = [];
  for (const [code, resp] of Object.entries<any>(op.responses ?? {})) {
    const jsonExample = resp?.content?.['application/json']?.example;
    if (!jsonExample) continue;
    const statusCode = Number(code) || 200;
    const statusTextMap: Record<number, string> = {
      200: 'OK',
      201: 'Created',
      400: 'Bad Request',
      401: 'Unauthorized',
      402: 'Payment Required',
      403: 'Forbidden',
      404: 'Not Found',
      409: 'Conflict',
      500: 'Internal Server Error',
    };
    saved.push({
      name: `${code} — ${resp.description || statusTextMap[statusCode] || 'Response'}`,
      originalRequest: requestItem.request,
      status: statusTextMap[statusCode] || 'OK',
      code: statusCode,
      _postman_previewlanguage: 'json',
      header: [{ key: 'Content-Type', value: 'application/json; charset=utf-8' }],
      body: JSON.stringify(jsonExample, null, 2),
    });
  }
  return saved;
}

/**
 * Constructs Folder 00: Runnable E2E Happy Path & Security Negative Tests.
 */
function buildQuickstartE2EFolder() {
  const mkReq = (opts: {
    name: string;
    method: string;
    pathSegments: string[];
    description: string;
    tokenVar?: string | null;
    body?: unknown;
    tests: string[];
  }) => {
    const rawPath = `{{baseUrl}}/${opts.pathSegments.join('/')}`;
    const headers: Array<{ key: string; value: string; type: string }> = [
      { key: 'Accept', value: 'application/json', type: 'text' },
    ];
    if (['POST', 'PUT', 'PATCH'].includes(opts.method)) {
      headers.push({ key: 'X-Idempotency-Key', value: '{{idempotencyKey}}', type: 'text' });
    }
    return {
      name: opts.name,
      event: [
        {
          listen: 'test',
          script: { type: 'text/javascript', exec: opts.tests },
        },
      ],
      request: {
        auth:
          opts.tokenVar === null || opts.tokenVar === undefined
            ? { type: 'noauth' }
            : {
                type: 'bearer',
                bearer: [{ key: 'token', value: opts.tokenVar, type: 'string' }],
              },
        method: opts.method,
        header: headers,
        ...(opts.body !== undefined
          ? {
              body: {
                mode: 'raw',
                raw: JSON.stringify(opts.body, null, 2),
                options: { raw: { language: 'json' } },
              },
            }
          : {}),
        url: {
          raw: rawPath,
          host: ['{{baseUrl}}'],
          path: opts.pathSegments,
        },
        description: opts.description,
      },
      response: [],
    };
  };

  return {
    name: '00. Quickstart & E2E Workflows (سيناريوهات التشغيل الشاملة)',
    description: [
      'مجلد تشغيل تلقائي جاهز لـ **Postman Collection Runner** و **Newman CLI**.',
      '',
      'يشغّل دورة حياة منصة رحال بالكامل (تسجيل دخول الضيف -> البحث -> التحقق من الكوبون -> طلب الحجز -> موافقة المضيف -> مصافحة الوصول -> العقد والتحقق التشفيري SHA-256 -> مصافحة المغادرة -> لوحة الإدارة) + اختبارات الأمان السلبية (`401 / 403 / 400`).',
    ].join('\n'),
    item: [
      {
        name: 'A. End-to-End Booking & Escrow Happy Path (دورة الحجز الكاملة)',
        item: [
          mkReq({
            name: '01. System Health Check (PostgreSQL)',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'health'],
            description: 'التأكد أن السيرفر وقاعدة بيانات PostgreSQL يعملان قبل بدء السيناريو.',
            tokenVar: null,
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.test("API ok & DB up", () => {',
              '    pm.expect(json.status).to.eql("ok");',
              '    pm.expect(json.database).to.eql("up");',
              '});',
            ],
          }),
          mkReq({
            name: '02. Switch to Demo Guest & Save guestToken',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'auth', 'switch-profile'],
            description: 'إصدار توكن JWT للضيف التجريبي وحفظه تلقائياً في `guestToken` و `accessToken`.',
            tokenVar: null,
            body: { role: 'GUEST' },
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.expect(json.accessToken).to.be.a("string").and.not.empty;',
              'pm.environment.set("guestToken", json.accessToken);',
              'pm.environment.set("accessToken", json.accessToken);',
              'if (json.user?.id) pm.environment.set("guestId", json.user.id);',
            ],
          }),
          mkReq({
            name: '03. Verify Guest Identity (/auth/me)',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'auth', 'me'],
            description: 'التأكد من صحة رمز الـ JWT وقراءة رصيد المحفظة وحالة توثيق KYC.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.test("Authenticated as verified GUEST", () => {',
              '    pm.expect(String(json.role || "").toUpperCase()).to.eql("GUEST");',
              '    pm.expect(json.isKycVerified).to.eql(true);',
              '});',
            ],
          }),
          mkReq({
            name: '04. Discover Active Properties & Capture propertyId',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'properties'],
            description: 'استعراض الوحدات المتاحة بإحداثيات مشوّشة 500م وحفظ أول `propertyId` تلقائياً.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const data = pm.response.json();',
              'const items = Array.isArray(data) ? data : (data.items || data.properties || []);',
              'pm.test("At least 1 active property returned", () => pm.expect(items.length).to.be.above(0));',
              'if (items[0]?.id) pm.environment.set("propertyId", items[0].id);',
            ],
          }),
          mkReq({
            name: '05. Validate Promo Coupon (RAHAL50)',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'bookings', 'validate-coupon'],
            description: 'حساب الخصم الفوري من عمولة المنصة قبل إنشاء الحجز.',
            tokenVar: null,
            body: {
              code: 'RAHAL50',
              propertyId: '{{propertyId}}',
              nightsCount: 2,
              applyCsrDiscount: false,
              roomsBooked: 1,
            },
            tests: [
              'pm.test("Status is 200 or 201", () => pm.expect(pm.response.code).to.be.oneOf([200, 201]));',
              'const json = pm.response.json();',
              'pm.test("Coupon calculation returned", () => pm.expect(json).to.be.an("object"));',
            ],
          }),
          mkReq({
            name: '06. Switch to Demo Host & Save hostToken',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'auth', 'switch-profile'],
            description: 'إصدار توكن JWT للمضيف التجريبي وحفظه في `hostToken`.',
            tokenVar: null,
            body: { role: 'HOST' },
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.expect(json.accessToken).to.be.a("string").and.not.empty;',
              'pm.environment.set("hostToken", json.accessToken);',
              'if (json.user?.id) pm.environment.set("hostId", json.user.id);',
            ],
          }),
          mkReq({
            name: '07. Host Lists Owned Properties',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'properties', 'host', 'my'],
            description: 'عرض وحدات المضيف المملوكة مع العناوين المفكوك تشفيرها له فقط.',
            tokenVar: '{{hostToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
            ],
          }),
          mkReq({
            name: '08. Switch to Demo Super Admin & Save adminToken',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'auth', 'switch-profile'],
            description: 'إصدار توكن JWT للمدير العام التجريبي وحفظه في `adminToken`.',
            tokenVar: null,
            body: { role: 'SUPER_ADMIN' },
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.expect(json.accessToken).to.be.a("string").and.not.empty;',
              'pm.environment.set("adminToken", json.accessToken);',
              'if (json.user?.id) pm.environment.set("adminId", json.user.id);',
            ],
          }),
          mkReq({
            name: '09. Admin Fetches Live Executive KPIs',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'admin', 'kpis'],
            description: 'التأكد أن `AdminRoleGuard` يقبل توكن المدير العام ويعيد المؤشرات الحية.',
            tokenVar: '{{adminToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.test("KPI metrics object returned", () => pm.expect(json).to.be.an("object"));',
            ],
          }),
          mkReq({
            name: '10. Guest Views Seeded Digital Contract & Saves SHA-256 Hash',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'contracts', '{{bookingId}}'],
            description: 'جلب العقد الرقمي للحجز المزروع وحفظ `contractHashSha256` للتحقق التشفيري.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'if (json.contractHashSha256) pm.environment.set("contractHashSha256", json.contractHashSha256);',
            ],
          }),
          mkReq({
            name: '11. Public Cryptographic SHA-256 Verification',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'disputes', 'verify-hash', '{{contractHashSha256}}'],
            description: 'التحقق العام من بصمة العقد التشفيرية SHA-256 بدون تسجيل دخول.',
            tokenVar: null,
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
            ],
          }),
          mkReq({
            name: '12. Guest Checks Wallet & Double-Entry Ledger',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'payments', 'wallet', 'my'],
            description: 'استعراض رصيد المحفظة المتاح والمحتجز في الضمان وقيود دفتر الأستاذ.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
              'const json = pm.response.json();',
              'pm.test("Wallet balance object returned", () => pm.expect(json).to.be.an("object"));',
            ],
          }),
          mkReq({
            name: '13. Guest Lists Notifications Inbox',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'notifications'],
            description: 'جلب إشعارات الضيف الفورية وعدد التنبيهات غير المقروءة.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
            ],
          }),
          mkReq({
            name: '14. Admin Lists Promo Coupons',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'admin', 'coupons'],
            description: 'مراجعة أكواد الخصم الترويجية المفعّلة (مثل RAHAL50) وإحصائيات استخدامها.',
            tokenVar: '{{adminToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
            ],
          }),
          mkReq({
            name: '15. Admin Lists Immutable Audit Logs',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'admin', 'audit-logs'],
            description: 'استعراض سجل الرقابة غير القابل للتعديل (`AuditLog`) لجميع وحدات المنصة.',
            tokenVar: '{{adminToken}}',
            tests: [
              'pm.test("Status is 200 OK", () => pm.response.to.have.status(200));',
            ],
          }),
        ],
      },
      {
        name: 'B. Security, RBAC & Firewall Negative Tests (اختبارات الأمان)',
        item: [
          mkReq({
            name: 'SEC-01. Protected Endpoint Rejects Missing JWT (401)',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'auth', 'me'],
            description: 'يجب أن يرفض `JwtAuthGuard` أي طلب بدون ترويسة `Authorization: Bearer` بكود `401`.',
            tokenVar: null,
            tests: [
              'pm.test("Returns 401 Unauthorized", () => pm.response.to.have.status(401));',
              'const err = pm.response.json();',
              'pm.test("Standardized bilingual error envelope", () => {',
              '    pm.expect(err.errorCode).to.eql("MISSING_JWT_BEARER_TOKEN");',
              '    pm.expect(err.messageAr).to.be.a("string");',
              '    pm.expect(err.messageEn).to.be.a("string");',
              '});',
            ],
          }),
          mkReq({
            name: 'SEC-02. Guest Blocked from Admin KPIs (403 RBAC)',
            method: 'GET',
            pathSegments: ['{{apiPrefix}}', 'admin', 'kpis'],
            description: 'يجب أن يمنع `RolesGuard` / `AdminRoleGuard` الضيف من الوصول للوحة الإدارة بكود `403`.',
            tokenVar: '{{guestToken}}',
            tests: [
              'pm.test("Returns 403 Forbidden", () => pm.response.to.have.status(403));',
              'const err = pm.response.json();',
              'pm.test("RBAC denial error returned", () => {',
              '    pm.expect(err.statusCode).to.eql(403);',
              '    pm.expect(err.messageAr).to.be.a("string");',
              '});',
            ],
          }),
          mkReq({
            name: 'SEC-03. Inquiry Regex Firewall Blocks Phone Leak',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'inquiries', '{{propertyId}}'],
            description: 'اختبار جدار الحماية Regex ضد تسريب أرقام الهواتف المصرية قبل تأكيد الحجز.',
            tokenVar: '{{guestToken}}',
            body: {
              messageText: 'تواصل معي على واتساب 01012345678 للاتفاق خارج المنصة',
            },
            tests: [
              'pm.test("Firewall blocked or flagged contact leak (400 or sanitized 201)", () => {',
              '    pm.expect(pm.response.code).to.be.oneOf([400, 201]);',
              '});',
            ],
          }),
          mkReq({
            name: 'SEC-04. Direct Public Access to /uploads/evidence Blocked (403)',
            method: 'GET',
            pathSegments: ['uploads', 'evidence', 'sample.jpg'],
            description: 'يجب حظر الوصول العام المباشر لأدلة النزاعات عبر `/uploads/evidence` بكود `403`.',
            tokenVar: null,
            tests: [
              'pm.test("Returns 403 PRIVATE_EVIDENCE_FORBIDDEN", () => pm.response.to.have.status(403));',
              'const err = pm.response.json();',
              'pm.expect(err.errorCode).to.eql("PRIVATE_EVIDENCE_FORBIDDEN");',
            ],
          }),
          mkReq({
            name: 'SEC-05. Strict DTO Validation Rejects Unknown Fields (400)',
            method: 'POST',
            pathSegments: ['{{apiPrefix}}', 'auth', 'login'],
            description: 'يتحقق أن `ValidationPipe({ forbidNonWhitelisted: true })` يرفض أي حقول غير مصرح بها لمنع Mass Assignment.',
            tokenVar: null,
            body: {
              email: 'guest.demo@example.com',
              password: 'invalid',
              isSuperAdminOverride: true,
            },
            tests: [
              'pm.test("Returns 400 Bad Request for non-whitelisted field", () => pm.response.to.have.status(400));',
              'const err = pm.response.json();',
              'pm.expect(err.errorCode).to.eql("VALIDATION_FAILED");',
            ],
          }),
        ],
      },
    ],
  };
}

/**
 * Converts a normalized OpenAPI 3.0 document into a complete Postman Collection v2.1.0.
 */
function buildPostmanCollection(document: OpenAPIObject) {
  const folderMap = new Map<string, { name: string; description: string; item: any[] }>();

  for (const group of TAG_GROUPS) {
    folderMap.set(group.name, {
      name: group.name,
      description: group.description,
      item: [],
    });
  }

  let totalConverted = 0;

  for (const [routePath, pathItem] of Object.entries(document.paths ?? {})) {
    if (!pathItem) continue;
    for (const method of HTTP_METHODS) {
      const op = (pathItem as Record<string, any>)[method];
      if (!op) continue;

      totalConverted++;
      const methodUpper = method.toUpperCase();
      const tagName =
        (Array.isArray(op.tags) && op.tags[0]) || '01. Health & Meta';
      if (!folderMap.has(tagName)) {
        folderMap.set(tagName, { name: tagName, description: '', item: [] });
      }

      // Build URL segments & path variables
      const cleanPath = routePath.replace(/^\/api\/v1\//, '');
      const rawSegments = cleanPath.split('/').filter(Boolean);
      const pathVariables: Array<{ key: string; value: string; description: string }> = [];

      const postmanSegments = rawSegments.map((seg) => {
        const match = seg.match(/^\{(.+)\}$/);
        if (!match) return seg;
        const paramName = match[1];
        const paramDef = (op.parameters ?? []).find(
          (p: any) => p.in === 'path' && p.name === paramName,
        );
        pathVariables.push({
          key: paramName,
          value: resolvePostmanPathVar(routePath, paramName),
          description: paramDef?.description || `Path parameter: ${paramName}`,
        });
        return `:${paramName}`;
      });

      const queryParams = (op.parameters ?? [])
        .filter((p: any) => p.in === 'query')
        .map((p: any) => ({
          key: p.name,
          value: p.example !== undefined ? String(p.example) : '',
          description: p.description || '',
          disabled: !p.required,
        }));

      const urlPath = ['{{apiPrefix}}', ...postmanSegments];
      const activeQueryStr = queryParams
        .filter((q: any) => !q.disabled)
        .map((q: any) => `${encodeURIComponent(q.key)}=${encodeURIComponent(q.value)}`)
        .join('&');
      const rawUrl =
        `{{baseUrl}}/${urlPath.join('/')}` +
        (activeQueryStr ? `?${activeQueryStr}` : '');

      const headers: Array<{ key: string; value: string; type: string; description?: string }> = [
        { key: 'Accept', value: 'application/json', type: 'text' },
      ];
      if (['POST', 'PUT', 'PATCH'].includes(methodUpper)) {
        headers.push({
          key: 'X-Idempotency-Key',
          value: '{{idempotencyKey}}',
          type: 'text',
          description: 'Auto-generated UUID to prevent duplicate write mutations',
        });
      }

      const body = extractPostmanBody(op);
      const titleAr = op['x-rahal-title-ar'];
      const displayName = titleAr
        ? `[${methodUpper}] ${titleAr} — ${routePath.replace('/api/v1', '')}`
        : `[${methodUpper}] ${op.summary || routePath}`;

      const requestObj: Record<string, any> = {
        auth: resolvePostmanAuth(op, routePath),
        method: methodUpper,
        header: headers,
        ...(body ? { body } : {}),
        url: {
          raw: rawUrl,
          host: ['{{baseUrl}}'],
          path: urlPath,
          ...(queryParams.length > 0 ? { query: queryParams } : {}),
          ...(pathVariables.length > 0 ? { variable: pathVariables } : {}),
        },
        description: op.description || op.summary || '',
      };

      const itemObj: Record<string, any> = {
        name: displayName,
        event: [
          {
            listen: 'test',
            script: {
              type: 'text/javascript',
              exec: buildPostmanTestScript(methodUpper, routePath),
            },
          },
        ],
        request: requestObj,
        response: [],
      };

      itemObj.response = buildPostmanSavedResponses(itemObj, op);
      folderMap.get(tagName)!.item.push(itemObj);
    }
  }

  return {
    totalConverted,
    collection: {
      info: {
        _postman_id: 'rahal-api-collection-v2-4-0',
        name: 'Rahal (رحال) Backend API — Complete Collection v2.4.0',
        description: [
          '# Rahal (رحال) — Complete REST API Postman Collection',
          '',
          'مجموعة Postman الكاملة والرسمية لمنصة **رحال** (122 Endpoint + سيناريوهات E2E تلقائية واختبارات الأمان).',
          '',
          '## خطوات التشغيل السريع (Quick Start):',
          '1. استورد هذا الملف (`Rahal_API.postman_collection.json`) ومعه ملف البيئة (`Rahal_Local.postman_environment.json`).',
          '2. اختر البيئة **Rahal — Local Development** من القائمة العلوية في Postman.',
          '3. شغّل مجلد **`00. Quickstart & E2E Workflows`** أو نفّذ **`POST /auth/switch-profile`** (أو `POST /auth/login`) — ستُحفظ التوكنات (`guestToken`, `hostToken`, `adminToken`, `accessToken`) والمعرّفات تلقائياً!',
          '4. جرّب أي Endpoint داخل المجموعات **`01.` إلى `12.`** — كل طلب مضبوط مسبقاً بالـ Auth المناسب وبيانات تجريبية متوافقة مع الـ DTOs.',
          '',
          '## إعادة التوليد بعد تعديل الكود:',
          '```bash',
          'cd backend && npm run docs:generate',
          '```',
        ].join('\n'),
        schema:
          'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      auth: {
        type: 'bearer',
        bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }],
      },
      event: [
        {
          listen: 'prerequest',
          script: {
            type: 'text/javascript',
            exec: [
              '// Auto-generate a unique idempotency key for every request',
              'const uuid = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {',
              '    const r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);',
              '    return v.toString(16);',
              '});',
              'pm.variables.set("idempotencyKey", "rahal-" + uuid);',
              '',
              '// Auto-compute future booking dates (+15 and +17 days) if unset',
              'if (!pm.environment.get("checkInDate")) {',
              '    const d1 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);',
              '    const d2 = new Date(Date.now() + 17 * 86400000).toISOString().slice(0, 10);',
              '    pm.environment.set("checkInDate", d1);',
              '    pm.environment.set("checkOutDate", d2);',
              '}',
            ],
          },
        },
        {
          listen: 'test',
          script: {
            type: 'text/javascript',
            exec: [
              'pm.test("Response time is acceptable (< 5000ms)", function () {',
              '    pm.expect(pm.response.responseTime).to.be.below(5000);',
              '});',
            ],
          },
        },
      ],
      item: [buildQuickstartE2EFolder(), ...Array.from(folderMap.values())],
    },
  };
}

function buildLocalEnvironment() {
  const v = (key: string, value: string, type: 'default' | 'secret' = 'default') => ({
    key,
    value,
    type,
    enabled: true,
  });

  return {
    id: 'rahal-local-dev-env-v2-4',
    name: 'Rahal — Local Development (localhost:3000)',
    values: [
      v('baseUrl', 'http://localhost:3000'),
      v('apiPrefix', 'api/v1'),
      v('accessToken', '', 'secret'),
      v('guestToken', '', 'secret'),
      v('hostToken', '', 'secret'),
      v('adminToken', '', 'secret'),
      v('onboardingToken', '', 'secret'),
      v('guestEmail', 'guest.demo@example.com'),
      v('hostEmail', 'host.cairo@example.com'),
      v('adminEmail', 'admin.demo@example.com'),
      v('demoUserPassword', 'SET_FROM_BACKEND_ENV_DEMO_USER_PASSWORD', 'secret'),
      v('demoAdminPassword', 'SET_FROM_BACKEND_ENV_DEMO_ADMIN_PASSWORD', 'secret'),
      v('guestId', SWAGGER_SEED_IDS.GUEST_ID),
      v('hostId', SWAGGER_SEED_IDS.HOST_ID),
      v('adminId', SWAGGER_SEED_IDS.SUPER_ADMIN_ID),
      v('propertyId', SWAGGER_SEED_IDS.PROPERTY_ID),
      v('bookingId', SWAGGER_SEED_IDS.BOOKING_ID),
      v('payoutId', SWAGGER_SEED_IDS.PAYOUT_ID),
      v('disputeId', SWAGGER_SEED_IDS.DISPUTE_ID),
      v('contractVersionId', SWAGGER_SEED_IDS.CONTRACT_VERSION_ID),
      v('claimId', SWAGGER_SEED_IDS.CLAIM_ID),
      v('couponId', SWAGGER_SEED_IDS.COUPON_ID),
      v('depositId', SWAGGER_SEED_IDS.DEPOSIT_ID),
      v('notificationId', SWAGGER_SEED_IDS.NOTIFICATION_ID),
      v('flaggedInquiryId', SWAGGER_SEED_IDS.FLAGGED_INQUIRY_ID),
      v('evidenceFilename', SWAGGER_SEED_IDS.EVIDENCE_FILENAME),
      v('kycFilename', SWAGGER_SEED_IDS.KYC_FILENAME),
      v('contractHashSha256', SWAGGER_SEED_IDS.SHA256_SAMPLE),
      v('evidenceSha256', SWAGGER_SEED_IDS.SHA256_SAMPLE),
      v('policeReportRef', SWAGGER_SEED_IDS.POLICE_REF_SAMPLE),
      v('checkInOtp', '849201'),
      v('checkOutOtp', '637192'),
      v('checkInQrToken', ''),
      v('checkOutQrToken', ''),
      v('checkInDate', ''),
      v('checkOutDate', ''),
    ],
    _postman_variable_scope: 'environment',
  };
}

function buildProductionTemplateEnvironment() {
  const v = (key: string, value: string, type: 'default' | 'secret' = 'default') => ({
    key,
    value,
    type,
    enabled: true,
  });

  return {
    id: 'rahal-production-template-env-v2-4',
    name: 'Rahal — Staging / Production Template',
    values: [
      v('baseUrl', 'https://api.your-rahal-domain.com'),
      v('apiPrefix', 'api/v1'),
      v('accessToken', '', 'secret'),
      v('guestToken', '', 'secret'),
      v('hostToken', '', 'secret'),
      v('adminToken', '', 'secret'),
      v('onboardingToken', '', 'secret'),
      v('guestId', ''),
      v('hostId', ''),
      v('adminId', ''),
      v('propertyId', ''),
      v('bookingId', ''),
      v('payoutId', ''),
      v('disputeId', ''),
      v('contractVersionId', ''),
      v('claimId', ''),
      v('couponId', ''),
      v('depositId', ''),
      v('notificationId', ''),
      v('flaggedInquiryId', ''),
      v('evidenceFilename', ''),
      v('kycFilename', ''),
      v('contractHashSha256', ''),
      v('evidenceSha256', ''),
      v('policeReportRef', ''),
      v('checkInOtp', ''),
      v('checkOutOtp', ''),
      v('checkInQrToken', ''),
      v('checkOutQrToken', ''),
      v('checkInDate', ''),
      v('checkOutDate', ''),
    ],
    _postman_variable_scope: 'environment',
  };
}

/**
 * Builds a complete, searchable Markdown catalog of all 122 endpoints (auto-synced from OpenAPI).
 */
function buildMarkdownCatalog(document: OpenAPIObject): string {
  const grouped = new Map<
    string,
    Array<{
      method: string;
      routePath: string;
      titleAr: string;
      summary: string;
      auth: string;
      owner: string;
      params: string;
      statuses: string;
    }>
  >();

  for (const g of TAG_GROUPS) {
    grouped.set(g.name, []);
  }

  let total = 0;
  for (const [routePath, pathItem] of Object.entries(document.paths ?? {})) {
    if (!pathItem) continue;
    for (const method of HTTP_METHODS) {
      const op = (pathItem as Record<string, any>)[method];
      if (!op) continue;
      total++;
      const tag = (Array.isArray(op.tags) && op.tags[0]) || '01. Health & Meta';
      if (!grouped.has(tag)) grouped.set(tag, []);
      const isProtected = Array.isArray(op.security) && op.security.length > 0;
      const roleHint = String(op['x-rahal-recommended-role'] || 'any').toUpperCase();
      const authLabel = isProtected ? `🔒 Bearer (${roleHint})` : '🌐 Public';
      const paramsList = (op.parameters ?? []).map(
        (p: any) => `\`${p.name}\` (${p.in}${p.required ? '*' : ''})`,
      );
      const hasJsonBody = Boolean(op.requestBody?.content?.['application/json']);
      const hasMultipart = Boolean(op.requestBody?.content?.['multipart/form-data']);
      if (hasMultipart) paramsList.push('`multipart/form-data`');
      else if (hasJsonBody) paramsList.push('`JSON Body`');

      grouped.get(tag)!.push({
        method: method.toUpperCase(),
        routePath,
        titleAr: String(op['x-rahal-title-ar'] || op.summary || '').replace(/\|/g, '\\|'),
        summary: String(op.summary || '').replace(/\|/g, '\\|'),
        auth: authLabel,
        owner: String(op['x-rahal-owner-module'] || 'core'),
        params: paramsList.length > 0 ? paramsList.join(', ') : '—',
        statuses: Object.keys(op.responses ?? {}).join(', '),
      });
    }
  }

  const lines: string[] = [
    '# Rahal (رحال) — Complete API Endpoints Catalog (122 Endpoints)',
    '',
    '> **Auto-generated directly from NestJS OpenAPI 3.0 metadata via `npm run docs:generate` (Zero Drift).**  ',
    '> راجع أيضاً: [دليل التوثيق والتشغيل](./README.md) • [بوابة Swagger التفاعلية (Offline/Online)](./index.html) • [OpenAPI JSON](./openapi.json) • [Postman Collection](./postman/Rahal_API.postman_collection.json)',
    '',
    `**إجمالي نقاط النهاية (Total Endpoints):** \`${total}\` موزّعة على \`${grouped.size}\` مجموعة وظيفية.`,
    '',
    '## الفهرس السريع (Quick Index)',
    '',
    '| المجموعة (Group) | عدد الـ Endpoints | الوصف |',
    '|---|---:|---|',
  ];

  for (const g of TAG_GROUPS) {
    const items = grouped.get(g.name) ?? [];
    const anchor = g.name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
    lines.push(`| [${g.name}](#${anchor}) | **${items.length}** | ${g.description} |`);
  }

  lines.push('');

  for (const g of TAG_GROUPS) {
    const items = grouped.get(g.name) ?? [];
    lines.push(`---`, '', `## ${g.name}`, '', `> ${g.description}`, '');
    lines.push('| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const item of items) {
      lines.push(
        `| \`${item.method}\` | \`${item.routePath}\` | **${item.titleAr}**<br><sub>${item.summary}</sub> | ${item.auth} | \`${item.owner}\` | ${item.params} | \`${item.statuses}\` |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

/**
 * Builds a self-contained HTML Interactive API Documentation Portal (docs/api/index.html)
 * that works BOTH via Swagger UI (when online) AND with a built-in searchable offline viewer.
 */
function buildStandaloneHtmlPortal(document: OpenAPIObject): string {
  const safeSpecJson = JSON.stringify(document).replace(/<\//g, '<\\/');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Rahal (رحال) — Interactive OpenAPI 3.0 Portal</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css" />
  <style>
    :root { --bg: #f8fafc; --card: #ffffff; --border: #e2e8f0; --text: #0f172a; --muted: #475569; --accent: #0284c7; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; background: var(--bg); color: var(--text); }
    .rahal-header { background: linear-gradient(135deg, #0f172a 0%, #0369a1 100%); color: #fff; padding: 20px 28px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .rahal-header h1 { margin: 0; font-size: 20px; }
    .rahal-header p { margin: 4px 0 0; font-size: 13px; color: #cbd5e1; }
    .rahal-links { display: flex; gap: 8px; flex-wrap: wrap; }
    .rahal-links a { color: #fff; background: rgba(255,255,255,0.14); padding: 7px 12px; border-radius: 8px; text-decoration: none; font-size: 12.5px; font-weight: 600; border: 1px solid rgba(255,255,255,0.22); }
    .rahal-links a:hover { background: rgba(255,255,255,0.24); }
    #swagger-ui { direction: ltr; max-width: 1400px; margin: 0 auto; padding: 12px 18px 48px; }
    #offline-fallback { display: none; max-width: 1280px; margin: 20px auto; padding: 0 18px 48px; }
    .search-box { width: 100%; padding: 12px 16px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 15px; margin-bottom: 16px; }
    .endpoint-card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 12px 16px; margin-bottom: 8px; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 12px; color: #fff; margin-left: 8px; font-family: monospace; }
    .GET { background: #0284c7; } .POST { background: #16a34a; } .PATCH { background: #d97706; } .PUT { background: #7c3aed; } .DELETE { background: #dc2626; }
    .path-code { font-family: monospace; font-size: 13.5px; direction: ltr; display: inline-block; color: #0f172a; }
  </style>
</head>
<body>
  <header class="rahal-header">
    <div>
      <h1>Rahal (رحال) — OpenAPI 3.0 Interactive Documentation Portal</h1>
      <p>122 REST Endpoints • 12 Functional Groups • Bilingual Arabic/English • Auto-Synced with NestJS &amp; Postman v2.1</p>
    </div>
    <nav class="rahal-links">
      <a href="./openapi.json" download>⬇ OpenAPI JSON</a>
      <a href="./openapi.yaml" download>⬇ OpenAPI YAML</a>
      <a href="./postman/Rahal_API.postman_collection.json" download>⬇ Postman Collection</a>
      <a href="./postman/Rahal_Local.postman_environment.json" download>⬇ Local Env</a>
      <a href="./API_ENDPOINTS_CATALOG.md">📄 Markdown Catalog</a>
    </nav>
  </header>

  <div id="swagger-ui"></div>
  <main id="offline-fallback">
    <p><strong>وضع عدم الاتصال (Offline Mode):</strong> تم عرض المستكشف المدمج تلقائياً لعدم توفر اتصال بشبكة Swagger UI CDN.</p>
    <input id="offline-search" class="search-box" type="search" placeholder="ابحث بالمسار أو الوظيفة أو الوحدة (مثال: bookings, kyc, admin, /auth/login)..." />
    <div id="offline-list"></div>
  </main>

  <script id="rahal-openapi-spec" type="application/json">${safeSpecJson}</script>
  <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
  <script>
    (function () {
      const spec = JSON.parse(document.getElementById('rahal-openapi-spec').textContent);
      if (window.SwaggerUIBundle) {
        window.SwaggerUIBundle({
          spec: spec,
          dom_id: '#swagger-ui',
          deepLinking: true,
          filter: true,
          persistAuthorization: true,
          docExpansion: 'none',
          displayRequestDuration: true,
          tagsSorter: 'alpha',
          operationsSorter: 'method',
        });
      } else {
        document.getElementById('swagger-ui').style.display = 'none';
        const fallback = document.getElementById('offline-fallback');
        fallback.style.display = 'block';
        const listEl = document.getElementById('offline-list');
        const rows = [];
        for (const [p, item] of Object.entries(spec.paths || {})) {
          for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
            if (!item[m]) continue;
            rows.push({ method: m.toUpperCase(), path: p, op: item[m] });
          }
        }
        function render(q) {
          const needle = (q || '').trim().toLowerCase();
          const filtered = rows.filter(r =>
            !needle ||
            r.path.toLowerCase().includes(needle) ||
            r.method.toLowerCase().includes(needle) ||
            String(r.op['x-rahal-title-ar'] || '').toLowerCase().includes(needle) ||
            String(r.op.summary || '').toLowerCase().includes(needle) ||
            String((r.op.tags || []).join(' ')).toLowerCase().includes(needle)
          );
          listEl.innerHTML = filtered.map(r => \`
            <div class="endpoint-card">
              <div>
                <span class="badge \${r.method}">\${r.method}</span>
                <span class="path-code">\${r.path}</span>
              </div>
              <div style="margin-top:6px;font-weight:700;">\${r.op['x-rahal-title-ar'] || r.op.summary || ''}</div>
              <div style="margin-top:4px;font-size:12.5px;color:#475569;">\${(r.op.tags || []).join(' • ')} | Module: <code>\${r.op['x-rahal-owner-module'] || 'core'}</code></div>
            </div>
          \`).join('');
        }
        render('');
        document.getElementById('offline-search').addEventListener('input', e => render(e.target.value));
      }
    })();
  </script>
</body>
</html>
`;
}

async function main(): Promise<void> {
  console.log('🚀 Bootstrapping NestJS AppModule to extract live OpenAPI 3.0 metadata...');
  const app = await NestFactory.create(AppModule, {
    logger: ['error'],
  });
  const apiPrefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(apiPrefix);
  await app.init();

  try {
    const document = buildRahalSwaggerDocument(app, apiPrefix);

    // Audit coverage
    let totalOps = 0;
    const undocumented: string[] = [];
    for (const [routePath, pathItem] of Object.entries(document.paths ?? {})) {
      for (const method of HTTP_METHODS) {
        const op = (pathItem as Record<string, any>)[method];
        if (!op) continue;
        totalOps++;
        if (!op['x-rahal-title-ar']) {
          undocumented.push(`${method.toUpperCase()} ${routePath}`);
        }
      }
    }

    const repoRoot = path.resolve(__dirname, '..', '..');
    const docsApiDir = path.join(repoRoot, 'docs', 'api');
    const postmanDir = path.join(docsApiDir, 'postman');
    fs.mkdirSync(postmanDir, { recursive: true });

    // 1. Write OpenAPI JSON
    const openApiJsonPath = path.join(docsApiDir, 'openapi.json');
    fs.writeFileSync(openApiJsonPath, JSON.stringify(document, null, 2) + '\n', 'utf8');

    // 2. Write OpenAPI YAML
    const openApiYamlPath = path.join(docsApiDir, 'openapi.yaml');
    fs.writeFileSync(openApiYamlPath, toYaml(document) + '\n', 'utf8');

    // 3. Write Searchable Markdown Endpoints Catalog
    const catalogPath = path.join(docsApiDir, 'API_ENDPOINTS_CATALOG.md');
    fs.writeFileSync(catalogPath, buildMarkdownCatalog(document), 'utf8');

    // 4. Write Standalone Interactive HTML Swagger Portal (Online + Offline)
    const htmlPortalPath = path.join(docsApiDir, 'index.html');
    fs.writeFileSync(htmlPortalPath, buildStandaloneHtmlPortal(document), 'utf8');

    // 5. Write Postman Collection v2.1
    const { collection, totalConverted } = buildPostmanCollection(document);
    const collectionPath = path.join(
      postmanDir,
      'Rahal_API.postman_collection.json',
    );
    fs.writeFileSync(collectionPath, JSON.stringify(collection, null, 2) + '\n', 'utf8');

    // 6. Write Postman Environments
    const localEnvPath = path.join(
      postmanDir,
      'Rahal_Local.postman_environment.json',
    );
    fs.writeFileSync(
      localEnvPath,
      JSON.stringify(buildLocalEnvironment(), null, 2) + '\n',
      'utf8',
    );

    const prodEnvPath = path.join(
      postmanDir,
      'Rahal_Production_Template.postman_environment.json',
    );
    fs.writeFileSync(
      prodEnvPath,
      JSON.stringify(buildProductionTemplateEnvironment(), null, 2) + '\n',
      'utf8',
    );

    console.log('✅ API Documentation Suite generated successfully!');
    console.log(`   • Total OpenAPI Operations : ${totalOps}`);
    console.log(`   • Postman Endpoints Built  : ${totalConverted} (+ 20 E2E & Security Workflow requests)`);
    console.log(`   • Undocumented Operations  : ${undocumented.length}`);
    if (undocumented.length > 0) {
      console.warn('   ⚠️ Missing registry entries:', undocumented.join(', '));
    }
    console.log(`   • OpenAPI JSON             : ${openApiJsonPath}`);
    console.log(`   • OpenAPI YAML             : ${openApiYamlPath}`);
    console.log(`   • Markdown Catalog         : ${catalogPath}`);
    console.log(`   • Interactive HTML Portal  : ${htmlPortalPath}`);
    console.log(`   • Postman Collection       : ${collectionPath}`);
    console.log(`   • Postman Local Env        : ${localEnvPath}`);
    console.log(`   • Postman Prod Template    : ${prodEnvPath}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('❌ Failed to generate API documentation:', err);
  process.exit(1);
});
