export type SubjectCategory =
  | 'product'
  | 'portrait'
  | 'botanical'
  | 'object'
  | 'animal'
  | 'vehicle'
  | 'graphic';

export type EdgeComplexity = 'crisp' | 'soft' | 'fine-detail';

export interface RecommendedBackdrop {
  name: string;
  hex: string;
}

export interface SubjectAnalysisSummary {
  subjectLabel: string;
  category: SubjectCategory;
  edgeComplexity: EdgeComplexity;
  lightingDirection: string;
  boundingBox: [number, number, number, number];
  recommendedBackdrops: RecommendedBackdrop[];
}

export interface RemoveBackgroundApiResult {
  cutoutDataUrl: string;
  maskDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  processingMs: number;
  analysis: SubjectAnalysisSummary;
}

export type ItemStatus = 'idle' | 'processing' | 'done' | 'error';

export interface StudioItem {
  id: string;
  name: string;
  sourceUrl: string;
  file?: File;
  fileSizeBytes?: number;
  status: ItemStatus;
  error?: string;
  cutoutDataUrl?: string;
  maskDataUrl?: string;
  originalWidth?: number;
  originalHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  processingMs?: number;
  analysis?: SubjectAnalysisSummary;
}

export type BackdropMode = 'transparent' | 'solid' | 'gradient' | 'image';

export interface BackdropConfig {
  mode: BackdropMode;
  solidColor: string;
  gradientCss: string;
  gradientStops: [string, string];
  gradientAngle: number;
  customImageUrl: string | null;
  checkerTheme: 'dark' | 'light';
}

export interface ShadowConfig {
  enabled: boolean;
  blur: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
}

export interface RefineConfig {
  edgeFeather: number;
  edgeShift: number;
  alphaContrast: number;
}

export type AspectPreset = 'original' | '1:1' | '4:5' | '3:4' | '16:9';

export interface FrameConfig {
  aspect: AspectPreset;
  paddingPct: number;
}

export type ToolMode = 'inspect' | 'erase' | 'restore' | 'wand-erase' | 'wand-restore';
export type ViewMode = 'result' | 'split' | 'original' | 'mask';
export type ActiveTab = 'studio' | 'batch' | 'samples' | 'api';
export type InspectorTab = 'refine' | 'backdrop' | 'export';
export type ExportFormat = 'png' | 'webp' | 'jpeg';
