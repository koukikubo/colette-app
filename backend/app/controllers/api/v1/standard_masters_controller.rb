class Api::V1::StandardMastersController < Api::V1::BaseController
  include ApiPagination

  def index
    keyword = params[:query].presence || params[:q].presence
    standard_masters =
      StandardMaster
      .search(query: keyword, active: params[:active])
      .includes(:usage_place)

    # 全件取得の既存契約は維持し、入力画面だけ必要な用途へ絞れるようにする。
    if params.key?(:system_keys)
      keys = params[:system_keys]
      unless keys.is_a?(Array) && keys.length.between?(1, 20) && keys.all? { |key| key.is_a?(String) && key.match?(/\A[a-z][a-z0-9_]{0,63}\z/) }
        raise ActionController::BadRequest, "system_keysは1〜20件の業務キー配列で指定してください"
      end
      standard_masters = standard_masters.where(system_key: keys.uniq)
    end

    # pageを指定した管理画面だけを20件ずつ返す。指定なしの入力画面は従来どおり全件と選択肢を返す。
    return render_page(standard_masters) if params.key?(:page)

    render_success(
      data: {
        usage_places: usage_places,
        standard_masters: standard_masters.includes(:standard_list_masters).ordered.map do |standard_master|
          Api::V1::StandardMasterSerializer.new(standard_master).as_json
        end
      }
    )
  end

  def show
    standard_master =
      StandardMaster
      .includes(:usage_place, :standard_list_masters)
      .find(params[:id])

    render_success(
      data: {
        standard_master: Api::V1::StandardMasterSerializer.new(standard_master).as_json
      }
    )
  end

  def create
    standard_master = StandardMaster.new(standard_master_params)

    # 件数上限と採番を同じロック内で確認し、同時追加でも重複させない。
    StandardMaster.transaction do
      StandardCodes::ConfigurationLock.acquire!
      standard_master.position = StandardMaster.maximum(:position).to_i + 1
      standard_master.save!
    end

    render_success(
      data: {
        standard_master:
          Api::V1::StandardMasterSerializer.new(standard_master).as_json
      },
      status: :created
    )
  end

  def update
    standard_master = StandardMaster.find_by!(id: params[:id])

    standard_master.update!(standard_master_params.to_h.merge(lock_version: required_lock_version))

    render_success(
      data: {
        standard_master:
          Api::V1::StandardMasterSerializer.new(standard_master).as_json
      }
    )
  end

  private

  def render_page(relation)
    pagination = pagination_params
    return unless pagination

    result = paginate(relation.by_number, **pagination)
    render_success(
      data: {
        usage_places: usage_places,
        standard_masters: result[:records].map do |standard_master|
          Api::V1::StandardMasterSerializer.new(standard_master, include_items: false).as_json
        end,
        pagination: result[:metadata]
      }
    )
  end

  def usage_places
    StandardCodeUsagePlace.ordered.map { |place| place.slice(:id, :key, :name, :description) }
  end

  # 読み込んだ版を必須にし、設定ロックとは別に古い画面からの上書きを拒否する。
  def required_lock_version
    value = params.require(:standard_master).require(:lock_version)
    unless value.is_a?(Integer) && value >= 0
      raise ActionController::BadRequest, "lock_versionは0以上の整数で指定してください"
    end
    value
  end

  def standard_master_params
    attributes = params.expect(
      standard_master: %i[
        name
        description
        active
        usage_place_id
        input_type
        input_group
        customer_detail_mode
        customer_detail_group
      ]
    )
    if (attributes.keys & %w[usage_place_id input_type input_group]).any? &&
        (attributes.keys & %w[customer_detail_mode customer_detail_group]).any?
      raise ActionController::BadRequest, "新旧の項目設定を同時に指定できません"
    end
    attributes
  end
end
