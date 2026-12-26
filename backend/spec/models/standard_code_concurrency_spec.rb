require "rails_helper"

RSpec.describe "基本コードの独立接続更新" do
  include_context "independent integrity connections"

  it "親の用途変更と無効化、子の色変更はそれぞれ一方だけ保存する" do
    master = tracked(:standard_master)
    choice = tracked(:standard_list_master, standard_master: master)
    [ master, choice ].each do |record|
      results = concurrently do |index|
        copy = record.class.find(record.id)
        copy.lock_version = 0
        copy.assign_attributes(record == master ? { description: "用途#{index}", active: index.zero? } : { display_color: index.zero? ? "#112233" : "#334455" })
        begin
          copy.save!
          :saved
        rescue ActiveRecord::StaleObjectError
          :conflict
        end
      end
      expect(results).to contain_exactly(:saved, :conflict)
      expect(record.reload.lock_version).to eq(1)
    end
  end
end
