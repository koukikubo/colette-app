module Rf
  class CalculationRunDelivery
    RETRY_AFTER = 5.minutes

    # アプリDBの履歴をoutboxとして使う。queue DBとの原子性には依存しない。
    # 登録直前に状態を記録し、応答喪失やプロセス停止でも同じ履歴を回収できる。
    def self.call(calculation_run:)
      attempt = nil
      calculation_run.with_lock do
        return calculation_run unless calculation_run.delivery_retryable?
        attempt = calculation_run.enqueue_attempts + 1
        calculation_run.update!(enqueue_attempts: attempt, enqueue_state: "registering", enqueue_attempted_at: Time.current, enqueue_error: nil)
      end
      begin
        job = RfCalculationRunJob.perform_later(calculation_run.id)
        raise ActiveJob::EnqueueError, "Job registration aborted" unless job
        calculation_run.with_lock do
          next unless calculation_run.enqueue_attempts == attempt
          calculation_run.update!(enqueue_state: "registered", enqueued_at: Time.current, enqueue_error: nil)
        end
      rescue StandardError
        # Queueの内部例外・接続文字列はレスポンスや履歴へ保存しない。
        calculation_run.with_lock do
          next unless calculation_run.enqueue_attempts == attempt
          calculation_run.update!(enqueue_state: "failed", enqueue_error: "Job登録を確認できません。同じ履歴から再登録できます。")
        end
      end
      calculation_run
    end
  end
end
