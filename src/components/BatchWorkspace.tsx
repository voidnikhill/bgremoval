import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { StudioItem } from '../types/studio';

interface BatchWorkspaceProps {
  items: StudioItem[];
  isProcessingBatch: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  onProcessAllPending: () => void;
  onProcessSingle: (id: string) => void;
  onOpenInStudio: (id: string) => void;
  onDownloadItem: (item: StudioItem) => void;
  onDownloadAllReady: () => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
}

type StatusFilter = 'all' | 'done' | 'pending' | 'error';

export function BatchWorkspace({
  items,
  isProcessingBatch,
  onAddFiles,
  onProcessAllPending,
  onProcessSingle,
  onOpenInStudio,
  onDownloadItem,
  onDownloadAllReady,
  onRemoveItem,
  onClearAll,
}: BatchWorkspaceProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const counts = useMemo(() => {
    let done = 0;
    let pending = 0;
    let error = 0;
    for (const item of items) {
      if (item.status === 'done') done++;
      else if (item.status === 'error') error++;
      else pending++;
    }
    return { all: items.length, done, pending, error };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'done' && item.status !== 'done') return false;
      if (filter === 'pending' && item.status !== 'idle' && item.status !== 'processing') {
        return false;
      }
      if (filter === 'error' && item.status !== 'error') return false;
      if (q) {
        const hay = `${item.name} ${item.analysis?.subjectLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filter, items, query]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
            Batch Cutout Queue
          </h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Queue multiple product or portrait photos and process transparent PNGs through the
            server pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#18181B] bg-[#FFFFFF] hover:bg-[#FAFAF8] border border-[#E4E4E7] rounded-lg transition-colors whitespace-nowrap cursor-pointer">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <Upload className="w-3.5 h-3.5" />
            <span>Add Files</span>
          </label>

          <button
            type="button"
            onClick={onProcessAllPending}
            disabled={counts.pending === 0 || isProcessingBatch}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isProcessingBatch ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>
              {isProcessingBatch ? 'Processing Queue...' : `Process Queue (${counts.pending})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onDownloadAllReady}
            disabled={counts.done === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#18181B] bg-[#FFFFFF] hover:bg-[#FAFAF8] disabled:opacity-45 disabled:cursor-not-allowed border border-[#E4E4E7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Ready ({counts.done})</span>
          </button>
        </div>
      </div>

      {/* Main Batch Surface */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`bg-[#FFFFFF] border rounded-xl overflow-hidden transition-colors ${
          isDragging ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/15' : 'border-[#E4E4E7]'
        }`}
      >
        {/* Filter & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#E4E4E7] bg-[#FAFAF8]">
          <div className="inline-flex items-center gap-1 p-1 bg-[#ECECE8] rounded-lg">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'done', label: `Ready (${counts.done})` },
                { id: 'pending', label: `Queued (${counts.pending})` },
                { id: 'error', label: `Failed (${counts.error})` },
              ] as { id: StatusFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by filename or subject..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#FFFFFF] border border-[#E4E4E7] rounded-lg text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#1D4ED8] w-56"
              />
            </div>
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs font-medium text-[#71717A] hover:text-[#DC2626] transition-colors whitespace-nowrap cursor-pointer"
              >
                Clear queue
              </button>
            )}
          </div>
        </div>

        {/* Empty Queue State */}
        {items.length === 0 ? (
          <label className="flex flex-col items-center justify-center py-20 px-6 text-center cursor-pointer hover:bg-[#FAFAF8] transition-colors">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <div className="w-11 h-11 rounded-xl bg-[#ECECE8] text-[#18181B] flex items-center justify-center mb-3">
              <Upload className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#18181B]">
              Drop multiple images here to start a batch
            </p>
            <p className="mt-1 text-xs text-[#71717A] max-w-md">
              Processed cutouts appear in this queue with live dimensions, processing times, and
              one-click Studio inspection or PNG export.
            </p>
          </label>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 text-center text-xs text-[#71717A]">
            No items match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E4E7] text-[11px] font-semibold text-[#71717A] bg-[#FAFAF8]/60">
                  <th className="py-2.5 pl-4 pr-3">Preview</th>
                  <th className="py-2.5 px-3">File & Subject</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Output Size</th>
                  <th className="py-2.5 px-3 text-right">Duration</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECE8] text-xs">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#FAFAF8] transition-colors h-16"
                  >
                    {/* Preview Thumb */}
                    <td className="py-2 pl-4 pr-3 w-20">
                      <div className="w-14 h-11 rounded-md overflow-hidden border border-[#E4E4E7] checkerboard-light flex items-center justify-center">
                        <img
                          src={item.cutoutDataUrl || item.sourceUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    </td>

                    {/* Name & Subject */}
                    <td className="py-2 px-3 max-w-[260px]">
                      <div className="font-semibold text-[#18181B] truncate">{item.name}</div>
                      <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                        {item.analysis?.subjectLabel ||
                          (item.status === 'error' ? item.error : 'Pending vision analysis')}
                      </div>
                    </td>

                    {/* Explicit Status with Icon + Label (Never hue-only) */}
                    <td className="py-2 px-3 whitespace-nowrap">
                      {item.status === 'done' && (
                        <span className="inline-flex items-center gap-1.5 text-[#16A34A] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Ready</span>
                        </span>
                      )}
                      {item.status === 'processing' && (
                        <span className="inline-flex items-center gap-1.5 text-[#1D4ED8] font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Processing</span>
                        </span>
                      )}
                      {item.status === 'idle' && (
                        <span className="inline-flex items-center gap-1.5 text-[#71717A] font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Queued</span>
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="inline-flex items-center gap-1.5 text-[#DC2626] font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>

                    {/* Dimensions */}
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#52525B] whitespace-nowrap">
                      {item.outputWidth && item.outputHeight
                        ? `${item.outputWidth} × ${item.outputHeight}`
                        : '—'}
                    </td>

                    {/* Duration */}
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#52525B] whitespace-nowrap">
                      {item.processingMs !== undefined
                        ? `${(item.processingMs / 1000).toFixed(2)} s`
                        : '—'}
                    </td>

                    {/* Row Actions */}
                    <td className="py-2 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {item.status === 'idle' || item.status === 'error' ? (
                          <button
                            type="button"
                            onClick={() => onProcessSingle(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#FFFFFF] hover:bg-[#ECECE8] border border-[#E4E4E7] rounded-md transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{item.status === 'error' ? 'Retry' : 'Run'}</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => onOpenInStudio(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#FFFFFF] hover:bg-[#ECECE8] border border-[#E4E4E7] rounded-md transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Studio</span>
                        </button>

                        {item.status === 'done' && (
                          <button
                            type="button"
                            onClick={() => onDownloadItem(item)}
                            title="Download PNG"
                            aria-label={`Download ${item.name}`}
                            className="p-1.5 text-[#18181B] hover:bg-[#ECECE8] border border-[#E4E4E7] rounded-md transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          title="Remove from queue"
                          aria-label={`Remove ${item.name}`}
                          className="p-1.5 text-[#71717A] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
