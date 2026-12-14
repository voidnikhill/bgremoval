import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eraser,
  Eye,
  Image as ImageIcon,
  Loader2,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Wand2,
} from 'lucide-react';
import { ASPECT_PRESETS, STUDIO_GRADIENTS, STUDIO_SOLID_SWATCHES } from '../data/samples';
import type {
  BackdropConfig,
  BackdropMode,
  ExportFormat,
  FrameConfig,
  InspectorTab,
  RefineConfig,
  ShadowConfig,
  StudioItem,
  ToolMode,
} from '../types/studio';
import { computeFrameDimensions } from '../utils/canvasEngine';

interface InspectorPanelProps {
  item: StudioItem | null;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  toolMode: ToolMode;
  onChangeToolMode: (mode: ToolMode) => void;
  brushSize: number;
  onChangeBrushSize: (val: number) => void;
  brushHardness: number;
  onChangeBrushHardness: (val: number) => void;
  wandTolerance: number;
  onChangeWandTolerance: (val: number) => void;
  refine: RefineConfig;
  onChangeRefine: (next: RefineConfig) => void;
  backdrop: BackdropConfig;
  onChangeBackdrop: (next: BackdropConfig) => void;
  shadow: ShadowConfig;
  onChangeShadow: (next: ShadowConfig) => void;
  frame: FrameConfig;
  onChangeFrame: (next: FrameConfig) => void;
  hasMaskEdits: boolean;
  onResetMask: () => void;
  onRerunCutout: () => void;
  onDownload: (format: ExportFormat, quality: number) => Promise<void>;
  onCopyPng: () => Promise<boolean>;
}

