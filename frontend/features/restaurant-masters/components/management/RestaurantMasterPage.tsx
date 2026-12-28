"use client";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import * as React from "react";
import { Armchair, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fetchRestaurantMasters } from "@/features/restaurant-masters/api/restaurant-masters-api";

import type { RestaurantMaster } from "@/features/restaurant-masters/types";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isAutomaticSeatType,
  type AutomaticSeatTypeOption,
} from "../../utils/automatic-seat-types";
import { fetchStandardCodes } from "@/features/standard-codes/api/standard-code-api";
import { RestaurantMasterTable } from "./RestaurantMasterTable";
import { useState } from "react";
import { RestaurantMasterEditDialog } from "../dialog/RestaurantMasterEditDialog";
import { RestaurantMasterCreateDialog } from "../dialog/RestaurantMasterCreateDialog";

const RESTAURANT_MASTER_TYPE_KEY = "restaurant_master_type";

export function RestaurantMasterMasterPage() {
  const [RestaurantMasters, setRestaurantMasters] = React.useState<
    RestaurantMaster[]
  >([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const hasRestaurantMasters = RestaurantMasters.length > 0;
  const [RestaurantMasterTypes, setRestaurantMasterTypes] = React.useState<
    AutomaticSeatTypeOption[]
  >([]);
  const [editingRestaurantMaster, setEditingRestaurantMaster] =
    React.useState<RestaurantMaster | null>(null);

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);

  function handleEdit(restaurantMaster: RestaurantMaster) {
    setEditingRestaurantMaster(restaurantMaster);
  }
  React.useEffect(() => {
    let cancelled = false;

    void Promise.all([
      fetchRestaurantMasters(),
      fetchStandardCodes(undefined, ["restaurant_master_type"]),
    ])
      .then(([RestaurantMastersResponse, standardCodesResponse]) => {
        if (cancelled) return;

        const RestaurantMasterTypeMaster =
          standardCodesResponse.data.standard_masters.find(
            (standardMaster) =>
              standardMaster.system_key === RESTAURANT_MASTER_TYPE_KEY &&
              standardMaster.active,
          );

        const activeRestaurantMasterTypes = (
          RestaurantMasterTypeMaster?.items ?? []
        )
          .filter(isAutomaticSeatType)
          .filter((item) => item.active);

        // 登録候補がない設定でも、既存席の履歴・編集は利用できる。
        setRestaurantMasters(RestaurantMastersResponse.data.restaurant_masters);

        setRestaurantMasterTypes(activeRestaurantMasterTypes);
      })
      .catch((caughtError: unknown) => {
        if (cancelled) return;

        console.error(
          "席マスタ画面の初期データ取得に失敗しました。",
          caughtError,
        );

        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "席マスタ画面の初期データ取得に失敗しました。",
        );
      })
      .finally(() => {
        if (cancelled) return;

        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);
  async function refreshRestaurantMasters(): Promise<void> {
    const response = await fetchRestaurantMasters();

    setRestaurantMasters(response.data.restaurant_masters);
  }
  function handleUpdatedRestaurantMaster(
    updatedRestaurantMaster: RestaurantMaster,
  ) {
    setRestaurantMasters((currentRestaurantMasters) =>
      currentRestaurantMasters.map((restaurantMaster) =>
        restaurantMaster.id === updatedRestaurantMaster.id
          ? updatedRestaurantMaster
          : restaurantMaster,
      ),
    );
  }
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div
        data-page-guide="seat-controls"
        className="flex items-start justify-between gap-4"
      >
        <PermissionGate resource="masters">
          <Button
            type="button"
            disabled={
              isLoading || Boolean(error) || RestaurantMasterTypes.length === 0
            }
            onClick={() => setIsCreateDialogOpen(true)}
          >
            席を登録
          </Button>
        </PermissionGate>
        {!isLoading && !error && RestaurantMasterTypes.length === 0 && (
          <p className="text-sm text-muted-foreground">
            新しい席の登録には、有効なテーブル席またはカウンター席の設定が必要です。
          </p>
        )}
        <PermissionGate resource="masters">
          {isCreateDialogOpen && (
            <RestaurantMasterCreateDialog
              open={isCreateDialogOpen}
              onOpenChange={setIsCreateDialogOpen}
              tableTypeOptions={RestaurantMasterTypes}
              onCreated={refreshRestaurantMasters}
            />
          )}
        </PermissionGate>
      </div>

      <div className="rounded-lg border bg-card" aria-live="polite">
        {isLoading && (
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-20" />
            </div>

            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {!isLoading && error && (
          <div className="flex gap-3 p-6">
            <CircleAlert
              className="mt-0.5 size-5 shrink-0 text-destructive"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="font-medium text-destructive">
                席マスタを取得できませんでした
              </p>

              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          </div>
        )}
        {!isLoading && !error && !hasRestaurantMasters && (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-4 rounded-full bg-muted p-3">
              <Armchair
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            <p className="font-medium">登録されている席はありません</p>

            <p className="mt-1 text-sm text-muted-foreground">
              {RestaurantMasterTypes.length > 0
                ? "「席を登録」から最初の席を登録してください。"
                : "席種の設定を確認してから登録してください。"}
            </p>
          </div>
        )}
        {!isLoading && !error && hasRestaurantMasters && (
          <>
            <div data-page-guide="seat-table">
              <RestaurantMasterTable
                RestaurantMasters={RestaurantMasters}
                onEdit={handleEdit}
              />
            </div>
          </>
        )}
      </div>
      {editingRestaurantMaster ? (
        <PermissionGate resource="masters">
          <RestaurantMasterEditDialog
            key={editingRestaurantMaster.id}
            open
            restaurantMaster={editingRestaurantMaster}
            onUpdated={handleUpdatedRestaurantMaster}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setEditingRestaurantMaster(null);
              }
            }}
          />
        </PermissionGate>
      ) : null}
    </div>
  );
}
