"use client";

/** Overlay spinner tengah layar untuk proses load/simpan. */
export function LoadingOverlay({ show, text = "Memproses..." }: { show: boolean; text?: string }) {
  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
      <div className="flex flex-col items-center rounded-2xl bg-white px-8 py-6 shadow-2xl">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--color-primary)] border-t-transparent" />
        <p className="mt-3 text-sm font-medium text-gray-600">{text}</p>
      </div>
    </div>
  );
}
