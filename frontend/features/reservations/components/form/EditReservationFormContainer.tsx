"use client";

import { useRef, useState } from "react";
import { useReservationModalDirty } from "../layouts/reservation-modal-dirty-context";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ReservationConflictDialog } from "../dialogs/ReservationConflictDialog";
import { fetchReservation, updateReservation } from "../../api/reservation_api";
import { ApiClientError } from "@/lib/api/api-client";

import { useReservation } from "../../hooks/useReservation";
import type { Reservation, ReservationFormValues } from "../../types";
import {
  buildEditReservationFormValues,
  buildUpdateReservationRequest,
} from "../../utils/reservation-form";
import { useReservationFormOptions } from "../../hooks/useReservationFormOptions";

import { useReservationCustomer } from "../../hooks/useReservationCustomer";
import { useFieldErrors } from "@/hooks/useFieldErrors";

import { ReservationForm } from "./ReservationForm";
import { ReservationUpdateConfirmDialog } from "../dialogs/ReservationUpdateConfirmDialog";
import { useRestaurantMasterAvailability } from "../../hooks/useRestaurantMasterAvailability";
import { validateReservationDateTimes } from "../../utils/reservation-form-validation";
import { ReservationOverlapDialog } from "../dialogs/ReservationOverlapDialog";

type EditReservationFormContentProps = {
  reservation: Reservation;
};

