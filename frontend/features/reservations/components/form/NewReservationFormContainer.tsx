"use client";
import { useRef, useState } from "react";
import { useReservationModalDirty } from "../layouts/reservation-modal-dirty-context";
import {
  useReservationFormOptions,
  type UseReservationFormOptionsResult,
} from "../../hooks/useReservationFormOptions";

import { Button } from "@/components/ui/button";
import type {
  ReservationCreateRequest,
  ReservationFormValues,
} from "../../types";
import {
  buildNewReservationFormValues,
  buildCreateReservationRequest,
} from "../../utils/reservation-form";
import { ReservationForm } from "./ReservationForm";
import { createReservation } from "../../api/reservation_api";
import { ApiClientError } from "@/lib/api/api-client";
import { useRouter } from "next/navigation";

import { useFieldErrors } from "@/hooks/useFieldErrors";
import { useReservationCustomer } from "../../hooks/useReservationCustomer";
import { useRestaurantMasterAvailability } from "../../hooks/useRestaurantMasterAvailability";
import { ReservationOverlapDialog } from "../dialogs/ReservationOverlapDialog";

// 新規登録Containerが親から受け取るデータ
type NewReservationFormContainerProps = {
  // 初期日時を作るための対象日
  targetDate: string;
  startTime?: string;
  restaurantMasterId?: number;
  modal?: boolean;
};