export function InspectorPanel({
  item,
  activeTab,
  onChangeTab,
  toolMode,
  onChangeToolMode,
  brushSize,
  onChangeBrushSize,
  brushHardness,
  onChangeBrushHardness,
  wandTolerance,
  onChangeWandTolerance,
  refine,
  onChangeRefine,
  backdrop,
  onChangeBackdrop,
  shadow,
  onChangeShadow,
  frame,
  onChangeFrame,
  hasMaskEdits,
  onResetMask,
  onRerunCutout,
  onDownload,
  onCopyPng,
}: InspectorPanelProps) {
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportQuality, setExportQuality] = useState(92);
  const [isExporting, setIsExporting] = useState(false);
  const [copiedState, setCopiedState] = useState(false);

  const isReady = item?.status === 'done';

  const handleDownloadClick = async () => {
    if (!isReady || isExporting) return;
    setIsExporting(true);
    try {
      await onDownload(exportFormat, exportQuality);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyClick = async () => {
    if (!isReady) return;
    const ok = await onCopyPng();
    if (ok) {
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 1800);
    }
  };

  const handleBackdropUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onChangeBackdrop({
      ...backdrop,
      mode: 'image',
      customImageUrl: url,
    });
    e.target.value = '';
  };

  const computedOutDims =
    item?.outputWidth && item?.outputHeight
      ? computeFrameDimensions(item.outputWidth, item.outputHeight, frame)
      : null;

  const tabs: { id: InspectorTab; label: string }[] = [
    { id: 'refine', label: 'Refine' },
    { id: 'backdrop', label: 'Backdrop' },
    { id: 'export', label: 'Export' },
  ];

  const toolButtons: { id: ToolMode; label: string; icon: React.ReactNode }[] = [
    { id: 'inspect', label: 'Inspect', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'erase', label: 'Erase', icon: <Eraser className="w-3.5 h-3.5" /> },
    { id: 'restore', label: 'Restore', icon: <Paintbrush className="w-3.5 h-3.5" /> },
    { id: 'wand-erase', label: 'Wand Erase', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'wand-restore', label: 'Wand Restore', icon: <Wand2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside className="w-full lg:w-[324px] shrink-0 bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl flex flex-col overflow-hidden">
      {/* Segmented Inspector Tabs */}
      <div className="p-2 border-b border-[#E4E4E7] bg-[#FAFAF8]">
        <div role="tablist" aria-label="Inspector sections" className="grid grid-cols-3 gap-1 p-1 bg-[#ECECE8] rounded-lg">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onChangeTab(tab.id)}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inspector Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {!isReady ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#18181B]">
              {item?.status === 'processing'
                ? 'Preparing cutout controls...'
                : 'No active cutout'}
            </p>
            <p className="mt-1.5 text-xs text-[#71717A] leading-relaxed">
              {item?.status === 'processing'
                ? 'Mask tools, studio backdrops, and export controls unlock as soon as the cutout finishes.'
                : 'Upload an image or pick one of the studio samples to unlock mask refinement, backdrops, and export.'}
            </p>
          </div>
        ) : activeTab === 'refine' ? (
          <>
            {/* Tool Picker */}
            <div>
              <h3 className="text-xs font-semibold text-[#18181B] mb-2.5">Mask Tool</h3>
              <div className="grid grid-cols-2 gap-2">
                {toolButtons.map((t) => {
                  const active = toolMode === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeToolMode(t.id)}
                      className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                        t.id === 'inspect' ? 'col-span-2 justify-center' : ''
                      } ${
                        active
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-[#FFFFFF] text-[#18181B] border-[#E4E4E7] hover:bg-[#FAFAF8]'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Brush / Wand Sliders */}
            {(toolMode === 'erase' || toolMode === 'restore') && (
              <div className="pt-4 border-t border-[#ECECE8] space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#18181B]">Brush Size</span>
                    <span className="font-mono tabular-nums text-[#52525B]">{brushSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={140}
                    value={brushSize}
                    onChange={(e) => onChangeBrushSize(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#18181B]">Brush Hardness</span>
                    <span className="font-mono tabular-nums text-[#52525B]">{brushHardness}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={98}
                    value={brushHardness}
                    onChange={(e) => onChangeBrushHardness(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            )}

            {(toolMode === 'wand-erase' || toolMode === 'wand-restore') && (
              <div className="pt-4 border-t border-[#ECECE8] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#18181B]">Color Tolerance</span>
                  <span className="font-mono tabular-nums text-[#52525B]">{wandTolerance}%</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={48}
                  value={wandTolerance}
                  onChange={(e) => onChangeWandTolerance(Number(e.target.value))}
                  className="studio-slider w-full"
                />
                <p className="text-[11px] text-[#71717A] leading-relaxed">
                  Click inside enclosed areas (such as headphone arches or gaps between stems) to
                  remove or restore matching pixels.
                </p>
              </div>
            )}

            {/* Global Edge Matting Sliders */}
            <div className="pt-4 border-t border-[#ECECE8] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#18181B]">Edge Matting</h3>
                {(refine.edgeFeather !== 0 ||
                  refine.edgeShift !== 0 ||
                  refine.alphaContrast !== 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeRefine({ edgeFeather: 0, edgeShift: 0, alphaContrast: 0 })
                    }
                    className="text-[11px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Reset edges
                  </button>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#52525B]">Edge Shift (Choke / Expand)</span>
                  <span className="font-mono tabular-nums text-[#18181B]">
                    {refine.edgeShift > 0 ? `+${refine.edgeShift}` : refine.edgeShift} px
                  </span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={4}
                  step={0.5}
                  value={refine.edgeShift}
                  onChange={(e) =>
                    onChangeRefine({ ...refine, edgeShift: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#52525B]">Edge Feather</span>
                  <span className="font-mono tabular-nums text-[#18181B]">
                    {refine.edgeFeather.toFixed(1)} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={0.5}
                  value={refine.edgeFeather}
                  onChange={(e) =>
                    onChangeRefine({ ...refine, edgeFeather: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#52525B]">Matte Contrast</span>
                  <span className="font-mono tabular-nums text-[#18181B]">
                    {refine.alphaContrast}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={refine.alphaContrast}
                  onChange={(e) =>
                    onChangeRefine({ ...refine, alphaContrast: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>

            {/* Subject Analysis Summary */}
            {item.analysis && (
              <div className="pt-4 border-t border-[#ECECE8] space-y-2">
                <h3 className="text-xs font-semibold text-[#18181B]">Detected Subject</h3>
                <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 text-xs">
                  <dt className="text-[#71717A]">Subject</dt>
                  <dd className="text-[#18181B] font-medium">{item.analysis.subjectLabel}</dd>
                  <dt className="text-[#71717A]">Lighting</dt>
                  <dd className="text-[#18181B]">{item.analysis.lightingDirection}</dd>
                  <dt className="text-[#71717A]">Edge Profile</dt>
                  <dd className="text-[#18181B] capitalize">
                    {item.analysis.edgeComplexity.replace('-', ' ')}
                  </dd>
                </dl>
              </div>
            )}

            {/* Utility Actions */}
            <div className="pt-4 border-t border-[#ECECE8] flex flex-col gap-2">
              {hasMaskEdits && (
                <button
                  type="button"
                  onClick={onResetMask}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#FAFAF8] hover:bg-[#ECECE8] border border-[#E4E4E7] rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Manual Mask Edits</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRerunCutout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#52525B] hover:text-[#18181B] bg-[#FFFFFF] hover:bg-[#FAFAF8] border border-[#E4E4E7] rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-run AI Cutout</span>
              </button>
            </div>
          </>
        ) : activeTab === 'backdrop' ? (
          <>
            {/* Backdrop Mode Selector */}
            <div>
              <h3 className="text-xs font-semibold text-[#18181B] mb-2.5">Background Fill</h3>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#ECECE8] rounded-lg">
                {(
                  [
                    { id: 'transparent', label: 'None' },
                    { id: 'solid', label: 'Color' },
                    { id: 'gradient', label: 'Gradient' },
                    { id: 'image', label: 'Photo' },
                  ] as { id: BackdropMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeBackdrop({ ...backdrop, mode: m.id })}
                    className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      backdrop.mode === m.id
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Solid Color Swatches + Gemini Recommendations */}
            {backdrop.mode === 'solid' && (
              <div className="space-y-4">
                {item.analysis?.recommendedBackdrops &&
                  item.analysis.recommendedBackdrops.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium text-[#52525B] mb-2">
                        Recommended for this subject
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {item.analysis.recommendedBackdrops.map((rec) => {
                          const selected =
                            backdrop.solidColor.toLowerCase() === rec.hex.toLowerCase();
                          return (
                            <button
                              key={rec.hex + rec.name}
                              type="button"
                              onClick={() =>
                                onChangeBackdrop({
                                  ...backdrop,
                                  mode: 'solid',
                                  solidColor: rec.hex,
                                })
                              }
                              className={`flex flex-col items-start p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[#1D4ED8] bg-[#EFF6FF]/40'
                                  : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                              }`}
                            >
                              <span
                                className="w-full h-7 rounded border border-black/10"
                                style={{ backgroundColor: rec.hex }}
                              />
                              <span className="mt-1.5 text-[10px] font-medium text-[#18181B] truncate w-full">
                                {rec.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                <div>
                  <div className="text-[11px] font-medium text-[#52525B] mb-2">Studio Swatches</div>
                  <div className="grid grid-cols-4 gap-2">
                    {STUDIO_SOLID_SWATCHES.map((sw) => {
                      const selected =
                        backdrop.solidColor.toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.name}
                          onClick={() =>
                            onChangeBackdrop({
                              ...backdrop,
                              mode: 'solid',
                              solidColor: sw.hex,
                            })
                          }
                          className={`h-9 rounded-lg border transition-transform cursor-pointer ${
                            selected
                              ? 'ring-2 ring-[#1D4ED8] ring-offset-1 border-black/15'
                              : 'border-black/15 hover:scale-[1.03]'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="custom-backdrop-hex" className="text-xs font-medium text-[#52525B]">
                    Custom Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="custom-backdrop-hex"
                      type="color"
                      value={backdrop.solidColor}
                      onChange={(e) =>
                        onChangeBackdrop({
                          ...backdrop,
                          mode: 'solid',
                          solidColor: e.target.value,
                        })
                      }
                      className="w-8 h-8 rounded border border-[#E4E4E7] cursor-pointer bg-transparent"
                    />
                    <span className="text-xs font-mono uppercase text-[#18181B]">
                      {backdrop.solidColor}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Studio Gradients */}
            {backdrop.mode === 'gradient' && (
              <div className="grid grid-cols-2 gap-2.5">
                {STUDIO_GRADIENTS.map((g) => {
                  const selected = backdrop.gradientCss === g.css;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        onChangeBackdrop({
                          ...backdrop,
                          mode: 'gradient',
                          gradientCss: g.css,
                          gradientStops: g.stops,
                          gradientAngle: g.angle,
                        })
                      }
                      className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]'
                          : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                      }`}
                    >
                      <div
                        className="h-12 w-full rounded border border-black/5"
                        style={{ background: g.css }}
                      />
                      <span className="block mt-1.5 text-[11px] font-medium text-[#18181B] truncate">
                        {g.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Custom Backdrop Photo Upload */}
            {backdrop.mode === 'image' && (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center p-5 border border-dashed border-[#D4D4D8] hover:border-[#18181B] rounded-lg bg-[#FAFAF8] text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleBackdropUpload}
                    className="sr-only"
                  />
                  <ImageIcon className="w-5 h-5 text-[#52525B] mb-2" />
                  <span className="text-xs font-semibold text-[#18181B]">
                    {backdrop.customImageUrl ? 'Replace Backdrop Photo' : 'Upload Backdrop Photo'}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#71717A]">
                    Automatically cover-fitted behind your cutout
                  </span>
                </label>
              </div>
            )}

            {/* Studio Drop Shadow */}
            <div className="pt-4 border-t border-[#ECECE8] space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#18181B]">Studio Drop Shadow</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={shadow.enabled}
                  onClick={() => onChangeShadow({ ...shadow, enabled: !shadow.enabled })}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                    shadow.enabled ? 'bg-[#1D4ED8]' : 'bg-[#D4D4D8]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      shadow.enabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {shadow.enabled && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#52525B]">Softness</span>
                      <span className="font-mono tabular-nums text-[#18181B]">{shadow.blur} px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      value={shadow.blur}
                      onChange={(e) =>
                        onChangeShadow({ ...shadow, blur: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#52525B]">Vertical Offset</span>
                      <span className="font-mono tabular-nums text-[#18181B]">
                        {shadow.offsetY} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={60}
                      value={shadow.offsetY}
                      onChange={(e) =>
                        onChangeShadow({ ...shadow, offsetY: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#52525B]">Opacity</span>
                      <span className="font-mono tabular-nums text-[#18181B]">
                        {shadow.opacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={70}
                      value={shadow.opacity}
                      onChange={(e) =>
                        onChangeShadow({ ...shadow, opacity: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Canvas Framing / Aspect Ratio */}
            <div className="pt-4 border-t border-[#ECECE8] space-y-3.5">
              <h3 className="text-xs font-semibold text-[#18181B]">Canvas Framing</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {ASPECT_PRESETS.map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => onChangeFrame({ ...frame, aspect: ap.id })}
                    className={`px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      frame.aspect === ap.id
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-[#FFFFFF] text-[#18181B] border-[#E4E4E7] hover:bg-[#FAFAF8]'
                    }`}
                  >
                    {ap.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#52525B]">Margin Padding</span>
                  <span className="font-mono tabular-nums text-[#18181B]">
                    {frame.paddingPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={frame.paddingPct}
                  onChange={(e) =>
                    onChangeFrame({ ...frame, paddingPct: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </>
        ) : (
          /* Export Tab */
          <>
            <div>
              <h3 className="text-xs font-semibold text-[#18181B] mb-2.5">File Format</h3>
              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'png',
                      title: 'PNG',
                      desc: 'Lossless RGBA with full transparency',
                    },
                    {
                      id: 'webp',
                      title: 'WebP',
                      desc: 'Compact web asset with alpha channel',
                    },
                    {
                      id: 'jpeg',
                      title: 'JPEG',
                      desc: 'Flattened photo for marketplaces',
                    },
                  ] as { id: ExportFormat; title: string; desc: string }[]
                ).map((fmt) => {
                  const selected = exportFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setExportFormat(fmt.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1D4ED8] bg-[#EFF6FF]/50'
                          : 'border-[#E4E4E7] hover:bg-[#FAFAF8]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#18181B]">{fmt.title}</div>
                        <div className="text-[11px] text-[#71717A]">{fmt.desc}</div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          selected ? 'border-[#1D4ED8] bg-[#1D4ED8]' : 'border-[#D4D4D8]'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {exportFormat !== 'png' && (
              <div className="pt-4 border-t border-[#ECECE8]">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#18181B]">Compression Quality</span>
                  <span className="font-mono tabular-nums text-[#52525B]">{exportQuality}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={100}
                  value={exportQuality}
                  onChange={(e) => setExportQuality(Number(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>
            )}

            <div className="pt-4 border-t border-[#ECECE8]">
              <h3 className="text-xs font-semibold text-[#18181B] mb-2">Export Specification</h3>
              <dl className="grid grid-cols-[100px_1fr] gap-y-1.5 text-xs">
                <dt className="text-[#71717A]">Dimensions</dt>
                <dd className="font-mono tabular-nums text-[#18181B]">
                  {computedOutDims
                    ? `${computedOutDims.outW} × ${computedOutDims.outH} px`
                    : '—'}
                </dd>
                <dt className="text-[#71717A]">Backdrop</dt>
                <dd className="text-[#18181B] capitalize">
                  {exportFormat === 'jpeg' && backdrop.mode === 'transparent'
                    ? 'White (flattened)'
                    : backdrop.mode}
                </dd>
                <dt className="text-[#71717A]">Aspect</dt>
                <dd className="font-mono text-[#18181B]">{frame.aspect}</dd>
              </dl>
            </div>
          </>
        )}
      </div>

      {/* Persistent Primary Export Footer */}
      <div className="p-4 border-t border-[#E4E4E7] bg-[#FAFAF8] space-y-2">
        <button
          type="button"
          onClick={handleDownloadClick}
          disabled={!isReady || isExporting}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Encoding {exportFormat.toUpperCase()}...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Download {exportFormat.toUpperCase()}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleCopyClick}
          disabled={!isReady}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#18181B] bg-[#FFFFFF] hover:bg-[#ECECE8]/60 disabled:opacity-45 disabled:cursor-not-allowed border border-[#E4E4E7] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          {copiedState ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#16A34A]" />
              <span>Copied PNG to Clipboard</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Transparent PNG</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
