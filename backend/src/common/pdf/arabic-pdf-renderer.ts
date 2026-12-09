// أداة مساعدة مشتركة (BidiRun, tokenizeBidiRuns, PoliceReportKitPdfInput, DigitalContractPdfInput): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument = require('pdfkit');
import * as QRCode from 'qrcode';
import {
  buildVerificationQrUrl,
  EvidenceFileFingerprint,
  getIncidentCategoryLabelAr,
  ItemizedDamageClaim,
} from '../crypto/crypto.module';

export interface BidiRun {
  readonly type: 'rtl' | 'ltr';
  readonly text: string;
}

const MIRROR_BRACKETS: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
};

function normalizeDigitsAndWhitespace(input: string): string {
  return String(input || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u200E\u200F\u202A-\u202E]/g, '');
}

function isArabicChar(ch: string): boolean {
  const cp = ch.codePointAt(0) || 0;
  return (cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0xfe70 && cp <= 0xfefc);
}

function isLtrStrongChar(ch: string): boolean {
  return /[A-Za-z0-9]/.test(ch);
}

/**
 * Splits a logical RTL paragraph line into ordered visual runs (right-to-left placement).
 * Pure Arabic runs are passed raw to PDFKit/fontkit so OpenType GSUB/GPOS shapes and joins natively,
 * while LTR runs (English, digits, ISO timestamps, emails, hashes, parenthesized ASCII tags like `(FROZEN)`)
 * are preserved cleanly in left-to-right order.
 */
