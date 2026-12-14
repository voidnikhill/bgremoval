import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { ApiDocsView } from './components/ApiDocsView';
import { BatchWorkspace } from './components/BatchWorkspace';
import { InspectorPanel } from './components/InspectorPanel';
import { SamplesShowcase } from './components/SamplesShowcase';
import { StudioCanvas } from './components/StudioCanvas';
import type { StudioCanvasHandle } from './components/StudioCanvas';
import { TopBar } from './components/TopBar';
import { STUDIO_GRADIENTS } from './data/samples';
import type { SamplePhoto } from './data/samples';
import type {
  ActiveTab,
  BackdropConfig,
  ExportFormat,
  FrameConfig,
  InspectorTab,
  RefineConfig,
  RemoveBackgroundApiResult,
  ShadowConfig,
  StudioItem,
  ToolMode,
  ViewMode,
} from './types/studio';

function createItemId(): string {
  return `cut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function callRemoveBackgroundApi(item: StudioItem): Promise<RemoveBackgroundApiResult> {
  const formData = new FormData();

  if (item.file) {
    formData.append('image', item.file, item.name);
  } else {
    const srcResp = await fetch(item.sourceUrl);
    if (!srcResp.ok) {
      throw new Error('Could not load source image for background removal.');
    }
    const blob = await srcResp.blob();
    const ext = blob.type.includes('png') ? 'png' : 'jpg';
    formData.append('image', blob, `${item.name.replace(/\.[^.]+$/, '')}.${ext}`);
  }

  const response = await fetch('/api/remove-background', {
    method: 'POST',
    body: formData,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string'
        ? payload.error
        : `Server returned status ${response.status}`,
    );
  }

  return payload as RemoveBackgroundApiResult;
}

export default function App() {
  const hiddenFileInputRef = useRef<HTMLInputElement | null>(null);
  const studioCanvasRef = useRef<StudioCanvasHandle | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [items, setItems] = useState<StudioItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [lastApiResponse, setLastApiResponse] = useState<RemoveBackgroundApiResult | null>(null);
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);

  // Studio controls state
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('refine');
  const [toolMode, setToolMode] = useState<ToolMode>('inspect');
  const [viewMode, setViewMode] = useState<ViewMode>('result');
  const [brushSize, setBrushSize] = useState(44);
  const [brushHardness, setBrushHardness] = useState(72);
  const [wandTolerance, setWandTolerance] = useState(18);
  const [hasMaskEdits, setHasMaskEdits] = useState(false);

  const [refine, setRefine] = useState<RefineConfig>({
    edgeFeather: 0,
    edgeShift: 0,
    alphaContrast: 0,
  });

  const [backdrop, setBackdrop] = useState<BackdropConfig>({
    mode: 'transparent',
    solidColor: '#FFFFFF',
    gradientCss: STUDIO_GRADIENTS[0].css,
    gradientStops: STUDIO_GRADIENTS[0].stops,
    gradientAngle: STUDIO_GRADIENTS[0].angle,
    customImageUrl: null,
    checkerTheme: 'dark',
  });

  const [shadow, setShadow] = useState<ShadowConfig>({
    enabled: false,
    blur: 28,
    offsetX: 0,
    offsetY: 16,
    opacity: 26,
  });

  const [frame, setFrame] = useState<FrameConfig>({
    aspect: 'original',
    paddingPct: 0,
  });

  const activeItem = items.find((i) => i.id === activeItemId) ?? null;

  const processItemById = useCallback(async (targetItem: StudioItem) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === targetItem.id ? { ...it, status: 'processing', error: undefined } : it,
      ),
    );

    try {
      const result = await callRemoveBackgroundApi(targetItem);
      setLastApiResponse(result);
      setItems((prev) =>
        prev.map((it) =>
          it.id === targetItem.id
            ? {
                ...it,
                status: 'done',
                error: undefined,
                cutoutDataUrl: result.cutoutDataUrl,
                maskDataUrl: result.maskDataUrl,
                originalWidth: result.originalWidth,
                originalHeight: result.originalHeight,
                outputWidth: result.outputWidth,
                outputHeight: result.outputHeight,
                processingMs: result.processingMs,
                analysis: result.analysis,
              }
            : it,
        ),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Background removal failed.';
      setItems((prev) =>
        prev.map((it) =>
          it.id === targetItem.id ? { ...it, status: 'error', error: message } : it,
        ),
      );
    }
  }, []);

  const handleFilesSelected = useCallback(
    (fileList: FileList | File[], autoJumpToBatchIfMulti = true) => {
      const validFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (validFiles.length === 0) return;

      const created: StudioItem[] = validFiles.map((file) => ({
        id: createItemId(),
        name: file.name,
        sourceUrl: URL.createObjectURL(file),
        file,
        fileSizeBytes: file.size,
        status: 'idle',
      }));

      setItems((prev) => [...created, ...prev]);

      if (created.length === 1) {
        const single = created[0];
        setActiveItemId(single.id);
        setActiveTab('studio');
        setViewMode('result');
        setToolMode('inspect');
        setRefine({ edgeFeather: 0, edgeShift: 0, alphaContrast: 0 });
        void processItemById(single);
      } else {
        setActiveItemId((curr) => curr ?? created[0].id);
        if (autoJumpToBatchIfMulti) {
          setActiveTab('batch');
        }
      }
    },
    [processItemById],
  );

  const handleSelectSample = useCallback(
    (sample: SamplePhoto) => {
      const item: StudioItem = {
        id: createItemId(),
        name: `${sample.title}.jpg`,
        sourceUrl: sample.url,
        status: 'idle',
      };
      setItems((prev) => [item, ...prev]);
      setActiveItemId(item.id);
      setActiveTab('studio');
      setViewMode('result');
      setToolMode('inspect');
      setRefine({ edgeFeather: 0, edgeShift: 0, alphaContrast: 0 });
      void processItemById(item);
    },
    [processItemById],
  );

  const handleProcessAllPending = useCallback(async () => {
    const pending = items.filter((i) => i.status === 'idle' || i.status === 'error');
    if (pending.length === 0 || isProcessingBatch) return;
    setIsProcessingBatch(true);
    try {
      for (const item of pending) {
        await processItemById(item);
      }
    } finally {
      setIsProcessingBatch(false);
    }
  }, [isProcessingBatch, items, processItemById]);

  const handleDownloadStudio = useCallback(
    async (format: ExportFormat, quality: number) => {
      if (!activeItem) return;
      const dataUrl = studioCanvasRef.current?.getCompositeDataUrl() ?? activeItem.cutoutDataUrl;
      if (!dataUrl) return;

      const baseName = activeItem.name.replace(/\.[^.]+$/, '') || 'cutline-export';

      if (format === 'png') {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `${baseName}-cutout.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      // Use server-side sharp encoder for WebP and MozJPEG
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          format,
          quality,
          backgroundHex: backdrop.mode === 'solid' ? backdrop.solidColor : '#FFFFFF',
        }),
      });

      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}-cutout.${format === 'jpeg' ? 'jpg' : format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    [activeItem, backdrop.mode, backdrop.solidColor],
  );

  const handleCopyPng = useCallback(async (): Promise<boolean> => {
    const dataUrl = studioCanvasRef.current?.getCompositeDataUrl() ?? activeItem?.cutoutDataUrl;
    if (!dataUrl || !navigator.clipboard?.write) return false;
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }, [activeItem?.cutoutDataUrl]);

  const handleDownloadBatchItem = useCallback((item: StudioItem) => {
    if (!item.cutoutDataUrl) return;
    const baseName = item.name.replace(/\.[^.]+$/, '') || 'cutline-export';
    const a = document.createElement('a');
    a.href = item.cutoutDataUrl;
    a.download = `${baseName}-cutout.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  const handleDownloadAllReady = useCallback(() => {
    const ready = items.filter((i) => i.status === 'done' && i.cutoutDataUrl);
    ready.forEach((item, idx) => {
      setTimeout(() => handleDownloadBatchItem(item), idx * 180);
    });
  }, [handleDownloadBatchItem, items]);

  const handleRemoveItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((it) => it.id !== id);
        if (activeItemId === id) {
          setActiveItemId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeItemId],
  );

  // Global clipboard image paste & Undo/Redo keyboard shortcuts
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < clipboardItems.length; i++) {
        if (clipboardItems[i].type.startsWith('image/')) {
          const file = clipboardItems[i].getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        handleFilesSelected(imageFiles);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (activeTab !== 'studio' || !activeItem) return;
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        if (e.shiftKey) {
          studioCanvasRef.current?.redo();
        } else {
          studioCanvasRef.current?.undo();
        }
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeItem, activeTab, handleFilesSelected]);

  const handleHistoryChange = useCallback((_canUndo: boolean, _canRedo: boolean, edits: boolean) => {
    setHasMaskEdits(edits);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#18181B]">
      {/* Hidden global file input triggered by TopBar Upload CTA */}
      <input
        ref={hiddenFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        batchCount={items.length}
        onTriggerUpload={() => hiddenFileInputRef.current?.click()}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-8 py-6">
        {activeTab === 'studio' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row items-stretch gap-5">
              <StudioCanvas
                ref={studioCanvasRef}
                item={activeItem}
                toolMode={toolMode}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                brushSize={brushSize}
                brushHardness={brushHardness}
                wandTolerance={wandTolerance}
                backdrop={backdrop}
                onToggleCheckerTheme={() =>
                  setBackdrop((prev) => ({
                    ...prev,
                    checkerTheme: prev.checkerTheme === 'dark' ? 'light' : 'dark',
                  }))
                }
                shadow={shadow}
                refine={refine}
                frame={frame}
                onFilesSelected={handleFilesSelected}
                onSelectSample={handleSelectSample}
                onRetryCutout={() => {
                  if (activeItem) void processItemById(activeItem);
                }}
                onHistoryChange={handleHistoryChange}
              />

              <InspectorPanel
                item={activeItem}
                activeTab={inspectorTab}
                onChangeTab={setInspectorTab}
                toolMode={toolMode}
                onChangeToolMode={setToolMode}
                brushSize={brushSize}
                onChangeBrushSize={setBrushSize}
                brushHardness={brushHardness}
                onChangeBrushHardness={setBrushHardness}
                wandTolerance={wandTolerance}
                onChangeWandTolerance={setWandTolerance}
                refine={refine}
                onChangeRefine={setRefine}
                backdrop={backdrop}
                onChangeBackdrop={setBackdrop}
                shadow={shadow}
                onChangeShadow={setShadow}
                frame={frame}
                onChangeFrame={setFrame}
                hasMaskEdits={hasMaskEdits}
                onResetMask={() => studioCanvasRef.current?.resetMask()}
                onRerunCutout={() => {
                  if (activeItem) void processItemById(activeItem);
                }}
                onDownload={handleDownloadStudio}
                onCopyPng={handleCopyPng}
              />
            </div>

            {/* Session Filmstrip Rail (appears when at least 1 image is loaded) */}
            {items.length > 0 && (
              <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl px-4 py-3 flex items-center gap-3 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => hiddenFileInputRef.current?.click()}
                  className="shrink-0 w-16 h-14 rounded-lg border border-dashed border-[#D4D4D8] hover:border-[#18181B] bg-[#FAFAF8] flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#52525B] hover:text-[#18181B] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </button>

                {items.map((it) => {
                  const selected = it.id === activeItemId;
                  return (
                    <div
                      key={it.id}
                      className={`group relative shrink-0 w-24 h-14 rounded-lg border overflow-hidden transition-colors ${
                        selected
                          ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/20'
                          : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveItemId(it.id);
                          setToolMode('inspect');
                          if (it.status === 'idle') {
                            void processItemById(it);
                          }
                        }}
                        className="w-full h-full checkerboard-light flex items-center justify-center cursor-pointer"
                        title={it.name}
                      >
                        <img
                          src={it.cutoutDataUrl || it.sourceUrl}
                          alt={it.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveItem(it.id);
                        }}
                        aria-label={`Remove ${it.name}`}
                        className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 w-4 h-4 rounded-full bg-[#18181B]/80 text-white flex items-center justify-center transition-opacity cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'batch' && (
          <BatchWorkspace
            items={items}
            isProcessingBatch={isProcessingBatch}
            onAddFiles={(files) => handleFilesSelected(files, false)}
            onProcessAllPending={handleProcessAllPending}
            onProcessSingle={(id) => {
              const target = items.find((i) => i.id === id);
              if (target) void processItemById(target);
            }}
            onOpenInStudio={(id) => {
              setActiveItemId(id);
              setActiveTab('studio');
              const target = items.find((i) => i.id === id);
              if (target && target.status === 'idle') {
                void processItemById(target);
              }
            }}
            onDownloadItem={handleDownloadBatchItem}
            onDownloadAllReady={handleDownloadAllReady}
            onRemoveItem={handleRemoveItem}
            onClearAll={() => {
              setItems([]);
              setActiveItemId(null);
            }}
          />
        )}

        {activeTab === 'samples' && <SamplesShowcase onSelectSample={handleSelectSample} />}

        {activeTab === 'api' && <ApiDocsView lastApiResponse={lastApiResponse} />}
      </main>

      <footer className="border-t border-[#E4E4E7] bg-[#FFFFFF]">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#71717A]">
          <span>Cutline Studio · Full-stack background removal</span>
          <span>Paste any image with Ctrl+V · Undo mask edits with Ctrl+Z</span>
        </div>
      </footer>
    </div>
  );
}
