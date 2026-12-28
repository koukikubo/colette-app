class AddDeliveryTrackingToRfCalculationRuns < ActiveRecord::Migration[8.1]
  def change
    add_column :rf_calculation_runs, :start_request_digest, :string
    add_column :rf_calculation_runs, :enqueue_state, :string, null: false, default: "not_registered"
    add_column :rf_calculation_runs, :enqueue_attempted_at, :datetime
    add_column :rf_calculation_runs, :enqueued_at, :datetime
    add_column :rf_calculation_runs, :enqueue_error, :string
    add_column :rf_calculation_runs, :enqueue_attempts, :integer, null: false, default: 0
    add_index :rf_calculation_runs, [ :started_by_staff_id, :start_request_digest ], unique: true, name: "idx_rf_run_staff_request"
    add_check_constraint :rf_calculation_runs, "enqueue_state IN ('not_registered','registering','registered','failed')", name: "rf_run_enqueue_state"
  end
end
