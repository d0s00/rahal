import { CustomDecorator, ExecutionContext, SetMetadata, createParamDecorator } from '@nestjs/common';
import { User, UserRole } from '@prisma/client';
import { Request } from 'express';

// --- Merged from current-user.decorator.ts ---
/**
 * واجهة تمثل مطالبات الهوية الأساسية الواردة من رمز Firebase JWT الموثق.
 */
export interface FirebaseIdentityClaims {
  readonly firebaseUid: string;
  readonly phoneNumber?: string;
  readonly email?: string;
}

/**
 * واجهة توسيع لطلب Express تحتوي على بيانات المستخدم الموثق ومطالبات هويته.
 */
export interface AuthenticatedRequest extends Request {
  firebaseIdentity?: FirebaseIdentityClaims;
  user?: User | null;
}

/**
 * مزين استخراج كيان المستخدم الموثق (CurrentUser Decorator).
 *
 * يستخرج كائن المستخدم المخزن في سياق الطلب بواسطة حراس المصادقة (Guards)،
 * مع إمكانية تحديد حقل معين كمعامل للمزين (مثلاً: `@CurrentUser('id')`).
 *
 * Extracts the authenticated PostgreSQL `User` entity (or a specific field of `User`)
 * attached to the request by authentication guards.
 */
export const CurrentUser = createParamDecorator(
  <K extends keyof User>(
    data: K | undefined,
    ctx: ExecutionContext,
  ): (K extends keyof User ? User[K] : User) | null => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request?.user;
    if (!user) {
      return null;
    }
    return (data ? user[data] : user) as (K extends keyof User ? User[K] : User) | null;
  },
);

/**
 * مزين استخراج مطالبات هوية Firebase الأولية (CurrentFirebaseIdentity Decorator).
 *
 * يستخرج بيانات المعرف الخاص بـ Firebase والبريد ورقم الهاتف للطلبات غير المكتملة بعد في قاعدة البيانات.
 *
 * Extracts the raw verified Firebase JWT claims (`firebaseUid`, `phoneNumber`, `email`)
 * attached by `JwtAuthGuard` before the user record exists.
 */
export const CurrentFirebaseIdentity = createParamDecorator(
  <K extends keyof FirebaseIdentityClaims>(
    data: K | undefined,
    ctx: ExecutionContext,
  ): (K extends keyof FirebaseIdentityClaims ? FirebaseIdentityClaims[K] : FirebaseIdentityClaims) | null => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const identity = request?.firebaseIdentity;
    if (!identity) {
      return null;
    }
    return (data ? identity[data] : identity) as (
      K extends keyof FirebaseIdentityClaims ? FirebaseIdentityClaims[K] : FirebaseIdentityClaims
    ) | null;
  },
);

// --- Merged from roles.decorator.ts ---
/**
 * مفتاح البيانات الوصفية (Metadata Key) المستخدم لتخزين وقراءة الأدوار المطلوبة لكل مسار.
 *
 * Metadata key used by `RolesGuard` to enforce Role-Based Access Control (RBAC).
 */
export const ROLES_METADATA_KEY = 'rahal_roles' as const;

/**
 * مزين تحديد الأدوار المصرح لها بالوصول إلى نقطة النهاية (Endpoint).
 *
 * يقوم بفلترة الأدوار المكررة وحفظها في بيانات المسار الوصفية لقراءتها بواسطة حارس الصلاحيات.
 *
 * Route decorator to enforce RBAC across Guest (`GUEST`), Host (`HOST`),
 * and Super Admin (`SUPER_ADMIN`) personas.
 * Deduplicates supplied roles and guarantees metadata consistency.
 *
 * @example
 * ```typescript
 * @Roles(UserRole.HOST, UserRole.SUPER_ADMIN)
 * @Get('dashboard')
 * getHostDashboard()
 * ```
 */
export const Roles = (...roles: readonly UserRole[]): CustomDecorator<string> => {
  const uniqueRoles = Array.from(new Set(roles));
  return SetMetadata(ROLES_METADATA_KEY, uniqueRoles);
};
