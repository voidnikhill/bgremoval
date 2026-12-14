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

export interface Point2D {
  x: number;
  y: number;
}

export interface SubjectAnalysis {
  subjectLabel: string;
  category: SubjectCategory;
  edgeComplexity: EdgeComplexity;
  lightingDirection: string;
  /** [ymin, xmin, ymax, xmax] normalized 0-1000 */
  boundingBox: [number, number, number, number];
  /** Clockwise normalized 0-1000 silhouette polygon points */
  outerContour: Point2D[];
  /** Interior negative-space background holes (normalized 0-1000 polygons) */
  innerHoles: Point2D[][];
  /** Representative sure-foreground sample points (normalized 0-1000) */
  foregroundSeeds: Point2D[];
  /** Representative sure-background sample points (normalized 0-1000) */
  backgroundSeeds: Point2D[];
  recommendedBackdrops: RecommendedBackdrop[];
}

export interface RemoveBackgroundResponse {
  cutoutDataUrl: string;
  maskDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  processingMs: number;
  analysis: {
    subjectLabel: string;
    category: SubjectCategory;
    edgeComplexity: EdgeComplexity;
    lightingDirection: string;
    boundingBox: [number, number, number, number];
    recommendedBackdrops: RecommendedBackdrop[];
  };
}
