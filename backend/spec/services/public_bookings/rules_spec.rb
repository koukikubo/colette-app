require "rails_helper"

RSpec.describe PublicBookings::Rules do
  let(:config) do
    { weekdays: [ 5 ], start_times: [ "18:00" ], duration_minutes: 90, max_guests: 6, lead_minutes: 30,
      advance_days: 30, closed_dates: [], table_codes: %w[T01 T02 T03] }
  end

  def load_with(combinations)
    described_class.load(config.merge(table_combinations: combinations).to_json)
  end

  it "組み合わせを省略した設定と空の設定を、組み合わせなしとして扱う" do
    expect(described_class.load(config.to_json).table_combinations).to eq([])
    expect(load_with([]).table_combinations).to eq([])
  end

  it "取り消しの締切は省略でき、不正な値では受付を停止する" do
    expect(described_class.load(config.to_json).cancel_lead_minutes).to be_nil
    expect(described_class.load(config.merge(cancel_lead_minutes: 1440).to_json).cancel_lead_minutes).to eq(1440)
    [ nil, -1, "60" ].each do |value|
      expect(described_class.load(config.merge(cancel_lead_minutes: value).to_json)).to be_nil
    end
  end

  it "同じ席を含む複数の組み合わせを受け付ける" do
    combinations = [ { codes: %w[T01 T02], max_guests: 6 }, { codes: %w[T02 T03], max_guests: 5 } ]
    expect(load_with(combinations).table_combinations).to eq(combinations)
  end

  {
    "配列でない" => nil,
    "要素がオブジェクトでない" => [ %w[T01 T02] ],
    "1卓だけ" => [ { codes: %w[T01], max_guests: 6 } ],
    "同じ席の繰り返し" => [ { codes: %w[T01 T01], max_guests: 6 } ],
    "公開対象外の席" => [ { codes: %w[T01 T99], max_guests: 6 } ],
    "定員が範囲外" => [ { codes: %w[T01 T02], max_guests: 0 } ],
    "定員が整数でない" => [ { codes: %w[T01 T02], max_guests: "6" } ],
    "定員の欠落" => [ { codes: %w[T01 T02] } ],
    "未知の項目" => [ { codes: %w[T01 T02], max_guests: 6, note: "窓側" } ],
    "順番だけ違う重複" => [ { codes: %w[T01 T02], max_guests: 6 }, { codes: %w[T02 T01], max_guests: 5 } ]
  }.each do |reason, combinations|
    it "不正な組み合わせ（#{reason}）では受付を停止する" do
      expect(load_with(combinations)).to be_nil
    end
  end
end
