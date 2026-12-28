module Rf
  class CalculationRunStarter
    class InvalidRuleSetError < StandardError; end
    class RequestConflictError < StandardError; end

    def self.call(rule_set:, base_date:, started_by_staff: nil, request_key: nil)
      new(
        rule_set: rule_set,
        base_date: base_date,
        started_by_staff: started_by_staff, request_key: request_key
      ).call
    end

    def initialize(rule_set:, base_date:, started_by_staff:, request_key: nil)
      @rule_set = rule_set
      @base_date = base_date.to_date
      @started_by_staff = started_by_staff
      @request_digest = Digest::SHA256.hexdigest(request_key) if request_key
    end

    def call
      calculation_run = ConfigurationLock.synchronize do
        existing = RfCalculationRun.find_by(started_by_staff: started_by_staff, start_request_digest: @request_digest) if @request_digest
        if existing
          unless existing.rf_rule_set_id == rule_set.id && existing.base_date == base_date
            raise RequestConflictError, "同じ送信キーで計算条件を変更できません"
          end
          existing
        else
          validate_rule_set!
          create_calculation_run!
        end
      end
      # 別DBのworkerが、未コミットの履歴を先に読み込まないようにする。
      Rf::CalculationRunDelivery.call(calculation_run: calculation_run)
      calculation_run
    end

    private

    attr_reader :rule_set, :base_date, :started_by_staff

    def validate_rule_set!
      unless rule_set.status == "published"
        raise InvalidRuleSetError,
              "公開済みのRFルールを指定してください"
      end

      validation_result = Rf::RuleSetValidator.call(rule_set)

      return if validation_result.valid?

      messages =
        validation_result
          .errors
          .map { |error| error[:message] }

      raise InvalidRuleSetError, messages.join(" / ")
    end

    def create_calculation_run!
      RfCalculationRun.create!(
        start_request_digest: @request_digest,
        rf_rule_set: rule_set,
        previous_run: current_calculation_run,
        started_by_staff: started_by_staff,
        base_date: base_date,
        aggregation_started_on: base_date.advance(
          months: -rule_set.aggregation_months
        ),
        frequency_started_on: base_date.advance(
          months: -rule_set.frequency_window_months
        )
      )
    end

    def current_calculation_run
      RfSetting.first&.current_calculation_run
    end
  end
end