// 新規予約フォームの入力値と登録処理を管理する
function NewReservationFormContent(
  props: NewReservationFormContainerProps & {
    options: UseReservationFormOptionsResult;
  },
) {
  const router = useRouter();
  const targetDate = props.targetDate;
  // 対象日から初期値を作り、入力中の値として管理する
  const [values, setValues] = useState<ReservationFormValues>(() => {
    const initial = buildNewReservationFormValues({
      targetDate,
      startTime: props.startTime,
      restaurantMasterId: props.restaurantMasterId,
    });
    // 表示名や固定IDではなく、有効な基本コードの予約確定を初期選択する。
    initial.reservation_status_id =
      props.options.reservationStatuses.find(
        (status) => status.code === "confirmed" && status.active,
      )?.id ?? null;
    const seat = props.options.restaurantMasters.find(
      (seat) => seat.id === props.restaurantMasterId && seat.active,
    );
    if (seat) {
      initial.requested_restaurant_master_type_id =
        seat.restaurant_master_type_id;
      initial.guest_count = Math.min(initial.guest_count, seat.capacity);
    } else initial.restaurant_master_ids = [];
    return initial;
  });
  const [initialValues] = useState(values);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { fieldErrors, setFieldErrors, clearFieldError, clearAllFieldErrors } =
    useFieldErrors();

  // 応答が失われても、同じ操作の本文とキーを再利用する。
  const attempt = useRef<{
    payload: ReservationCreateRequest;
    key: string;
  } | null>(null);
  const [hasUncertainAttempt, setHasUncertainAttempt] = useState(false);
  const [created, setCreated] = useState(false);
  const submitting = useRef(false);
  const guard = useReservationModalDirty(
    !created && JSON.stringify(values) !== JSON.stringify(initialValues),
    isSubmitting || hasUncertainAttempt,
  );

  const [overlapDialogOpen, setOverlapDialogOpen] = useState(false);

  const {
    customerQuery,
    customers,
    isCustomerSearching,
    customerSearchPagination,
    customerSearchError,
    hasSearchedCustomers,
    selectedCustomerHasNoPhone,
    setCustomerQuery,
    handleCustomerSearch,
    handleCustomerSelect,
    handleCustomerClear,
  } = useReservationCustomer({
    setValues,
    clearFieldError,
  });

  // 新規・編集フォームで共通利用するマスタ選択肢を取得する。
  const {
    requestedRestaurantMasterTypes,
    reservationRoutes,
    menuTypes,
    reservationOccasions,
    reservationStatuses,
    restaurantMasters,
  } = props.options;

  const {
    unavailableRestaurantMasterIds,
    isAvailabilityLoading,
    availabilityErrorMessage,
  } = useRestaurantMasterAvailability({
    startsAt: values.starts_at,
    endsAt: values.ends_at,
  });

  // 予約登録APIを呼び出す
  async function handleSubmit(retryPrevious = false) {
    if (submitting.current || created) return;
    const input = buildCreateReservationRequest(values);
    if (
      hasUncertainAttempt &&
      !retryPrevious &&
      JSON.stringify(input) !== JSON.stringify(attempt.current?.payload)
    ) {
      setErrorMessage(
        "前回の登録結果が未確認です。「前回の内容で再試行」で確認してから、予約詳細で変更してください。",
      );
      return;
    }
    if (!hasUncertainAttempt || !attempt.current) {
      if (
        !attempt.current ||
        JSON.stringify(input) !== JSON.stringify(attempt.current.payload)
      ) {
        attempt.current = { payload: input, key: crypto.randomUUID() };
      }
    }
    submitting.current = true;

    setErrorMessage(null);
    clearAllFieldErrors();
    setIsSubmitting(true);

    try {
      const current = attempt.current!;
      await createReservation(current.payload, current.key);
      setHasUncertainAttempt(false);
      setCreated(true);
      // 成功したら対象日の予約一覧へ戻る
      guard.release(() => {
        if (props.modal) {
          router.back();
          window.dispatchEvent(new Event("colette:reservations-changed"));
        } else router.push(`/reservations?date=${targetDate}`);
      });
    } catch (error) {
      // 5xx・通信切断は保存済みか判断できないため、別の作成へ切り替えない。
      if (!(error instanceof ApiClientError) || error.status >= 500)
        setHasUncertainAttempt(true);
      if (error instanceof ApiClientError) {
        // 再試行前のCSRF等の拒否では、最初の保存結果は確定しない。
        // 既に結果不明なら、元のキー・本文を保持して新規作成へ切り替えない。
        setErrorMessage(error.message);

        if (error.status === 422 && !Array.isArray(error.errors)) {
          setFieldErrors(error.errors);
          // Railsの入力検証による拒否は未保存が確定するため、修正入力へ戻せる。
          setHasUncertainAttempt(false);
        }

        if (
          error.status === 422 &&
          error.code === "customer_reservation_overlap"
        ) {
          setOverlapDialogOpen(true);
        }

        return;
      }
      // 失敗したらエラーメッセージを表示する
      setErrorMessage("予約の登録中に予期しないエラーが発生しました。");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  // 重複した予約日を指定して予約一覧へ移動する。
  function handleViewReservations() {
    const reservationDate = values.starts_at.slice(0, 10);

    setOverlapDialogOpen(false);
    if (guard.allowDiscard())
      guard.release(() => router.push(`/reservations?date=${reservationDate}`));
  }

  // 入力値と変更用の関数をReservationFormへ渡す
  return (
    <>
      {guard.message && <p role="alert">{guard.message}</p>}
      {hasUncertainAttempt && (
        <div role="alert" className="space-y-2 rounded border p-4">
          <p>
            前回の登録結果が未確認です。同じ内容で再試行すると、登録済みの場合も同じ予約を確認できます。
          </p>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSubmit(true)}
          >
            前回の内容で再試行
          </Button>
        </div>
      )}
      <ReservationForm
        values={values}
        onChange={setValues}
        requestedRestaurantMasterTypes={requestedRestaurantMasterTypes}
        reservationRoutes={reservationRoutes}
        menuTypes={menuTypes}
        reservationOccasion={reservationOccasions}
        reservationStatuses={reservationStatuses}
        onSubmit={() => void handleSubmit()}
        errorMessage={errorMessage}
        isSubmitting={
          isSubmitting ||
          created ||
          props.options.isLoading ||
          Boolean(props.options.errorMessage)
        }
        readOnly={hasUncertainAttempt}
        customerQuery={customerQuery}
        customers={customers}
        customerSearchPagination={customerSearchPagination}
        isCustomerSearching={isCustomerSearching}
        customerSearchError={customerSearchError}
        onCustomerQueryChange={setCustomerQuery}
        onCustomerSearch={handleCustomerSearch}
        onCustomerSelect={handleCustomerSelect}
        hasSearchedCustomers={hasSearchedCustomers}
        fieldErrors={fieldErrors}
        onClearFieldError={clearFieldError}
        onCustomerClear={handleCustomerClear}
        selectedCustomerHasNoPhone={selectedCustomerHasNoPhone}
        restaurantMasters={restaurantMasters}
        unavailableRestaurantMasterIds={unavailableRestaurantMasterIds}
        isAvailabilityLoading={isAvailabilityLoading}
        availabilityErrorMessage={availabilityErrorMessage}
      />
      <ReservationOverlapDialog
        open={overlapDialogOpen}
        onOpenChange={setOverlapDialogOpen}
        onViewReservations={handleViewReservations}
      />
    </>
  );
}

// 選択肢の取得完了後に一度だけ入力状態を作り、effectで利用者の入力を上書きしない。
export function NewReservationFormContainer(
  props: NewReservationFormContainerProps,
) {
  const options = useReservationFormOptions();
  if (!options.hasLoaded && options.isLoading)
    return <p role="status">予約の選択肢を読み込んでいます。</p>;
  return (
    <>
      {options.errorMessage && (
        <div className="space-y-3 p-4">
          <p role="alert">{options.errorMessage}</p>
          {options.errorStatus !== 401 && options.errorStatus !== 403 && (
            <Button
              type="button"
              disabled={options.isLoading}
              onClick={options.retry}
            >
              選択肢を再取得
            </Button>
          )}
        </div>
      )}
      {(!options.errorMessage || options.hasLoaded) && (
        <NewReservationFormContent {...props} options={options} />
      )}
    </>
  );
}
