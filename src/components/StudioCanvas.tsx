import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Redo2,
  RefreshCw,
  RotateCcw,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SAMPLE_PHOTOS } from '../data/samples';
import type { SamplePhoto } from '../data/samples';
import type {
  BackdropConfig,
  FrameConfig,
  RefineConfig,
  ShadowConfig,
  StudioItem,
  ToolMode,
  ViewMode,
} from '../types/studio';
import {
  applyMagicWand,
  buildRefinedCutoutCanvas,
  computeFrameDimensions,
  loadHtmlImage,
  paintMaskStroke,
  renderCompositeCanvas,
} from '../utils/canvasEngine';

export interface StudioCanvasHandle {
  getCompositeDataUrl: () => string | null;
  resetMask: () => void;
  undo: () => void;
  redo: () => void;
}

interface StudioCanvasProps {
  item: StudioItem | null;
  toolMode: ToolMode;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  brushSize: number;
  brushHardness: number;
  wandTolerance: number;
  backdrop: BackdropConfig;
  onToggleCheckerTheme: () => void;
  shadow: ShadowConfig;
  refine: RefineConfig;
  frame: FrameConfig;
  onFilesSelected: (files: FileList | File[]) => void;
  onSelectSample: (sample: SamplePhoto) => void;
  onRetryCutout: () => void;
  onHistoryChange: (canUndo: boolean, canRedo: boolean, hasEdits: boolean) => void;
}

const MAX_HISTORY = 18;

