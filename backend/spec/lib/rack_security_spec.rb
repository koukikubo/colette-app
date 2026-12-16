require "spec_helper"
require "rack"
require "stringio"

RSpec.describe "Rackの外部入力解析" do
  # RailsやDBを起動せず、小さな合成リクエストで実際のmultipartパーサーを検証する。
  def parse_multipart(body, content_type)
    env = Rack::MockRequest.env_for("/", method: "POST", input: body,
      "CONTENT_TYPE" => content_type)
    Rack::Multipart.parse_multipart(env)
  end

  it "別パラメータ内のboundary文字列を区切りとして受け付けない" do
    body = "--EVIL\r\nContent-Disposition: form-data; name=\"guest_count\"\r\n\r\n99\r\n--EVIL--\r\n"
    expect(parse_multipart(body, 'multipart/form-data; name=" boundary=EVIL"')).to be_nil
  end

  it "引用符付きboundaryに含まれるカンマを切り落とさない" do
    body = "--booking,1\r\nContent-Disposition: form-data; name=\"guest_count\"\r\n\r\n2\r\n--booking,1--\r\n"
    expect(parse_multipart(body, 'multipart/form-data; boundary="booking,1"')).to eq("guest_count" => "2")
  end

  it "折り返されたContent-IDを改行入りのパラメータ名にしない" do
    body = "--booking\r\nContent-ID: customer\r\n name\r\n\r\nexample\r\n--booking--\r\n"
    result = parse_multipart(body, "multipart/form-data; boundary=booking")
    expect(result.keys).not_to be_empty
    expect(result.keys).to all(satisfy { |key| !key.match?(/[\r\n]/) })
  end

  it "通常の予約入力を変更せず解析する" do
    body = "--booking\r\nContent-Disposition: form-data; name=\"guest_count\"\r\n\r\n2\r\n--booking--\r\n"
    expect(parse_multipart(body, "multipart/form-data; boundary=booking")).to eq("guest_count" => "2")
  end
end
