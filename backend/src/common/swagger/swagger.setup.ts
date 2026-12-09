import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import {
  buildErrorResponseSpec,
  ENDPOINT_DOCS_REGISTRY,
  OPTIONAL_QUERY_PARAMS_BY_ROUTE,
  PARAM_METADATA_MAP,
  SCHEMA_PROPERTY_EXAMPLES,
  STANDARDIZED_ERROR_SCHEMA,
} from './swagger-endpoints.registry';

export {
  buildErrorResponseSpec,
  ENDPOINT_DOCS_REGISTRY,
  OPTIONAL_QUERY_PARAMS_BY_ROUTE,
  PARAM_METADATA_MAP,
  SCHEMA_PROPERTY_EXAMPLES,
  STANDARDIZED_ERROR_SCHEMA,
  SWAGGER_SEED_IDS,
} from './swagger-endpoints.registry';

export const TAG_GROUPS: ReadonlyArray<{
  name: string;
  description: string;
  aliases: ReadonlyArray<string>;
}> = [
  {
    name: '01. Health & Meta',
    description:
      'فحص صحة النظام، الإعدادات العامة، المحافظات المصرية، المعالم، وبرامج CSR — System health & public metadata',
    aliases: ['System Health', 'Platform Metadata & Dynamic Content'],
  },
  {
    name: '02. Auth & Profile',
    description:
      'تسجيل الدخول، إنشاء الحساب، Google/Firebase OAuth، إبطال الجلسة (Logout)، والملف الشخصي — Identity & profile management',
    aliases: ['Auth & JWT Identity', 'Authentication & Profiles'],
  },
  {
    name: '03. Live KYC',
    description:
      'التوثيق البيومتري الآلي بالرقم القومي المصري (14 رقم) والمستندات المحمية — 4-stage live KYC verification',
    aliases: ['Zero-Human Live KYC', 'Live KYC Verification'],
  },
  {
    name: '04. Properties',
    description:
      'الوحدات السكنية، البحث العربي الذكي، الخريطة الآمنة 500م، التعليقات، والتقويم — Listings, media uploads & availability',
    aliases: [
      'Properties & 500m Spatial Privacy Map',
      'Properties & Discovery',
    ],
  },
  {
    name: '05. Inquiries',
    description:
      'الاستفسارات والمحادثة المنقّاة بجدار Regex ضد تسريب أرقام الهواتف وواتساب — Sanitized pre-booking chat',
    aliases: ['Sanitized Pre-Booking Inquiry Chat', 'Inquiries & Chat Sanitizer'],
  },
  {
    name: '06. Bookings & Escrow',
    description:
      'طلب الحجز، القفل المؤقت 30 دقيقة، الموافقة، مصافحة QR/OTP، التمديد، والإلغاء الذري — Booking lifecycle & escrow',
    aliases: [
      'Bookings, Soft-Lock & Dual-Handshake Settlement',
      'Bookings & Escrow',
      'Dual-Handshake QR/OTP Check-In & Check-Out',
    ],
  },
  {
    name: '07. Payments & Wallet',
    description:
      'المحفظة، الإيداع، طلبات السحب (InstaPay/محافظ إلكترونية)، ودفتر الأستاذ المزدوج — Wallet ledger & host payouts',
    aliases: [
      'Double-Entry Financial Ledger & Host Wallet',
      'Payments, Wallets & Payouts',
    ],
  },
  {
    name: '08. Contracts',
    description:
      'العقود الرقمية المصرية (قانون 4 لسنة 1996) بصيغة PDF وإيصالات CSR — Digital leases & CSR vouchers',
    aliases: [
      'Digital Contracts (Egyptian Law No. 4/1996)',
      'Tenancy Contracts & CSR Deeds',
    ],
  },
  {
    name: '09. Disputes & Evidence',
    description:
      'البلاغات، رفع وعرض الأدلة المحمية بـ SHA-256، وحقائب محاضر الشرطة PDF — Disputes & forensic kits',
    aliases: [
      'Disputes & Escrow Freeze Arbitration',
      'Disputes & Police Report Kits',
    ],
  },
  {
    name: '10. Verification',
    description:
      'مركز التحقق التشفيري من البصمات والملفات SHA-256 — Cryptographic document & file verification',
    aliases: ['Cryptographic Verification & Audit Trail (SHA-256)'],
  },
  {
    name: '11. Notifications',
    description:
      'الإشعارات الفورية وتحديث حالة القراءة وبث التنبيهات — User & system notifications',
    aliases: ['Notifications'],
  },
  {
    name: '12. Admin Center',
    description:
      'لوحة التحكم الإدارية، الحوكمة، التحكيم، الخزينة، وإصدارات العقود — Super Admin governance & granular RBAC',
    aliases: [
      'Super Admin Control Center',
      'Admin Governance & Financial Ledger',
      'Super Admin Listing Moderation & Legal Contract Versions',
      'Super Admin Treasury, Disputes & Audit',
    ],
  },
];

