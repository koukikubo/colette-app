class Api::V1::NoticeReadsController < Api::V1::BaseController
  # 担当者IDを受け取らず、ログイン本人が閲覧した署名付き版だけを既読にする。
  def create
    input = params.expect(notice_read: [ :token ])
    Notices::ReadSnapshot.record!(id: params[:notice_id], staff: current_staff, token: input[:token])
    render_success(data: { recorded: true })
  end
end
