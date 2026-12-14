import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { SubjectAnalysis } from './types.ts';

export class GeminiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
      503,
      'MISSING_API_KEY',
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

const pointSchema = {
  type: Type.OBJECT,
  properties: {
    x: {
      type: Type.INTEGER,
      description: 'Horizontal coordinate normalized to 0-1000 (left=0, right=1000).',
    },
    y: {
      type: Type.INTEGER,
      description: 'Vertical coordinate normalized to 0-1000 (top=0, bottom=1000).',
    },
  },
  required: ['x', 'y'],
};

const analysisSchema = {
  type: Type.OBJECT,
  properties: {
    subjectLabel: {
      type: Type.STRING,
      description: 'Short natural title of the main foreground subject (2-5 words).',
    },
    category: {
      type: Type.STRING,
      enum: ['product', 'portrait', 'botanical', 'object', 'animal', 'vehicle', 'graphic'],
      description: 'Primary visual category of the subject.',
    },
    edgeComplexity: {
      type: Type.STRING,
      enum: ['crisp', 'soft', 'fine-detail'],
      description:
        'crisp for hard objects/products, soft for fabrics/blur, fine-detail for hair/fur/foliage/stems.',
    },
    lightingDirection: {
      type: Type.STRING,
      description: 'Concise description of the key light direction on the subject.',
    },
    boundingBox: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
      description:
        'Tight bounding box [ymin, xmin, ymax, xmax] in 0-1000 normalized coordinates around the primary foreground subject only (exclude tables, pedestals, floors, walls).',
    },
    outerContour: {
      type: Type.ARRAY,
      items: pointSchema,
      description:
        '28 to 44 clockwise boundary points tightly tracing the outer silhouette of the primary foreground subject in 0-1000 coordinates. Do not include the supporting table, concrete block, or background shadow.',
    },
    innerHoles: {
      type: Type.ARRAY,
      items: {
        type: Type.ARRAY,
        items: pointSchema,
      },
      description:
        'Zero or more closed polygons (each 6-14 points in 0-1000 coordinates) tracing empty background holes completely or mostly enclosed inside the subject silhouette (e.g., the open arch inside a headphone headband, handle loops, gaps between arms and torso). Leave empty if there are no clear interior background holes.',
    },
    foregroundSeeds: {
      type: Type.ARRAY,
      items: pointSchema,
      description:
        '10 to 14 points strictly INSIDE the foreground subject covering every distinct color/material zone (e.g., skin, hair, dark clothing, light shirt, metallic surfaces, sole, leaves, vase body).',
    },
    backgroundSeeds: {
      type: Type.ARRAY,
      items: pointSchema,
      description:
        '10 to 14 points strictly in the BACKGROUND covering every distinct background zone: upper/side wall, window, tabletop or pedestal surface directly below the subject, cast shadows on the surface, and any interior holes.',
    },
    recommendedBackdrops: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Short 2-word studio backdrop name.' },
          hex: { type: Type.STRING, description: '6-digit hex color like #F2EFE9.' },
        },
        required: ['name', 'hex'],
      },
      description: 'Exactly 3 tasteful studio backdrop colors that complement this subject.',
    },
  },
  required: [
    'subjectLabel',
    'category',
    'edgeComplexity',
    'lightingDirection',
    'boundingBox',
    'outerContour',
    'innerHoles',
    'foregroundSeeds',
    'backgroundSeeds',
    'recommendedBackdrops',
  ],
};