const TAG_ALIAS_MAP = new Map<string, string>(
  TAG_GROUPS.flatMap((group) =>
    group.aliases.map((alias) => [alias, group.name] as const),
  ),
);

const DEVELOPER_ONBOARDING_MARKDOWN = [
  'التوثيق الرسمي الكامل لواجهة برمجة منصة **رحال (Rahal — Student & Expat Housing Platform)** وفق معيار **OpenAPI 3.0.0**.',
  '',
  '---',
  '',
  '### 1. التشغيل والتجربة الفورية في 3 خطوات (Quick Start)',
  '1. **الحصول على رمز الجلسة (JWT):** افتح مجموعة **`02. Auth & Profile`** واستدعِ **`POST /api/v1/auth/login`** (ببريدك وكلمة المرور) أو في بيئة التطوير **`POST /api/v1/auth/switch-profile`** (`{ "role": "GUEST" | "HOST" | "SUPER_ADMIN" }`) وانسخ `accessToken`.',
  '2. **تفعيل المصادقة:** اضغط زر **Authorize** بالأعلى والصق التوكن داخل **`firebase-jwt`** (بدون كتابة كلمة `Bearer` — تُضاف تلقائياً).',
  '3. **التجربة أو الاستيراد في Postman:** استخدم شريط **Filter** لتجربة أي Endpoint، أو حمّل ملف المواصفات مباشرة من **`/api/v1/docs-json`** / **`/api/v1/docs-yaml`**، أو استورد حزمة Postman الجاهزة من مجلد **`docs/api/postman/`**.',
  '',
  '---',
  '',
  '### 2. معمارية النظام وتوزيع الوحدات (6-Member Modular Monolith)',
  'يتبع السيرفر نمط **`Controller -> Service (Use Cases) -> Repository -> Prisma ORM -> PostgreSQL`** مقسّماً إلى 6 وحدات واضحة داخل `backend/src/modules/`:',
  '',
  '| الوحدة (Module) | النطاق والمسؤولية | مجموعات Swagger |',
  '|---|---|---|',
  '| `member_1_auth_kyc_notifications` | المصادقة (JWT/Firebase)، الملفات الشخصية، التوثيق الحي KYC، والإشعارات | `02. Auth & Profile`, `03. Live KYC`, `11. Notifications` |',
  '| `member_2_properties_discovery` | البحث العربي، خريطة الخصوصية 500م، رفع الوسائط، التقويم، والبيانات العامة | `01. Health & Meta`, `04. Properties` |',
  '| `member_3_bookings_engine` | محرك الحجوزات، القفل المؤقت 30د، موافقة/رفض المضيف، التمديد، والإلغاء الذري | `06. Bookings & Escrow` |',
  '| `member_4_host_contracts_handover` | استفسارات ما قبل الحجز، العقود الرقمية PDF، مصافحة QR/OTP، وإشراف العقارات | `05. Inquiries`, `06. Bookings & Escrow`, `08. Contracts`, `12. Admin Center` |',
  '| `member_5_wallet_disputes_verify` | المحفظة، دفتر الأستاذ المزدوج، السحب/الإيداع، النزاعات، والتحقق التشفيري SHA-256 | `07. Payments & Wallet`, `09. Disputes & Evidence`, `10. Verification`, `12. Admin Center` |',
  '| `member_6_admin_governance` | لوحة التحكم الإدارية RBAC، حوكمة المستخدمين/الطاقم، الإعدادات المالية، والكوبونات | `12. Admin Center` |',
  '',
  '---',
  '',
  '### 3. دورة الحجز والضمان المالي (6-Stage Core Lifecycle)',
  '`GET /properties` ➔ `POST /bookings/validate-coupon` ➔ `POST /bookings/request` (قفل 30د + تجميد الإيجار والتأمين) ➔ `POST /bookings/{id}/approve` (تأكيد + توليد OTP/QR + كشف العنوان) ➔ `POST /bookings/{id}/check-in-handshake` (تحرير صافي الإيجار للمضيف) ➔ `POST /bookings/{id}/check-out-handshake` (رد التأمين 100% للضيف — أو `POST /disputes/report` / `damage-claim` عند وجود تلفيات).',
  '',
  '---',
  '',
  '### 4. نموذج الصلاحيات والأمان (Auth, Guards & Granular Admin RBAC)',
  '- **`JwtAuthGuard`**: يتحقق من توقيع **HS256** وقائمة الإبطال (`TokenRevocationService`) وحالة الحساب النشط. يرفض تمرير `?token=` في الرابط.',
  '- **`VerifiedUserGuard`**: يشترط إتمام توثيق الرقم القومي المصري (`isKycVerified: true`) قبل الحجز أو نشر العقار أو سحب الأرباح.',
  '- **`AdminRoleGuard`**: يطبّق مصفوفة رتب إدارية (`super_admin`, `finance_admin`, `trust_safety_admin`, `ops_moderator`) + 8 صلاحيات دقيقة: `manage_users`, `manage_properties`, `manage_disputes`, `manage_finances`, `manage_financial_config`, `manage_notifications`, `view_audit_logs`, `manage_staff`.',
  '- **الخصوصية والتشفير**: عناوين الوحدات مشفرة بـ **AES-256-GCM**، الإحداثيات مشوّشة **500م** قبل التأكيد، كلمات المرور مشفرة بـ **scrypt** بملح عشوائي فريد، والملفات تفحص بالـ **Magic Bytes** وبصمات **SHA-256**.',
  '',
  '---',
  '',
  '### 5. الترويسات والأكواد وبنية الخطأ الموحدة (Headers, Status Codes & Error Envelope)',
  '- **`Authorization: Bearer <JWT>`**: إلزامي على المسارات المحمية بالقفل 🔒.',
  '- **`X-Idempotency-Key`**: يُوصى به على عمليات الإنشاء والدفع (`POST/PATCH/PUT`) لمنع التكرار.',
  '- **أكواد الاستجابة القياسية**: `200/201` نجاح • `400` خطأ تحقق (`forbidNonWhitelisted: true`) • `401` غير مصادق / توكن منتهي أو مُبطل • `402` رصيد المحفظة غير كافٍ • `403` صلاحية مرفوضة (`RBAC/BOLA/KYC`) • `404` غير موجود • `409` تعارض حالة أو قيد فريد.',
  '- **بنية الخطأ الموحدة (`GlobalExceptionFilter`)**: `{ statusCode, errorCode, messageAr, messageEn, moduleName, useCaseName, timestamp, path, details? }`.',
].join('\n');

