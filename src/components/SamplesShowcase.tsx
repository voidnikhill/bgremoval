import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SAMPLE_PHOTOS } from '../data/samples';
import type { SamplePhoto } from '../data/samples';

interface SamplesShowcaseProps {
  onSelectSample: (sample: SamplePhoto) => void;
}

export function SamplesShowcase({ onSelectSample }: SamplesShowcaseProps) {
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
          Curated Studio Test Subjects
        </h1>
        <p className="mt-1.5 text-sm text-[#52525B] leading-relaxed">
          Select any studio photograph below to run it live through Cutline&apos;s server-side
          Gemini vision segmentation and guided alpha matting pipeline.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {SAMPLE_PHOTOS.map((sample) => (
          <article
            key={sample.id}
            className="flex flex-col bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden"
          >
            <div className="aspect-[4/3] w-full bg-[#ECECE8] overflow-hidden">
              {!failedMap[sample.id] ? (
                <img
                  src={sample.url}
                  alt={sample.title}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedMap((prev) => ({ ...prev, [sample.id]: true }))}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-[#52525B]">
                  {sample.title}
                </div>
              )}
            </div>

            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div className="text-xs text-[#71717A]">
                  <span>{sample.category}</span>
                  <span aria-hidden="true" className="mx-1.5">
                    ·
                  </span>
                  <span>{sample.challenge}</span>
                </div>
                <h2 className="mt-1.5 font-display text-lg font-semibold text-[#18181B] leading-snug">
                  {sample.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => onSelectSample(sample)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1D4ED8] rounded-lg transition-colors duration-150 whitespace-nowrap cursor-pointer"
              >
                <span>Remove Background</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
