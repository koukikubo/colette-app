require "rails_helper"
require "websocket/driver"

RSpec.describe "WebSocketプロトコルの安全な既定値" do
  def socket_for(headers = {})
    env = Rack::MockRequest.env_for("http://localhost/cable", {
      "HTTP_CONNECTION" => "Upgrade", "HTTP_UPGRADE" => "websocket"
    }.merge(headers))
    Struct.new(:env, :writes) do
      def write(data)
        writes << data
      end
    end.new(env, [])
  end

  [ {}, { "HTTP_SEC_WEBSOCKET_KEY1" => "1 2", "HTTP_SEC_WEBSOCKET_KEY2" => "3 4" } ].each_with_index do |headers, index|
    it "旧draft#{index.zero? ? 75 : 76}の接続を既定で拒否する" do
      socket = socket_for(headers)
      driver = WebSocket::Driver.rack(socket)
      messages = []
      errors = []
      driver.on(:message) { |event| messages << event.data }
      driver.on(:error) { |error| errors << error }
      expect(driver.start).to be(false)
      expect(socket.writes.join).to start_with("HTTP/1.1 400")
      expect(errors).not_to be_empty
      expect(messages).to be_empty
    end
  end

  it "通常のRFC6455接続とマスク付きメッセージ受信を維持する" do
    socket = socket_for("HTTP_SEC_WEBSOCKET_VERSION" => "13", "HTTP_SEC_WEBSOCKET_KEY" => Base64.strict_encode64("0123456789abcdef"))
    driver = WebSocket::Driver.rack(socket)
    messages = []
    driver.on(:message) { |event| messages << event.data }
    expect(driver.start).to be(true)
    expect(socket.writes.join).to start_with("HTTP/1.1 101")
    # ローカルの合成フレームだけで実パーサーを通す。ネットワーク・実顧客には接続しない。
    mask = [ 1, 2, 3, 4 ]
    bytes = "hello".bytes.each_with_index.map { |byte, index| byte ^ mask[index % 4] }
    driver.parse([ 0x81, 0x85, *mask, *bytes ].pack("C*"))
    expect(messages).to eq([ "hello" ])
  end
end
