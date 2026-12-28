module Api
  module V1
    class StandardMasterSerializer < ApplicationSerializer
      # ページ分割した一覧では選択肢を別に取得するため、itemsを省ける。
      def initialize(resource, include_items: true)
        super(resource)
        @include_items = include_items
      end

      def as_json
        data = {
          id: resource.id,
          lock_version: resource.lock_version,
          system_key: resource.system_key,
          display_code: resource.display_code,
          name: resource.name,
          description: resource.description,
          active: resource.active,
          position: resource.position,
          usage_place_id: resource.usage_place_id,
          usage_place: resource.usage_place&.slice(:id, :key, :name, :description),
          input_type: resource.input_type,
          input_group: resource.input_group,
          customer_detail_mode: resource.customer_detail_mode,
          customer_detail_group: resource.customer_detail_group
        }
        return data unless @include_items

        data.merge(
          items: resource.standard_list_masters.sort_by { |item| [ item.position, item.id ] }.map do |item|
            Api::V1::StandardListMasterSerializer.new(item).as_json
          end
        )
      end
    end
  end
end
