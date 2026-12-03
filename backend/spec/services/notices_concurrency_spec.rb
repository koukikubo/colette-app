require "rails_helper"
RSpec.describe "お知らせの独立接続での競合" do
  include_context "independent integrity connections"
  after do
    notices = Notice.where(title: @marker)
    NoticeRead.where(notice: notices).delete_all
    NoticeChange.where(notice: notices).delete_all
    notices.delete_all
  end
  it "同一キーの並行登録を1件にし、異なるキーの同時更新は片方を拒否する" do
    staff = tracked(:staff, staff_master: tracked(:staff_master))
    key = SecureRandom.uuid
    attributes = { title: @marker, body: "並行登録" }
    ids = concurrently { Notices::Writer.call(operation: "create", staff: staff, attributes: attributes, key: key).id }
    expect(ids.uniq.size).to eq(1)
    id = ids.first
    results = concurrently do |index|
      Notices::Writer.call(operation: "update", id: id, staff: staff,
        attributes: attributes.merge(body: "更新#{index}", lock_version: 0), key: SecureRandom.uuid)
      :ok
    rescue ActiveRecord::StaleObjectError
      :conflict
    end
    expect(results).to contain_exactly(:ok, :conflict)
    expect(NoticeChange.where(notice_id: id).count).to eq(2)
  end
end
