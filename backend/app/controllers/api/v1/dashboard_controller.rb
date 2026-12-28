class Api::V1::DashboardController < Api::V1::BaseController
  def show
    now = Time.current
    today = now.to_date
    unless params[:view].blank? || params[:view] == "summary"
      raise ActionController::BadRequest, "viewはsummaryを指定してください"
    end
    data = { date: today, as_of: now, summary: Dashboard::DailySummary.call(now: now) }
    # 新しい画面は集計だけを取得する。既存の既定レスポンスは互換性のため維持する。
    return render_success(data: data) if params[:view] == "summary"
    reservations = Reservation.on_date(today)
    active = reservations.active
    pending = active.where(completed_at: nil)
    upcoming = pending.includes(:customer, :requested_restaurant_master_type, :reservation_status,
      :reservation_route, :menu_type, :occasion, :restaurant_masters,
      created_by_staff: :staff_master, updated_by_staff: :staff_master).order(:starts_at, :id).limit(10)
    current = RfSetting.first&.current_calculation_run
    monthly = RfCalculationRun.where(execution_source: "monthly").order(scheduled_month: :desc).first
    render_success(data: { date: today, as_of: now,
      summary: data.fetch(:summary),
      reservations: Api::V1::ReservationSerializer.collection(upcoming),
      rf: { base_date: current&.base_date, monthly_state: monthly&.monthly_apply_state, monthly_error: monthly&.monthly_apply_error } })
  end
end
