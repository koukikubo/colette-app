require "rails_helper"
RSpec.describe "社内お知らせ", type: :request do
  include_context "authenticated request"
  include ActiveSupport::Testing::TimeHelpers
  let(:payload) { { title: "本日の注意事項", body: "社長は午後不在です", event_on: Date.current.iso8601, remind_at: nil } }
  def publish(attributes = payload, headers: authenticated_headers)
    post "/api/v1/notices", params: { notice: attributes }, headers: headers, as: :json
  end
  def notice
    response.parsed_body.dig("data", "notice")
  end
  def summary
    get "/api/v1/notices/summary"
    response.parsed_body.fetch("data")
  end
  def acknowledge(token, id)
    post "/api/v1/notices/#{id}/read", params: { notice_read: { token: token } }, headers: authenticated_headers, as: :json
  end
  it "未認証を拒否する" do
    get "/api/v1/notices"
    expect(response).to have_http_status(:unauthorized)
  end
  it "operatorが登録し、同じ再送は同じ1件・1履歴となる" do
    login!
    headers = authenticated_headers
    publish(headers: headers)
    expect(response).to have_http_status(:created)
    id = notice.fetch("id")
    publish(headers: headers)
    expect(notice.fetch("id")).to eq(id)
    expect(Notice.count).to eq(1)
    expect(NoticeChange.count).to eq(1)
    publish(payload.merge(title: "別内容"), headers: headers)
    expect(response).to have_http_status(:conflict)
    expect(Notice.count).to eq(1)
  end
  it "送信キーと内容・日時を検証し、失敗を部分保存しない" do
    login!
    publish(headers: csrf_headers.except("Idempotency-Key"))
    expect(response).to have_http_status(:bad_request)
    publish(payload.merge(body: " "))
    expect(response).to have_http_status(:unprocessable_content)
    publish(payload.merge(event_on: "invalid"))
    expect(response).to have_http_status(:unprocessable_content)
    publish(payload.merge(remind_at: 1.hour.ago.iso8601))
    expect(response).to have_http_status(:unprocessable_content)
    expect(Notice.count).to eq(0)
    expect(NoticeChange.count).to eq(0)
  end
  it "viewerは一覧・詳細・本人の既読だけを操作できる" do
    login!
    publish
    id = notice.fetch("id")
    login_staff.staff_master.update!(role_code: "viewer")
    login!
    get "/api/v1/notices/#{id}"
    token = notice.fetch("read_token")
    expect(response).to have_http_status(:ok)
    acknowledge(token, id)
    expect(response).to have_http_status(:ok)
    expect(summary.fetch("unread_count")).to eq(0)
    publish
    expect(response).to have_http_status(:forbidden)
    patch "/api/v1/notices/#{id}", params: { notice: payload.merge(lock_version: 0) }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:forbidden)
    post "/api/v1/notices/#{id}/cancel", params: { notice: { lock_version: 0 } }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:forbidden)
    get "/api/v1/notices/#{id}/history"
    expect(response).to have_http_status(:forbidden)
  end
  it "公開・既読・本文更新・古い閲覧応答を区別する" do
    login!
    publish
    first = notice
    expect(summary.fetch("unread_count")).to eq(1)
    get "/api/v1/notices/#{first.fetch('id')}"
    token = notice.fetch("read_token")
    acknowledge(token, first.fetch("id"))
    expect(summary.fetch("unread_count")).to eq(0)
    patch "/api/v1/notices/#{first.fetch('id')}", params: { notice: payload.merge(body: "内容を更新", lock_version: 0) }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:ok)
    expect(notice.fetch("lock_version")).to eq(1)
    acknowledge(token, first.fetch("id"))
    expect(summary.fetch("notices").first.fetch("notification_reason")).to eq("updated")
  end
  it "日時到達と再試行を区別し、同じリマインドを重複させない" do
    login!
    travel_to Time.zone.local(2026, 12, 3, 23, 59) do
      publish(payload.merge(remind_at: (Time.current + 2.minutes).iso8601))
      first = notice
      acknowledge(first.fetch("read_token"), first.fetch("id"))
      expect(summary.fetch("unread_count")).to eq(0)
      travel 3.minutes
      acknowledge(first.fetch("read_token"), first.fetch("id"))
      expect(summary.fetch("unread_count")).to eq(1)
      expect(summary.fetch("notices").first.fetch("notification_reason")).to eq("reminder")
      get "/api/v1/notices/#{first.fetch('id')}"
      acknowledge(notice.fetch("read_token"), first.fetch("id"))
      expect(summary.fetch("unread_count")).to eq(0)
      expect(NoticeRead.count).to eq(1)
    end
  end
  it "別担当者用の閲覧情報と改ざんを拒否する" do
    login!
    publish
    first = notice
    other = create(:staff)
    record = Notice.find(first.fetch("id"))
    token = Notices::ReadSnapshot.issue(notice: record, staff: other, observed_at: Time.current)
    acknowledge(token, record.id)
    expect(response).to have_http_status(:bad_request)
    acknowledge("invalid", record.id)
    expect(response).to have_http_status(:bad_request)
    expect(NoticeRead.count).to eq(0)
  end
  it "古い編集を409で拒否し、取消と復元を監査する" do
    login!
    publish
    first = notice
    id = first.fetch("id")
    patch "/api/v1/notices/#{id}", params: { notice: payload.merge(title: "最新", lock_version: 0) }, headers: authenticated_headers, as: :json
    patch "/api/v1/notices/#{id}", params: { notice: payload.merge(title: "古い入力", lock_version: 0) }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:conflict)
    expect(Notice.find(id).title).to eq("最新")
    headers = authenticated_headers
    2.times { post "/api/v1/notices/#{id}/cancel", params: { notice: { lock_version: 1 } }, headers: headers, as: :json }
    expect(response).to have_http_status(:ok)
    expect(summary.fetch("unread_count")).to eq(0)
    get "/api/v1/notices", params: { state: "canceled" }
    expect(response.parsed_body.dig("data", "notices").size).to eq(1)
    post "/api/v1/notices/#{id}/restore", params: { notice: { lock_version: 2 } }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:ok)
    get "/api/v1/notices/#{id}/history"
    expect(response.parsed_body.dig("data", "changes").map { |c| c.fetch("operation") }).to eq(%w[restore cancel update create])
  end
  it "検索・日付・ページ分割を適用し、不正な指定を拒否する" do
    login!
    publish
    publish(payload.merge(title: "別の日", event_on: Date.tomorrow.iso8601))
    get "/api/v1/notices", params: { q: "注意", on: Date.current.iso8601, per_page: 1 }
    expect(response.parsed_body.dig("data", "pagination", "total_count")).to eq(1)
    get "/api/v1/notices", params: { state: "invalid" }
    expect(response).to have_http_status(:bad_request)
    get "/api/v1/notices", params: { q: [ "a" ] }
    expect(response).to have_http_status(:bad_request)
  end
  it "監査保存の失敗で本文も巻き戻す" do
    login!
    publish
    id = notice.fetch("id")
    allow(NoticeChange).to receive(:create!).and_raise(ActiveRecord::RecordInvalid.new(NoticeChange.new))
    patch "/api/v1/notices/#{id}", params: { notice: payload.merge(title: "保存失敗", lock_version: 0) }, headers: authenticated_headers, as: :json
    expect(response).to have_http_status(:unprocessable_content)
    expect(Notice.find(id).title).to eq(payload[:title])
    expect(Notice.find(id).lock_version).to eq(0)
  end
end
