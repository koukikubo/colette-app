module Notices
  class Query
    def self.call(staff:, state: "active", query: nil, on: nil, now: Time.current)
      raise ActionController::BadRequest, "表示条件が不正です" unless %w[active unread canceled].include?(state)
      if query && (!query.is_a?(String) || query.length > 100)
        raise ActionController::BadRequest, "検索語は100文字以内で指定してください"
      end
      connection = Notice.connection
      time = connection.quote(now)
      # 一意制約で本人の既読は1行だけ。GETは書き込まず、日時に達した未確認リマインドを判定する。
      unread = "(notices.canceled_at IS NULL AND (nr.id IS NULL OR nr.read_version < notices.lock_version OR (notices.remind_at <= #{time} AND nr.read_at < notices.remind_at)))"
      join = Notice.sanitize_sql_array([ "LEFT JOIN notice_reads nr ON nr.notice_id = notices.id AND nr.staff_id = ?", staff.id ])
      records = Notice.joins(join)
        .select("notices.*, nr.read_version AS seen_version, nr.read_at AS seen_at, #{unread} AS unread_for_staff, #{time}::timestamptz AS observed_at")
        .includes(created_by_staff: :staff_master, updated_by_staff: :staff_master)
      records = state == "canceled" ? records.where.not(canceled_at: nil) : records.active
      records = records.where(unread) if state == "unread"
      if query.present?
        pattern = "%#{Notice.sanitize_sql_like(query)}%"
        records = records.where("notices.title ILIKE ? OR notices.body ILIKE ?", pattern, pattern)
      end
      if on.present?
        raise ActionController::BadRequest, "日付はYYYY-MM-DDで指定してください" unless on.is_a?(String) && on.match?(/\A\d{4}-\d{2}-\d{2}\z/)
        records = records.where(event_on: Date.iso8601(on))
      end
      records.order(created_at: :desc, id: :desc)
    rescue Date::Error
      raise ActionController::BadRequest, "日付が不正です"
    end

    def self.find(id, staff:)
      # 取消済みの記録も詳細と履歴から確認できるが、通知の対象からは除く。
      record = Notice.find(id)
      call(staff: staff, state: record.canceled_at ? "canceled" : "active").find(id)
    end
  end
end
