class RecoverRfCalculationDeliveriesJob < ApplicationJob
  queue_as :default

  # scheduler/worker停止後も未登録・登録応答喪失・未開始の同一履歴を回収する。
  def perform
    RfCalculationRun.where(execution_source: "manual", status: %w[pending processing])
      .where("enqueue_attempted_at IS NULL OR enqueue_attempted_at <= ?", Rf::CalculationRunDelivery::RETRY_AFTER.ago)
      .find_each do |run|
        Rf::CalculationRunDelivery.call(calculation_run: run)
      end
  end
end
