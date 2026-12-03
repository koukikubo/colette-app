class NoticeChange < ApplicationRecord
  belongs_to :notice
  belongs_to :staff
  validates :operation, inclusion: { in: %w[create update cancel restore] }
  validates :key_digest, :request_digest, presence: true
end