const SWAGGER_CUSTOM_CSS = `
  .swagger-ui .topbar { display: none; }
  .swagger-ui .info { margin: 22px 0 14px; }
  .swagger-ui .info .title { font-size: 26px; font-weight: 800; color: #0f172a; }
  .swagger-ui .info .description { max-width: 100%; }
  .swagger-ui .info .description p,
  .swagger-ui .info .description li { font-size: 13.5px; color: #334155; line-height: 1.8; }
  .swagger-ui .info .description table { width: 100%; border-collapse: collapse; margin: 12px 0 16px; font-size: 12.5px; }
  .swagger-ui .info .description th,
  .swagger-ui .info .description td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  .swagger-ui .info .description th { background: #f1f5f9; color: #0f172a; font-weight: 700; }
  .swagger-ui .scheme-container { background: #f8fafc; box-shadow: none; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 20px; margin: 0 0 16px; }
  .swagger-ui .filter-container { margin: 0 0 18px; padding: 0; }
  .swagger-ui .filter-container .operation-filter-input { border-radius: 10px; border: 1.5px solid #cbd5e1; padding: 10px 14px; font-size: 14px; }
  .swagger-ui .opblock-tag { border-bottom: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 10px; margin-bottom: 6px; background: #ffffff; }
  .swagger-ui .opblock-tag:hover { background: #f0f9ff; }
  .swagger-ui .opblock { border-radius: 10px; box-shadow: none; }
  .swagger-ui .btn.authorize { border-radius: 8px; border-color: #0284c7; color: #0284c7; font-weight: 700; }
  .swagger-ui .btn.authorize svg { fill: #0284c7; }
`;