export function tokenizeBidiRuns(logicalLine: string): BidiRun[] {
  const raw = normalizeDigitsAndWhitespace(logicalLine);
  if (!raw) return [];

  const hasArabic = [...raw].some(isArabicChar);
  if (!hasArabic) {
    return [{ type: 'ltr', text: raw }];
  }

  const runs: BidiRun[] = [];
  let i = 0;

  while (i < raw.length) {
    // Capture parenthesized/bracketed pure ASCII expressions (e.g., "(FROZEN)", "(Booking ID)", "(SHA-256)") as one LTR run
    if (raw[i] === '(' || raw[i] === '[') {
      const closeCh = raw[i] === '(' ? ')' : ']';
      const closeIdx = raw.indexOf(closeCh, i + 1);
      if (closeIdx > i + 1) {
        const inner = raw.slice(i + 1, closeIdx);
        const hasInnerArabic = [...inner].some(isArabicChar);
        const hasInnerLtr = [...inner].some(isLtrStrongChar);
        if (!hasInnerArabic && hasInnerLtr) {
          runs.push({ type: 'ltr', text: raw.slice(i, closeIdx + 1) });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    if (
      isLtrStrongChar(raw[i]) ||
      (raw[i] === '+' && i + 1 < raw.length && /\d/.test(raw[i + 1]))
    ) {
      let end = i + 1;
      while (end < raw.length) {
        const c = raw[end];
        if (isLtrStrongChar(c) || /[@._:/+\-#]/.test(c)) {
          end++;
          continue;
        }
        // Keep spaces/commas bridging adjacent LTR tokens (e.g. "+20 101 234", "30.022, 31.237", "Law No. 4")
        if (
          (c === ' ' || c === ',') &&
          end + 1 < raw.length &&
          (isLtrStrongChar(raw[end + 1]) ||
            raw[end + 1] === '&' ||
            (raw[end + 1] === ' ' &&
              end + 2 < raw.length &&
              isLtrStrongChar(raw[end + 2])))
        ) {
          end++;
          continue;
        }
        break;
      }
      while (
        end > i + 1 &&
        (raw[end - 1] === ' ' ||
          raw[end - 1] === ':' ||
          raw[end - 1] === ',' ||
          raw[end - 1] === '/')
      ) {
        if (raw[end - 1] === '/' && end < raw.length && isLtrStrongChar(raw[end])) {
          break;
        }
        end--;
      }
      runs.push({ type: 'ltr', text: raw.slice(i, end) });
      i = end;
    } else {
      let end = i + 1;
      while (end < raw.length) {
        if (raw[end] === '(' || raw[end] === '[') {
          const closeCh = raw[end] === '(' ? ')' : ']';
          const closeIdx = raw.indexOf(closeCh, end + 1);
          if (closeIdx > end + 1) {
            const inner = raw.slice(end + 1, closeIdx);
            if (![...inner].some(isArabicChar) && [...inner].some(isLtrStrongChar)) {
              break;
            }
          }
        }
        if (
          isLtrStrongChar(raw[end]) ||
          (raw[end] === '+' && end + 1 < raw.length && /\d/.test(raw[end + 1]))
        ) {
          break;
        }
        end++;
      }
      runs.push({ type: 'rtl', text: raw.slice(i, end) });
      i = end;
    }
  }

  // Mirror brackets in ALL RTL runs because Tahoma/fontkit does not apply OpenType `rtlm`
  // when rendering ASCII parentheses inside Arabic glyph runs, whereas pure ASCII LTR runs
  // (e.g. "(FROZEN)", "(SHA-256)") must retain normal LTR bracket orientation.
  return runs.map((r) => {
    if (r.type === 'rtl') {
      const mirrored = [...r.text].map((ch) => MIRROR_BRACKETS[ch] ?? ch).join('');
      return { type: 'rtl', text: mirrored };
    }
    return r;
  });
}

const ARABIC_TEXT_OPTIONS = { features: [] as string[] };
const ARABIC_LINE_OPTIONS = { lineBreak: false, features: [] as string[] };

function measureRunsWidth(doc: PDFKit.PDFDocument, runs: readonly BidiRun[]): number {
  let total = 0;
  for (const r of runs) {
    total += doc.widthOfString(r.text, r.type === 'rtl' ? (ARABIC_TEXT_OPTIONS as any) : undefined);
  }
  return total;
}

function renderBidiLine(
  doc: PDFKit.PDFDocument,
  logicalLine: string,
  opts: {
    leftX: number;
    width: number;
    y: number;
    align?: 'right' | 'center' | 'left';
  },
): void {
  const runs = tokenizeBidiRuns(logicalLine);
  if (runs.length === 0) return;

  const totalWidth = measureRunsWidth(doc, runs);
  const align = opts.align ?? 'right';

  // Single non-Arabic LTR line aligned left or center
  if (runs.length === 1 && runs[0].type === 'ltr' && align !== 'right') {
    doc.text(runs[0].text, opts.leftX, opts.y, {
      width: opts.width,
      align,
      lineBreak: false,
    });
    return;
  }

  let rightEdge: number;
  if (align === 'center') {
    rightEdge = opts.leftX + (opts.width + totalWidth) / 2;
  } else if (align === 'left') {
    rightEdge = opts.leftX + totalWidth;
  } else {
    rightEdge = opts.leftX + opts.width;
  }

  for (const r of runs) {
    const isRtl = r.type === 'rtl';
    const w = doc.widthOfString(r.text, isRtl ? (ARABIC_TEXT_OPTIONS as any) : undefined);
    doc.text(
      r.text,
      rightEdge - w,
      opts.y,
      isRtl ? (ARABIC_LINE_OPTIONS as any) : { lineBreak: false },
    );
    rightEdge -= w;
  }
}

function wrapLogicalText(
  doc: PDFKit.PDFDocument,
  logicalText: string,
  maxWidth: number,
  fontName: string,
  fontSize: number,
): string[] {
  doc.font(fontName).fontSize(fontSize);
  const paragraphs = normalizeDigitsAndWhitespace(logicalText).split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureRunsWidth(doc, tokenizeBidiRuns(candidate)) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (measureRunsWidth(doc, tokenizeBidiRuns(word)) > maxWidth) {
          let slice = '';
          const wordHasArabic = [...word].some(isArabicChar);
          for (const ch of word) {
            if (
              doc.widthOfString(
                slice + ch,
                wordHasArabic ? (ARABIC_TEXT_OPTIONS as any) : undefined,
              ) <= maxWidth
            ) {
              slice += ch;
            } else {
              if (slice) lines.push(slice);
              slice = ch;
            }
          }
          current = slice;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function resolveArabicFontPaths(): { regular: string; bold: string } | null {
  const candidates: Array<{ regular: string; bold: string }> = [
    {
      regular: path.resolve(__dirname, '../../../assets/fonts/arabic-regular.ttf'),
      bold: path.resolve(__dirname, '../../../assets/fonts/arabic-bold.ttf'),
    },
    {
      regular: path.resolve(process.cwd(), 'assets/fonts/arabic-regular.ttf'),
      bold: path.resolve(process.cwd(), 'assets/fonts/arabic-bold.ttf'),
    },
    {
      regular: path.resolve(process.cwd(), 'backend/assets/fonts/arabic-regular.ttf'),
      bold: path.resolve(process.cwd(), 'backend/assets/fonts/arabic-bold.ttf'),
    },
    {
      regular: 'C:\\Windows\\Fonts\\tahoma.ttf',
      bold: 'C:\\Windows\\Fonts\\tahomabd.ttf',
    },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.regular) && fs.existsSync(c.bold)) {
      return c;
    }
  }
  return null;
}

export interface PoliceReportKitPdfInput {
  readonly reportNumber: string;
  readonly caseRef?: string | null;
  readonly officialPoliceReportNumber?: string | null;
  readonly officialPoliceStationAr?: string | null;
  readonly officialPoliceReportDateIso?: string | null;
  readonly incidentCategory?: string | null;
  readonly incidentCategoryLabelAr?: string | null;
  readonly incidentOccurredAtIso?: string | null;
  readonly itemizedClaims?: readonly ItemizedDamageClaim[];
  readonly houseRulesSnapshot?: readonly string[];
  readonly violatedHouseRules?: readonly string[];
  readonly respondentDefenseAr?: string | null;
  readonly complainantRole?: 'OWNER' | 'RENTER' | null;
  readonly generatedAtIso: string;
  readonly bookingId: string;
  readonly contractId: string | null;
  readonly propertyTitleAr: string;
  readonly exactAddressAr: string;
  readonly governorateAr: string;
  readonly safeZoneNameAr: string;
  readonly hostId?: string | null;
  readonly hostFullNameAr: string;
  readonly hostPhone: string;
  readonly hostNationalIdDisplay?: string | null;
  readonly guestId?: string | null;
  readonly guestFullNameAr: string;
  readonly guestPhone: string;
  readonly guestNationalIdMasked: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nightsCount: number;
  readonly securityDepositEgp: number;
  readonly claimedAmountEgp: number;
  readonly disputeReasonAr: string;
  readonly guestSignatureHash: string | null;
  readonly hostSignatureHash: string | null;
  readonly sha256EvidenceSeal: string;
  readonly evidenceBundleHash?: string | null;
  readonly evidenceFileHashes?: readonly EvidenceFileFingerprint[];
  readonly verificationUrl?: string | null;
  readonly liveEvidencePhotos: readonly string[];
  readonly disputeId?: string | null;
  readonly disputeStatus?: string | null;
  readonly disputeReasonCode?: string | null;
  readonly disputeCreatedAtIso?: string | null;
  readonly resolutionType?: string | null;
  readonly adminNotes?: string | null;
  readonly bookingStatus?: string | null;
  readonly depositHoldStatus?: string | null;
  readonly grossRentEgp?: number;
  readonly totalHoldEgp?: number;
  readonly propertyLatitude?: number | null;
  readonly propertyLongitude?: number | null;
  readonly checkInAtIso?: string | null;
  readonly checkOutAtIso?: string | null;
  readonly hostEmail?: string | null;
  readonly hostIsKycVerified?: boolean;
  readonly guestEmail?: string | null;
  readonly guestIsKycVerified?: boolean;
  readonly contractHashSha256?: string | null;
  readonly contractSignedAt?: string | null;
}

export interface DigitalContractPdfInput {
  readonly id: string;
  readonly bookingId: string;
  readonly contractHashSha256: string;
  readonly legalTextAr: string;
  readonly guestSignatureHash: string;
  readonly hostSignatureHash: string;
  readonly signedAt: string;
  readonly contractVersionNumber?: number;
  readonly contractTitleAr?: string;
  readonly contractLawReferenceAr?: string;
  readonly contractPreambleAr?: string;
  readonly clauses?: ReadonlyArray<{
    readonly clauseNumber: number;
    readonly titleAr: string;
    readonly bodyAr: string;
  }>;
  readonly ownerRules?: readonly string[];
  readonly hostFullNameAr?: string;
  readonly hostPhone?: string;
  readonly hostIsKycVerified?: boolean;
  readonly guestFullNameAr?: string;
  readonly guestPhone?: string;
  readonly guestNationalIdMasked?: string | null;
  readonly guestIsKycVerified?: boolean;
  readonly occupantRelation?: string;
  readonly propertyTitleAr?: string;
  readonly propertyExactAddressAr?: string;
  readonly governorateAr?: string;
  readonly safeZoneNameAr?: string;
  readonly roomsBooked?: number;
  readonly checkInDate?: string | null;
  readonly checkOutDate?: string | null;
  readonly nightsCount?: number;
  readonly grossRentEgp?: number;
  readonly platformFeeEgp?: number;
  readonly netHostRentEgp?: number;
  readonly securityDepositEgp?: number;
  readonly isHostSigned?: boolean;
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number): void {
  const bottomLimit = doc.page.height - doc.page.margins.bottom - 36;
  if (doc.y + neededHeight > bottomLimit) {
    doc.addPage();
  }
}

function drawRtlText(
  doc: PDFKit.PDFDocument,
  text: string,
  opts: {
    x?: number;
    y?: number;
    width?: number;
    fontName: string;
    fontSize: number;
    color?: string;
    align?: 'right' | 'center' | 'left';
    lineGap?: number;
  },
): void {
  const x = opts.x ?? doc.page.margins.left;
  const width =
    opts.width ??
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const lines = wrapLogicalText(doc, text, width, opts.fontName, opts.fontSize);
  doc.font(opts.fontName).fontSize(opts.fontSize).fillColor(opts.color ?? '#0F172A');

  if (typeof opts.y === 'number') {
    doc.y = opts.y;
  }

  const lineStep = opts.fontSize + (opts.lineGap ?? 4);
  for (const line of lines) {
    ensureSpace(doc, lineStep + 4);
    if (!line) {
      doc.y += lineStep * 0.6;
      continue;
    }
    renderBidiLine(doc, line, {
      leftX: x,
      width,
      y: doc.y,
      align: opts.align ?? 'right',
    });
    doc.y += lineStep;
  }
}

function drawSectionHeader(
  doc: PDFKit.PDFDocument,
  title: string,
  fontBold: string,
  accentColor = '#0284C7',
): void {
  ensureSpace(doc, 46);
  doc.moveDown(0.35);
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const barY = doc.y;
  doc.save();
  doc.roundedRect(left, barY, width, 24, 5).fill('#EFF6FF');
  doc.rect(left + width - 5, barY, 5, 24).fill(accentColor);
  doc.restore();

  doc.font(fontBold).fontSize(10.5).fillColor('#0F172A');
  renderBidiLine(doc, title, {
    leftX: left + 10,
    width: width - 22,
    y: barY + 5,
    align: 'right',
  });
  doc.y = barY + 30;
}

function drawKeyValueRow(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  fonts: { reg: string; bold: string },
  valueIsLtr = false,
): void {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const labelColW = 165;
  const valueColW = width - labelColW - 14;
  const valFontSize = valueIsLtr ? 8.8 : 9.5;

  const valueLines = wrapLogicalText(
    doc,
    value,
    valueColW,
    fonts.reg,
    valFontSize,
  );
  const lineH = 14;
  const rowHeight = Math.max(19, valueLines.length * lineH + 5);
  ensureSpace(doc, rowHeight + 4);

  const rowY = doc.y;
  doc.save();
  doc
    .moveTo(left, rowY + rowHeight)
    .lineTo(left + width, rowY + rowHeight)
    .lineWidth(0.5)
    .strokeColor('#E2E8F0')
    .stroke();
  doc.restore();

  // Right column: Arabic label
  doc.font(fonts.bold).fontSize(9.5).fillColor('#334155');
  renderBidiLine(doc, label, {
    leftX: left + valueColW + 10,
    width: labelColW,
    y: rowY + 3,
    align: 'right',
  });

  // Left column: Value
  doc.font(fonts.reg).fontSize(valFontSize).fillColor('#0F172A');
  let valY = rowY + 3;
  for (const line of valueLines) {
    if (valueIsLtr) {
      doc.text(line, left + 4, valY, {
        width: valueColW,
        align: 'left',
        lineBreak: false,
      });
    } else {
      renderBidiLine(doc, line, {
        leftX: left + 4,
        width: valueColW,
        y: valY,
        align: 'right',
      });
    }
    valY += lineH;
  }

  doc.y = rowY + rowHeight + 3;
}

function resolveLocalUploadImage(
  photoUrl: string,
  uploadsRootDir: string,
): Buffer | null {
  const raw = String(photoUrl || '').trim();
  if (!raw) return null;

  if (raw.startsWith('data:image/')) {
    const match = raw.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
    if (!match) return null;
    try {
      return Buffer.from(match[2], 'base64');
    } catch {
      return null;
    }
  }

  const idx = raw.indexOf('/uploads/');
  const relativePart =
    idx >= 0 ? raw.slice(idx + '/uploads/'.length) : raw.replace(/^\/+/, '');
  const safeSegments = relativePart
    .split(/[\\/]/)
    .filter((s) => s && s !== '.' && s !== '..');
  if (safeSegments.length === 0) return null;

  const candidatePaths = [
    path.join(uploadsRootDir, ...safeSegments),
    path.join(uploadsRootDir, 'properties', safeSegments[safeSegments.length - 1]),
    path.resolve(process.cwd(), 'uploads', ...safeSegments),
    path.resolve(process.cwd(), 'backend/uploads', ...safeSegments),
  ];

  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        const ext = path.extname(p).toLowerCase();
        if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
          return fs.readFileSync(p);
        }
      }
    } catch {
      // ignore missing/unreadable candidate
    }
  }
  return null;
}

