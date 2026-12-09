import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { v2 as cloudinary, UploadApiOptions, UploadApiResponse } from 'cloudinary';
import type { Response } from 'express';
import { Readable } from 'stream';

export type CloudStorageFolder =
  | 'rahal/properties'
  | 'rahal/avatars'
  | 'rahal/kyc'
  | 'rahal/disputes';

export interface CloudUploadOptions {
  readonly folder: CloudStorageFolder;
  readonly publicId?: string;
  readonly resourceType?: 'auto' | 'image' | 'video' | 'raw';
}

export interface CloudUploadResult {
  readonly secureUrl: string;
  readonly publicId: string;
  readonly bytes: number;
  readonly format?: string;
  readonly resourceType?: string;
}

/**
 * Cloud media storage service powered by Cloudinary.
 * Automatically activates when `process.env.CLOUDINARY_URL` is configured (`cloudinary://...`),
 * and cleanly disables itself (falling back to local DiskStorageService) when absent.
 */
@Injectable()
export class CloudStorageService implements OnModuleInit {
  private readonly logger = new Logger(CloudStorageService.name);
  private enabled = false;

  onModuleInit(): void {
    const rawUrl = process.env.CLOUDINARY_URL?.trim() || '';
    if (!rawUrl) {
      this.enabled = false;
      this.logger.log(
        'CLOUDINARY_URL not configured — using local disk storage fallback.',
      );
      return;
    }

    if (!rawUrl.startsWith('cloudinary://')) {
      this.enabled = false;
      this.logger.warn(
        'CLOUDINARY_URL does not start with "cloudinary://" — ignoring and falling back to local disk storage.',
      );
      return;
    }

    try {
      const parsed = new URL(rawUrl);
      const cloudName = parsed.hostname;
      const apiKey = decodeURIComponent(parsed.username);
      const apiSecret = decodeURIComponent(parsed.password);
      if (!cloudName || !apiKey || !apiSecret) {
        throw new Error('Incomplete CLOUDINARY_URL components');
      }
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
      this.enabled = true;
      this.logger.log(
        `CloudStorageService initialized with Cloudinary (cloud: ${cloudName}).`,
      );
    } catch (error) {
      this.enabled = false;
      this.logger.error(
        `Failed to parse CLOUDINARY_URL — falling back to local disk storage: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  resolveFolderForPrefix(prefix?: string): CloudStorageFolder {
    const p = (prefix || '').trim().toLowerCase();
    if (p.startsWith('avatar') || p.includes('profile')) {
      return 'rahal/avatars';
    }
    if (p.startsWith('kyc') || p.startsWith('supp-doc') || p.includes('national')) {
      return 'rahal/kyc';
    }
    if (p.startsWith('dispute') || p.startsWith('evidence') || p.startsWith('ev-')) {
      return 'rahal/disputes';
    }
    return 'rahal/properties';
  }

  isCloudinaryUrl(url: string | null | undefined): boolean {
    const clean = (url || '').trim();
    return /^https:\/\/res\.cloudinary\.com\//i.test(clean);
  }

  async uploadBuffer(
    buffer: Buffer,
    options: CloudUploadOptions,
  ): Promise<CloudUploadResult> {
    if (!this.enabled) {
      throw new Error('CloudStorageService is not enabled (CLOUDINARY_URL missing)');
    }

    const uploadOptions: UploadApiOptions = {
      folder: options.folder,
      resource_type: options.resourceType || 'auto',
      use_filename: false,
      unique_filename: !options.publicId,
      overwrite: false,
      ...(options.publicId ? { public_id: options.publicId } : {}),
    };

    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        uploadOptions,
        (err, res) => {
          if (err || !res) {
            reject(err || new Error('Cloudinary upload returned empty response'));
            return;
          }
          resolve(res);
        },
      );

      Readable.from(buffer).pipe(uploadStream);
    });

    return {
      secureUrl: result.secure_url,
      publicId: result.public_id,
      bytes: result.bytes,
      format: result.format,
      resourceType: result.resource_type,
    };
  }

  extractPublicIdFromUrl(
    url: string,
  ): { publicId: string; resourceType: 'image' | 'video' | 'raw' } | null {
    if (!this.isCloudinaryUrl(url)) return null;
    try {
      const parsed = new URL(url);
      // Format: /<cloud_name>/<resource_type>/upload/(v<digits>/)?<public_id>.<ext>
      const segments = parsed.pathname.split('/').filter(Boolean);
      const uploadIdx = segments.indexOf('upload');
      if (uploadIdx < 1 || uploadIdx >= segments.length - 1) return null;

      const rawResourceType = segments[uploadIdx - 1];
      const resourceType: 'image' | 'video' | 'raw' =
        rawResourceType === 'video'
          ? 'video'
          : rawResourceType === 'raw'
            ? 'raw'
            : 'image';

      let afterUpload = segments.slice(uploadIdx + 1);
      if (afterUpload[0] && /^v\d+$/.test(afterUpload[0])) {
        afterUpload = afterUpload.slice(1);
      }
      if (afterUpload.length === 0) return null;

      const joined = afterUpload.join('/');
      const publicId =
        resourceType === 'raw' ? joined : joined.replace(/\.[^./]+$/, '');
      return { publicId, resourceType };
    } catch {
      return null;
    }
  }

  async deleteByUrl(url: string): Promise<boolean> {
    if (!this.enabled || !this.isCloudinaryUrl(url)) {
      return false;
    }
    const extracted = this.extractPublicIdFromUrl(url);
    if (!extracted) return false;

    try {
      const res = await cloudinary.uploader.destroy(extracted.publicId, {
        resource_type: extracted.resourceType,
        invalidate: true,
      });
      return res?.result === 'ok' || res?.result === 'not found';
    } catch (error) {
      this.logger.warn(
        `Failed to delete Cloudinary asset ${extracted.publicId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  /**
   * Safely proxies an HTTPS Cloudinary asset through an authenticated backend route
   * (restricts host to `res.cloudinary.com` to prevent SSRF).
   */
  async streamRemoteUrl(url: string, res: Response): Promise<boolean> {
    if (!this.isCloudinaryUrl(url)) {
      return false;
    }
    const upstream = await fetch(url);
    if (!upstream.ok) {
      return false;
    }
    const contentType =
      upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    const arrayBuf = await upstream.arrayBuffer();
    res.send(Buffer.from(arrayBuf));
    return true;
  }

  /**
   * Looks up a previously uploaded asset by folder + filename stem on Cloudinary
   * (used when a legacy protected endpoint is called with a filename instead of direct URL).
   */
  async findAssetUrlByFilename(
    folder: CloudStorageFolder,
    filename: string,
  ): Promise<string | null> {
    if (!this.enabled) return null;
    const stem = filename.replace(/\.[^./]+$/, '');
    const publicId = `${folder}/${stem}`;
    for (const resourceType of ['image', 'raw', 'video'] as const) {
      try {
        const res = await cloudinary.api.resource(publicId, {
          resource_type: resourceType,
        });
        if (res?.secure_url) {
          return String(res.secure_url);
        }
      } catch {
        // try next resource_type
      }
    }
    return null;
  }
}
