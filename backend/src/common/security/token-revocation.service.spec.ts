import { TokenRevocationService } from './token-revocation.service';

describe('TokenRevocationService (In-Memory Logout Revocation)', () => {
  it('marks a revoked token as invalid and keeps non-revoked tokens valid', async () => {
    const service = new TokenRevocationService();
    expect(await service.isTokenRevoked('jti-active')).toBe(false);

    await service.revokeToken('jti-logout-1', 300);
    expect(await service.isTokenRevoked('jti-logout-1')).toBe(true);
    expect(await service.isTokenRevoked('jti-active')).toBe(false);
  });
});
