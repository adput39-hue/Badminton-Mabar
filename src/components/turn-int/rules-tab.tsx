"use client";

import type { ApiInternalTournament } from "@/lib/api-types";

const PAIRS = ["D–E", "D–F", "E–F", "G–G", "F–G"];

export function RulesTab({ tournament }: { tournament: ApiInternalTournament }) {
  const rules = [
    ["Peserta", "Master pemain khusus Turn Int, terpisah dari Anggota. Tiap pemain memiliki tim, class D/E/F/G, gender, dan catatan."],
    ["Tim", `Jumlah tim dapat ditambah/diedit di menu Setup. Saat ini ${tournament.status} dengan target ${tournament.targetScore} poin.`],
    ["Format", "Ganda mix 2 vs 2: 1 cowok + 1 cewek per pasangan. Pasangan boleh berubah tiap pertandingan."],
    ["Skor", `1 set rally point, first to ${tournament.targetScore}, tanpa deuce. Pemenang harus tepat ${tournament.targetScore} dan lawan di bawahnya.`],
    ["Poin liga", `Menang ${tournament.winPoints} poin, kalah ${tournament.lossPoints} poin.`],
    ["Tie-break tim", "Poin liga → total skor badminton → selisih skor."],
    ["Statistik individu", "Poin rally pasangan dicatat penuh untuk kedua pemain. Hanya pertandingan SELESAI yang dihitung."],
    ["MVP", "70% win rate + 30% indeks total poin rally (dibanding rally tertinggi pemain)."],
    ["Kuota class", "Per tim: D=2, E=2, F=3, G=3. Gender: 5 cowok + 5 cewek. Kuota hanya ditampilkan sebagai progress, tidak memblokir input."],
    ["Pasangan class", `Daftar rujukan: ${PAIRS.join(", ")}. Sesuai keputusan, aturan ini tidak divalidasi saat input.`],
  ];

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold">Aturan & Petunjuk Turn Int</h2>
      <dl className="divide-y divide-gray-100">
        {rules.map(([title, text]) => (
          <div key={title} className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]">
            <dt className="text-sm font-semibold text-[var(--color-primary)]">{title}</dt>
            <dd className="text-sm text-gray-600">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 rounded-lg bg-gray-50 p-3 text-xs text-gray-500">
        Catatan: jumlah court/ronde, target skor, dan poin menang/kalah dapat diubah di tab <strong>Setup & Tim</strong>.
        Setelah mengubah target skor, gunakan tombol <strong>Hitung ulang status</strong> untuk menyelaraskan status pertandingan lama.
      </p>
    </section>
  );
}
