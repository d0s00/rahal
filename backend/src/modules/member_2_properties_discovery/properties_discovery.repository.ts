import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { ActivePropertyGeoSummary, IMetaRepository, IPropertyRepository, LivePlatformStatsSnapshot, PropertyNotFoundException, PropertyWithRelations, RoomDetailItem, SearchPropertiesCriteria, normalizeRentalMode, normalizeTargetAudience, resolveGovernorateVariants, targetAudienceToAllowedGender } from './properties_discovery.service';
import { AllowedGender, BookingStatus, Prisma, PropertyAvailabilityStatus, PropertyComment, RentalMode, TargetAudience, UnitType, UserRole } from '@prisma/client';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { buildNormalizedHaystack, getStartOfTodayUtc, matchesSmartQuery } from '../../common/utils/common.utils';

// --- Merged from meta.repository.ts ---
// --- Merged from prisma-meta.repository.ts ---
@Injectable()
export class PrismaMetaRepository implements IMetaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getLivePlatformStats(): Promise<LivePlatformStatsSnapshot> {
    const [
          activePropertiesCount,
          verifiedUsersCount,
          totalBookingsCount,
          totalEscrowHeldEgp,
          trendAgg,
        ] = await Promise.all([
          this.prisma.property.count({
            where: {
              isActive: true,
              isApproved: true,
              moderationStatus: 'APPROVED',
            },
          }),
          this.prisma.user.count({
            where: { isKycVerified: true },
          }),
          this.prisma.booking.count(),
          this.prisma.booking.aggregate({
            where: {
              rentEscrowStatus: {
                in: ['AUTHORIZED_HOLD', 'CAPTURED_IN_ESCROW'],
              },
            },
            _sum: {
              grossRent: true,
              securityDeposit: true,
            },
          }),
          this.prisma.user.aggregate({
            _avg: {
              trustScore: true,
            },
          }),
        ]);

        const totalEscrowHeld =
          Number(totalEscrowHeldEgp._sum.grossRent || 0) +
          Number(totalEscrowHeldEgp._sum.securityDeposit || 0);

        return {
          activePropertiesCount,
          verifiedUsersCount,
          totalBookingsCount,
          totalEscrowHeldEgp: totalEscrowHeld,
          averageTrustScore: Number(trendAgg._avg.trustScore || 0),
        };
  }

  async listActivePropertyGeoSummaries(): Promise<
    readonly ActivePropertyGeoSummary[]
  > {
    return this.prisma.property.findMany({
          where: {
            isActive: true,
            isApproved: true,
            moderationStatus: 'APPROVED',
          },
          select: { governorate: true, exactLat: true, exactLng: true },
        });
  }
}

// --- Merged from properties.repository.ts ---
// --- Merged from prisma-property.repository.ts ---
/**
 * مستودع العقارات المعتمد على Prisma ORM مع آلية Fallback للمخزن الاحتياطي.
 */
