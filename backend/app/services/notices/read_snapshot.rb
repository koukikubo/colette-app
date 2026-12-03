module Notices
  class ReadSnapshot
    def self.verifier
      Rails.application.message_verifier("notice-read-snapshot-v1")
    end
    # 画面に返した版と時刻を署名する。遅れた応答/再試行で未来のリマインドや新版を既読にしない。
    def self.issue(notice:, staff:, observed_at:)
      verifier.generate({ "notice_id" => notice.id, "staff_id" => staff.id, "version" => notice.lock_version,
        "observed_at" => observed_at.iso8601(6) }, purpose: "notice_read", expires_in: 4.hours)
    end
    def self.record!(id:, staff:, token:)
      payload = token.is_a?(String) && verifier.verified(token, purpose: "notice_read")
      unless payload && payload["staff_id"] == staff.id && payload["notice_id"].to_s == id.to_s
        raise ActionController::BadRequest, "閲覧情報が無効です。詳細を再取得してください"
      end
      Notice.transaction do
        notice = Notice.lock.find(id)
        next if notice.canceled_at
        version = payload.fetch("version")
        time = Time.iso8601(payload.fetch("observed_at"))
        raise ActionController::BadRequest, "閲覧情報が不正です" if version > notice.lock_version || time > Time.current
        record = NoticeRead.find_or_initialize_by(notice: notice, staff: staff)
        if record.new_record? || version > record.read_version || (version == record.read_version && time > record.read_at)
          record.update!(read_version: version, read_at: time)
        end
      end
    end
  end
end