function translateDisputeStatusAr(status?: string | null): string {
  const s = String(status || '').trim().toUpperCase();
  switch (s) {
    case 'OPEN':
      return 'مفتوح قيد التحقيق (OPEN)';
    case 'UNDER_REVIEW':
      return 'قيد الفحص التحكيمي (UNDER_REVIEW)';
    case 'RESOLVED_HOST_COMPENSATED':
      return 'تم الفصل بتعويض المالك (RESOLVED_HOST_COMPENSATED)';
    case 'RESOLVED_GUEST_REFUNDED':
      return 'تم الفصل برد التأمين للنزيل (RESOLVED_GUEST_REFUNDED)';
    case 'RESOLVED_SPLIT':
      return 'تم الفصل بتسوية مشتركة (RESOLVED_SPLIT)';
    case 'DISPUTED':
      return 'نزاع نشط وتأمين مجمد (DISPUTED)';
    default:
      return s || 'توثيق جنائي نشط';
  }
}

/**
 * Generates an official Arabic RTL binary PDF buffer for an Egyptian Forensic Police Report Kit.
 */
export async function buildPoliceReportPdfBuffer(
  kit: PoliceReportKitPdfInput,
  uploadsRootDir = path.resolve(process.cwd(), 'uploads'),
): Promise<Buffer> {
  const fontPaths = resolveArabicFontPaths();
  const effectiveCaseRef =
    (kit.caseRef || kit.reportNumber || '').trim() || kit.reportNumber;
  const effectiveBundleHash =
    (kit.evidenceBundleHash || kit.sha256EvidenceSeal || '').trim();
  const verifyUrl =
    (kit.verificationUrl || '').trim() ||
    buildVerificationQrUrl({
      caseRef: effectiveCaseRef,
      bundleHash: effectiveBundleHash,
    });

  let qrPngBuffer: Buffer | null = null;
  try {
    qrPngBuffer = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 148,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  } catch {
    qrPngBuffer = null;
  }

  const doc = new PDFDocument({
    margin: 38,
    size: 'A4',
    info: {
      Title: `Rahal Official Incident Dossier - ${effectiveCaseRef}`,
      Author: 'Rahal Legal & Escrow Governance Engine',
      Subject: `Official Incident Dossier ${effectiveCaseRef} for Booking ${kit.bookingId}`,
      Keywords: [
        effectiveCaseRef,
        kit.reportNumber,
        kit.officialPoliceReportNumber || '',
        effectiveBundleHash,
        kit.sha256EvidenceSeal,
        kit.contractHashSha256 || '',
        kit.bookingId,
      ]
        .filter(Boolean)
        .join(' '),
    },
  });

  const chunks: Buffer[] = [];
  const donePromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const fonts = {
    reg: fontPaths ? 'ArReg' : 'Helvetica',
    bold: fontPaths ? 'ArBold' : 'Helvetica-Bold',
  };
  if (fontPaths) {
    doc.registerFont('ArReg', fontPaths.regular);
    doc.registerFont('ArBold', fontPaths.bold);
  }

  const left = doc.page.margins.left;
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  // 1. Formal Official Header Banner
  doc.save();
  doc.roundedRect(left, 32, pageWidth, 106, 8).fill('#0F172A');
  doc.roundedRect(left + 12, 44, 152, 24, 5).fill('#DC2626');
  doc.restore();

  doc.font(fonts.bold).fontSize(8.8).fillColor('#FFFFFF');
  renderBidiLine(doc, 'محضر رسمي موثق إلكترونياً', {
    leftX: left + 16,
    width: 144,
    y: 49,
    align: 'center',
  });

  doc.font(fonts.bold).fontSize(12).fillColor('#FFFFFF');
  renderBidiLine(
    doc,
    'منصة رحال — تقرير توثيق واقعة ونزاع إيجاري معتمد إلكترونياً',
    {
      leftX: left + 172,
      width: pageWidth - 186,
      y: 42,
      align: 'right',
    },
  );

  doc.font(fonts.reg).fontSize(9.5).fillColor('#BAE6FD');
  renderBidiLine(
    doc,
    'محضر إثبات واقعة وتوثيق أدلة رقمية وتجميد ضمان بنكي — صالح للتقديم للجهات الرسمية والشرطة والتحكيم',
    {
      leftX: left + 14,
      width: pageWidth - 28,
      y: 72,
      align: 'right',
    },
  );

  doc.font(fonts.bold).fontSize(8.6).fillColor('#FDE68A');
  renderBidiLine(
    doc,
    `المرجع الرسمي للقضية: ${effectiveCaseRef}  |  رقم العقد: ${kit.contractId || 'غير مصدر'}  |  الإصدار: ${String(kit.generatedAtIso || '').slice(0, 19).replace('T', ' ')} UTC`,
    {
      leftX: left + 14,
      width: pageWidth - 28,
      y: 96,
      align: 'right',
    },
  );

  doc.font(fonts.reg).fontSize(8.3).fillColor('#CBD5E1');
  renderBidiLine(
    doc,
    `المبلغ المجمد بالضمان: ${kit.securityDepositEgp} ج.م  |  محضر الشرطة الرسمي: ${kit.officialPoliceReportNumber || 'لم يُربط برقم قسم شرطة بعد'}`,
    {
      leftX: left + 14,
      width: pageWidth - 28,
      y: 114,
      align: 'right',
    },
  );

  doc.y = 148;

  // Section 1: Case Metadata & Official References
  drawSectionHeader(
    doc,
    '١. بيانات المحضر والمرجع الرسمي والتوقيتات المعتمدة',
    fonts.bold,
    '#0F172A',
  );
  drawKeyValueRow(doc, 'الرقم المرجعي للقضية (Case Ref)', effectiveCaseRef, fonts, true);
  if (kit.reportNumber && kit.reportNumber !== effectiveCaseRef) {
    drawKeyValueRow(doc, 'المرجع الجنائي البديل', kit.reportNumber, fonts, true);
  }
  drawKeyValueRow(
    doc,
    'رقم العقد المرتبط (Contract Ref)',
    kit.contractId || 'غير متوفر',
    fonts,
    Boolean(kit.contractId),
  );
  drawKeyValueRow(
    doc,
    'رقم محضر الشرطة الرسمي / القسم',
    kit.officialPoliceReportNumber
      ? `${kit.officialPoliceReportNumber}${kit.officialPoliceStationAr ? ` — ${kit.officialPoliceStationAr}` : ''}${kit.officialPoliceReportDateIso ? ` (${String(kit.officialPoliceReportDateIso).slice(0, 10)})` : ''}`
      : 'لم يتم إدخال رقم محضر قسم شرطة رسمي حتى تاريخ التصدير',
    fonts,
  );
  drawKeyValueRow(
    doc,
    'تاريخ ووقت وقوع الواقعة',
    kit.incidentOccurredAtIso
      ? String(kit.incidentOccurredAtIso).slice(0, 19).replace('T', ' ') + ' UTC'
      : (kit.disputeCreatedAtIso
          ? String(kit.disputeCreatedAtIso).slice(0, 19).replace('T', ' ') + ' UTC'
          : String(kit.generatedAtIso).slice(0, 19).replace('T', ' ') + ' UTC'),
    fonts,
    true,
  );
  drawKeyValueRow(
    doc,
    'توقيت تحرير وتسجيل البلاغ',
    String(kit.disputeCreatedAtIso || kit.generatedAtIso || '')
      .slice(0, 19)
      .replace('T', ' ') + ' UTC',
    fonts,
    true,
  );
  drawKeyValueRow(
    doc,
    'حالة النزاع ومبلغ الضمان المجمد',
    `${translateDisputeStatusAr(kit.disputeStatus)} — مبلغ التأمين المجمد: ${kit.securityDepositEgp} ج.م (${kit.depositHoldStatus || 'FROZEN_FOR_DISPUTE'})`,
    fonts,
  );

  // Section 2: Full Legal Identification of Involved Parties (Complainant & Respondent)
  const isHostComplainant = kit.complainantRole !== 'RENTER';
  const complainant = isHostComplainant
    ? {
        roleLabelAr: 'مالك العقار (المؤجر)',
        fullName: kit.hostFullNameAr,
        kycText: `${kit.hostNationalIdDisplay || (kit.hostIsKycVerified ? 'هوية قومية موثقة KYC' : 'غير موثق بعد')}`,
        phone: kit.hostPhone || 'غير مسجل',
        email: kit.hostEmail || 'غير مسجل',
        accountId: kit.hostId || 'غير متوفر',
      }
    : {
        roleLabelAr: 'المستأجر (النزيل)',
        fullName: kit.guestFullNameAr,
        kycText: `${kit.guestNationalIdMasked}${kit.guestIsKycVerified ? ' — موثق KYC' : ''}`,
        phone: kit.guestPhone || 'غير مسجل',
        email: kit.guestEmail || 'غير مسجل',
        accountId: kit.guestId || 'غير متوفر',
      };
  const respondent = isHostComplainant
    ? {
        roleLabelAr: 'المستأجر (النزيل)',
        fullName: kit.guestFullNameAr,
        kycText: `${kit.guestNationalIdMasked}${kit.guestIsKycVerified ? ' — موثق KYC' : ''}`,
        phone: kit.guestPhone || 'غير مسجل',
        email: kit.guestEmail || 'غير مسجل',
        accountId: kit.guestId || 'غير متوفر',
      }
    : {
        roleLabelAr: 'مالك العقار (المؤجر)',
        fullName: kit.hostFullNameAr,
        kycText: `${kit.hostNationalIdDisplay || (kit.hostIsKycVerified ? 'هوية قومية موثقة KYC' : 'غير موثق بعد')}`,
        phone: kit.hostPhone || 'غير مسجل',
        email: kit.hostEmail || 'غير مسجل',
        accountId: kit.hostId || 'غير متوفر',
      };

  drawSectionHeader(
    doc,
    '٢. بيانات أطراف الواقعة الموثقة (الشاكي والمشكو في حقه)',
    fonts.bold,
    '#0284C7',
  );
  drawKeyValueRow(
    doc,
    'الشاكي / مقدم البلاغ',
    `${complainant.fullName} — الصفة: ${complainant.roleLabelAr}`,
    fonts,
  );
  drawKeyValueRow(doc, 'الهوية القومية / KYC (الشاكي)', complainant.kycText, fonts);
  drawKeyValueRow(
    doc,
    'تواصل ومعرف حساب الشاكي',
    `الهاتف: ${complainant.phone}  |  البريد: ${complainant.email}  |  ID: ${complainant.accountId}`,
    fonts,
  );
  drawKeyValueRow(
    doc,
    'المشكو في حقه (الطرف الثاني)',
    `${respondent.fullName} — الصفة: ${respondent.roleLabelAr}`,
    fonts,
  );
  drawKeyValueRow(doc, 'الهوية القومية / KYC (الطرف الثاني)', respondent.kycText, fonts);
  drawKeyValueRow(
    doc,
    'تواصل ومعرف حساب المشكو في حقه',
    `الهاتف: ${respondent.phone}  |  البريد: ${respondent.email}  |  ID: ${respondent.accountId}`,
    fonts,
  );

  // Section 3: Property & Lease Contract Details
  drawSectionHeader(
    doc,
    '٣. بيانات العين محل النزاع والتعاقد وحركة الاستلام والمغادرة',
    fonts.bold,
    '#0369A1',
  );
  drawKeyValueRow(doc, 'رقم الحجز (Booking ID)', kit.bookingId, fonts, true);
  drawKeyValueRow(doc, 'اسم الوحدة السكنية', kit.propertyTitleAr, fonts);
  drawKeyValueRow(
    doc,
    'المحافظة والعنوان التفصيلي',
    `${kit.governorateAr} — ${kit.safeZoneNameAr} — ${kit.exactAddressAr}`,
    fonts,
  );
  if (typeof kit.propertyLatitude === 'number' && typeof kit.propertyLongitude === 'number') {
    drawKeyValueRow(
      doc,
      'إحداثيات الموقع الجغرافي GPS',
      `${kit.propertyLatitude.toFixed(5)}, ${kit.propertyLongitude.toFixed(5)}`,
      fonts,
      true,
    );
  }
  drawKeyValueRow(
    doc,
    'مدة الإيجار المتعاقد عليها',
    `من ${kit.checkInDate} إلى ${kit.checkOutDate} (${kit.nightsCount} ليالٍ) — الحالة: ${kit.bookingStatus || 'DISPUTED'}`,
    fonts,
  );
  drawKeyValueRow(
    doc,
    'توثيق الاستلام والمغادرة (QR/OTP)',
    `وقت الاستلام: ${kit.checkInAtIso || 'لم يسجل'}  |  وقت المغادرة: ${kit.checkOutAtIso || 'لم تسجل بعد'}`,
    fonts,
  );
  drawKeyValueRow(
    doc,
    'الإيجار والتأمين وحالة الضمان',
    `إجمالي الإيجار: ${kit.grossRentEgp ?? 0} ج.م  |  التأمين المحتجز: ${kit.securityDepositEgp} ج.م  |  المطالبة: ${kit.claimedAmountEgp} ج.م`,
    fonts,
  );

  // Section 4: Structured Incident Narrative & Itemized Claims
  drawSectionHeader(
    doc,
    '٤. وصف الواقعة والتلفيات والمطالبات المالية ورد الطرف الثاني',
    fonts.bold,
    '#DC2626',
  );
  drawKeyValueRow(
    doc,
    'تصنيف الواقعة الرسمي',
    kit.incidentCategoryLabelAr || getIncidentCategoryLabelAr(kit.incidentCategory || kit.disputeReasonCode),
    fonts,
  );
  drawKeyValueRow(doc, 'أقوال الشاكي ووصف الواقعة', kit.disputeReasonAr, fonts);

  const violatedRules = Array.isArray(kit.violatedHouseRules)
    ? kit.violatedHouseRules.filter(Boolean)
    : [];
  const agreedRules = Array.isArray(kit.houseRulesSnapshot)
    ? kit.houseRulesSnapshot.filter(Boolean)
    : [];
  if (violatedRules.length > 0) {
    drawKeyValueRow(
      doc,
      'شروط المالك الخاصة المخالفة بالعقد',
      violatedRules.map((r, i) => `(${i + 1}) ${r}`).join('  |  '),
      fonts,
    );
  }
  if (agreedRules.length > 0) {
    drawKeyValueRow(
      doc,
      'الشروط الخاصة المتفق عليها مسبقاً بالعقد',
      agreedRules.map((r, i) => `(${i + 1}) ${r}`).join('  |  '),
      fonts,
    );
  }

  const claims = Array.isArray(kit.itemizedClaims) ? kit.itemizedClaims : [];
  if (claims.length > 0) {
    const claimsText = claims
      .map(
        (c, i) =>
          `(${i + 1}) ${c.itemAr}: ${Number(c.estimatedEgp || 0).toFixed(0)} ج.م${c.notesAr ? ` — ${c.notesAr}` : ''}`,
      )
      .join('  |  ');
    const claimsTotal = claims.reduce((sum, c) => sum + Number(c.estimatedEgp || 0), 0);
    drawKeyValueRow(
      doc,
      'بيان التلفيات والمطالبات التفصيلي',
      `${claimsText}  —  الإجمالي التقديري: ${claimsTotal.toFixed(0)} ج.م`,
      fonts,
    );
  }
  drawKeyValueRow(
    doc,
    'رد ودفاع المشكو في حقه',
    kit.respondentDefenseAr && kit.respondentDefenseAr.trim()
      ? kit.respondentDefenseAr.trim()
      : 'لم يقدم الطرف المشكو في حقه رداً مكتوباً مسجلاً حتى تاريخ صدور هذا التقرير.',
    fonts,
  );
  if (kit.resolutionType) {
    drawKeyValueRow(doc, 'قرار لجنة التحكيم الإداري', kit.resolutionType, fonts, true);
  }
  if (kit.adminNotes) {
    drawKeyValueRow(doc, 'ملاحظات لجنة التحكيم والرقابة', kit.adminNotes, fonts);
  }

  // Section 5: Authenticated Evidence Log with Real SHA-256 Fingerprints
  const evidenceEntries: EvidenceFileFingerprint[] =
    Array.isArray(kit.evidenceFileHashes) && kit.evidenceFileHashes.length > 0
      ? [...kit.evidenceFileHashes]
      : kit.liveEvidencePhotos.map((u, idx) => ({
          url: u,
          sha256: '',
          fileName: `evidence-${idx + 1}`,
          uploadedAtIso: kit.disputeCreatedAtIso || kit.generatedAtIso,
          uploaderRole: isHostComplainant ? 'مالك العقار' : 'المستأجر',
        }));

  drawSectionHeader(
    doc,
    `٥. سجل الأدلة الرقمية الموثقة ببصمات SHA-256 الفعلية (${evidenceEntries.length} ملف)`,
    fonts.bold,
    '#0F766E',
  );
  if (evidenceEntries.length === 0) {
    drawRtlText(doc, 'لم يتم إرفاق صور أو مستندات إضافية مع هذا المحضر حتى تاريخ الإصدار.', {
      fontName: fonts.reg,
      fontSize: 9.5,
      color: '#475569',
    });
  } else {
    for (let i = 0; i < evidenceEntries.length; i++) {
      const ev = evidenceEntries[i];
      drawKeyValueRow(
        doc,
        `دليل رقم #${i + 1} (${ev.fileName || 'ملف مرفق'})`,
        `الرافع: ${ev.uploaderRole || (isHostComplainant ? 'مالك العقار' : 'المستأجر')}  |  الوقت: ${String(ev.uploadedAtIso || kit.disputeCreatedAtIso || kit.generatedAtIso).slice(0, 19).replace('T', ' ')} UTC  |  المسار: ${ev.url.slice(0, 64)}`,
        fonts,
      );
      if (ev.sha256) {
        drawKeyValueRow(doc, `بصمة الملف SHA-256 (#${i + 1})`, ev.sha256, fonts, true);
      }
    }

    // Visual Image Thumbnails (2 per row)
    const photoUrls = evidenceEntries.map((e) => e.url).filter(Boolean);
    const colGap = 14;
    const thumbW = (pageWidth - colGap) / 2;
    const thumbH = 128;

    for (let idx = 0; idx < photoUrls.length; idx += 2) {
      ensureSpace(doc, thumbH + 34);
      const rowY = doc.y;
      const pair = [photoUrls[idx], photoUrls[idx + 1]].filter(Boolean);

      for (let col = 0; col < pair.length; col++) {
        const photoRef = pair[col];
        const cardX = left + (col === 0 ? pageWidth - thumbW : 0);
        const imgBuf = resolveLocalUploadImage(photoRef, uploadsRootDir);
        doc.save();
        doc
          .roundedRect(cardX, rowY, thumbW, thumbH + 22, 6)
          .strokeColor('#CBD5E1')
          .lineWidth(0.8)
          .stroke();
        doc.restore();

        let renderedImage = false;
        if (imgBuf) {
          try {
            doc.image(imgBuf, cardX + 6, rowY + 6, {
              fit: [thumbW - 12, thumbH - 8],
              align: 'center',
              valign: 'center',
            });
            renderedImage = true;
          } catch {
            renderedImage = false;
          }
        }
        if (!renderedImage) {
          doc.font(fonts.reg).fontSize(8.5).fillColor('#64748B');
          renderBidiLine(doc, `مستند / دليل رقمي موثق #${idx + col + 1}`, {
            leftX: cardX + 8,
            width: thumbW - 16,
            y: rowY + thumbH / 2 - 12,
            align: 'center',
          });
        }

        doc.font(fonts.bold).fontSize(8.3).fillColor('#0F172A');
        renderBidiLine(doc, `دليل رقمي موثق رقم ${idx + col + 1}`, {
          leftX: cardX + 6,
          width: thumbW - 12,
          y: rowY + thumbH + 4,
          align: 'center',
        });
      }

      doc.y = rowY + thumbH + 28;
    }
  }

  // Section 6: Digital Signatures & Scannable Verification QR Code
  drawSectionHeader(
    doc,
    '٦. التوثيق الرقمي التشفيري ورمز التحقق الفوري (SHA-256 & Verification QR)',
    fonts.bold,
    '#059669',
  );
  drawKeyValueRow(
    doc,
    'بصمة حزمة الأدلة (evidenceBundleHash)',
    effectiveBundleHash,
    fonts,
    true,
  );
  if (kit.contractHashSha256) {
    drawKeyValueRow(
      doc,
      'بصمة العقد الرقمي (contractHash)',
      kit.contractHashSha256,
      fonts,
      true,
    );
  }
  drawKeyValueRow(
    doc,
    'توقيع المستأجر (renterAcceptanceHash)',
    kit.guestSignatureHash || 'لم يوثق بعد',
    fonts,
    Boolean(kit.guestSignatureHash),
  );
  drawKeyValueRow(
    doc,
    'توقيع المالك (ownerAcceptanceHash)',
    kit.hostSignatureHash || 'لم يوثق بعد',
    fonts,
    Boolean(kit.hostSignatureHash),
  );

  // Embedded Scannable Verification QR Card
  ensureSpace(doc, 136);
  doc.moveDown(0.35);
  const qrCardY = doc.y;
  const qrCardH = 118;
  doc.save();
  doc
    .roundedRect(left, qrCardY, pageWidth, qrCardH, 8)
    .fill('#ECFDF5')
    .strokeColor('#10B981')
    .lineWidth(1.2)
    .stroke();
  doc.restore();

  const qrSize = 94;
  if (qrPngBuffer) {
    try {
      doc.image(qrPngBuffer, left + 12, qrCardY + 12, {
        width: qrSize,
        height: qrSize,
      });
    } catch {
      // ignore QR draw error
    }
  }

  const qrTextLeft = left + qrSize + 22;
  const qrTextW = pageWidth - qrSize - 34;
  doc.font(fonts.bold).fontSize(10).fillColor('#065F46');
  renderBidiLine(doc, 'امسح رمز QR للتحقق الفوري من أصالة المحضر وسلامة بياناته', {
    leftX: qrTextLeft,
    width: qrTextW,
    y: qrCardY + 14,
    align: 'right',
  });
  doc.font(fonts.reg).fontSize(8.6).fillColor('#0F172A');
  renderBidiLine(
    doc,
    'يمكن لأي ضابط شرطة أو قاضٍ أو محكّم مسح هذا الرمز بكاميرا الهاتف أو إدخال الرقم المرجعي في مركز التحقق بمنصة رحال للتأكد من مطابقة المستند لقاعدة البيانات بنسبة 100%.',
    {
      leftX: qrTextLeft,
      width: qrTextW,
      y: qrCardY + 34,
      align: 'right',
    },
  );
  doc.font(fonts.bold).fontSize(8).fillColor('#0284C7');
  doc.text(`Case Ref: ${effectiveCaseRef}`, qrTextLeft, qrCardY + 74, {
    width: qrTextW,
    align: 'left',
    lineBreak: false,
  });
  doc.font(fonts.reg).fontSize(7.2).fillColor('#334155');
  doc.text(verifyUrl.slice(0, 110), qrTextLeft, qrCardY + 89, {
    width: qrTextW,
    align: 'left',
    lineBreak: false,
  });

  doc.y = qrCardY + qrCardH + 10;

  // Legal Verification Footer
  ensureSpace(doc, 38);
  doc.font(fonts.reg).fontSize(8.2).fillColor('#475569');
  renderBidiLine(
    doc,
    'وثيقة إلكترونية معتمدة خاضعة لأحكام القانون المدني المصري رقم 4 لسنة 1996 وقانون التوقيع الإلكتروني رقم 15 لسنة 2004.',
    {
      leftX: left + 10,
      width: pageWidth - 20,
      y: doc.y,
      align: 'center',
    },
  );

  doc.end();
  return donePromise;
}

