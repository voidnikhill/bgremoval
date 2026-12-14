import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { RemoveBackgroundApiResult } from '../types/studio';

interface ApiDocsViewProps {
  lastApiResponse: RemoveBackgroundApiResult | null;
}

type CodeLang = 'curl' | 'typescript' | 'python';

export function ApiDocsView({ lastApiResponse }: ApiDocsViewProps) {
  const [lang, setLang] = useState<CodeLang>('curl');
  const [copied, setCopied] = useState(false);
  const [healthJson, setHealthJson] = useState<string>('Checking endpoint...');
  const [checkingHealth, setCheckingHealth] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const fetchHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      setHealthJson(JSON.stringify(data, null, 2));
    } catch (err) {
      setHealthJson(
        JSON.stringify(
          { ok: false, error: err instanceof Error ? err.message : 'Request failed' },
          null,
          2,
        ),
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const snippets: Record<CodeLang, string> = {
    curl: `curl -X POST "${origin}/api/remove-background" \\
  -F "image=@product-photo.jpg"`,
    typescript: `const formData = new FormData();
formData.append("image", fileInput.files[0]);

const response = await fetch("${origin}/api/remove-background", {
  method: "POST",
  body: formData,
});

const result = await response.json();
// result.cutoutDataUrl -> "data:image/png;base64,..."
// result.maskDataUrl   -> "data:image/png;base64,..."`,
    python: `import requests

with open("product-photo.jpg", "rb") as f:
    res = requests.post(
        "${origin}/api/remove-background",
        files={"image": ("product-photo.jpg", f, "image/jpeg")},
    )

data = res.json()
print(data["analysis"]["subjectLabel"], data["outputWidth"], "x", data["outputHeight"])`,
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippets[lang]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const summarizedPayload = lastApiResponse
    ? JSON.stringify(
        {
          cutoutDataUrl: `${lastApiResponse.cutoutDataUrl.slice(0, 56)}... (${Math.round(
            lastApiResponse.cutoutDataUrl.length / 1024,
          )} KB base64)`,
          maskDataUrl: `${lastApiResponse.maskDataUrl.slice(0, 56)}... (${Math.round(
            lastApiResponse.maskDataUrl.length / 1024,
          )} KB base64)`,
          originalWidth: lastApiResponse.originalWidth,
          originalHeight: lastApiResponse.originalHeight,
          outputWidth: lastApiResponse.outputWidth,
          outputHeight: lastApiResponse.outputHeight,
          processingMs: lastApiResponse.processingMs,
          analysis: lastApiResponse.analysis,
        },
        null,
        2,
      )
    : null;

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
          Full-Stack REST API
        </h1>
        <p className="mt-1.5 text-sm text-[#52525B] leading-relaxed">
          Cutline runs an Express backend with server-side Gemini vision subject extraction and
          sharp guided alpha matting. Integrate background removal directly into your build or
          e-commerce pipeline.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Endpoint Reference + Code Examples */}
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E4E7] bg-[#FAFAF8] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-mono">
              <span className="font-semibold text-[#1D4ED8]">POST</span>
              <span className="text-[#18181B]">/api/remove-background</span>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#ECECE8] rounded-lg">
              {(
                [
                  { id: 'curl', label: 'cURL' },
                  { id: 'typescript', label: 'TypeScript' },
                  { id: 'python', label: 'Python' },
                ] as { id: CodeLang; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLang(item.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    lang === item.id
                      ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-5">
            <div className="relative">
              <pre className="p-4 rounded-lg bg-[#141416] text-zinc-100 text-xs font-mono leading-relaxed overflow-x-auto">
                <code>{snippets[lang]}</code>
              </pre>
              <button
                type="button"
                onClick={handleCopy}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-md transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="pt-4 border-t border-[#ECECE8]">
              <h2 className="text-xs font-semibold text-[#18181B] mb-3">Endpoints</h2>
              <div className="divide-y divide-[#ECECE8] text-xs">
                <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="font-mono text-[#18181B]">POST /api/remove-background</span>
                  <span className="text-[#52525B]">
                    Multipart file or JSON base64 · returns RGBA PNG + alpha mask
                  </span>
                </div>
                <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="font-mono text-[#18181B]">POST /api/export</span>
                  <span className="text-[#52525B]">
                    Server-side sharp encoder for PNG, WebP, and MozJPEG downloads
                  </span>
                </div>
                <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="font-mono text-[#18181B]">GET /api/health</span>
                  <span className="text-[#52525B]">Runtime service health check</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Server Health & Last Cutout Response Inspector */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E4E4E7] bg-[#FAFAF8] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#18181B]">
                Live Endpoint Check · GET /api/health
              </span>
              <button
                type="button"
                onClick={fetchHealth}
                disabled={checkingHealth}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
                <span>Ping</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-[#18181B] bg-[#FFFFFF] overflow-x-auto leading-relaxed">
              <code>{healthJson}</code>
            </pre>
          </div>

          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E4E4E7] bg-[#FAFAF8]">
              <span className="text-xs font-semibold text-[#18181B]">
                Latest Cutout Response Payload
              </span>
            </div>
            {summarizedPayload ? (
              <pre className="p-4 text-xs font-mono text-[#18181B] bg-[#FFFFFF] overflow-x-auto max-h-80 leading-relaxed">
                <code>{summarizedPayload}</code>
              </pre>
            ) : (
              <div className="p-5 text-xs text-[#71717A] leading-relaxed">
                Run any sample or uploaded image in the Studio to inspect the live JSON response
                from <span className="font-mono text-[#18181B]">POST /api/remove-background</span>.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