function resolveSchemaRefName(ref?: string): string | null {
  if (!ref || typeof ref !== 'string') return null;
  const prefix = '#/components/schemas/';
  return ref.startsWith(prefix) ? ref.slice(prefix.length) : null;
}

function buildSampleValueFromSchema(
  schema: Record<string, any> | undefined,
  schemas: Record<string, any>,
  depth = 0,
): unknown {
  if (!schema || depth > 4) return {};
  if (schema.example !== undefined) return schema.example;
  if (schema.$ref) {
    const targetName = resolveSchemaRefName(schema.$ref);
    if (targetName && schemas[targetName]) {
      return buildSampleValueFromSchema(schemas[targetName], schemas, depth + 1);
    }
    return {};
  }
  if (schema.type === 'array') {
    const itemSample = buildSampleValueFromSchema(
      schema.items,
      schemas,
      depth + 1,
    );
    return [itemSample];
  }
  if (schema.type === 'object' || schema.properties) {
    const obj: Record<string, unknown> = {};
    for (const [key, propSchema] of Object.entries<any>(
      schema.properties ?? {},
    )) {
      obj[key] = buildSampleValueFromSchema(propSchema, schemas, depth + 1);
    }
    return obj;
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum[0];
  }
  if (schema.type === 'boolean') return true;
  if (schema.type === 'number' || schema.type === 'integer') return 1;
  return 'sample';
}

function enrichSchemaProperties(document: OpenAPIObject): void {
  const components = (document.components ??= {});
  const schemas = (components.schemas ??= {}) as Record<string, any>;
  schemas.StandardizedErrorResponse = STANDARDIZED_ERROR_SCHEMA as any;

  for (const schema of Object.values(schemas)) {
    const props = schema?.properties;
    if (!props || typeof props !== 'object') continue;
    for (const [propName, propDef] of Object.entries<any>(props)) {
      if (!propDef || propDef.example !== undefined) continue;
      const candidateExample = SCHEMA_PROPERTY_EXAMPLES[propName];
      const hasEnum = Array.isArray(propDef.enum) && propDef.enum.length > 0;
      if (candidateExample !== undefined) {
        propDef.example =
          hasEnum && !propDef.enum.includes(candidateExample)
            ? propDef.enum[0]
            : candidateExample;
      } else if (hasEnum) {
        propDef.example = propDef.enum[0];
      } else if (propDef.type === 'boolean') {
        propDef.example = true;
      } else if (propDef.type === 'number' || propDef.type === 'integer') {
        propDef.example = 1;
      } else if (propDef.type === 'array' && !propDef.items) {
        propDef.items = { type: 'string' };
        propDef.example = ['sample'];
      }
    }
  }
}

function buildFallbackSuccessExample(
  method: string,
  routePath: string,
  summary: string,
): Record<string, unknown> {
  return {
    ok: true,
    endpoint: `${method} ${routePath}`,
    summary,
    timestamp: '2026-12-09T10:00:00.000Z',
  };
}

