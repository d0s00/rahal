import { UserRole } from '@prisma/client';
import { ManageUserGovernanceUseCase } from './admin_governance.service';

// --- Merged from staff-promotion.spec.ts ---
// --- Merged from staff-promotion.spec.ts ---
describe('ManageUserGovernanceUseCase.createStaff (Existing User Promotion)', () => {
  const rootActor = {
    id: '00000000-0000-4000-8000-000000000003',
    role: UserRole.SUPER_ADMIN,
    adminRoleTier: 'super_admin',
    adminPermissions: [
      'manage_users',
      'manage_properties',
      'manage_disputes',
      'manage_finances',
      'manage_financial_config',
      'manage_notifications',
      'view_audit_logs',
      'manage_staff',
    ],
  };

  it('promotes an existing user by userId without requiring email, phoneNumber, or password', async () => {
    const targetId = '00000000-0000-4000-8000-000000000002';
    const mockRepo = {
      createAdminStaff: jest.fn().mockResolvedValue({
        id: targetId,
        firebaseUid: 'test-host-uid-01',
        fullName: 'د. محمود عبد الرحمن',
        email: 'host.test@example.com',
        phoneNumber: '+201000000001',
        role: UserRole.SUPER_ADMIN,
        adminRoleTier: 'trust_safety_admin',
        adminPermissions: ['manage_users', 'manage_properties', 'manage_disputes'],
        trustScore: 4.96,
        availableWalletBalance: 8400,
        escrowHeldBalance: 600,
        isKycVerified: true,
        isActive: true,
        createdAt: new Date(),
      }),
    } as any;

    const useCase = new ManageUserGovernanceUseCase(mockRepo);
    const result = await useCase.createStaff({
      actorId: rootActor.id,
      actorAdmin: rootActor,
      userId: targetId,
      adminRoleTier: 'trust_safety_admin',
      adminPermissions: ['manage_users', 'manage_properties', 'manage_disputes'],
      reason: 'ترقية مضيف موثق لمسؤول ثقة وأمان',
    });

    expect(mockRepo.createAdminStaff).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: targetId,
        adminRoleTier: 'trust_safety_admin',
      }),
    );
    expect(result.id).toBe(targetId);
    expect(result.role).toBe(UserRole.SUPER_ADMIN);
    expect(result.adminRoleTier).toBe('trust_safety_admin');
    expect(result.adminPermissions).toEqual(
      expect.arrayContaining(['manage_users', 'manage_properties', 'manage_disputes']),
    );
  });

  it('requires fullName, email, and phoneNumber when creating a brand-new staff user without userId', async () => {
    const useCase = new ManageUserGovernanceUseCase({} as any);
    await expect(
      useCase.createStaff({
        actorId: rootActor.id,
        actorAdmin: rootActor,
        adminRoleTier: 'ops_moderator',
      }),
    ).rejects.toThrow(/required for staff provisioning/i);
  });

  it('blocks self-modification when userId equals actorId', async () => {
    const useCase = new ManageUserGovernanceUseCase({} as any);
    await expect(
      useCase.createStaff({
        actorId: '11111111-1111-4111-8111-111111111111',
        actorAdmin: { ...rootActor, id: '11111111-1111-4111-8111-111111111111' },
        userId: '11111111-1111-4111-8111-111111111111',
        adminRoleTier: 'ops_moderator',
      }),
    ).rejects.toThrow(/cannot alter their own credentials/i);
  });

  it('blocks non-super_admin from escalating a user to super_admin tier', async () => {
    const subAdmin = {
      id: '22222222-2222-4222-8222-222222222222',
      role: UserRole.SUPER_ADMIN,
      adminRoleTier: 'ops_moderator',
      adminPermissions: ['manage_properties', 'manage_staff'],
    };
    const useCase = new ManageUserGovernanceUseCase({} as any);
    await expect(
      useCase.createStaff({
        actorId: subAdmin.id,
        actorAdmin: subAdmin,
        userId: '00000000-0000-4000-8000-000000000001',
        adminRoleTier: 'super_admin',
      }),
    ).rejects.toThrow(/Only super_admin can provision super_admin tier/i);
  });
});