/**
 * Generates an Arabic RTL binary PDF buffer for a Rahal Digital Tenancy Contract.
 */
export async function buildDigitalContractPdfBuffer(
  contract: DigitalContractPdfInput,
): Promise<Buffer> {
  const fontPaths = resolveArabicFontPaths();
  const doc = new PDFDocument({
    margin: 40,
    size: 'A4',
    info: {
      Title: `Rahal Digital Tenancy Contract - ${contract.bookingId}`,
      Author: 'Rahal E-Contract Engine',
      Subject: `Digital Contract SHA-256 ${contract.contractHashSha256}`,
      Keywords: [contract.contractHashSha256, contract.bookingId]
        .filter(Boolean)
        .join(' '),
    },
  });

  const chunks: Buffer[] = [];
  const donePromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const fonts = {
    reg: fontPaths ? 'ArReg' : 'Helvetica',
    bold: fontPaths ? 'ArBold' : 'Helvetica-Bold',
  };
  if (fontPaths) {
    doc.registerFont('ArReg', fontPaths.regular);
    doc.registerFont('ArBold', fontPaths.bold);
  }

  const left = doc.page.margins.left;
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const titleText =
    contract.contractTitleAr || 'منصة رحال — عقد الإيجار الإلكتروني الموحد';
  const lawRefText =
    contract.contractLawReferenceAr ||
    'خاضع لأحكام القانون المدني المصري رقم 4 لسنة 1996 وقانون التوقيع الإلكتروني رقم 15 لسنة 2004';

  doc.save();
  doc.roundedRect(left, 36, pageWidth, 74, 8).fill('#0F172A');
  doc.restore();
  doc.font(fonts.bold).fontSize(13.5).fillColor('#FFFFFF');
  renderBidiLine(doc, titleText, {
    leftX: left + 14,
    width: pageWidth - 28,
    y: 46,
    align: 'center',
  });
  doc.font(fonts.reg).fontSize(9).fillColor('#BAE6FD');
  renderBidiLine(
    doc,
    `${lawRefText}${contract.contractVersionNumber ? ` (الإصدار رقم ${contract.contractVersionNumber})` : ''}`,
    {
      leftX: left + 14,
      width: pageWidth - 28,
      y: 74,
      align: 'center',
    },
  );

  doc.y = 124;

  if (contract.contractPreambleAr) {
    drawRtlText(doc, contract.contractPreambleAr, {
      fontName: fonts.reg,
      fontSize: 9.8,
      color: '#334155',
      lineGap: 4,
    });
    doc.y += 6;
  }

  if (contract.hostFullNameAr || contract.guestFullNameAr) {
    drawSectionHeader(doc, '١. بيانات الأطراف المتعاقدة (المؤجر والمستأجر)', fonts.bold);
    drawKeyValueRow(
      doc,
      'الطرف الأول (المُؤجِّر / المالك)',
      `${contract.hostFullNameAr || 'المُضيف'}${contract.hostIsKycVerified ? ' (هوية موثقة)' : ''}`,
      fonts,
    );
    if (contract.hostPhone) {
      drawKeyValueRow(doc, 'هاتف المُؤجِّر', contract.hostPhone, fonts, true);
    }
    drawKeyValueRow(
      doc,
      'الطرف الثاني (المُستأجر / الضيف)',
      `${contract.guestFullNameAr || 'المُستأجر'}${contract.guestIsKycVerified ? ' (هوية موثقة)' : ''}`,
      fonts,
    );
    if (contract.guestNationalIdMasked) {
      drawKeyValueRow(doc, 'الرقم القومي للمستأجر', contract.guestNationalIdMasked, fonts, true);
    }
    if (contract.guestPhone) {
      drawKeyValueRow(doc, 'هاتف المُستأجر', contract.guestPhone, fonts, true);
    }
    if (contract.occupantRelation) {
      drawKeyValueRow(doc, 'صفة الإشغال', contract.occupantRelation, fonts);
    }
  }

  if (contract.propertyTitleAr || contract.propertyExactAddressAr) {
    drawSectionHeader(doc, '٢. مواصفات العين المؤجرة والموقع', fonts.bold);
    if (contract.propertyTitleAr) {
      drawKeyValueRow(doc, 'الوحدة السكنية', contract.propertyTitleAr, fonts);
    }
    if (contract.governorateAr || contract.safeZoneNameAr) {
      drawKeyValueRow(
        doc,
        'النطاق الجغرافي',
        `${contract.safeZoneNameAr || ''} — ${contract.governorateAr || ''}`.trim(),
        fonts,
      );
    }
    if (contract.propertyExactAddressAr) {
      drawKeyValueRow(doc, 'العنوان التفصيلي', contract.propertyExactAddressAr, fonts);
    }
    if (contract.roomsBooked) {
      drawKeyValueRow(doc, 'عدد الغرف المحجوزة', `${contract.roomsBooked}`, fonts);
    }
  }

  if (contract.checkInDate || typeof contract.grossRentEgp === 'number') {
    drawSectionHeader(doc, '٣. مدة الإيجار والجدول المالي والضمان', fonts.bold);
    if (contract.checkInDate && contract.checkOutDate) {
      drawKeyValueRow(
        doc,
        'فترة الإيجار',
        `من ${contract.checkInDate} إلى ${contract.checkOutDate} (${contract.nightsCount ?? 1} ليلة)`,
        fonts,
      );
    }
    if (typeof contract.grossRentEgp === 'number') {
      drawKeyValueRow(doc, 'إجمالي قيمة الإيجار', `${contract.grossRentEgp.toFixed(2)} ج.م`, fonts);
    }
    if (typeof contract.platformFeeEgp === 'number') {
      drawKeyValueRow(doc, 'رسوم حماية الضمان والمنصة', `${contract.platformFeeEgp.toFixed(2)} ج.م`, fonts);
    }
    if (typeof contract.netHostRentEgp === 'number') {
      drawKeyValueRow(doc, 'صافي مستحق المالك عند الإتمام', `${contract.netHostRentEgp.toFixed(2)} ج.م`, fonts);
    }
    if (typeof contract.securityDepositEgp === 'number') {
      drawKeyValueRow(doc, 'مبلغ التأمين المسترد (Escrow Deposit)', `${contract.securityDepositEgp.toFixed(2)} ج.م`, fonts);
    }
  }

  drawSectionHeader(doc, '٤. البنود والشروط القانونية الملزمة', fonts.bold);
  if (contract.clauses && contract.clauses.length > 0) {
    for (const clause of contract.clauses) {
      drawRtlText(doc, `البند (${clause.clauseNumber}) — ${clause.titleAr}:`, {
        fontName: fonts.bold,
        fontSize: 10,
        color: '#0F172A',
        lineGap: 3,
      });
      drawRtlText(doc, clause.bodyAr, {
        fontName: fonts.reg,
        fontSize: 9.5,
        color: '#334155',
        lineGap: 4,
      });
      doc.y += 4;
    }
  } else {
    drawRtlText(
      doc,
      contract.legalTextAr || 'عقد إيجار موحد طبقاً لأحكام القانون رقم 4 لسنة 1996.',
      {
        fontName: fonts.reg,
        fontSize: 10,
        lineGap: 4,
      },
    );
  }

  if (contract.ownerRules && contract.ownerRules.length > 0) {
    drawSectionHeader(doc, '٥. شروط المالك وقواعد المنزل الإلزامية', fonts.bold);
    contract.ownerRules.forEach((rule, idx) => {
      drawRtlText(doc, `${idx + 1}. ${rule}`, {
        fontName: fonts.reg,
        fontSize: 9.5,
        color: '#1E293B',
        lineGap: 3,
      });
    });
  }

  drawSectionHeader(doc, '٦. التوثيق الإلكتروني وبصمات التحقق (مرجع ثانوي)', fonts.bold);
  drawKeyValueRow(
    doc,
    'حالة التوقيع الإلكتروني',
    contract.isHostSigned === false
      ? 'موقّع من المستأجر — بانتظار اعتماد المالك'
      : 'موقّع ومعتمد إلكترونياً من الطرفين',
    fonts,
  );
  drawKeyValueRow(doc, 'تاريخ التوثيق', contract.signedAt, fonts, true);
  drawKeyValueRow(doc, 'مرجع الحجز / العقد', `${contract.bookingId} / ${contract.id}`, fonts, true);
  drawKeyValueRow(doc, 'الختم التشفيري SHA-256', contract.contractHashSha256, fonts, true);
  drawKeyValueRow(doc, 'بصمة قبول المستأجر', contract.guestSignatureHash, fonts, true);
  drawKeyValueRow(doc, 'بصمة قبول المالك', contract.hostSignatureHash, fonts, true);

  doc.end();
  return donePromise;
}
