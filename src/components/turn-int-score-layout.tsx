"use client";

import type { ReactNode } from "react";
import { Users } from "lucide-react";
import ShuttlecockIcon from "@/components/shuttlecock-icon";

type PlayerLine = { name: string; cls?: string };

/** Layout layar input skor yang dipakai Turn Int, dipakai ulang oleh Mabar & Sparing. */
export function TurnIntScoreLayout({
  leftTitle,
  rightTitle,
  leftPlayers,
  rightPlayers,
  leftServe,
  rightServe,
  displayS1,
  displayS2,
  target,
  onSwap,
  onAddLeft,
  onSubLeft,
  onAddRight,
  onSubRight,
  info,
  footer,
}: {
  leftTitle: string;
  rightTitle: string;
  leftPlayers: PlayerLine[];
  rightPlayers: PlayerLine[];
  leftServe?: boolean;
  rightServe?: boolean;
  displayS1: number;
  displayS2: number;
  target: number;
  onSwap: () => void;
  onAddLeft: () => void;
  onSubLeft: () => void;
  onAddRight: () => void;
  onSubRight: () => void;
  info: ReactNode;
  footer: ReactNode;
}) {
  const card = (title: string, players: PlayerLine[], serve?: boolean) => (
    <div className="relative min-h-[160px] overflow-hidden rounded-2xl bg-[var(--color-primary)]/10 p-5 sm:min-h-[180px]">
      <ShuttlecockIcon size={120} className="pointer-events-none absolute -right-4 top-1/2 -translate-y-1/2 rotate-45 text-[var(--color-primary)] opacity-20" />
      <span className="relative inline-block rounded-full bg-[var(--color-primary)]/15 px-3 py-1 text-sm font-bold text-[var(--color-primary)]">{title}</span>
      {players.map((p, i) => (
        <p key={i} className="relative mt-4 text-2xl font-extrabold leading-tight text-gray-900 sm:text-3xl">
          {p.name}{p.cls ? ` (${p.cls})` : ""}
        </p>
      ))}
      {serve && <span className="absolute bottom-4 right-4 rounded-full bg-green-600 px-4 py-1.5 text-sm font-extrabold tracking-wide text-white">SERVE</span>}
    </div>
  );

  const scoreColumn = (score: number, reached: boolean, onAdd: () => void, onSub: () => void) => (
    <div className="flex flex-col items-center gap-3">
      <div className={`text-6xl font-black tabular-nums sm:text-7xl ${reached ? "text-green-600" : "text-[var(--color-primary)]"}`}>{score}</div>
      <button onClick={onAdd} className="flex h-16 w-full items-center justify-center rounded-2xl bg-[var(--color-primary)] text-4xl font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-95 sm:h-20">+</button>
      <button onClick={onSub} className="flex h-12 w-full items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-xl font-bold text-gray-500 shadow-sm transition-all hover:border-red-300 hover:bg-red-50 hover:text-red-500 active:scale-95">−</button>
    </div>
  );

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="relative grid grid-cols-2 gap-3 sm:gap-4">
        {card(leftTitle, leftPlayers, leftServe)}
        <div className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 bg-white text-base font-black text-[var(--color-primary)] shadow-lg">VS</span>
          <button onClick={onSwap} className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-lg font-bold text-gray-500 shadow transition-all hover:bg-gray-100 hover:text-gray-700" title="Tukar posisi tim">⇄</button>
        </div>
        {card(rightTitle, rightPlayers, rightServe)}
      </div>

      <div className="mb-6 mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-700">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-4 w-4 text-gray-500" />
          {leftTitle} vs {rightTitle}
        </span>
        <span className="hidden h-4 w-px bg-gray-300 sm:block" />
        {info}
      </div>

      <div className="relative grid grid-cols-2 gap-6">
        <span className="pointer-events-none absolute left-1/2 top-0 hidden h-28 w-px bg-gray-200 sm:block" />
        {scoreColumn(displayS1, displayS1 >= target, onAddLeft, onSubLeft)}
        {scoreColumn(displayS2, displayS2 >= target, onAddRight, onSubRight)}
      </div>

      <div className="mt-6">{footer}</div>
    </div>
  );
}
