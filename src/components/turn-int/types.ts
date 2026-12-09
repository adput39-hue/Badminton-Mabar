import type { ApiInternalDetail } from "@/lib/api-types";

export interface TurnIntTabProps {
  detail: ApiInternalDetail;
  reload: () => Promise<void>;
  /** Update detail dari respons API tanpa muat ulang penuh (sesudah simpan). */
  patchDetail?: (updater: (d: ApiInternalDetail) => ApiInternalDetail) => void;
}
