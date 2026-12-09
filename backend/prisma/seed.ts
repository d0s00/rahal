/**
 * ============================================================================
 * Rahal (رحال) — Safe Reference & Lookup Seed (`prisma/seed.ts`)
 * ============================================================================
 * Populates ONLY safe, non-sensitive reference configuration:
 *   1. Default `PlatformFinancialConfig` (commission rate, deposit bounds, timeouts)
 *   2. Active V1 `ContractTemplate` (Egyptian Law No. 4 of 1996 standard clauses)
 *
 * SECURITY:
 *   - Contains ZERO hardcoded users, emails, passwords, or demo accounts.
 *   - Safe to run idempotently in any environment (`npm run seed`).
 * ============================================================================
 */
import { ContractTemplateStatus, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const DEFAULT_CONTRACT_CLAUSES = [
  {
    clauseNumber: 'البند الأول',
    titleAr: 'نطاق العقد والإقامة المؤقتة',
    bodyAr:
      'يلتزم المؤجر بتمكين المستأجر من الانتفاع بالوحدة المحددة لمدة الإقامة المتفق عليها وفقاً لأحكام القانون رقم ٤ لسنة ١٩٩٦.',
    isMandatory: true,
  },
  {
    clauseNumber: 'البند الثاني',
    titleAr: 'حماية الخصوصية وحظر الكاميرات الداخلية',
    bodyAr:
      'يقر المالك بخلو الوحدة من أي كاميرات مراقبة داخلية، ويُعد الإخلال بذلك مخالفة جسيمة تستوجب الفسخ الفوري.',
    isMandatory: true,
  },
  {
    clauseNumber: 'البند الثالث',
    titleAr: 'الضمان المالي وإخلاء الطرف',
    bodyAr:
      'يُحتجز مبلغ التأمين في حساب الضمان (Escrow) ويُرد للمستأجر فور إتمام مصافحة المغادرة وعدم وجود تلفيات.',
    isMandatory: true,
  },
];

async function main(): Promise<void> {
  console.log('🌱 Seeding Rahal safe reference configuration...');

  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

  // 1. Default Platform Financial Configuration (idempotent singleton)
  await prisma.platformFinancialConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      commissionType: 'PERCENTAGE',
      commissionValue: 8.0,
      securityDepositMode: 'HOST_DEFINED',
      defaultSecurityDepositValue: 500.0,
      minSecurityDepositEgp: 0.0,
      maxSecurityDepositEgp: 50000.0,
      csrDiscountEnabled: true,
      csrCommissionDiscountType: 'PERCENTAGE',
      csrCommissionDiscountValue: 35.0,
      minPayoutAmountEgp: 100.0,
      maxPayoutAmountEgp: 250000.0,
      hostDefaultPenaltyPercent: 15.0,
      hostDefaultMinPenaltyEgp: 100.0,
    },
  });

  // 2. Default Active Legal Contract Template (V1)
  await prisma.contractTemplate.upsert({
    where: { versionNumber: 1 },
    update: {},
    create: {
      versionNumber: 1,
      title: 'عقد الإيجار الإلكتروني الموحد — الإصدار الأول (قانون ٤ لسنة ١٩٩٦)',
      lawReferenceAr:
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
      preambleAr:
        'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة رحال.',
      content: DEFAULT_CONTRACT_CLAUSES,
      effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
      effectiveTo: null,
      status: ContractTemplateStatus.ACTIVE,
      publishedAt: new Date('2025-01-01T00:00:00.000Z'),
    },
  });

  console.log(
    '✅ Safe reference data seeded (PlatformFinancialConfig + ContractTemplate V1).',
  );
}

main()
  .catch((error) => {
    console.error('❌ Reference seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
