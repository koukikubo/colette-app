# 来店結果の監査と、応答喪失後の再送照合を同じ確定記録で扱う。
class ReservationResultChange < ApplicationRecord
  # お客様本人の操作。架空のスタッフを記録しない。
  WEB_CANCEL = "web_cancel"

  belongs_to :reservation
  belongs_to :staff, optional: true
  validates :staff, presence: true, unless: -> { operation == WEB_CANCEL }
  validates :operation, :key_digest, :request_digest, presence: true
  validates :reason, length: { maximum: 1000 }

  def actor_name
    operation == WEB_CANCEL ? "お客様（Web）" : staff.staff_master.name
  end
end
