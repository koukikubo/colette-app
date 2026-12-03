class NoticeRead < ApplicationRecord
  belongs_to :notice
  belongs_to :staff
  validates :read_version, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
  validates :read_at, presence: true
end
