import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Lightweight in-memory JWT revocation list used on logout.
 * Stores SHA-256 hashes of revoked token IDs (jti) until their expiration time.
 */
@Injectable()
export class TokenRevocationService {
  private readonly revokedTokens = new Map<string, number>();

  static hashTokenKey(tokenOrJti: string): string {
    return crypto.createHash('sha256').update(tokenOrJti).digest('hex');
  }

  /** Marks a JWT (or its `jti`) as revoked until `ttlSeconds` elapses. */
  async revokeToken(tokenOrJti: string, ttlSeconds: number): Promise<void> {
    const clean = tokenOrJti.trim();
    if (!clean) return;
    const safeTtl = Math.max(60, Math.min(ttlSeconds, 14 * 24 * 60 * 60));
    const keyHash = TokenRevocationService.hashTokenKey(clean);
    this.pruneExpired();
    this.revokedTokens.set(keyHash, Date.now() + safeTtl * 1000);
  }

  /** Checks whether a JWT (or its `jti`) has been revoked via logout. */
  async isTokenRevoked(tokenOrJti: string): Promise<boolean> {
    const clean = tokenOrJti.trim();
    if (!clean) return false;
    const keyHash = TokenRevocationService.hashTokenKey(clean);
    const expiresAt = this.revokedTokens.get(keyHash);
    if (expiresAt === undefined) return false;
    if (Date.now() < expiresAt) return true;
    this.revokedTokens.delete(keyHash);
    return false;
  }

  private pruneExpired(): void {
    const now = Date.now();
    if (this.revokedTokens.size > 5000) {
      for (const [key, expiresAt] of this.revokedTokens.entries()) {
        if (now >= expiresAt) this.revokedTokens.delete(key);
      }
    }
  }
}