@Injectable()
export class PrismaPropertyRepository implements IPropertyRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * توحيد ومواءمة نوع الوحدة السكنية المدخل مع قيم التعداد المعتمدة في Prisma.
   */
  private normalizeUnitType(raw?: string | UnitType): UnitType {
    const v = String(raw || '').toLowerCase().trim();
    if (v === 'private_room') return UnitType.private_room;
    if (v === 'shared_room' || v === 'shared_bed') return UnitType.shared_room;
    if (v === 'hotel_bed' || v === 'hotel_suite') return UnitType.hotel_bed;
    return UnitType.entire_apartment;
  }

  /**
   * توحيد ومواءمة فئة النزلاء المسموح بها مع قيم التعداد المعتمدة في Prisma.
   */
  private normalizeAllowedGender(raw?: string | AllowedGender): AllowedGender {
    const v = String(raw || '').toLowerCase().trim();
    if (v === 'female_only' || v === 'females_only') {
      return AllowedGender.female_only;
    }
    if (v === 'male_only' || v === 'males_only') {
      return AllowedGender.male_only;
    }
    if (v === 'families_only') {
      return AllowedGender.families_only;
    }
    return AllowedGender.any;
  }

  /**
   * إنشاء سجل عقار جديد مع روابط صوره وتقويم الإتاحة المبدئي (30 يوماً).
   */
  async createPropertyWithImagesAndCalendar(data: {
    hostId: string;
    title: string;
    description: string;
    unitType: UnitType;
    governorate: string;
    city: string;
    safeZoneName: string;
    exactLat: number;
    exactLng: number;
    obfuscatedLat: number;
    obfuscatedLng: number;
    encryptedAddress: string;
    floorNumber: number;
    hasElevator: boolean;
    maxOccupants: number;
    allowedGender: AllowedGender;
    rentalMode: RentalMode;
    totalRooms: number;
    availableRooms: number;
    roomDetailsJson?: RoomDetailItem[];
    targetAudience: TargetAudience;
    customOwnerRules?: string[];
    hasHallCamera: boolean;
    antiSurveillancePledge: boolean;
    amenities: string[];
    houseRules: string[];
    nightlyPrice: number;
    securityDeposit: number;
    isCsrSupported: boolean;
    imageUrls: string[];
    verificationVideoKey?: string;
    isApproved: boolean;
    moderationStatus: 'APPROVED' | 'PENDING_REVIEW';
  }): Promise<PropertyWithRelations> {
    // [خطوة 1] توليد تقويم التوافر المبدئي لـ 30 يوماً قادمة بتوقيت UTC بتعقيد O(1) ثابت.
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const calendarDates = Array.from({ length: 30 }, (_, idx) => {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() + idx);
      return {
        date: d,
        status: PropertyAvailabilityStatus.AVAILABLE,
      };
    });

    // [خطوة 2] إنشاء العقار والصور والتقويم ذرياً في معاملة واحدة (Nested Write) لمنع السجلات اليتيمة.
    return this.prisma.property.create({
          data: {
            hostId: data.hostId,
            title: data.title,
            description: data.description,
            unitType: this.normalizeUnitType(data.unitType),
            governorate: data.governorate,
            city: data.city,
            safeZoneName: data.safeZoneName,
            exactLat: data.exactLat,
            exactLng: data.exactLng,
            obfuscatedLat: data.obfuscatedLat,
            obfuscatedLng: data.obfuscatedLng,
            encryptedAddress: data.encryptedAddress,
            floorNumber: data.floorNumber,
            hasElevator: data.hasElevator,
            maxOccupants: data.maxOccupants,
            allowedGender: this.normalizeAllowedGender(data.allowedGender),
            rentalMode: data.rentalMode,
            totalRooms: data.totalRooms,
            availableRooms: data.availableRooms,
            roomDetailsJson: (data.roomDetailsJson || []) as unknown as Prisma.InputJsonValue,
            targetAudience: data.targetAudience,
            customOwnerRules: (data.customOwnerRules || []) as unknown as Prisma.InputJsonValue,
            hasHallCamera: data.hasHallCamera,
            antiSurveillancePledge: data.antiSurveillancePledge,
            amenities: data.amenities as Prisma.InputJsonValue,
            houseRules: data.houseRules as Prisma.InputJsonValue,
            nightlyPrice: data.nightlyPrice,
            securityDeposit: data.securityDeposit,
            isCsrSupported: data.isCsrSupported,
            ...(data.verificationVideoKey
              ? { verificationVideoKey: data.verificationVideoKey }
              : {}),
            isActive: true,
            isApproved: data.isApproved,
            moderationStatus: data.moderationStatus,
            images: {
              create: data.imageUrls.map((imageUrl, idx) => ({
                imageUrl,
                sortOrder: idx,
              })),
            },
            availabilities: {
              create: calendarDates,
            },
          },
          include: {
            host: {
              select: {
                id: true,
                fullName: true,
                phoneNumber: true,
                trustScore: true,
                isKycVerified: true,
                isActive: true,
              },
            },
            _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: {
              where: { date: { gte: getStartOfTodayUtc() } },
              orderBy: { date: 'asc' },
              select: { date: true, status: true, lockedUntil: true },
            },
          },
        });
  }

  /**
   * استرجاع عقار محدد بواسطة معرفه الفريد مع تحميل كافة العلاقات المرتبطة.
   */
  async findById(propertyId: string): Promise<PropertyWithRelations | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) {
      return null;
    }

    return this.prisma.property.findUnique({
          where: { id: propertyId },
          include: {
            host: {
              select: {
                id: true,
                fullName: true,
                phoneNumber: true,
                trustScore: true,
                isKycVerified: true,
                isActive: true,
              },
            },
            _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: {
              where: { date: { gte: getStartOfTodayUtc() } },
              orderBy: { date: 'asc' },
              select: { date: true, status: true, lockedUntil: true },
            },
          },
        });
  }

  /**
   * استرجاع كافة العقارات الخاصة بمضيف معين مرتبة تنازلياً حسب تاريخ الإنشاء.
   */
  async findByHostId(hostId: string): Promise<PropertyWithRelations[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        hostId,
      );
    if (!isUuid) {
      return [];
    }

    return this.prisma.property.findMany({
          where: { hostId },
          orderBy: { createdAt: 'desc' },
          include: {
            host: {
              select: {
                id: true,
                fullName: true,
                phoneNumber: true,
                trustScore: true,
                isKycVerified: true,
                isActive: true,
              },
            },
            _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: {
              where: { date: { gte: getStartOfTodayUtc() } },
              orderBy: { date: 'asc' },
              select: { date: true, status: true, lockedUntil: true },
            },
          },
        });
  }

  /**
   * البحث في العقارات النشطة والمعتمدة وتطبيق معايير الموقع الجغرافي والتوفر والسعر والنوع.
   */
  async searchActiveProperties(
    criteria: SearchPropertiesCriteria,
  ): Promise<PropertyWithRelations[]> {
    // [خطوة 1] تطبيع المحافظة وفئة الجمهور ونمط التأجير بتعقيد O(1) لتطابق الفهارس المركبة.
    const now = new Date();
    const todayUtc = getStartOfTodayUtc(now);
    const matchedGovs = resolveGovernorateVariants(criteria.governorate);
    const excludedHost = criteria.excludeHostId;

    const resolvedAudience =
      criteria.targetAudience || criteria.allowedGender
        ? normalizeTargetAudience(criteria.targetAudience, criteria.allowedGender)
        : undefined;
    const isAudienceFiltered =
      resolvedAudience !== undefined && resolvedAudience !== TargetAudience.ALL;
    const resolvedRentalMode = criteria.rentalMode
      ? normalizeRentalMode(criteria.rentalMode)
      : undefined;

    // [خطوة 2] بناء شرط WHERE متوافق مع الفهارس المركبة في PostgreSQL واستبعاد المضيفين الموقوفين.
    const where: Prisma.PropertyWhereInput = {
      isActive: true,
      isApproved: true,
      moderationStatus: 'APPROVED',
      host: {
        isActive: true,
        accountStatus: { not: 'closed_by_user' },
      },
      ...(excludedHost
        ? {
            hostId: { not: excludedHost },
          }
        : {}),
      ...(matchedGovs
        ? {
            governorate: {
              in: matchedGovs,
              mode: 'insensitive',
            },
          }
        : {}),
      ...(criteria.unitType
        ? { unitType: this.normalizeUnitType(criteria.unitType) }
        : {}),
      ...(isAudienceFiltered ? { targetAudience: resolvedAudience } : {}),
      ...(resolvedRentalMode ? { rentalMode: resolvedRentalMode } : {}),
      ...(typeof criteria.minPrice === 'number' || typeof criteria.maxPrice === 'number'
        ? {
            nightlyPrice: {
              ...(typeof criteria.minPrice === 'number' ? { gte: criteria.minPrice } : {}),
              ...(typeof criteria.maxPrice === 'number' ? { lte: criteria.maxPrice } : {}),
            },
          }
        : {}),
      ...(typeof criteria.hasElevator === 'boolean'
        ? { hasElevator: criteria.hasElevator }
        : {}),
      ...(typeof criteria.isCsrSupported === 'boolean'
        ? { isCsrSupported: criteria.isCsrSupported }
        : {}),
    };

    if (criteria.checkInDate && criteria.checkOutDate) {
      where.availabilities = {
        none: {
          date: {
            gte: criteria.checkInDate,
            lt: criteria.checkOutDate,
          },
          status: PropertyAvailabilityStatus.BLOCKED_BY_HOST,
        },
      };
    }

    // [خطوة 3] تنفيذ استعلام مفهرس بسقف أقصى 250 وحدة لمنع Full Table Scans واستهلاك الذاكرة.
        const rows = await this.prisma.property.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: 250,
          include: {
            host: {
              select: {
                id: true,
                fullName: true,
                phoneNumber: true,
                trustScore: true,
                isKycVerified: true,
                isActive: true,
              },
            },
            _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: {
              where: { date: { gte: getStartOfTodayUtc() } },
              orderBy: { date: 'asc' },
              select: { date: true, status: true, lockedUntil: true },
            },
            bookings: {
              where: {
                status: {
                  in: [
                    BookingStatus.CONFIRMED,
                    BookingStatus.CHECKED_IN,
                    BookingStatus.CHECKOUT_PENDING_INSPECTION,
                  ],
                },
                checkOutDate: { gt: todayUtc },
              },
              select: {
                id: true,
                checkInDate: true,
                checkOutDate: true,
                roomsBooked: true,
                status: true,
              },
            },
          },
        });
        const cleanQuery = criteria.searchQuery?.trim();
        const cleanAmenity = criteria.amenity?.trim();

        const todayEndUtc = new Date(todayUtc.getTime() + 24 * 60 * 60 * 1000);
        const visibleRows: PropertyWithRelations[] = [];
        for (const p of rows) {
          // [خطوة 4] حساب الغرف المتبقية بدقة: عند تحديد تواريخ بحث يُخفى العقار المكتمل في تلك التواريخ فقط،
          // أما في التصفح العام بدون تواريخ فلا يُخفى العقار بسبب حجوزات مستقبلية!
          const totalRooms = Math.max(1, Number((p as any).totalRooms ?? 1));
          const activeBookings = ((p as any).bookings || []) as Array<{
            checkInDate: Date;
            checkOutDate: Date;
            roomsBooked?: number;
          }>;

          const hasDateFilter = Boolean(criteria.checkInDate && criteria.checkOutDate);
          const occupiedRooms = hasDateFilter
            ? activeBookings
                .filter(
                  (b) =>
                    b.checkInDate < (criteria.checkOutDate as Date) &&
                    b.checkOutDate > (criteria.checkInDate as Date),
                )
                .reduce((sum, b) => sum + Math.max(1, Number(b.roomsBooked ?? 1)), 0)
            : activeBookings
                .filter(
                  (b) => b.checkInDate < todayEndUtc && b.checkOutDate > todayUtc,
                )
                .reduce((sum, b) => sum + Math.max(1, Number(b.roomsBooked ?? 1)), 0);

          const effectiveAvailableRooms = Math.max(0, totalRooms - occupiedRooms);
          if (hasDateFilter && effectiveAvailableRooms <= 0) continue;
          (p as any).effectiveAvailableRooms = hasDateFilter
            ? effectiveAvailableRooms
            : Math.max(1, effectiveAvailableRooms);

          // [خطوة 5] تصفية النص العربي المطبّع (توحيد الهمزات/التاء المربوطة) بتعقيد خطي O(L) لكل وحدة مرشحة.
          if (cleanQuery || cleanAmenity) {
            const amenitiesList = Array.isArray(p.amenities)
              ? p.amenities.map((a) => String(a))
              : [];
            const haystack = buildNormalizedHaystack(
              p.id,
              p.title,
              p.description,
              p.safeZoneName,
              p.city,
              p.governorate,
              p.unitType,
              p.allowedGender,
              (p as any).targetAudience,
              (p as any).rentalMode,
              amenitiesList,
              p.hasElevator ? 'اسانسير مصعد elevator' : '',
              p.host?.fullName,
            );
            if (cleanQuery && !matchesSmartQuery(haystack, cleanQuery, true)) {
              continue;
            }
            if (
              cleanAmenity &&
              !matchesSmartQuery(
                buildNormalizedHaystack(
                  amenitiesList,
                  p.hasElevator ? 'اسانسير مصعد elevator' : '',
                ),
                cleanAmenity,
                true,
              )
            ) {
              continue;
            }
          }

          visibleRows.push(p as PropertyWithRelations);
        }

        return visibleRows;
  }

  /**
   * تحديث بيانات العقار وصوره في معاملة قاعدة بيانات متسقة (Transaction).
   */
  async updateProperty(
    propertyId: string,
    data: {
      title?: string;
      description?: string;
      unitType?: UnitType;
      governorate?: string;
      city?: string;
      safeZoneName?: string;
      exactLat?: number;
      exactLng?: number;
      obfuscatedLat?: number;
      obfuscatedLng?: number;
      encryptedAddress?: string;
      floorNumber?: number;
      hasElevator?: boolean;
      maxOccupants?: number;
      allowedGender?: AllowedGender;
      rentalMode?: RentalMode;
      totalRooms?: number;
      availableRooms?: number;
      roomDetailsJson?: RoomDetailItem[];
      targetAudience?: TargetAudience;
      customOwnerRules?: string[];
      hasHallCamera?: boolean;
      antiSurveillancePledge?: boolean;
      amenities?: string[];
      houseRules?: string[];
      nightlyPrice?: number;
      securityDeposit?: number;
      isCsrSupported?: boolean;
      isActive?: boolean;
      imageUrls?: string[];
      isApproved?: boolean;
      moderationStatus?: 'APPROVED' | 'PENDING_REVIEW';
    },
  ): Promise<PropertyWithRelations> {
    return this.prisma.$transaction(async (tx) => {
          if (data.imageUrls && data.imageUrls.length > 0) {
            await tx.propertyImage.deleteMany({ where: { propertyId } });
            await tx.propertyImage.createMany({
              data: data.imageUrls.map((imageUrl, idx) => ({
                propertyId,
                imageUrl,
                sortOrder: idx,
              })),
            });
          }

          return tx.property.update({
            where: { id: propertyId },
            data: {
              ...(data.title !== undefined ? { title: data.title } : {}),
              ...(data.description !== undefined
                ? { description: data.description }
                : {}),
              ...(data.unitType !== undefined
                ? { unitType: this.normalizeUnitType(data.unitType) }
                : {}),
              ...(data.governorate !== undefined
                ? { governorate: data.governorate }
                : {}),
              ...(data.city !== undefined ? { city: data.city } : {}),
              ...(data.safeZoneName !== undefined
                ? { safeZoneName: data.safeZoneName }
                : {}),
              ...(data.exactLat !== undefined ? { exactLat: data.exactLat } : {}),
              ...(data.exactLng !== undefined ? { exactLng: data.exactLng } : {}),
              ...(data.obfuscatedLat !== undefined
                ? { obfuscatedLat: data.obfuscatedLat }
                : {}),
              ...(data.obfuscatedLng !== undefined
                ? { obfuscatedLng: data.obfuscatedLng }
                : {}),
              ...(data.encryptedAddress !== undefined
                ? { encryptedAddress: data.encryptedAddress }
                : {}),
              ...(data.floorNumber !== undefined
                ? { floorNumber: data.floorNumber }
                : {}),
              ...(data.hasElevator !== undefined
                ? { hasElevator: data.hasElevator }
                : {}),
              ...(data.maxOccupants !== undefined
                ? { maxOccupants: data.maxOccupants }
                : {}),
              ...(data.allowedGender !== undefined
                ? { allowedGender: this.normalizeAllowedGender(data.allowedGender) }
                : {}),
              ...(data.rentalMode !== undefined
                ? { rentalMode: normalizeRentalMode(data.rentalMode, data.unitType) }
                : {}),
              ...(data.totalRooms !== undefined
                ? { totalRooms: data.totalRooms }
                : {}),
              ...(data.availableRooms !== undefined
                ? { availableRooms: data.availableRooms }
                : {}),
              ...(data.roomDetailsJson !== undefined
                ? { roomDetailsJson: data.roomDetailsJson as unknown as Prisma.InputJsonValue }
                : {}),
              ...(data.targetAudience !== undefined
                ? {
                    targetAudience: normalizeTargetAudience(
                      data.targetAudience,
                      data.allowedGender,
                    ),
                  }
                : {}),
              ...(data.customOwnerRules !== undefined
                ? {
                    customOwnerRules:
                      data.customOwnerRules as Prisma.InputJsonValue,
                  }
                : {}),
              ...(data.hasHallCamera !== undefined
                ? { hasHallCamera: data.hasHallCamera }
                : {}),
              ...(data.antiSurveillancePledge !== undefined
                ? { antiSurveillancePledge: data.antiSurveillancePledge }
                : {}),
              ...(data.amenities !== undefined
                ? { amenities: data.amenities as Prisma.InputJsonValue }
                : {}),
              ...(data.houseRules !== undefined
                ? { houseRules: data.houseRules as Prisma.InputJsonValue }
                : {}),
              ...(data.nightlyPrice !== undefined
                ? { nightlyPrice: data.nightlyPrice }
                : {}),
              ...(data.securityDeposit !== undefined
                ? { securityDeposit: data.securityDeposit }
                : {}),
              ...(data.isCsrSupported !== undefined
                ? { isCsrSupported: data.isCsrSupported }
                : {}),
              ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
              ...(data.isApproved !== undefined
                ? { isApproved: data.isApproved }
                : {}),
              ...(data.moderationStatus !== undefined
                ? { moderationStatus: data.moderationStatus }
                : {}),
            },
            include: {
              host: true,
              _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
              images: { orderBy: { sortOrder: 'asc' } },
              availabilities: { orderBy: { date: 'asc' } },
            },
          });
        });
  }

  /**
   * حساب عدد الحجوزات المرتبطة بعقار محدد لتحديد إمكانية حذفه نهائياً أو تعطيله فقط.
   */
  async countBookingsForProperty(propertyId: string): Promise<number> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) {
      return 0;
    }

    return this.prisma.booking.count({
          where: { propertyId },
        });
  }

  /**
   * حساب عدد الحجوزات النشطة أو القائمة حالياً على العقار لمنع الحذف أثناء وجود إقامات نشطة.
   */
  async countActiveBookingsForProperty(propertyId: string): Promise<number> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) {
      return 0;
    }

    const activeStatuses: BookingStatus[] = [
      BookingStatus.AWAITING_HOST_APPROVAL,
      BookingStatus.CONFIRMED,
      BookingStatus.CHECKED_IN,
      BookingStatus.CHECKOUT_PENDING_INSPECTION,
      BookingStatus.DISPUTED,
    ];

    return this.prisma.booking.count({
          where: {
            propertyId,
            status: { in: activeStatuses },
          },
        });
  }

  /**
   * إلغاء تفعيل العقار برمجياً (Soft Deactivate) لإخفائه دون فقدان سجلاته.
   */
  async softDeactivateProperty(
    propertyId: string,
  ): Promise<PropertyWithRelations> {
    return this.prisma.property.update({
          where: { id: propertyId },
          data: { isActive: false },
          include: {
            host: {
              select: {
                id: true,
                fullName: true,
                phoneNumber: true,
                trustScore: true,
                isKycVerified: true,
                isActive: true,
              },
            },
            _count: { select: { bookings: { where: { status: BookingStatus.COMPLETED } } } },
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: {
              where: { date: { gte: getStartOfTodayUtc() } },
              orderBy: { date: 'asc' },
              select: { date: true, status: true, lockedUntil: true },
            },
          },
        });
  }

  /**
   * حذف العقار وسجلاته نهائياً من قاعدة البيانات في حال عدم وجود حجوزات.
   */
  async hardDeleteProperty(propertyId: string): Promise<void> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) {
      return;
    }

    await this.prisma.property.deleteMany({
          where: { id: propertyId },
        });
  }

  /**
   * جلب التعليقات الخاصة بعقار معين مرتبة بالأحدث.
   */
  async listComments(propertyId: string): Promise<PropertyComment[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) {
      return [];
    }

    return this.prisma.propertyComment.findMany({
          where: { propertyId },
          orderBy: { createdAt: 'desc' },
        });
  }

  /**
   * إنشاء تعليق جديد أو رد على تعليق سابق لعقار معين.
   */
  async createComment(data: {
    propertyId: string;
    authorId: string;
    authorName: string;
    authorRole: UserRole;
    parentId?: string;
    content: string;
    rating?: number;
  }): Promise<PropertyComment> {
    const property = await this.prisma.property.findUnique({
          where: { id: data.propertyId },
          select: { id: true, hostId: true },
        });
        if (!property) {
          throw AppDomainException.notFound({
            errorCode: 'PROPERTY_NOT_FOUND',
            messageAr: 'الوحدة السكنية غير موجودة',
            messageEn: 'Property not found',
            moduleName: 'properties',
            useCaseName: 'createComment',
          });
        }

        if (data.parentId) {
          const parent = await this.prisma.propertyComment.findFirst({
            where: { id: data.parentId, propertyId: data.propertyId },
            select: { id: true },
          });
          if (!parent) {
            throw AppDomainException.badRequest({
              errorCode: 'INVALID_PARENT_COMMENT',
              messageAr: 'التعليق الأصلي المطلوب الرد عليه غير موجود في هذه الوحدة',
              messageEn: 'Parent comment not found for this property',
              moduleName: 'properties',
              useCaseName: 'createComment',
            });
          }
          // الردود لا تحمل تقييم نجوم حتى لا تُضخّم متوسط تقييم العقار
          return this.prisma.propertyComment.create({
            data: {
              propertyId: data.propertyId,
              authorId: data.authorId,
              authorName: data.authorName,
              authorRole: data.authorRole,
              parentId: data.parentId,
              content: data.content,
              rating: null,
            },
          });
        }

        // منع المالك من تقييم عقاره الشخصي
        if (property.hostId === data.authorId) {
          throw AppDomainException.forbidden({
            errorCode: 'HOST_CANNOT_REVIEW_OWN_PROPERTY',
            messageAr: 'لا يمكن لمالك الوحدة إضافة تقييم لعقاره الشخصي؛ يمكنك الرد على تقييمات الضيوف فقط',
            messageEn: 'Property host cannot review their own listing',
            moduleName: 'properties',
            useCaseName: 'createComment',
          });
        }

        // اشتراط وجود حجز مكتمل فعلياً للمستأجر على نفس الوحدة
        const completedStay = await this.prisma.booking.findFirst({
          where: {
            propertyId: data.propertyId,
            guestId: data.authorId,
            status: BookingStatus.COMPLETED,
          },
          select: { id: true },
        });
        if (!completedStay && data.authorRole !== UserRole.SUPER_ADMIN) {
          throw AppDomainException.forbidden({
            errorCode: 'REVIEW_REQUIRES_COMPLETED_STAY',
            messageAr:
              'إضافة التقييم متاحة فقط للمستأجرين الذين أتموا إقامة مكتملة فعلياً في هذه الوحدة السكنية',
            messageEn: 'Only guests with a completed booking can review this property',
            moduleName: 'properties',
            useCaseName: 'createComment',
          });
        }

        // منع تكرار التقييم لنفس المستخدم على نفس الوحدة
        const duplicateReview = await this.prisma.propertyComment.findFirst({
          where: {
            propertyId: data.propertyId,
            authorId: data.authorId,
            parentId: null,
          },
          select: { id: true },
        });
        if (duplicateReview) {
          throw AppDomainException.conflict({
            errorCode: 'DUPLICATE_PROPERTY_REVIEW',
            messageAr: 'لقد قمت بتقييم هذه الوحدة السكنية مسبقاً',
            messageEn: 'You have already submitted a review for this property',
            moduleName: 'properties',
            useCaseName: 'createComment',
          });
        }

        return this.prisma.propertyComment.create({
          data: {
            propertyId: data.propertyId,
            authorId: data.authorId,
            authorName: data.authorName,
            authorRole: data.authorRole,
            parentId: null,
            content: data.content,
            rating:
              typeof data.rating === 'number' && data.rating >= 1 && data.rating <= 5
                ? Math.round(data.rating)
                : 5,
          },
        });
  }

  /**
   * تسجيل محاولة مخالفة في التعليقات العامة وإطلاق تنبيه أمني فوري للإدارة.
   */
  async recordSecurityCommentViolation(params: {
    propertyId: string;
    propertyTitle: string;
    hostId: string;
    authorId: string;
    authorName: string;
    content: string;
    violations: string[];
  }): Promise<string | null> {
    const violationsSummary =
      params.violations.length > 0
        ? params.violations.join('، ')
        : 'محاولة مشاركة بيانات تواصل في التعليقات';

    const flagged = await this.prisma.bookingInquiry.create({
          data: {
            propertyId: params.propertyId,
            senderId: params.authorId,
            receiverId: params.hostId,
            messageText: params.content,
            isSanitized: true,
            isFlagged: true,
            flaggedReason: params.violations.join('; '),
            source: 'PUBLIC_COMMENT',
            reviewStatus: 'OPEN',
          },
        });

        const admins = await this.prisma.user.findMany({
          where: { role: UserRole.SUPER_ADMIN, isActive: true },
          select: { id: true },
        });

        await Promise.all([
          admins.length > 0
            ? this.prisma.notification.createMany({
                data: admins.map((a) => ({
                  userId: a.id,
                  type: 'SECURITY_CHAT_ALERT',
                  titleAr: 'تنبيه أمني: محاولة تسريب تواصل في التعليقات 🚨',
                  bodyAr: `تم حجب تعليق مخالف من (${params.authorName || 'مستخدم'}) على وحدة "${params.propertyTitle}": ${violationsSummary}`,
                  actionUrl: '/admin/dashboard?tab=flagged_chat',
                  propertyId: params.propertyId,
                  isPinned: true,
                })),
              })
            : Promise.resolve(),
          this.prisma.auditLog.create({
            data: {
              actorId: params.authorId,
              action: 'PUBLIC_COMMENT_PII_VIOLATION_BLOCKED',
              moduleName: 'properties',
              targetId: flagged.id,
              metadataJson: {
                propertyId: params.propertyId,
                senderId: params.authorId,
                source: 'PUBLIC_COMMENT',
                violations: params.violations,
              },
            },
          }),
        ]);

        return flagged.id;
  }

  /**
   * سرد حالات توفر العقار في التقويم خلال فترة زمنية محددة.
   */
  async listAvailabilities(
    propertyId: string,
    fromDate?: Date,
    toDate?: Date,
  ): Promise<Array<{ date: Date; status: PropertyAvailabilityStatus }>> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) return [];

    const where: Prisma.PropertyAvailabilityWhereInput = { propertyId };
        if (fromDate || toDate) {
          where.date = {};
          if (fromDate) where.date.gte = fromDate;
          if (toDate) where.date.lte = toDate;
        }

        return this.prisma.propertyAvailability.findMany({
          where,
          orderBy: { date: 'asc' },
          select: { date: true, status: true },
        });
  }

  /**
   * تعيين حالة التوفر لمجموعة من التواريخ في جدول الإتاحة (Upsert).
   */
  async setAvailabilityStatus(
    propertyId: string,
    dates: Date[],
    status: PropertyAvailabilityStatus,
  ): Promise<number> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid || dates.length === 0) return 0;

    return this.prisma.$transaction(async (tx) => {
          // [خطوة 1] قفل صف العقار تشاؤمياً (FOR UPDATE) لمنع تضارب حجب التواريخ مع حجز قيد الإنشاء.
          await tx.$queryRaw`SELECT id FROM properties WHERE id = ${propertyId}::uuid FOR UPDATE`;
          const now = new Date();
          const normalizedDates = dates.map((d) => {
            const dateOnly = new Date(d);
            dateOnly.setUTCHours(0, 0, 0, 0);
            return dateOnly;
          });

          // [خطوة 2] فحص التداخل المتوازي مع الخانات المحجوزة والحجوزات النشطة قبل تطبيق التعديل.
          const [conflictingSlot, conflictingBooking] = await Promise.all([
            tx.propertyAvailability.findFirst({
              where: {
                propertyId,
                date: { in: normalizedDates },
                OR: [
                  { status: PropertyAvailabilityStatus.BOOKED },
                  { bookingId: { not: null } },
                  {
                    status: PropertyAvailabilityStatus.PENDING_APPROVAL,
                    lockedUntil: { gt: now },
                  },
                ],
              },
            }),
            tx.booking.findFirst({
              where: {
                propertyId,
                status: {
                  in: [
                    BookingStatus.AWAITING_HOST_APPROVAL,
                    BookingStatus.CONFIRMED,
                    BookingStatus.CHECKED_IN,
                    BookingStatus.CHECKOUT_PENDING_INSPECTION,
                    BookingStatus.DISPUTED,
                  ],
                },
                OR: normalizedDates.map((d) => {
                  const nextDay = new Date(d);
                  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
                  return {
                    AND: [
                      { checkInDate: { lt: nextDay } },
                      { checkOutDate: { gt: d } },
                    ],
                  };
                }),
              },
              select: { id: true },
            }),
          ]);
          if (conflictingSlot || conflictingBooking) {
            throw AppDomainException.conflict({
              errorCode: 'CALENDAR_DATE_ALREADY_BOOKED',
              messageAr:
                'لا يمكن تعديل حالة التوفر لتاريخ محجوز بالفعل أو مرتبط بحجز نشط',
              messageEn:
                'Cannot overwrite availability for a date that is already booked or has an active booking',
              moduleName: 'properties',
              useCaseName: 'setAvailabilityStatus',
            });
          }

          await tx.propertyAvailability.createMany({
            data: normalizedDates.map((dateOnly) => ({
              propertyId,
              date: dateOnly,
              status,
              lockedUntil: null,
            })),
            skipDuplicates: true,
          });
          await tx.propertyAvailability.updateMany({
            where: {
              propertyId,
              date: { in: normalizedDates },
            },
            data: {
              status,
              lockedUntil: null,
            },
          });
          return normalizedDates.length;
        });
  }
}
