class Api::V1::BaseController < ApplicationController
  # protect_from_forgery with: :null_session
  before_action -> { response.set_header("Cache-Control", "no-store") }
  before_action :require_staff_login!
  before_action :require_write_permission!
  rescue_from ActiveRecord::RecordNotFound, with: :render_not_found
  rescue_from ActionController::BadRequest, with: :render_bad_request
  rescue_from ActionController::ParameterMissing, with: :render_bad_request
  rescue_from ActionController::InvalidAuthenticityToken,
            with: :render_invalid_authenticity_token
  rescue_from ActiveRecord::RecordInvalid,
            with: :render_record_invalid
  rescue_from ActiveRecord::StaleObjectError,
            with: :render_stale_object_error

  # 本番環境用の例外処理
  # rescue_from StandardError, with: :render_internal_server_error
  private

  # セッションに保存されたスタッフが、現在も操作可能か確認する。
  def current_staff
    return @current_staff if defined?(@current_staff)
    record = StaffSession.for_token(session[:staff_token]).includes(staff: :staff_master).first
    unless record && !record.expired? && record.staff.login_allowed?
      record&.destroy!
      reset_session
      return @current_staff = nil
    end
    # 一覧の自動ポーリングだけでは無操作期限を延ばさない。
    # UIの操作通知はcurrent API、保存操作は更新系リクエストで記録する。
    if !request.get? || (controller_path == "api/v1/staff/sessions" && action_name == "current")
      record.update!(last_seen_at: Time.current)
    end
    staff = record.staff

    @current_staff = staff
  end

  # スタッフがログイン中かどうかを判定
  def staff_logged_in?
    current_staff.present?
  end

  # ログイン必須API用の認証チェック
  def require_staff_login!
    return if staff_logged_in?

    render_error(
      message: "ログインが必要です",
      status: :unauthorized
    )
  end
  # オーナー権限が必要なAPI用の権限チェック
  def require_owner!
    return if current_staff&.staff_master_role_code == "owner"

    render_error(
      message: "この操作を行う権限がありません",
      status: :forbidden
    )
  end

  def require_write_permission!
    return if request.get? || request.head? || request.options?
    # 案内状態は本人専用の設定。viewerにも許可し、業務データの更新権限は広げない。
    return if %w[api/v1/staff/sessions api/v1/staff/passwords api/v1/staff/guide_states api/v1/notice_reads].include?(controller_path)
    staff = current_staff
    return unless staff
    return if staff.staff_master_role_code == "owner"
    if staff.staff_master_role_code == "operator" &&
        %w[api/v1/customers api/v1/reservations api/v1/notices].include?(controller_path)
      return
    end
    render_error(message: "この操作を行う権限がありません", status: :forbidden)
  end

  def render_record_invalid(error)
    render_validation_error(error.record)
  end

  # 正常系JSONレスポンス統一
  def render_success(data: {}, status: :ok)
    render json: {
        status: "success",
        data: data
        }, status: status
  end

  # リクエストパラメータが不正な場合のレスポンス
  def render_bad_request(error)
    render_error(
      message: "リクエストパラメータが不正です",
      errors: [ error.message ],
      status: :bad_request
    )
  end

  # 異常系JSONレスポンス統一
  def render_error(
    message: "An error occurred",
    errors: [],
    status: :unprocessable_content,
    code: nil
  )
    response_body = {
      status: "error",
      message: message,
      errors: errors
    }

    # エラーの種類をフロント側で安全に判別する必要がある場合だけcodeを含める。
    response_body[:code] = code if code.present?

    render json: response_body, status: status
  end

  # CSRFトークンが不正な場合のレスポンス
  def render_invalid_authenticity_token(error)
    render_error(
      message: "CSRFトークンが不正です",
      errors: [ error.message ],
      status: :unprocessable_content
    )
  end

  # ActiveRecord::RecordNotFound例外をキャッチして404エラーを返す
  def render_not_found(error)
    render_error(
      message: "データが見つかりませんでした",
      errors: [ error.message ],
      status: :not_found
    )
  end

  def render_internal_server_error(error)
    logger.error error.message
    logger.error error.backtrace.join("\n")

    render_error(
      message: "サーバーエラーが発生しました",
      errors: [ error.message ],
      status: :internal_server_error
    )
  end

  # 楽観ロックにより更新が競合した場合のレスポンス
  def render_stale_object_error(error)
    resource_name = error.record.class.model_name.human

    render_error(
      message: "#{resource_name}は別の担当者によって更新されています",
      errors: [
        "最新の#{resource_name}を再取得してから、もう一度操作してください"
      ],
      status: :conflict
    )
  end

  def render_validation_error(record, code: nil)
    render_error(
      message: "入力内容に誤りがあります",
      errors: record.errors.to_hash(full_messages: true),
      status: :unprocessable_content,
      code: code
    )
  end
end