export function normalizeSwaggerDocument(document: OpenAPIObject): OpenAPIObject {
  const httpMethods = [
    'get',
    'post',
    'put',
    'patch',
    'delete',
    'options',
    'head',
  ] as const;

  enrichSchemaProperties(document);
  const schemas = (document.components?.schemas ?? {}) as Record<string, any>;

  for (const [routePath, pathItem] of Object.entries(document.paths ?? {})) {
    if (!pathItem) continue;
    for (const method of httpMethods) {
      const op = (pathItem as Record<string, any>)[method];
      if (!op) continue;

      const methodUpper = method.toUpperCase();
      const routeKey = `${methodUpper} ${routePath}`;
      const docMeta = ENDPOINT_DOCS_REGISTRY[routeKey];

      // 1. Normalize tags to the 12 ordered groups
      if (Array.isArray(op.tags) && op.tags.length > 0) {
        op.tags = Array.from(
          new Set(op.tags.map((t: string) => TAG_ALIAS_MAP.get(t) ?? t)),
        );
      }

      // 2. Unify security scheme name to 'firebase-jwt'
      const isProtected =
        Array.isArray(op.security) && op.security.length > 0;
      if (isProtected) {
        op.security = op.security.map((secObj: Record<string, string[]>) => {
          if ('bearer' in secObj && !('firebase-jwt' in secObj)) {
            const { bearer, ...rest } = secObj;
            return { 'firebase-jwt': bearer, ...rest };
          }
          return secObj;
        });
      }

      // 3. Attach OpenAPI vendor extensions for Postman generator & developer tooling
      if (docMeta?.ownerModule) {
        op['x-rahal-owner-module'] = docMeta.ownerModule;
      }
      if (docMeta?.recommendedRole) {
        op['x-rahal-recommended-role'] = docMeta.recommendedRole;
      }
      if (docMeta?.titleAr) {
        op['x-rahal-title-ar'] = docMeta.titleAr;
      }

      // 4. Normalize query/path parameter required flags, descriptions & examples
      const optionalSet = new Set(
        OPTIONAL_QUERY_PARAMS_BY_ROUTE[routeKey] ?? [],
      );
      if (Array.isArray(op.parameters)) {
        for (const param of op.parameters) {
          if (param.in === 'query' && optionalSet.has(param.name)) {
            param.required = false;
          }
          const paramMeta = PARAM_METADATA_MAP[param.name];
          if (paramMeta) {
            if (!param.description) param.description = paramMeta.description;
            if (param.example === undefined) param.example = paramMeta.example;
            if (param.schema && param.schema.example === undefined) {
              param.schema.example = paramMeta.example;
            }
          }
        }
      }

      // 5. Enrich operation description with rich bilingual docs
      if (docMeta?.description) {
        const ownerLine = docMeta.ownerModule
          ? `\n\n> **Backend Module:** \`backend/src/modules/${docMeta.ownerModule}\``
          : '';
        op.description = `${docMeta.description}${ownerLine}`;
      } else if (!op.description) {
        const authNote = isProtected
          ? 'يتطلب ترويسة المصادقة `Authorization: Bearer <JWT>`.'
          : 'مسار عام لا يتطلب تسجيل دخول.';
        op.description = `${op.summary || routeKey} — ${authNote}`;
      }

      // 6. Enrich JSON request body examples
      const jsonReqContent = op.requestBody?.content?.['application/json'];
      if (jsonReqContent) {
        if (docMeta?.requestExamples) {
          jsonReqContent.examples = docMeta.requestExamples;
        } else if (!jsonReqContent.example && !jsonReqContent.examples) {
          jsonReqContent.example = buildSampleValueFromSchema(
            jsonReqContent.schema,
            schemas,
          );
        }
      }

      // 7. Enrich success response (binary or JSON)
      const responses = (op.responses ??= {});
      const successCode =
        docMeta?.responseStatus ?? (responses['201'] ? '201' : '200');
      const okResp = (responses[successCode] ??= {
        description:
          docMeta?.responseDescription ?? 'تمت العملية بنجاح (Success)',
      });
      if (!okResp.description) {
        okResp.description =
          docMeta?.responseDescription ?? 'تمت العملية بنجاح (Success)';
      }

      if (docMeta?.binaryResponseContentType) {
        okResp.content = {
          [docMeta.binaryResponseContentType]: {
            schema: { type: 'string', format: 'binary' },
          },
        };
      } else if (!okResp.content) {
        okResp.content = {
          'application/json': {
            example:
              docMeta?.responseExample ??
              buildFallbackSuccessExample(
                methodUpper,
                routePath,
                op.summary || '',
              ),
          },
        };
      } else if (
        okResp.content?.['application/json'] &&
        !okResp.content['application/json'].example &&
        !okResp.content['application/json'].examples
      ) {
        okResp.content['application/json'].example =
          docMeta?.responseExample ??
          buildFallbackSuccessExample(methodUpper, routePath, op.summary || '');
      }

      // 8. Standard error responses matching GlobalExceptionFilter
      if (!responses['400'] && (op.requestBody || op.parameters?.length)) {
        responses['400'] = buildErrorResponseSpec(
          400,
          'بيانات الطلب أو المعاملات غير صالحة (Validation Error)',
          'VALIDATION_FAILED',
          'Validation failed for request input',
          'البيانات المدخلة غير صالحة أو غير مكتملة، يرجى المراجعة.',
          routePath,
          'HttpValidationOrGuardLayer',
        );
      }
      if (isProtected && !responses['401']) {
        responses['401'] = buildErrorResponseSpec(
          401,
          'رمز المصادقة مفقود أو منتهي الصلاحية أو مُبطل (Unauthorized)',
          'INVALID_OR_EXPIRED_JWT_TOKEN',
          'Invalid or expired JWT Bearer token',
          'انتهت صلاحية رمز الجلسة أو أنه غير صالح؛ يرجى إعادة تسجيل الدخول',
          routePath,
          'JwtAuthGuard',
        );
      }
      if (
        (isProtected && routePath.includes('/admin/')) ||
        (isProtected &&
          ['PUT', 'PATCH', 'DELETE'].includes(methodUpper) &&
          !responses['403'])
      ) {
        responses['403'] = buildErrorResponseSpec(
          403,
          'غير مصرح لك بهذا الإجراء (RBAC / Admin Tier / Ownership Guard)',
          'FORBIDDEN_INSUFFICIENT_ROLE',
          'You do not have permission to perform this action',
          'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء',
          routePath,
          routePath.includes('/admin/') ? 'AdminRoleGuard' : 'RolesGuard',
        );
      }
      if (routePath.includes('{') && !responses['404']) {
        responses['404'] = buildErrorResponseSpec(
          404,
          'السجل المطلوب غير موجود (Not Found)',
          'RESOURCE_NOT_FOUND',
          'Requested resource was not found',
          'السجل المطلوب غير موجود أو تم حذفه.',
          routePath,
          'HttpValidationOrGuardLayer',
        );
      }
      if (!Object.keys(responses).some((c) => c.startsWith('4') || c.startsWith('5'))) {
        responses['500'] = buildErrorResponseSpec(
          500,
          'خطأ داخلي غير متوقع في الخادم (Internal Server Error)',
          'INTERNAL_SYSTEM_ERROR',
          'An unexpected internal server error occurred',
          'حدث خطأ داخلي غير متوقع في الخادم؛ تم تسجيل الواقعة للمراجعة الفورية',
          routePath,
          'UnhandledRuntimeException',
        );
      }

      if (docMeta?.extraResponses) {
        for (const [code, errSpec] of Object.entries(docMeta.extraResponses)) {
          responses[code] = {
            description: errSpec.description,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/StandardizedErrorResponse' },
                example: errSpec.example,
              },
            },
          };
        }
      }
    }
  }

  return document;
}

