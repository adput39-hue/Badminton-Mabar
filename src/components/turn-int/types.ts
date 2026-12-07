import type { ApiInternalDetail } from "@/lib/api-types";

export interface TurnIntTabProps {
  detail: ApiInternalDetail;
  reload: () => Promise<void>;
}
