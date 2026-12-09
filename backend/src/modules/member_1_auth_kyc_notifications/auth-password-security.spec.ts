import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Gender, UserRole, UserType } from '@prisma/client';
import { SwitchProfileUseCase, UpdateUserProfileUseCase, assertStrongPassword, hashPasswordScrypt, verifyPasswordScrypt } from './auth_kyc_notifications.service';

// --- Merged from auth-password-security.spec.ts ---
// --- Merged from auth-password-security.spec.ts ---
describe('Auth Password & Email Security Enforcement', () => {
  const secret = crypto.randomBytes(32).toString('hex');
  const jwtService = new JwtService({ secret });
  const configService = {
    get: (key: string) =>
      key === 'JWT_SECRET' ? secret : undefined,
  } as unknown as ConfigService;

  const testPassword = `${crypto.randomBytes(12).toString('hex')}A1!`;
  const demoPasswordHash = hashPasswordScrypt(testPassword);
  const demoUser: any = {
    id: '00000000-0000-4000-8000-000000000001',
    firebaseUid: 'test-guest-uid-01',
    email: 'guest.test@example.com',
    emailVerified: true,
    phoneNumber: '+201012349805',
    fullName: 'مريم طارق عبد الله',
    role: UserRole.GUEST,
    userType: UserType.student,
    gender: Gender.female,
    trustScore: 4.98,
    availableWalletBalance: 2500,
    escrowHeldBalance: 0,
    isKycVerified: true,
    isActive: true,
    passwordHash: demoPasswordHash,
    createdAt: new Date(),
  };

  function makeMockRepo(initialUsers: any[] = [demoUser]) {
    const store = [...initialUsers];
    return {
      findByIdOrUid: jest.fn(async (id: string) => {
        const lower = id.toLowerCase();
        return (
          store.find(
            (u) =>
              u.id.toLowerCase() === lower ||
              (u.email && u.email.toLowerCase() === lower) ||
              (u.phoneNumber && u.phoneNumber.toLowerCase() === lower),
          ) || null
        );
      }),
      upsertUserAccount: jest.fn(async (data: any) => {
        const created = {
          ...demoUser,
          id: '11111111-1111-4000-8000-111111111111',
          ...data,
          createdAt: new Date(),
        };
        store.push(created);
        return created;
      }),
      updateProfile: jest.fn(async (userId: string, data: any) => {
        const target = store.find((u) => u.id === userId);
        Object.assign(target, data);
        return target;
      }),
    } as any;
  }

  it('rejects passwordless login for any account', async () => {
    const useCase = new SwitchProfileUseCase(
      makeMockRepo(),
      jwtService,
      configService,
    );
    await expect(
      useCase.execute({
        mode: 'login',
        email: demoUser.email,
      }),
    ).rejects.toThrow();
  });

  it('allows login only when the valid password is provided', async () => {
    const useCase = new SwitchProfileUseCase(
      makeMockRepo(),
      jwtService,
      configService,
    );
    const result = await useCase.execute({
      mode: 'login',
      email: demoUser.email,
      password: testPassword,
    });
    expect(result.accessToken).toBeTruthy();
    expect(result.user.email).toBe('guest.test@example.com');
    expect(result.user.hasPassword).toBe(true);
  });

  it('rejects registration without a valid email address', async () => {
    const useCase = new SwitchProfileUseCase(
      makeMockRepo([]),
      jwtService,
      configService,
    );
    await expect(
      useCase.execute({
        mode: 'register',
        fullName: 'سارة محمود أحمد',
        phoneNumber: '+201012345678',
        password: 'StrongPass123',
      }),
    ).rejects.toThrow();
  });

  it('enforces strong password policy (8+ chars, letters + digits, not common)', () => {
    expect(() => assertStrongPassword('123456', 'test')).toThrow();
    expect(() => assertStrongPassword('password123', 'test')).toThrow();
    expect(() => assertStrongPassword('abcdefgh', 'test')).toThrow();
    expect(assertStrongPassword('RahalSecure2026', 'test')).toBe('RahalSecure2026');
  });

  it('requires currentPassword on changePassword when account already has a password', async () => {
    const repo = makeMockRepo([{ ...demoUser }]);
    const updateUseCase = new UpdateUserProfileUseCase(repo, {} as any);

    await expect(
      updateUseCase.changePassword({
        userId: demoUser.id,
        currentPassword: 'WrongPassword1',
        newPassword: 'NewStrongPass99',
      }),
    ).rejects.toThrow();

    const updated = await updateUseCase.changePassword({
      userId: demoUser.id,
      currentPassword: testPassword,
      newPassword: 'NewStrongPass99',
    });
    expect(updated.hasPassword).toBe(true);
    const stored = await repo.findByIdOrUid(demoUser.id);
    expect(verifyPasswordScrypt('NewStrongPass99', stored.passwordHash)).toBe(true);
  });

  it('allows setting an initial backup password on legacy passwordless accounts', async () => {
    const legacyGoogleUser = { ...demoUser, id: '22222222-2222-4000-8000-222222222222', passwordHash: null };
    const repo = makeMockRepo([legacyGoogleUser]);
    const updateUseCase = new UpdateUserProfileUseCase(repo, {} as any);

    const updated = await updateUseCase.changePassword({
      userId: legacyGoogleUser.id,
      newPassword: 'BackupPass2026',
    });
    expect(updated.hasPassword).toBe(true);
    const stored = await repo.findByIdOrUid(legacyGoogleUser.id);
    expect(verifyPasswordScrypt('BackupPass2026', stored.passwordHash)).toBe(true);
  });
});
