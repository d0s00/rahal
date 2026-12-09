/**
 * Main NestJS bootstrap entrypoint for Rahal (رحال) Academic API.
 * Configures security headers, CORS, request validation, global exception handling,
 * static uploads serving, and OpenAPI Swagger documentation.
 */
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import compression from 'compression';
import * as express from 'express';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import * as path from 'path';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/exceptions/app-domain.exception';
import { setupRahalSwagger } from './common/swagger/swagger.setup';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();

  const expressInstance = app.getHttpAdapter().getInstance();
  expressInstance.disable('x-powered-by');
  expressInstance.set('trust proxy', 1);

  // Body parsing (10 MB limit for KYC & property photo uploads) and compression
  app.use(
    json({
      limit: '10mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(urlencoded({ extended: true, limit: '10mb' }));
  app.use(compression());

  const configService = app.get(ConfigService);
  const port = Number(process.env.PORT) || configService.get<number>('PORT', 3000);
  const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
  const isProd = configService.get<string>('NODE_ENV') === 'production';
  const isAcademicDemo =
    process.env.ALLOW_ACADEMIC_DEMO_MODE?.trim().toLowerCase() === 'true';

  const allowedOrigins = configService
    .get<string>('CORS_ORIGINS', 'http://localhost:3000,http://localhost:8080')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  // Lightweight, public, database-free health check for Render & UptimeRobot
  // (avoids waking or burning Neon PostgreSQL compute hours on periodic pings)
  expressInstance.get('/api/health', (_req: express.Request, res: express.Response) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  // Standard HTTP security headers
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Serve public uploaded media while blocking direct public access to dispute evidence
  const uploadsDir = path.resolve(
    process.env.UPLOADS_DIR || path.resolve(process.cwd(), 'uploads'),
  );
  app.use('/uploads/evidence', (_req: express.Request, res: express.Response) => {
    res.status(403).json({
      statusCode: 403,
      errorCode: 'PRIVATE_EVIDENCE_FORBIDDEN',
      messageAr: 'أدلة النزاعات محمية ولا يمكن الوصول إليها عبر الرابط العام',
      messageEn: 'Dispute evidence files require authenticated access',
    });
  });
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      maxAge: '7d',
      etag: true,
      dotfiles: 'deny',
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );

  app.setGlobalPrefix(apiPrefix);

  // Preserve `/api/verification/*` and `/api/admin/{disputes,contracts}*` route aliases
  app.use(
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      if (
        typeof req.url === 'string' &&
        !req.url.startsWith(`/${apiPrefix}/`) &&
        (/^\/api\/verification(\/|\?|$)/.test(req.url) ||
          /^\/api\/admin\/(disputes|contracts)(\/|\?|$)/.test(req.url))
      ) {
        req.url = req.url.replace(/^\/api\//, `/${apiPrefix}/`);
      }
      next();
    },
  );

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Always allow requests without an Origin header (native Flutter mobile apps, curl, health probes)
      if (!origin) {
        callback(null, true);
        return;
      }
      if (!isProd || allowedOrigins.length === 0) {
        callback(null, true);
        return;
      }
      const normalized = origin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin: ${origin}`), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'Origin',
      'X-Requested-With',
      'X-Idempotency-Key',
      'X-Paymob-Hmac',
    ],
  });

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  const swaggerEnabled =
    !isProd || process.env.ENABLE_SWAGGER === 'true' || isAcademicDemo;
  if (swaggerEnabled) {
    setupRahalSwagger(app, apiPrefix);
  }

  await app.listen(port, '0.0.0.0');
  logger.log(`🚀 Rahal API running on: http://0.0.0.0:${port}/${apiPrefix}`);
  logger.log(`💓 Lightweight Render health check: http://0.0.0.0:${port}/api/health`);
  if (swaggerEnabled) {
    logger.log(
      `📚 Swagger API Docs available at: http://0.0.0.0:${port}/${apiPrefix}/docs`,
    );
  }
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    'Fatal error during NestJS application bootstrap',
    error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
