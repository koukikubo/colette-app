require "digest"

module RestaurantMasters
  class IdempotentCreator
    class ConflictingRequestError < StandardError; end

    # 同じ担当者の同じ登録だけを直列化し、席と再送受付を一体で確定する。
    def self.call(attributes:, current_staff:, key:)
      unless key.is_a?(String) && key.match?(/\A[a-zA-Z0-9_-]{16,128}\z/)
        raise ActionController::BadRequest, "Idempotency-Keyを16〜128文字で指定してください"
      end
      input = attributes.to_h.deep_stringify_keys
      key_digest = Digest::SHA256.hexdigest(key)
      request_digest = Digest::SHA256.hexdigest(input.sort.to_h.to_json)
      RestaurantMaster.transaction do
        lock = RestaurantMaster.sanitize_sql_array([ "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", "seat:#{current_staff.id}:#{key_digest}" ])
        RestaurantMaster.connection.execute(lock)
        previous = RestaurantMasterCreationRequest.find_by(staff: current_staff, key_digest: key_digest)
        if previous
          raise ConflictingRequestError, "同じ送信キーで内容が異なります。登録結果を確認してください" unless previous.request_digest == request_digest
          next previous.restaurant_master
        end
        seat = CreateService.call(attributes: input, current_staff: current_staff)
        # 入力本文や個人情報のコピーは残さず、照合用ダイジェストだけ保存する。
        RestaurantMasterCreationRequest.create!(staff: current_staff, restaurant_master: seat, key_digest: key_digest, request_digest: request_digest)
        seat
      end
    end
  end
end
