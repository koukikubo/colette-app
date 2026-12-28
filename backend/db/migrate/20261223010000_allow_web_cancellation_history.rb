class AllowWebCancellationHistory < ActiveRecord::Migration[8.1]
  # お客様のWeb取消だけ担当者なしの履歴を認め、スタッフ操作では引き続き必須にする。
  def change
    change_column_null :reservation_result_changes, :staff_id, true
    add_check_constraint :reservation_result_changes,
      "(staff_id IS NULL) = (operation = 'web_cancel')",
      name: "reservation_result_changes_actor"
  end
end