export const StudioCanvas = forwardRef<StudioCanvasHandle, StudioCanvasProps>(
  function StudioCanvas(
    {
      item,
      toolMode,
      viewMode,
      onChangeViewMode,
      brushSize,
      brushHardness,
      wandTolerance,
      backdrop,
      onToggleCheckerTheme,
      shadow,
      refine,
      frame,
      onFilesSelected,
      onSelectSample,
      onRetryCutout,
      onHistoryChange,
    },
    ref,
  ) {
    const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);

    // Offscreen working canvases
    const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const origImageDataRef = useRef<ImageData | null>(null);
    const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const initialMaskDataRef = useRef<ImageData | null>(null);
    const cutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const customBackdropImgRef = useRef<HTMLImageElement | null>(null);

    // Undo / redo stacks of mask ImageData
    const undoStackRef = useRef<ImageData[]>([]);
    const redoStackRef = useRef<ImageData[]>([]);

    const [canvasReady, setCanvasReady] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [splitPct, setSplitPct] = useState(50);
    const [isDraggingSplit, setIsDraggingSplit] = useState(false);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
    const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

    // Pointer drawing refs
    const isPaintingRef = useRef(false);
    const lastImgPtRef = useRef<{ x: number; y: number } | null>(null);

    const syncHistoryFlags = useCallback(() => {
      const u = undoStackRef.current.length > 0;
      const r = redoStackRef.current.length > 0;
      setCanUndo(u);
      setCanRedo(r);
      onHistoryChange(u, r, u);
    }, [onHistoryChange]);

    // Render current composite / view mode onto the visible display canvas
    const paintDisplayCanvas = useCallback(() => {
      const origC = origCanvasRef.current;
      const maskC = maskCanvasRef.current;
      const displayC = displayCanvasRef.current;
      if (!origC || !maskC || !displayC) return;

      const cutoutC = buildRefinedCutoutCanvas(
        origC,
        maskC,
        refine,
        cutoutCanvasRef.current ?? undefined,
      );
      cutoutCanvasRef.current = cutoutC;

      const compC = renderCompositeCanvas(
        cutoutC,
        backdrop,
        shadow,
        frame,
        customBackdropImgRef.current,
        compositeCanvasRef.current ?? undefined,
      );
      compositeCanvasRef.current = compC;

      const { outW, outH, drawX, drawY, drawW, drawH } = computeFrameDimensions(
        origC.width,
        origC.height,
        frame,
      );

      if (displayC.width !== outW || displayC.height !== outH) {
        displayC.width = outW;
        displayC.height = outH;
      }

      const dCtx = displayC.getContext('2d')!;
      dCtx.clearRect(0, 0, outW, outH);

      if (viewMode === 'original') {
        dCtx.drawImage(origC, drawX, drawY, drawW, drawH);
      } else if (viewMode === 'mask') {
        dCtx.fillStyle = '#09090B';
        dCtx.fillRect(0, 0, outW, outH);
        dCtx.drawImage(maskC, drawX, drawY, drawW, drawH);
      } else if (viewMode === 'split') {
        // Right side: result composite
        dCtx.drawImage(compC, 0, 0);
        // Left side clipped: original image
        const splitX = Math.round((splitPct / 100) * outW);
        dCtx.save();
        dCtx.beginPath();
        dCtx.rect(0, 0, splitX, outH);
        dCtx.clip();
        dCtx.clearRect(0, 0, splitX, outH);
        dCtx.fillStyle = '#141416';
        dCtx.fillRect(0, 0, splitX, outH);
        dCtx.drawImage(origC, drawX, drawY, drawW, drawH);
        dCtx.restore();
      } else {
        dCtx.drawImage(compC, 0, 0);
      }
    }, [backdrop, frame, refine, shadow, splitPct, viewMode]);

    // Load custom backdrop image if selected
    useEffect(() => {
      let cancelled = false;
      if (backdrop.mode === 'image' && backdrop.customImageUrl) {
        loadHtmlImage(backdrop.customImageUrl)
          .then((img) => {
            if (!cancelled) {
              customBackdropImgRef.current = img;
              paintDisplayCanvas();
            }
          })
          .catch(() => {
            if (!cancelled) {
              customBackdropImgRef.current = null;
            }
          });
      } else {
        customBackdropImgRef.current = null;
      }
      return () => {
        cancelled = true;
      };
    }, [backdrop.mode, backdrop.customImageUrl, paintDisplayCanvas]);

    // Load original + mask whenever item result changes
    useEffect(() => {
      let cancelled = false;
      setCanvasReady(false);
      undoStackRef.current = [];
      redoStackRef.current = [];
      syncHistoryFlags();
      setZoom(1);

      if (!item || !item.cutoutDataUrl || !item.maskDataUrl) {
        origCanvasRef.current = null;
        maskCanvasRef.current = null;
        origImageDataRef.current = null;
        initialMaskDataRef.current = null;
        return;
      }

      Promise.all([loadHtmlImage(item.sourceUrl), loadHtmlImage(item.maskDataUrl)])
        .then(([origImg, maskImg]) => {
          if (cancelled) return;
          const w = maskImg.naturalWidth || origImg.naturalWidth;
          const h = maskImg.naturalHeight || origImg.naturalHeight;

          const origC = document.createElement('canvas');
          origC.width = w;
          origC.height = h;
          const origCtx = origC.getContext('2d', { willReadFrequently: true })!;
          origCtx.drawImage(origImg, 0, 0, w, h);

          const maskC = document.createElement('canvas');
          maskC.width = w;
          maskC.height = h;
          const maskCtx = maskC.getContext('2d', { willReadFrequently: true })!;
          maskCtx.drawImage(maskImg, 0, 0, w, h);

          origCanvasRef.current = origC;
          origImageDataRef.current = origCtx.getImageData(0, 0, w, h);
          maskCanvasRef.current = maskC;
          initialMaskDataRef.current = maskCtx.getImageData(0, 0, w, h);
          setCanvasReady(true);
        })
        .catch(() => {
          if (!cancelled) setCanvasReady(false);
        });

      return () => {
        cancelled = true;
      };
    }, [item?.id, item?.cutoutDataUrl, item?.maskDataUrl, item?.sourceUrl, syncHistoryFlags]);

    // Repaint whenever visual parameters change
    useEffect(() => {
      if (canvasReady) {
        paintDisplayCanvas();
      }
    }, [canvasReady, paintDisplayCanvas]);

    const pushUndoSnapshot = useCallback(() => {
      const maskC = maskCanvasRef.current;
      if (!maskC) return;
      const ctx = maskC.getContext('2d', { willReadFrequently: true })!;
      const snap = ctx.getImageData(0, 0, maskC.width, maskC.height);
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > MAX_HISTORY) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      syncHistoryFlags();
    }, [syncHistoryFlags]);

    const handleUndo = useCallback(() => {
      const maskC = maskCanvasRef.current;
      if (!maskC || undoStackRef.current.length === 0) return;
      const ctx = maskC.getContext('2d', { willReadFrequently: true })!;
      const currentSnap = ctx.getImageData(0, 0, maskC.width, maskC.height);
      const prevSnap = undoStackRef.current.pop()!;
      redoStackRef.current.push(currentSnap);
      ctx.putImageData(prevSnap, 0, 0);
      syncHistoryFlags();
      paintDisplayCanvas();
    }, [paintDisplayCanvas, syncHistoryFlags]);

    const handleRedo = useCallback(() => {
      const maskC = maskCanvasRef.current;
      if (!maskC || redoStackRef.current.length === 0) return;
      const ctx = maskC.getContext('2d', { willReadFrequently: true })!;
      const currentSnap = ctx.getImageData(0, 0, maskC.width, maskC.height);
      const nextSnap = redoStackRef.current.pop()!;
      undoStackRef.current.push(currentSnap);
      ctx.putImageData(nextSnap, 0, 0);
      syncHistoryFlags();
      paintDisplayCanvas();
    }, [paintDisplayCanvas, syncHistoryFlags]);

    const handleResetMask = useCallback(() => {
      const maskC = maskCanvasRef.current;
      const init = initialMaskDataRef.current;
      if (!maskC || !init) return;
      pushUndoSnapshot();
      const ctx = maskC.getContext('2d', { willReadFrequently: true })!;
      ctx.putImageData(init, 0, 0);
      paintDisplayCanvas();
    }, [paintDisplayCanvas, pushUndoSnapshot]);

    useImperativeHandle(
      ref,
      () => ({
        getCompositeDataUrl: () => {
          if (!compositeCanvasRef.current) return item?.cutoutDataUrl ?? null;
          paintDisplayCanvas();
          return compositeCanvasRef.current.toDataURL('image/png');
        },
        resetMask: handleResetMask,
        undo: handleUndo,
        redo: handleRedo,
      }),
      [handleRedo, handleResetMask, handleUndo, item?.cutoutDataUrl, paintDisplayCanvas],
    );

    // Map client pointer event to source mask coordinates
    const pointerToMaskCoords = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
        const displayC = displayCanvasRef.current;
        const origC = origCanvasRef.current;
        if (!displayC || !origC) return null;
        const rect = displayC.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;

        const { outW, outH, drawX, drawY, drawW, drawH } = computeFrameDimensions(
          origC.width,
          origC.height,
          frame,
        );

        const canvasX = ((e.clientX - rect.left) / rect.width) * outW;
        const canvasY = ((e.clientY - rect.top) / rect.height) * outH;

        const maskX = ((canvasX - drawX) / drawW) * origC.width;
        const maskY = ((canvasY - drawY) / drawH) * origC.height;
        return { x: maskX, y: maskY };
      },
      [frame],
    );

    const isBrushTool = toolMode === 'erase' || toolMode === 'restore';
    const isWandTool = toolMode === 'wand-erase' || toolMode === 'wand-restore';

    const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!canvasReady || item?.status !== 'done') return;

      if (viewMode === 'split' && toolMode === 'inspect') {
        const rect = e.currentTarget.getBoundingClientRect();
        const pct = Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
        setSplitPct(pct);
        setIsDraggingSplit(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      const pt = pointerToMaskCoords(e);
      if (!pt) return;

      if (isWandTool) {
        const origData = origImageDataRef.current;
        const maskC = maskCanvasRef.current;
        if (!origData || !maskC) return;
        pushUndoSnapshot();
        const mCtx = maskC.getContext('2d', { willReadFrequently: true })!;
        applyMagicWand(origData, mCtx, pt.x, pt.y, wandTolerance, toolMode);
        paintDisplayCanvas();
        return;
      }

      if (isBrushTool) {
        const maskC = maskCanvasRef.current;
        if (!maskC) return;
        pushUndoSnapshot();
        isPaintingRef.current = true;
        lastImgPtRef.current = pt;
        e.currentTarget.setPointerCapture(e.pointerId);
        const mCtx = maskC.getContext('2d', { willReadFrequently: true })!;
        const scaledRadius = Math.max(2, (brushSize / 2) * (maskC.width / 800));
        paintMaskStroke(
          mCtx,
          pt.x,
          pt.y,
          pt.x,
          pt.y,
          scaledRadius,
          brushHardness / 100,
          toolMode,
        );
        paintDisplayCanvas();
      }
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });

      if (isDraggingSplit) {
        const pct = Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
        setSplitPct(pct);
        return;
      }

      if (isPaintingRef.current && isBrushTool) {
        const pt = pointerToMaskCoords(e);
        const last = lastImgPtRef.current;
        const maskC = maskCanvasRef.current;
        if (!pt || !last || !maskC) return;

        const mCtx = maskC.getContext('2d', { willReadFrequently: true })!;
        const scaledRadius = Math.max(2, (brushSize / 2) * (maskC.width / 800));
        paintMaskStroke(
          mCtx,
          last.x,
          last.y,
          pt.x,
          pt.y,
          scaledRadius,
          brushHardness / 100,
          toolMode,
        );
        lastImgPtRef.current = pt;
        paintDisplayCanvas();
      }
    };

    const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (isDraggingSplit) {
        setIsDraggingSplit(false);
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (isPaintingRef.current) {
        isPaintingRef.current = false;
        lastImgPtRef.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    };

    const handleDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingFile(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingFile(false);
    };

    const handleDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingFile(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        onFilesSelected(e.dataTransfer.files);
      }
    };

    // Compute visible brush ring diameter scaled to displayed canvas CSS width
    const getDisplayedBrushDiameter = (): number => {
      const displayC = displayCanvasRef.current;
      const origC = origCanvasRef.current;
      if (!displayC || !origC) return brushSize;
      const rect = displayC.getBoundingClientRect();
      if (rect.width === 0) return brushSize;
      const { outW, drawW } = computeFrameDimensions(origC.width, origC.height, frame);
      const maskToDisplayScale = (drawW / origC.width) * (rect.width / outW);
      const scaledRadius = Math.max(2, (brushSize / 2) * (origC.width / 800));
      return Math.max(8, scaledRadius * 2 * maskToDisplayScale);
    };

    // Empty State — Architectural Hero Dropzone + Instant Sample Strip
    if (!item) {
      return (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="flex-1 flex flex-col justify-between bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-6 sm:p-10 min-h-[640px]"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#52525B] tracking-wide mb-3">
              Server-side Gemini vision · Guided full-resolution alpha matting
            </p>
            <h1 className="font-display text-3xl sm:text-[42px] font-bold tracking-tight text-[#18181B] leading-[1.1] [text-wrap:balance]">
              Remove backgrounds with studio-grade edge precision.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[#52525B] max-w-xl">
              Upload any product, portrait, or object photo to extract a clean transparent PNG.
              Refine edges with erase, restore, and magic wand tools, then composite onto studio
              backdrops or export in bulk.
            </p>
          </div>

          {/* Primary Dropzone */}
          <label
            className={`mt-8 flex flex-col items-center justify-center text-center border-2 border-dashed rounded-xl px-6 py-12 transition-colors duration-150 cursor-pointer ${
              isDraggingFile
                ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                : 'border-[#D4D4D8] bg-[#FAFAF8] hover:border-[#A1A1AA] hover:bg-[#F4F4F0]'
            }`}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onFilesSelected(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <div className="w-12 h-12 rounded-xl bg-[#18181B] text-white flex items-center justify-center mb-4">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold text-[#18181B]">
              Drop an image here, or browse files
            </span>
            <span className="mt-1.5 text-sm text-[#52525B]">
              Supports PNG, JPG, WebP, AVIF up to 15 MB · Paste with Ctrl+V · Drop multiple files
              for batch queue
            </span>
          </label>

          {/* Instant 1-Click Sample Strip */}
          <div className="mt-8 pt-6 border-t border-[#ECECE8]">
            <div className="flex items-center justify-between gap-4 mb-4">
              <span className="text-sm font-semibold text-[#18181B]">
                Or test immediately with studio photography
              </span>
              <span className="text-xs text-[#71717A] font-mono tabular-nums">
                4 curated subjects
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onSelectSample(sample)}
                  className="group text-left rounded-lg overflow-hidden border border-[#E4E4E7] bg-[#FAFAF8] hover:border-[#18181B] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]">
                    {!failedThumbs[sample.id] ? (
                      <img
                        src={sample.url}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbs((prev) => ({ ...prev, [sample.id]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[#52525B] px-3 text-center">
                        {sample.title}
                      </div>
                    )}
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-xs font-semibold text-[#18181B] truncate">
                      {sample.title}
                    </div>
                    <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                      {sample.category} · {sample.challenge}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    const viewModes: { id: ViewMode; label: string }[] = [
      { id: 'result', label: 'Result' },
      { id: 'split', label: 'Split' },
      { id: 'original', label: 'Original' },
      { id: 'mask', label: 'Alpha Mask' },
    ];

    const brushDiameterPx = getDisplayedBrushDiameter();

    return (
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="flex-1 flex flex-col bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden min-h-[640px]"
      >
        {/* Top Canvas Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[#E4E4E7] bg-[#FAFAF8]">
          {/* Segmented View Mode Tabs */}
          <div
            role="tablist"
            aria-label="Canvas inspection mode"
            className="inline-flex items-center gap-1 p-1 bg-[#ECECE8] rounded-lg"
          >
            {viewModes.map((vm) => (
              <button
                key={vm.id}
                type="button"
                role="tab"
                aria-selected={viewMode === vm.id}
                onClick={() => onChangeViewMode(vm.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === vm.id
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {vm.label}
              </button>
            ))}
          </div>

          {/* Right Canvas Utility Controls */}
          <div className="flex items-center gap-2">
            {/* Undo / Redo / Reset Mask */}
            <div className="flex items-center gap-1 pr-2 border-r border-[#E4E4E7]">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title="Undo mask edit"
                aria-label="Undo mask edit"
                className="p-1.5 rounded-md text-[#18181B] hover:bg-[#ECECE8] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                title="Redo mask edit"
                aria-label="Redo mask edit"
                className="p-1.5 rounded-md text-[#18181B] hover:bg-[#ECECE8] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetMask}
                disabled={!canUndo}
                title="Reset manual mask edits"
                aria-label="Reset manual mask edits"
                className="p-1.5 rounded-md text-[#18181B] hover:bg-[#ECECE8] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Checkerboard Tone Toggle */}
            {backdrop.mode === 'transparent' && (
              <button
                type="button"
                onClick={onToggleCheckerTheme}
                className="px-2.5 py-1 text-xs font-medium text-[#52525B] hover:text-[#18181B] bg-[#FFFFFF] border border-[#E4E4E7] rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                Grid: {backdrop.checkerTheme === 'dark' ? 'Dark' : 'Light'}
              </button>
            )}

            {/* Zoom Controls */}
            <div className="flex items-center gap-1 pl-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out"
                className="p-1.5 rounded-md text-[#18181B] hover:bg-[#ECECE8] transition-colors cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-[#52525B] w-11 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in"
                className="p-1.5 rounded-md text-[#18181B] hover:bg-[#ECECE8] transition-colors cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="Reset zoom to fit"
                aria-label="Reset zoom to fit"
                className="p-1.5 rounded-md text-[#52525B] hover:text-[#18181B] hover:bg-[#ECECE8] transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Stage Viewport */}
        <div
          ref={stageRef}
          className={`relative flex-1 flex items-center justify-center overflow-auto p-6 sm:p-8 select-none ${
            backdrop.checkerTheme === 'dark' ? 'bg-[#141416]' : 'bg-[#EFEFED]'
          }`}
        >
          {/* Drop overlay when dragging a new file over the stage */}
          {isDraggingFile && (
            <div className="absolute inset-4 z-30 rounded-xl border-2 border-dashed border-[#1D4ED8] bg-[#18181B]/85 backdrop-blur-xs flex flex-col items-center justify-center text-white pointer-events-none">
              <Upload className="w-8 h-8 mb-2" />
              <p className="text-sm font-semibold">Release to remove background</p>
            </div>
          )}

          {/* Processing Overlay */}
          {item.status === 'processing' && (
            <div className="relative flex flex-col items-center justify-center max-w-full">
              <img
                src={item.sourceUrl}
                alt={item.name}
                referrerPolicy="no-referrer"
                className="max-h-[520px] max-w-full rounded-lg opacity-45 blur-[2px] object-contain"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                <div className="bg-[#18181B]/90 text-white px-5 py-4 rounded-xl border border-white/10 shadow-lg max-w-sm">
                  <div className="flex items-center justify-center gap-2.5 text-sm font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
                    <span>Extracting foreground cutout</span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                    Mapping subject contour with Gemini vision and running full-resolution guided
                    alpha matting.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Error State — Transparent Error Propagation */}
          {item.status === 'error' && (
            <div className="max-w-md w-full bg-[#FFFFFF] border border-[#FECACA] rounded-xl p-6 text-left shadow-sm">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    Background removal failed
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#52525B] break-words">
                    {item.error || 'An unexpected error occurred while processing this image.'}
                  </p>
                  <div className="mt-4 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onRetryCutout}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Cutout</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Active Interactive Canvas */}
          {item.status === 'done' && (
            <div
              className="relative inline-flex items-center justify-center transition-transform duration-150 ease-out"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            >
              <div
                className={`relative rounded-lg overflow-hidden shadow-xl ring-1 ring-black/20 ${
                  backdrop.mode === 'transparent'
                    ? backdrop.checkerTheme === 'dark'
                      ? 'checkerboard-dark'
                      : 'checkerboard-light'
                    : ''
                }`}
              >
                <canvas
                  ref={displayCanvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerLeave={() => setCursorPos(null)}
                  className={`block max-h-[540px] max-w-full w-auto h-auto touch-none ${
                    isBrushTool
                      ? 'cursor-none'
                      : isWandTool
                        ? 'cursor-crosshair'
                        : viewMode === 'split'
                          ? 'cursor-ew-resize'
                          : 'cursor-default'
                  }`}
                />

                {/* Split View Vertical Divider Handle */}
                {viewMode === 'split' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 z-10"
                    style={{ left: `${splitPct}%` }}
                  >
                    <div className="w-[2px] h-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] -translate-x-1/2" />
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-[#18181B] shadow-md flex items-center justify-center text-[11px] font-bold border border-black/10">
                      ↔
                    </div>
                  </div>
                )}

                {/* Brush Ring Indicator */}
                {isBrushTool && cursorPos && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-20 rounded-full border-2 shadow-sm"
                    style={{
                      width: `${brushDiameterPx}px`,
                      height: `${brushDiameterPx}px`,
                      left: `${cursorPos.x - brushDiameterPx / 2}px`,
                      top: `${cursorPos.y - brushDiameterPx / 2}px`,
                      borderColor: toolMode === 'erase' ? '#EF4444' : '#22C55E',
                      backgroundColor:
                        toolMode === 'erase'
                          ? 'rgba(239, 68, 68, 0.14)'
                          : 'rgba(34, 197, 94, 0.14)',
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Unboxed Metadata Strip (Zero-Pill Discipline) */}
        <div className="px-4 py-2.5 border-t border-[#E4E4E7] bg-[#FAFAF8] flex flex-wrap items-center justify-between gap-3 text-xs text-[#52525B]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold text-[#18181B] truncate max-w-[220px]">
              {item.analysis?.subjectLabel || item.name}
            </span>
            {item.outputWidth && item.outputHeight && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {item.outputWidth} × {item.outputHeight} px
                </span>
              </>
            )}
            {item.processingMs !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {(item.processingMs / 1000).toFixed(2)} s
                </span>
              </>
            )}
            {item.analysis?.edgeComplexity && (
              <>
                <span aria-hidden="true">·</span>
                <span className="capitalize">
                  {item.analysis.edgeComplexity.replace('-', ' ')} edge matting
                </span>
              </>
            )}
          </div>

          <div className="text-[11px] text-[#71717A] whitespace-nowrap shrink-0">
            {toolMode === 'erase' && 'Drag on canvas to erase stray background'}
            {toolMode === 'restore' && 'Drag on canvas to restore missing subject areas'}
            {toolMode === 'wand-erase' && 'Click any color pocket to flood-erase'}
            {toolMode === 'wand-restore' && 'Click any color pocket to flood-restore'}
            {toolMode === 'inspect' &&
              (viewMode === 'split'
                ? 'Drag horizontally to compare original and cutout'
                : 'Select a brush or wand in the Refine panel to edit the mask')}
          </div>
        </div>
      </div>
    );
  },
);