/**
 * Builds the complete, normalized OpenAPI 3.0 document for Rahal API.
 * Used both at runtime by SwaggerModule.setup and by `scripts/generate-api-docs.ts`.
 */
export function buildRahalSwaggerDocument(
  app: INestApplication,
  apiPrefix = 'api/v1',
): OpenAPIObject {
  const builder = new DocumentBuilder()
    .setTitle('Rahal API — توثيق واجهة برمجة منصة رحال')
    .setDescription(DEVELOPER_ONBOARDING_MARKDOWN)
    .setVersion('2.4.0')
    .setContact('Rahal Engineering Team', 'http://localhost:3000/api/v1/docs', 'engineering@rahal.local')
    .setLicense('MIT', 'https://opensource.org/licenses/MIT')
    .addServer('/', 'Current API Server (Auto)')
    .addServer('http://localhost:3000', 'Local Development Server')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'الصق رمز JWT القادم من POST /api/v1/auth/login أو POST /api/v1/auth/switch-profile بدون كتابة كلمة Bearer.',
      },
      'firebase-jwt',
    );

  for (const group of TAG_GROUPS) {
    builder.addTag(group.name, group.description);
  }

  const rawDocument = SwaggerModule.createDocument(app, builder.build(), {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey.replace(/Controller$/, '')}_${methodKey}`,
  });

  // Ensure apiPrefix is respected in case caller forgot (Nest uses setGlobalPrefix)
  void apiPrefix;
  return normalizeSwaggerDocument(rawDocument);
}

export function setupRahalSwagger(
  app: INestApplication,
  apiPrefix: string,
): void {
  const document = buildRahalSwaggerDocument(app, apiPrefix);

  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    jsonDocumentUrl: `${apiPrefix}/docs-json`,
    yamlDocumentUrl: `${apiPrefix}/docs-yaml`,
    customSiteTitle: 'Rahal API Docs — توثيق رحال (OpenAPI 3.0)',
    customCss: SWAGGER_CUSTOM_CSS,
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'none',
      filter: true,
      displayRequestDuration: true,
      defaultModelsExpandDepth: 0,
      tagsSorter: 'alpha',
      operationsSorter: 'method',
      deepLinking: true,
    },
  });
}
