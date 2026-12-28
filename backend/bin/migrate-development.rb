require "socket"

# 設定名だけでなくCompose内の実接続先も検証し、同じプロセスでmigrationする。
config = ActiveRecord::Base.connection_db_config.configuration_hash
unless ENV["COLETTE_CONFIRM_DEV_MIGRATION"] == "1" && Rails.env.development? &&
    config[:database] == "backend_development" && config[:host] == "db" &&
    config.fetch(:port, 5432).to_i == 5432
  abort "Refusing migration: local Compose development database required"
end
connection = ActiveRecord::Base.connection
actual = connection.select_one("SELECT current_database() AS name, host(inet_server_addr()) AS host, inet_server_port() AS port")
addresses = Addrinfo.getaddrinfo("db", 5432, nil, :STREAM).map(&:ip_address)
unless actual["name"] == "backend_development" && actual["port"].to_i == 5432 && addresses.include?(actual["host"])
  abort "Refusing migration: active database server does not match local Compose"
end
ActiveRecord::Base.connection_pool.migration_context.migrate
# migrationと同じ接続を検証した後、CIのschema:loadにも変更を引き継ぐ。
ActiveRecord::Tasks::DatabaseTasks.dump_schema(ActiveRecord::Base.connection_db_config)
