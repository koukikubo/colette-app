"use client";
import { useState, useEffect } from "react";
import { ApiClientError } from "@/lib/api/api-client";
import { useSessionReadRetry } from "@/hooks/useSessionReadRetry";

import type { RestaurantMaster } from "@/features/restaurant-masters/types";
import type {
  StandardCode,
  StandardListCode,
} from "@/features/standard-codes/types";

import { fetchRestaurantMasters } from "@/features/restaurant-masters/api/restaurant-masters-api";
import { fetchStandardCodes } from "@/features/standard-codes/api/standard-code-api";

// 予約フォームで利用する各種マスタ情報を取得するカスタムフック
export type UseReservationFormOptionsResult = {
  requestedRestaurantMasterTypes: StandardListCode[];
  reservationRoutes: StandardListCode[];
  menuTypes: StandardListCode[];
  reservationOccasions: StandardListCode[];
  reservationStatuses: StandardListCode[];

  restaurantMasters: RestaurantMaster[];

  isLoading: boolean;
  errorMessage: string | null;
  errorStatus: number | null;
  hasLoaded: boolean;
  retry: () => void;
};

// 予約（新規登録・編集）フォームで共通使用する基本コードマスタ情報を取得する。
export function useReservationFormOptions(): UseReservationFormOptionsResult {
  const [standardCodes, setStandardCodes] = useState<StandardCode[]>([]);
  const [restaurantMasters, setRestaurantMasters] = useState<
    RestaurantMaster[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [unauthorized, setUnauthorized] = useState(false);
  const [revision, setRevision] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const recoveryRevision = useSessionReadRetry(unauthorized);

  // 予約フォームの初回表示に選択肢として使用する必要なコード情報を取得する。
  useEffect(() => {
    // 画面遷移などでフォームが破棄された場合に、実行中の通信とその後のState更新を止めるために使用する。
    const controller = new AbortController();

    async function loadOptions() {
      setIsLoading(true);
      setErrorMessage(null);
      setUnauthorized(false);
      setErrorStatus(null);

      try {
        // 基本コードと席マスタは互いに依存しないため、並列で取得する。
        const [standardCodesResponse, restaurantMastersResponse] =
          await Promise.all([
            fetchStandardCodes(controller.signal, [
              "restaurant_master_type",
              "reservation_route",
              "reservation_menu_type",
              "reservation_occasion",
              "reservation_status",
            ]),
            fetchRestaurantMasters(controller.signal),
          ]);

        if (controller.signal.aborted) return;
        setHasLoaded(true);
        setStandardCodes(standardCodesResponse.data.standard_masters);
        // 無効な席は除外しない。編集時にはその時点のマスタ情報から選択肢を選択できる形式が好ましいため、全件取得する。
        setRestaurantMasters(restaurantMastersResponse.data.restaurant_masters);
      } catch (error) {
        // 画面遷移による通信キャンセルは取得失敗として扱わない。
        if (controller.signal.aborted) return;
        setUnauthorized(
          error instanceof ApiClientError && error.status === 401,
        );
        const status = error instanceof ApiClientError ? error.status : null;
        setErrorStatus(status);
        setErrorMessage(
          status === 401
            ? "セッションが切れています。再認証後に取得を再開します。"
            : status === 403
              ? "この情報を取得する権限がありません。"
              : "予約フォームのマスタ情報を取得できませんでした。",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadOptions();

    return () => {
      controller.abort();
    };
  }, [recoveryRevision, revision]);

  // standardCodes から system_key が指定されたものを探し、有効なアイテムのみを返す。
  function findActiveStandardListCodes(systemKey: string): StandardListCode[] {
    const standardCode = standardCodes.find(
      (code) => code.system_key === systemKey && code.active,
    );

    return standardCode?.items?.filter((item) => item.active) ?? [];
  }

  return {
    requestedRestaurantMasterTypes: findActiveStandardListCodes(
      "restaurant_master_type",
    ),

    reservationRoutes: findActiveStandardListCodes("reservation_route"),
    menuTypes: findActiveStandardListCodes("reservation_menu_type"),
    reservationOccasions: findActiveStandardListCodes("reservation_occasion"),
    reservationStatuses: findActiveStandardListCodes("reservation_status"),

    restaurantMasters,
    isLoading,
    errorMessage,
    errorStatus,
    hasLoaded,
    // GETだけを再試行する。入力や保存要求は初期化・再送しない。
    retry: () => {
      if (!isLoading) setRevision((value) => value + 1);
    },
  };
}