// 取得済みの予約から編集フォームの入力状態を作成する。
function EditReservationFormContent({
  reservation,
}: EditReservationFormContentProps) {
  const router = useRouter();
  const [values, setValues] = useState<ReservationFormValues>(() =>
    buildEditReservationFormValues(reservation),
  );

  const [lockVersion, setLockVersion] = useState(reservation.lock_version);
  const [baseReservation, setBaseReservation] = useState(reservation);
  const [conflict, setConflict] = useState<Reservation | null>(null);
  const [needsComparison, setNeedsComparison] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const attempt = useRef<ReturnType<
    typeof buildUpdateReservationRequest
  > | null>(null);

  const { fieldErrors, clearFieldError, setFieldErrors, clearAllFieldErrors } =
    useFieldErrors();

  const [overlapDialogOpen, setOverlapDialogOpen] = useState(false);

  const {
    customerQuery,
    customers,
    customerSearchPagination,
    isCustomerSearching,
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
    initialCustomerHasNoPhone:
      reservation.customer_id !== null && !reservation.reservation_phone_number,
  });

  const {
    requestedRestaurantMasterTypes,
    reservationRoutes,
    menuTypes,
    reservationOccasions,
    reservationStatuses,
    restaurantMasters,
    isLoading: isOptionsLoading,
    errorMessage: optionsErrorMessage,
    errorStatus: optionsErrorStatus,
    retry: retryOptions,
  } = useReservationFormOptions();

  const initialValues = buildEditReservationFormValues(baseReservation);
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialValues);
  const guard = useReservationModalDirty(isDirty, isSubmitting || uncertain);
  const requestNavigation = (action: () => void) => {
    if (guard.allowDiscard()) guard.release(action);
  };

  const {
    unavailableRestaurantMasterIds,
    isAvailabilityLoading,
    availabilityErrorMessage,
  } = useRestaurantMasterAvailability({
    startsAt: values.starts_at,
    endsAt: values.ends_at,
    reservationId: reservation.id,
  });

  // 確認ダイアログを開く前に、フロントで判断できる入力内容を検証する。
  function handleOpenConfirmDialog() {
    if (needsComparison) {
      void loadComparison();
      return;
    }
    setSubmitErrorMessage(null);
    clearAllFieldErrors();

    const validationErrors = validateReservationDateTimes(values);

    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setConfirmOpen(true);
  }

  // 編集した予約内容をRailsの更新APIへ送信する。
  async function handleSubmit() {
    // 二重クリックによる重複送信を防ぐ。
    if (isSubmitting || needsComparison) return;

    setSubmitErrorMessage(null);
    clearAllFieldErrors();
    setIsSubmitting(true);

    try {
      const request =
        attempt.current ?? buildUpdateReservationRequest(values, lockVersion);
      attempt.current = request;

      await updateReservation(reservation.id, request);

      // 編集の履歴を詳細へ置換し、モーダルを閉じたときに編集画面へ戻らないようにする。
      window.dispatchEvent(new Event("colette:reservations-changed"));
      setUncertain(false);
      attempt.current = null;
      guard.release(() =>
        router.replace(`/reservations/detail/${reservation.id}`),
      );
    } catch (error) {
      // 通信例外でも確認画面を閉じ、保持した本文の明示再試行へ戻す。
      setConfirmOpen(false);
      // CSRF等の事前422は保存結果を確定しない。版競合は最新比較へ、項目検証は再編集へ戻す。
      const definitiveRejection =
        error instanceof ApiClientError &&
        (error.status === 409 ||
          (error.status === 422 &&
            ((!Array.isArray(error.errors) &&
              Object.keys(error.errors).length > 0) ||
              error.code === "customer_reservation_overlap")));
      const ambiguous =
        !(error instanceof ApiClientError) ||
        error.status >= 500 ||
        (uncertain && !definitiveRejection);
      setUncertain(ambiguous);
      if (!ambiguous) attempt.current = null;
      if (error instanceof ApiClientError) {
        // 競合時は、再取得を促す案内もエラーメッセージへ含める。
        if (error.status === 409) {
          setConfirmOpen(false);
          setNeedsComparison(true);
          void loadComparison();
          const conflictGuidance = error.errorMessages[0];

          setSubmitErrorMessage(
            conflictGuidance
              ? `${error.message} ${conflictGuidance}`
              : error.message,
          );

          return;
        }

        setSubmitErrorMessage(error.message);
        // APIエラーをフォーム上で確認できるよう、確認Dialogを閉じる。
        setConfirmOpen(false);

        // バリデーションエラーは、対象の入力項目にも個別表示する。
        if (error.status === 422 && !Array.isArray(error.errors)) {
          setFieldErrors(error.errors);
        }

        if (
          error.status === 422 &&
          error.code === "customer_reservation_overlap"
        ) {
          setOverlapDialogOpen(true);
        }

        return;
      }
      // APIで定義されていない例外には、共通のエラーを表示する。
      setSubmitErrorMessage("予約の更新中に予期しないエラーが発生しました。");
    } finally {
      // 成功・失敗に関係なく、送信中の状態を解除する。
      setIsSubmitting(false);
    }
  }
  async function loadComparison() {
    setComparisonLoading(true);
    try {
      const response = await fetchReservation(reservation.id);
      setConflict(response.data.reservation);
    } catch {
      setSubmitErrorMessage(
        "最新の予約を取得できませんでした。入力は保持しています。再取得してください。",
      );
    } finally {
      setComparisonLoading(false);
    }
  }
  if (isOptionsLoading) {
    return <p className="p-6">フォームの選択肢を読み込んでいます。</p>;
  }

  if (optionsErrorMessage) {
    return (
      <div className="space-y-3 p-6">
        <p className="text-destructive" role="alert">
          {optionsErrorMessage}
        </p>
        {optionsErrorStatus !== 401 && optionsErrorStatus !== 403 && (
          <Button type="button" onClick={retryOptions}>
            選択肢を再取得
          </Button>
        )}
      </div>
    );
  }

  // 重複した予約日を指定して予約一覧へ移動する。
  function handleViewReservations() {
    const reservationDate = values.starts_at.slice(0, 10);

    setOverlapDialogOpen(false);
    requestNavigation(() =>
      router.push(`/reservations?date=${reservationDate}`),
    );
  }

  return (
    <>
      {needsComparison && (
        <Button
          type="button"
          disabled={comparisonLoading}
          onClick={() => void loadComparison()}
        >
          最新の予約を取得して比較
        </Button>
      )}
      {conflict && (
        <ReservationConflictDialog
          key={conflict.lock_version}
          base={baseReservation}
          mine={values}
          latest={conflict}
          onClose={() => setConflict(null)}
          format={(key, value) => {
            if (key === "restaurant_master_ids" && Array.isArray(value))
              return (
                value
                  .map(
                    (id) =>
                      restaurantMasters.find((item) => item.id === id)?.name ??
                      `席ID ${id}`,
                  )
                  .join("、") || "未割当"
              );
            const options = {
              reservation_status_id: reservationStatuses,
              requested_restaurant_master_type_id:
                requestedRestaurantMasterTypes,
              reservation_route_id: reservationRoutes,
              menu_type_id: menuTypes,
              occasion_id: reservationOccasions,
            };
            if (key in options)
              return (
                options[key as keyof typeof options].find(
                  (item) => item.id === value,
                )?.label ??
                (value == null
                  ? "未指定"
                  : `現在選択できない項目（ID: ${value}）`)
              );
            if (key === "customer_id")
              return value == null
                ? "顧客未選択"
                : value === conflict.customer_id
                  ? (conflict.customer?.name ?? `顧客ID ${value}`)
                  : value === baseReservation.customer_id
                    ? (baseReservation.customer?.name ?? `顧客ID ${value}`)
                    : values.reservation_name;
            return Array.isArray(value)
              ? value.join("、")
              : String(value ?? "未指定");
          }}
          onApply={(merged) => {
            setValues(merged);
            setBaseReservation(conflict);
            setLockVersion(conflict.lock_version);
            setConflict(null);
            setNeedsComparison(false);
            setSubmitErrorMessage(null);
          }}
        />
      )}
      {guard.message && <p role="alert">{guard.message}</p>}
      {uncertain && (
        <div role="alert">
          <p>前回の更新結果が未確認です。入力・版を保持しています。</p>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSubmit()}
          >
            前回の更新を再試行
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
        restaurantMasters={restaurantMasters}
        onSubmit={handleOpenConfirmDialog}
        errorMessage={submitErrorMessage}
        isSubmitting={isSubmitting}
        readOnly={uncertain}
        submitLabel="予約を更新"
        submittingLabel="更新中…"
        customerQuery={customerQuery}
        customers={customers}
        isCustomerSearching={isCustomerSearching}
        customerSearchError={customerSearchError}
        onCustomerQueryChange={setCustomerQuery}
        onCustomerSearch={handleCustomerSearch}
        onCustomerSelect={handleCustomerSelect}
        customerSearchPagination={customerSearchPagination}
        hasSearchedCustomers={hasSearchedCustomers}
        fieldErrors={fieldErrors}
        onClearFieldError={clearFieldError}
        onCustomerClear={handleCustomerClear}
        selectedCustomerHasNoPhone={selectedCustomerHasNoPhone}
        unavailableRestaurantMasterIds={unavailableRestaurantMasterIds}
        isAvailabilityLoading={isAvailabilityLoading}
        availabilityErrorMessage={availabilityErrorMessage}
        cancelLabel="閉じる"
        onCancel={() => {
          requestNavigation(() => {
            router.replace(`/reservations/detail/${reservation.id}`);
          });
        }}
      />

      <ReservationOverlapDialog
        open={overlapDialogOpen}
        onOpenChange={setOverlapDialogOpen}
        onViewReservations={handleViewReservations}
      />

      <ReservationUpdateConfirmDialog
        open={confirmOpen}
        reservation={baseReservation}
        values={values}
        requestedRestaurantMasterTypes={requestedRestaurantMasterTypes}
        reservationRoutes={reservationRoutes}
        menuTypes={menuTypes}
        reservationOccasions={reservationOccasions}
        reservationStatuses={reservationStatuses}
        isSubmitting={isSubmitting}
        onOpenChange={setConfirmOpen}
        onConfirm={handleSubmit}
        restaurantMasters={restaurantMasters}
      />
    </>
  );
}

type EditReservationFormContainerProps = {
  reservationId: number;
};

// URLから受け取った予約IDを使い、編集対象の予約を取得する。
export function EditReservationFormContainer({
  reservationId,
}: EditReservationFormContainerProps) {
  const { reservation, isLoading, errorMessage, errorStatus, retry } =
    useReservation(reservationId);

  if (isLoading) {
    return <p className="p-6">予約情報を読み込んでいます。</p>;
  }

  if (errorMessage) {
    return (
      <div className="space-y-3 p-6">
        <p className="text-destructive" role="alert">
          {errorMessage}
        </p>
        {errorStatus !== 401 && errorStatus !== 403 && errorStatus !== 404 && (
          <Button type="button" onClick={retry}>
            予約情報を再取得
          </Button>
        )}
      </div>
    );
  }

  if (!reservation) {
    return (
      <p className="p-6 text-destructive" role="alert">
        予約情報を表示できませんでした。
      </p>
    );
  }

  return (
    <EditReservationFormContent
      key={reservation.id}
      reservation={reservation}
    />
  );
}