function clampCoord(v: number): number {
  if (!Number.isFinite(v)) return 500;
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function classifyGeminiError(err: unknown): GeminiServiceError {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('unauthenticated')
  ) {
    return new GeminiServiceError(
      'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
      403,
      'API_KEY_INVALID',
    );
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new GeminiServiceError(
      'Gemini API rate limit reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
      429,
      'RATE_LIMITED',
    );
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return new GeminiServiceError(
      'The configured vision model was not found. Please retry shortly.',
      502,
      'MODEL_NOT_FOUND',
    );
  }

  return new GeminiServiceError(
    `Background analysis failed: ${message}`,
    502,
    'UPSTREAM_ERROR',
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function analyzeSubjectForCutout(
  previewBase64: string,
  mimeType: string,
): Promise<SubjectAnalysis> {
  const ai = getGeminiClient();

  const prompt = [
    'You are a precision computer-vision segmentation system preparing geometric priors for alpha matting.',
    'Analyze this image and identify the single primary foreground subject (or cohesive foreground subject group, such as a vase together with its flowers/stems, or a person with their clothing and hair).',
    'CRITICAL ACCURACY RULES:',
    '1. Exclude tables, concrete blocks, pedestals, wooden desks, floors, walls, windows, and cast ground shadows from the foreground boundingBox and outerContour.',
    '2. Trace outerContour clockwise with 28-44 tightly spaced points right along the true silhouette boundary of the subject.',
    '3. If the subject encloses a clear background hole (such as the open space under a headphone headband arch, inside a mug handle, or between bent arms and waist), trace each enclosed hole accurately in innerHoles.',
    '4. Place foregroundSeeds strictly inside EVERY distinct colored part of the subject (for example, both a white undershirt and a dark jacket, both skin and dark hair, both cream mesh and slate suede).',
    '5. Place backgroundSeeds in EVERY distinct background surface: left/right walls, bright windows, the tabletop/pedestal directly beneath the subject, and inside any enclosed holes.',
    '6. Set edgeComplexity to "fine-detail" for portraits with hair, animals with fur, or plants/foliage with thin stems; "crisp" for hard-edged products/objects; "soft" otherwise.',
    'Return valid JSON matching the schema.',
  ].join('\n');

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: previewBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: analysisSchema,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini vision analysis.');
      }

      const parsed = JSON.parse(rawText) as SubjectAnalysis;

      const bbox: [number, number, number, number] =
        Array.isArray(parsed.boundingBox) && parsed.boundingBox.length === 4
          ? [
              clampCoord(parsed.boundingBox[0]),
              clampCoord(parsed.boundingBox[1]),
              clampCoord(parsed.boundingBox[2]),
              clampCoord(parsed.boundingBox[3]),
            ]
          : [100, 100, 900, 900];

      const outerContour = Array.isArray(parsed.outerContour)
        ? parsed.outerContour
            .filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number')
            .map((p) => ({ x: clampCoord(p.x), y: clampCoord(p.y) }))
        : [];

      const innerHoles = Array.isArray(parsed.innerHoles)
        ? parsed.innerHoles
            .filter((poly) => Array.isArray(poly) && poly.length >= 3)
            .map((poly) =>
              poly
                .filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number')
                .map((p) => ({ x: clampCoord(p.x), y: clampCoord(p.y) })),
            )
            .filter((poly) => poly.length >= 3)
        : [];

      const foregroundSeeds = Array.isArray(parsed.foregroundSeeds)
        ? parsed.foregroundSeeds
            .filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number')
            .map((p) => ({ x: clampCoord(p.x), y: clampCoord(p.y) }))
        : [];

      const backgroundSeeds = Array.isArray(parsed.backgroundSeeds)
        ? parsed.backgroundSeeds
            .filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number')
            .map((p) => ({ x: clampCoord(p.x), y: clampCoord(p.y) }))
        : [];

      const recommendedBackdrops =
        Array.isArray(parsed.recommendedBackdrops) && parsed.recommendedBackdrops.length > 0
          ? parsed.recommendedBackdrops.slice(0, 3).map((b) => ({
              name: String(b.name || 'Studio Neutral').slice(0, 32),
              hex: /^#[0-9a-fA-F]{6}$/.test(String(b.hex || '')) ? String(b.hex) : '#F3F2EE',
            }))
          : [
              { name: 'Warm Paper', hex: '#F3F1EC' },
              { name: 'Cool Studio', hex: '#E8EDF2' },
              { name: 'Deep Slate', hex: '#1E242B' },
            ];

      return {
        subjectLabel: String(parsed.subjectLabel || 'Foreground Subject').slice(0, 60),
        category: parsed.category || 'object',
        edgeComplexity: parsed.edgeComplexity || 'crisp',
        lightingDirection: String(parsed.lightingDirection || 'Balanced studio light').slice(0, 80),
        boundingBox: bbox,
        outerContour,
        innerHoles,
        foregroundSeeds,
        backgroundSeeds,
        recommendedBackdrops,
      };
    } catch (err) {
      lastError = err;
      const classified = classifyGeminiError(err);
      // Only retry transient server/rate errors
      if (classified.statusCode === 403 || classified.code === 'MISSING_API_KEY') {
        throw classified;
      }
      if (attempt < 2) {
        await sleep(450 * (attempt + 1));
      }
    }
  }

  throw classifyGeminiError(lastError);
}
