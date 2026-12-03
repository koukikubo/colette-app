class Api::V1::NoticesController < Api::V1::BaseController
  include ApiPagination
  before_action :require_editor!, only: %i[create update cancel restore history]
  rescue_from Notices::Writer::Conflict do |error|
    render_error(message: error.message, status: :conflict, code: "notice_conflict")
  end
  def index
    pagination = pagination_params
    return unless pagination
    records = Notices::Query.call(staff: current_staff, state: params[:state] || "active", query: params[:q], on: params[:on])
    result = paginate(records, **pagination)
    render_success(data: { notices: result[:records].map { |notice| present(notice) }, pagination: result[:metadata] })
  end
  def summary
    # 件数と先頭5件を同じSQLスナップショットから返す。
    records = Notices::Query.call(staff: current_staff, state: "unread").select("COUNT(*) OVER() AS total_unread").limit(5).to_a
    render_success(data: { unread_count: records.first&.[](:total_unread).to_i, notices: records.map { |notice| present(notice) } })
  end
  def show
    render_notice(params[:id])
  end
  def create
    record = write("create")
    render_notice(record.id, status: :created)
  end
  def update
    render_notice(write("update").id)
  end
  def cancel
    render_notice(write("cancel").id)
  end
  def restore
    render_notice(write("restore").id)
  end
  def history
    pagination = pagination_params
    return unless pagination
    records = paginate(Notice.find(params[:id]).notice_changes.includes(staff: :staff_master).order(id: :desc), **pagination)
    render_success(data: { changes: records[:records].map { |change|
      { id: change.id, operation: change.operation, staff_name: change.staff.staff_master_name, created_at: change.created_at.iso8601,
        before_state: change.before_state, after_state: change.after_state }
    }, pagination: records[:metadata] })
  end
  private
  def require_editor!
    return if %w[owner operator].include?(current_staff.staff_master_role_code)
    render_error(message: "この操作を行う権限がありません", status: :forbidden)
  end
  def present(notice, detail: false)
    Notices::Presenter.call(notice, staff: current_staff, detail: detail)
  end
  def render_notice(id, status: :ok)
    render_success(data: { notice: present(Notices::Query.find(id, staff: current_staff), detail: true) }, status: status)
  end
  def write(operation)
    attributes = params.expect(notice: %i[title body event_on remind_at lock_version])
    Notices::Writer.call(operation: operation, attributes: attributes, staff: current_staff,
      key: request.headers["Idempotency-Key"], id: params[:id])
  end
end
