require "digest"

module Customers
  class IdempotentCreator
    class ConflictingRequestError < StandardError; end

    # 同じ担当者の同じ登録だけを直列化し、顧客と再送受付を一体で確定する。
    def self.call(attributes:, current_staff:, key:)
      unless key.is_a?(String) && key.match?(/\A[a-zA-Z0-9_-]{16,128}\z/)
        raise ActionController::BadRequest, "Idempotency-Keyを16〜128文字で指定してください"
      end
      input = attributes.to_h.deep_stringify_keys
      key_digest = Digest::SHA256.hexdigest(key)
      request_digest = Digest::SHA256.hexdigest(input.sort.to_h.to_json)
      Customer.transaction do
        lock = Customer.sanitize_sql_array([ "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", "customer:#{current_staff.id}:#{key_digest}" ])
        Customer.connection.execute(lock)
        previous = CustomerCreationRequest.find_by(staff: current_staff, key_digest: key_digest)
        if previous
          raise ConflictingRequestError, "同じ送信キーで内容が異なります。登録結果を確認してください" unless previous.request_digest == request_digest
          next previous.customer
        end
        customer = Customer.create!(input.merge(created_by_staff: current_staff, updated_by_staff: current_staff))
        # 入力本文や個人情報のコピーは残さず、照合用ダイジェストだけ保存する。
        CustomerCreationRequest.create!(staff: current_staff, customer: customer, key_digest: key_digest, request_digest: request_digest)
        customer
      end
    end
  end
end
