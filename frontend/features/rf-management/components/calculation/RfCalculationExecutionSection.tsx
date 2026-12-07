"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/staff-auth/hooks/use-auth";
import { ApiClientError } from "@/lib/api/api-client";

import { createRfCalculationRun } from "../../api/rf-management-api";
import { useRfSettings } from "../../hooks/useRfSettings";

type RfCalculationExecutionSectionProps = {
  reloadKey?: number;
  onCalculationCompleted?: () => void;
};

function todayDate() {
  const now = new Date();
  const timezoneOffset = now.getTimezoneOffset() * 60_000;

  return new Date(now.getTime() - timezoneOffset).toISOString().slice(0, 10);
}

type StartOperation = {
  key: string;
  input: { rf_rule_set_id: number; base_date: string };
};
function readOperation(staffId: number | undefined): StartOperation | null {
  if (!staffId || typeof window === "undefined") return null;
  try {
    const value = JSON.parse(
      sessionStorage.getItem(`colette:rf-start:v1:${staffId}`) ?? "null",
    );
    return value &&
      typeof value.key === "string" &&
      /^[A-Za-z0-9_-]{16,128}$/.test(value.key) &&
      Number.isSafeInteger(value.input?.rf_rule_set_id) &&
      /^\d{4}-\d{2}-\d{2}$/.test(value.input?.base_date)
      ? value
      : null;
  } catch {
    return null;
  }
}

function calculationErrorMessage(error: unknown) {
  if (!(error instanceof ApiClientError)) {
    return "RF計算を実行できませんでした。";
  }

  return error.errorMessages[0] ?? error.message;
}

function RfCalculationExecutionForm({
  reloadKey = 0,
  onCalculationCompleted,
  staffId,
}: RfCalculationExecutionSectionProps & { staffId?: number }) {
  const { staff } = useAuth();
  const isOwner = staff?.staff_master.role_code === "owner";

  const [settingsRecovery, setSettingsRecovery] = useState(0);
  const {
    settings,
    isLoading,
    errorMessage: settingsErrorMessage,
  } = useRfSettings(reloadKey + settingsRecovery);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [restored] = useState(() => readOperation(staffId));
  const operation = useRef<{
    key: string;
    input: { rf_rule_set_id: number; base_date: string };
  } | null>(restored);
  const [pendingInput, setPendingInput] = useState(restored?.input ?? null);
  const [uncertain, setUncertain] = useState(!!restored);
  const [baseDate, setBaseDate] = useState(
    () => restored?.input.base_date ?? todayDate(),
  );
  // 結果不明のキーを保持し、再読み込みでも自動送信せず明示再試行へ戻す。
  function remember(value: StartOperation | null, completedKey?: string) {
    if (!staffId) return;
    try {
      if (value)
        sessionStorage.setItem(
          `colette:rf-start:v1:${staffId}`,
          JSON.stringify(value),
        );
      else if (completedKey && readOperation(staffId)?.key === completedKey)
        sessionStorage.removeItem(`colette:rf-start:v1:${staffId}`);
    } catch {
      /* メモリ内のキーは保持する。 */
    }
  }
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (operation.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState<string | null>(
    null,
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // operatorには計算実行UIを表示しない。
  if (!isOwner) {
    return null;
  }

  const publishedRuleSet = settings?.published_rule_set ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!publishedRuleSet && !operation.current) {
      setSubmitErrorMessage("公開中のRFルールがありません。");
      return;
    }

    if (!baseDate) {
      setSubmitErrorMessage("計算基準日を入力してください。");
      return;
    }

    if (isSubmitting) return;
    if (!operation.current)
      operation.current = {
        key: crypto.randomUUID(),
        input: { rf_rule_set_id: publishedRuleSet!.id, base_date: baseDate },
      };
    const currentOperation = operation.current;
    remember(currentOperation);
    setPendingInput(currentOperation.input);
    setIsSubmitting(true);
    setSubmitErrorMessage(null);
    setSuccessMessage(null);

    try {
      const response = await createRfCalculationRun(
        currentOperation.input,
        currentOperation.key,
      );
      if (!mounted.current) return;
      operation.current = null;
      remember(null, currentOperation.key);
      setUncertain(false);

      setSuccessMessage(
        response.data.calculation_run.enqueue_state === "failed"
          ? "計算履歴は保存済みですがJob登録を確認できません。計算履歴の再登録から復旧できます。"
          : "RF計算を受け付けました。完了状況は計算履歴で確認してください。",
      );
      onCalculationCompleted?.();
    } catch (error) {
      if (!mounted.current) return;
      // 結果不明後のCSRF等の事前拒否では、元の保存結果が判明しない。
      const definitive =
        error instanceof ApiClientError &&
        ((error.status === 422 && error.code === "rf_calculation_rejected") ||
          (!uncertain &&
            [400, 401, 403, 404, 409, 422].includes(error.status)));
      setUncertain(!definitive);
      if (definitive) {
        if (
          error instanceof ApiClientError &&
          error.code === "rf_calculation_rejected"
        )
          setSettingsRecovery((value) => value + 1);
        operation.current = null;
        remember(null, currentOperation.key);
      }
      setSubmitErrorMessage(
        definitive
          ? calculationErrorMessage(error)
          : "計算開始の結果を確認できません。同じ条件・送信キーで再試行してください。履歴からも確認できます。",
      );
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="rf-calculation-execution-heading">
      <div className="mb-3">
        <h2
          id="rf-calculation-execution-heading"
          className="text-lg font-semibold"
        >
          RF計算を実行
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          公開中のルールと計算基準日を使用して、顧客のRFランクを計算します。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>計算条件</CardTitle>
        </CardHeader>

        <CardContent>
          {settingsErrorMessage && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {settingsErrorMessage}
            </div>
          )}

          {uncertain && (
            <p role="status">
              前回の計算開始が未確認です（ルールID{" "}
              {pendingInput?.rf_rule_set_id} ／ 基準日 {pendingInput?.base_date}
              ）。同じ操作を再試行してください。
            </p>
          )}
          {submitErrorMessage && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {submitErrorMessage}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-green-600/40 bg-green-600/10 p-3 text-sm text-green-700"
            >
              {successMessage}
            </div>
          )}

          <form
            className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end"
            onSubmit={handleSubmit}
          >
            <div className="space-y-2">
              <Label>使用するRFルール</Label>

              <div className="min-h-10 rounded-md border px-3 py-2 text-sm">
                {isLoading
                  ? "読み込み中..."
                  : publishedRuleSet
                    ? `${publishedRuleSet.name}（バージョン ${publishedRuleSet.version}）`
                    : "公開中のRFルールはありません"}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="rf-calculation-base-date">計算基準日</Label>

              <Input
                id="rf-calculation-base-date"
                type="date"
                value={baseDate}
                max={todayDate()}
                disabled={isSubmitting || uncertain}
                onChange={(event) => setBaseDate(event.target.value)}
                required
              />
            </div>

            <Button
              type="submit"
              disabled={
                isLoading ||
                isSubmitting ||
                Boolean(settingsErrorMessage) ||
                (!publishedRuleSet && !uncertain)
              }
            >
              {isSubmitting
                ? "計算中..."
                : uncertain
                  ? "同じ計算開始を再試行"
                  : "RF計算を実行"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

export function RfCalculationExecutionSection(
  props: RfCalculationExecutionSectionProps,
) {
  const { staff } = useAuth();
  if (staff?.staff_master.role_code !== "owner") return null;
  return (
    <RfCalculationExecutionForm key={staff.id} {...props} staffId={staff.id} />
  );
}
