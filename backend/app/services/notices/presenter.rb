module Notices
  class Presenter
    def self.call(notice, staff:, detail: false)
      observed = notice[:observed_at]
      reason = if notice.canceled_at || !notice[:unread_for_staff]
        nil
      elsif notice[:seen_version].nil?
        "new"
      elsif notice[:seen_version] < notice.lock_version
        "updated"
      else
        "reminder"
      end
      result = { id: notice.id, title: notice.title, preview: notice.body.truncate(120), event_on: notice.event_on&.iso8601,
        remind_at: notice.remind_at&.iso8601, canceled_at: notice.canceled_at&.iso8601,
        created_at: notice.created_at.iso8601, updated_at: notice.updated_at.iso8601,
        author_name: notice.created_by_staff.staff_master_name, updated_by_name: notice.updated_by_staff.staff_master_name,
        lock_version: notice.lock_version, unread: reason.present?, notification_reason: reason }
      if detail
        result[:body] = notice.body
        result[:read_token] = notice.canceled_at ? nil : ReadSnapshot.issue(notice: notice, staff: staff, observed_at: observed)
      end
      result
    end
  end
end
