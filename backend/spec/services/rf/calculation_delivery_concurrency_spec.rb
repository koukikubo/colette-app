require "rails_helper"
require "timeout"

RSpec.describe "RF Job配送記録と計算完了の独立接続" do
  self.use_transactional_tests = false

  # workerがprocessingを確定した直後に、別接続のenqueue応答を返す順序を固定する。
  # 配送メタデータで業務版を進めると、workerの完了保存が古い版として拒否される。
  [ true, false ].each do |enqueue_succeeded|
    it "登録応答（成功=#{enqueue_succeeded}）の記録で実行中の計算を失敗させない" do
      rule_set = RfRuleSet.create!(name: "配送競合検証", version: RfRuleSet.maximum(:version).to_i + 1,
        aggregation_months: 24, frequency_window_months: 12,
        status: "published", published_at: Time.current)
      run = RfCalculationRun.create!(rf_rule_set: rule_set,
        base_date: Date.new(2026, 12, 1), aggregation_started_on: Date.new(2024, 12, 1),
        frequency_started_on: Date.new(2025, 12, 1))
      ready = Queue.new
      resume = Queue.new
      worker = nil
      allow(Rf::CalculationInputs).to receive(:call) do
        ready << true
        resume.pop
        {}
      end
      allow(RfCalculationRunJob).to receive(:perform_later) do |id|
        worker = Thread.new do
          Thread.current.report_on_exception = false
          ActiveRecord::Base.connection_pool.with_connection do
            Rf::CalculationRunner.call(calculation_run: RfCalculationRun.find(id), recover: true)
          end
        end
        Timeout.timeout(15) { ready.pop }
        raise ActiveJob::EnqueueError, "Queue response lost" unless enqueue_succeeded
        double("registered job")
      end

      Rf::CalculationRunDelivery.call(calculation_run: run)
      expect(run.reload.enqueue_state).to eq(enqueue_succeeded ? "registered" : "failed")
      resume << true
      expect { Timeout.timeout(15) { worker.value } }.not_to raise_error
      expect(run.reload.status).to eq("completed")
      expect(run.failure_message).to be_nil
      expect(run.customer_rf_rank_results.count).to eq(0)
    ensure
      worker&.kill if worker&.alive?
      worker&.join
      run&.customer_rf_rank_results&.delete_all
      RfCalculationRun.where(id: run.id).delete_all if run&.persisted?
      RfRuleSet.where(id: rule_set.id).delete_all if rule_set&.persisted?
    end
  end
end
