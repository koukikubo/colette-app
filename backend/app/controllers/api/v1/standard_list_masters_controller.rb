class Api::V1::StandardListMastersController < Api::V1::BaseController
  before_action :require_owner!,
                only: %i[
                  create
                  update
                ]

  before_action :set_standard_master

  def index
    render_success(
      data: {
        standard_list_masters: @standard_master.standard_list_masters.ordered.map do |item|
          Api::V1::StandardListMasterSerializer.new(item).as_json
        end
      }
    )
  end

  def show
    standard_list_master =
      @standard_master.standard_list_masters.find(params[:id])

    render_success(
      data: {
        standard_list_master:
          Api::V1::StandardListMasterSerializer
            .new(standard_list_master)
            .as_json
      }
    )
  end


  def create
    standard_list_master =
      @standard_master.standard_list_masters.new(standard_list_master_params)

    standard_list_master.position =
    @standard_master.standard_list_masters.maximum(:position).to_i + 1

    standard_list_master.save!

    render_success(
      data: {
        standard_list_master:
          Api::V1::StandardListMasterSerializer
            .new(standard_list_master)
            .as_json
      },
      status: :created
    )
  end

  def update
    standard_list_master =
      @standard_master.standard_list_masters.find(params[:id])

    standard_list_master.update!(standard_list_master_params.to_h.merge(lock_version: required_lock_version))

    render_success(
      data: {
        standard_list_master:
          Api::V1::StandardListMasterSerializer
            .new(standard_list_master)
            .as_json
      }
    )
  end

  private

  # 読み込んだ版を必須にし、設定ロックとは別に古い画面からの上書きを拒否する。
  def required_lock_version
    value = params.require(:standard_list_master).require(:lock_version)
    unless value.is_a?(Integer) && value >= 0
      raise ActionController::BadRequest, "lock_versionは0以上の整数で指定してください"
    end
    value
  end

  def set_standard_master
    @standard_master =
      StandardMaster.find(params[:standard_master_id])
  end

  def standard_list_master_params
    params.expect(
      standard_list_master: %i[
        label
        description
        active
        display_color
      ]
      )
  end
end
