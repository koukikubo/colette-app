require "rails_helper"

RSpec.describe "RF計算のJob配送復旧" do
  include ActiveJob::TestHelper
  include ActiveSupport::Testing::TimeHelpers
  let(:staff) { create(:staff) }
  let(:rule_set) { RfRuleSet.create!(name: "配送復旧", version: 1, aggregation_months: 24, frequency_window_months: 12, status: "published", published_at: Time.current) }
  let(:base_date) { Date.new(2026, 12, 1) }
  let(:key) { SecureRandom.uuid }
  before do
    allow(Rf::RuleSetValidator).to receive(:call).and_return(Rf::RuleSetValidator::Result.new(errors: [], warnings: []))
  end
  def start(date: base_date)
    Rf::CalculationRunStarter.call(rule_set: rule_set, base_date: date, started_by_staff: staff, request_key: key)
  end

  it "Queue登録失敗後も同じキーで同じ履歴を再登録できる" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_raise(ActiveJob::EnqueueError, "private queue URL")
    first = start
    expect(first.enqueue_state).to eq("failed")
    expect(first.enqueue_error).not_to include("private")
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(double("job"))
    expect { expect(start.id).to eq(first.id) }.not_to change(RfCalculationRun, :count)
    expect(first.reload.enqueue_state).to eq("registered")
    expect(RfSetting.first&.current_calculation_run_id).to be_nil
  end

  it "登録応答を失っても再配送で履歴を増やさず完了結果を変更しない" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_raise(ActiveJob::EnqueueError)
    run = start
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(double("job"))
    expect { start }.not_to change(RfCalculationRun, :count)
    run.reload.update!(status: "completed", completed_at: Time.current)
    expect(RfCalculationRunJob).not_to receive(:perform_later)
    expect(start.status).to eq("completed")
  end

  it "schedulerやworkerが停止して登録済みのままでも期限後に同じIDを回収する" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(double("job"))
    run = start
    expect { RecoverRfCalculationDeliveriesJob.perform_now }.not_to change(RfCalculationRun, :count)
    expect(RfCalculationRunJob).to have_received(:perform_later).once
    travel 6.minutes do
      RecoverRfCalculationDeliveriesJob.perform_now
      expect(RfCalculationRunJob).to have_received(:perform_later).with(run.id).twice
    end
  end

  it "同じキーで別の条件を開始しない" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(double("job"))
    start
    expect { start(date: base_date.prev_day) }.to raise_error(Rf::CalculationRunStarter::RequestConflictError)
    expect(RfCalculationRun.count).to eq(1)
  end

  it "登録コールバックが中止された場合も失敗として追跡する" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(false)
    expect(start.enqueue_state).to eq("failed")
  end
  it "登録済みのJobを重複配信しても完了日時と結果を置き換えない" do
    allow(RfCalculationRunJob).to receive(:perform_later).and_return(double("job"))
    run = start
    RfCalculationRunJob.perform_now(run.id)
    expect(run.reload.status).to eq("completed")
    completed_at = run.completed_at
    RfCalculationRunJob.perform_now(run.id)
    expect(run.reload.completed_at).to eq(completed_at)
    expect(RfCalculationRun.count).to eq(1)
  end

end
