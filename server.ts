import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import sharp from 'sharp';
import { analyzeSubjectForCutout, GeminiServiceError } from './server/gemini.ts';
import { runGuidedAlphaMatting } from './server/segmentation.ts';
import type { RemoveBackgroundResponse } from './server/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported image format. Please upload a PNG, JPG, WebP, or AVIF image.'));
    }
  },
});

async function createServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'cutline-background-remover',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/remove-background', upload.single('image'), async (req, res) => {
    const startedAt = Date.now();
    try {
      let imageBuffer: Buffer | null = null;
      let mimeType = 'image/jpeg';

      if (req.file?.buffer) {
        imageBuffer = req.file.buffer;
        mimeType = req.file.mimetype;
      } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.length > 0) {
        const raw = req.body.imageBase64 as string;
        const dataUrlMatch = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (dataUrlMatch) {
          mimeType = dataUrlMatch[1].toLowerCase();
          imageBuffer = Buffer.from(dataUrlMatch[2], 'base64');
        } else {
          mimeType =
            typeof req.body.mimeType === 'string'
              ? req.body.mimeType.toLowerCase()
              : 'image/jpeg';
          imageBuffer = Buffer.from(raw, 'base64');
        }

        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          res.status(400).json({
            error: 'Unsupported image format. Please provide PNG, JPG, WebP, or AVIF.',
            code: 'INVALID_MIME',
          });
          return;
        }
        if (imageBuffer.byteLength > MAX_UPLOAD_BYTES) {
          res.status(413).json({
            error: 'Image exceeds the 15 MB upload limit.',
            code: 'FILE_TOO_LARGE',
          });
          return;
        }
      }

      if (!imageBuffer || imageBuffer.byteLength === 0) {
        res.status(400).json({
          error: 'No image provided. Send a multipart "image" file or JSON "imageBase64".',
          code: 'MISSING_IMAGE',
        });
        return;
      }

      // Prepare a clean 768px JPEG preview for Gemini vision analysis
      const previewBuffer = await sharp(imageBuffer)
        .rotate()
        .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 86 })
        .toBuffer();

      const analysis = await analyzeSubjectForCutout(
        previewBuffer.toString('base64'),
        'image/jpeg',
      );

      // Run full-resolution guided alpha matting using Gemini's geometric & color priors
      const cutout = await runGuidedAlphaMatting(imageBuffer, analysis);

      const responsePayload: RemoveBackgroundResponse = {
        cutoutDataUrl: `data:image/png;base64,${cutout.cutoutPngBuffer.toString('base64')}`,
        maskDataUrl: `data:image/png;base64,${cutout.maskPngBuffer.toString('base64')}`,
        originalWidth: cutout.originalWidth,
        originalHeight: cutout.originalHeight,
        outputWidth: cutout.outputWidth,
        outputHeight: cutout.outputHeight,
        processingMs: Date.now() - startedAt,
        analysis: {
          subjectLabel: analysis.subjectLabel,
          category: analysis.category,
          edgeComplexity: analysis.edgeComplexity,
          lightingDirection: analysis.lightingDirection,
          boundingBox: analysis.boundingBox,
          recommendedBackdrops: analysis.recommendedBackdrops,
        },
      };

      res.json(responsePayload);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({
        error: message,
        code: 'PROCESSING_ERROR',
      });
    }
  });

  // Server-side format conversion endpoint (PNG, WebP, JPEG with quality control)
  app.post('/api/export', async (req, res) => {
    try {
      const { imageDataUrl, format = 'png', quality = 92, backgroundHex = '#FFFFFF' } = req.body ?? {};
      if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Valid imageDataUrl is required.' });
        return;
      }

      const base64Part = imageDataUrl.split(',')[1];
      if (!base64Part) {
        res.status(400).json({ error: 'Malformed image data URL.' });
        return;
      }

      const inputBuf = Buffer.from(base64Part, 'base64');
      const clampedQuality = Math.max(50, Math.min(100, Number(quality) || 92));
      const cleanBg = /^#[0-9a-fA-F]{6}$/.test(String(backgroundHex))
        ? String(backgroundHex)
        : '#FFFFFF';

      let outputBuf: Buffer;
      let contentType: string;
      let ext: string;

      if (format === 'webp') {
        outputBuf = await sharp(inputBuf).webp({ quality: clampedQuality, alphaQuality: 100 }).toBuffer();
        contentType = 'image/webp';
        ext = 'webp';
      } else if (format === 'jpeg' || format === 'jpg') {
        outputBuf = await sharp(inputBuf)
          .flatten({ background: cleanBg })
          .jpeg({ quality: clampedQuality, mozjpeg: true })
          .toBuffer();
        contentType = 'image/jpeg';
        ext = 'jpg';
      } else {
        outputBuf = await sharp(inputBuf).png({ compressionLevel: 6 }).toBuffer();
        contentType = 'image/png';
        ext = 'png';
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="cutline-export.${ext}"`);
      res.send(outputBuf);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export conversion failed.';
      res.status(500).json({ error: message });
    }
  });

  // Multer error middleware
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: err.message, code: err.code });
      return;
    }
    if (err) {
      res.status(400).json({ error: err.message, code: 'UPLOAD_ERROR' });
      return;
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cutline server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Cutline server:', err);
  process.exit(1);
});
