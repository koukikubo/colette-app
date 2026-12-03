require "digest"
module Notices
  class Writer
    class Conflict < StandardError; end
    def self.call(operation:, staff:, attributes:, key:, id: nil)
      unless key.is_a?(String) && key.match?(/\A[a-zA-Z0-9_-]{16,128}\z/)
        raise ActionController::BadRequest, "Idempotency-Keyを指定してください"
      end
      key_digest = Digest::SHA256.hexdigest(key)
      input = attributes.to_h.deep_stringify_keys
      digest = Digest::SHA256.hexdigest({ operation: operation, id: id.to_s, input: input.sort.to_h }.to_json)
      Notice.transaction do
        # 同一担当者・送信キーだけ直列化する。予約の席ロックとは独立させる。
        lock = Notice.sanitize_sql_array([ "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", "notice:#{staff.id}:#{key_digest}" ])
        Notice.connection.execute(lock)
        previous = NoticeChange.find_by(staff: staff, key_digest: key_digest)
        if previous
          raise Conflict, "同じ送信キーで内容が異なります" unless previous.request_digest == digest
          next previous.notice
        end
        notice = operation == "create" ? Notice.new(created_by_staff: staff) : Notice.lock.find(id)
        before = operation == "create" ? {} : notice.snapshot
        if operation != "create"
          version = input.delete("lock_version")
          raise ActionController::BadRequest, "lock_versionを整数で指定してください" unless version.is_a?(Integer) && version >= 0
          raise ActiveRecord::StaleObjectError.new(notice, operation) unless notice.lock_version == version
        end
        case operation
        when "create", "update"
          raise Conflict, "取消済みのお知らせは編集できません" if notice.canceled_at
          notice.assign_attributes(input.slice("title", "body", "event_on", "remind_at"))
        when "cancel"
          raise Conflict, "すでに取り消されています" if notice.canceled_at
          notice.canceled_at = Time.current
        when "restore"
          raise Conflict, "取消済みではありません" unless notice.canceled_at
          notice.canceled_at = nil
        else
          raise ActionController::BadRequest, "操作が不正です"
        end
        notice.updated_by_staff = staff
        notice.save!
        NoticeChange.create!(notice: notice, staff: staff, operation: operation, key_digest: key_digest,
          request_digest: digest, before_state: before, after_state: notice.snapshot)
        notice
      end
    end
  end
end
