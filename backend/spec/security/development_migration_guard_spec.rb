require "rails_helper"

RSpec.describe "開発DB migrationの接続ガード" do
  self.use_transactional_tests = false
  let(:configuration) { { database: "backend_development", host: "db", port: 5432 } }
  let(:actual) { { "name" => "backend_development", "host" => "172.20.0.2", "port" => 5432 } }
  let(:connection) { double(select_one: actual) }
  let(:context) { double(migrate: nil) }
  around do |example|
    original = ENV["COLETTE_CONFIRM_DEV_MIGRATION"]
    ENV["COLETTE_CONFIRM_DEV_MIGRATION"] = "1"
    example.run
  ensure
    original ? ENV["COLETTE_CONFIRM_DEV_MIGRATION"] = original : ENV.delete("COLETTE_CONFIRM_DEV_MIGRATION")
  end
  before do
    allow(ActiveRecord::Tasks::DatabaseTasks).to receive(:dump_schema)
    allow(Rails).to receive(:env).and_return("development".inquiry)
    allow(ActiveRecord::Base).to receive(:connection_db_config).and_return(double(configuration_hash: configuration))
    allow(ActiveRecord::Base).to receive(:connection).and_return(connection)
    allow(ActiveRecord::Base).to receive(:connection_pool).and_return(double(migration_context: context))
    allow(Addrinfo).to receive(:getaddrinfo).with("db", 5432, nil, :STREAM).and_return([ double(ip_address: "172.20.0.2") ])
  end
  def execute
    load Rails.root.join("bin/migrate-development.rb")
  end
  it "同名でも外部ホストなら接続前に拒否する" do
    configuration[:host] = "production.example"
    expect(connection).not_to receive(:select_one)
    expect(context).not_to receive(:migrate)
    expect { execute }.to raise_error(SystemExit)
  end
  it "設定と実サーバーの住所が違えば拒否する" do
    actual["host"] = "203.0.113.1"
    expect(context).not_to receive(:migrate)
    expect { execute }.to raise_error(SystemExit)
  end
  it "実DB名やポートが違えば拒否する" do
    actual["name"] = "backend_production"
    expect(context).not_to receive(:migrate)
    expect { execute }.to raise_error(SystemExit)
  end
  it "確認済みのCompose開発DBだけを同じプロセスで更新する" do
    expect(context).to receive(:migrate).once.ordered
    expect(ActiveRecord::Tasks::DatabaseTasks).to receive(:dump_schema).once.ordered
    execute
  end
end
