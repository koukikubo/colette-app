class Notice < ApplicationRecord
  belongs_to :created_by_staff, class_name: "Staff"
  belongs_to :updated_by_staff, class_name: "Staff"
  has_many :notice_reads, dependent: :restrict_with_error
  has_many :notice_changes, dependent: :restrict_with_error
  scope :active, -> { where(canceled_at: nil) }
  before_validation do
    self.title = title&.strip
    self.body = body&.strip
  end
  validates :title, presence: true, length: { maximum: 120 }
  validates :body, presence: true, length: { maximum: 10000 }
  validate :valid_schedule
  def snapshot
    slice("title", "body", "event_on", "remind_at", "canceled_at", "lock_version").as_json
  end
  private
  def valid_schedule
    errors.add(:event_on, "は正しい日付で指定してください") if event_on_before_type_cast.present? && event_on.nil?
    errors.add(:event_on, "は1900〜2100年で指定してください") if event_on && !(1900..2100).cover?(event_on.year)
    errors.add(:remind_at, "は正しい日時で指定してください") if remind_at_before_type_cast.present? && remind_at.nil?
    if remind_at_changed? && remind_at && remind_at <= Time.current
      errors.add(:remind_at, "はこれからの日時を指定してください")
    end
  end
end
