interface HtmSchedule {
  htm?: number | null;
  htmInsidentil?: number | null;
}

interface HtmMember {
  memberType?: string | null;
}

export function isInsidentil(member: HtmMember | null | undefined): boolean {
  return member?.memberType === "insidentil";
}

export function getHtmRate(schedule: HtmSchedule, member: HtmMember | null | undefined): number {
  if (isInsidentil(member)) return schedule.htmInsidentil ?? schedule.htm ?? 0;
  return schedule.htm ?? 0;
}

/**
 * Tarif HTM berdasarkan sumber peserta absensi.
 * Peserta dari pemain Turn Int (bukan anggota) selalu tarif insidentil.
 */
export function getHtmRateForAttendance(
  schedule: HtmSchedule,
  att: { memberId?: string | null; internalPlayerId?: string | null },
  member: HtmMember | null | undefined
): number {
  if (att.internalPlayerId) return schedule.htmInsidentil ?? schedule.htm ?? 0;
  return getHtmRate(schedule, member);
}