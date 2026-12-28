# 基本コードと選択肢コードで共通の、5桁番号（idの0埋め）・検索・番号の上限。
module StandardCodeNumbering
  extend ActiveSupport::Concern

  MAX_NUMBER = 99_999
  NUMBER_DIGITS = 5

  included do
    # 番号は登録時に決まるため、登録直後に確認して取り消す。飛び番があっても6桁にしない。
    after_create :reject_number_over_limit
    scope :by_number, -> { order(:id) }
  end

  class_methods do
    # 番号・名称・説明の部分一致。%と_は普通の文字として扱い、大文字小文字は区別しない。
    def search(query: nil, active: nil)
      result = all
      keyword = query.to_s.strip

      if keyword.present?
        pattern = "%#{sanitize_sql_like(keyword)}%"
        number = "LPAD(#{table_name}.id::text, #{NUMBER_DIGITS}, '0')"
        result = result.where(
          "#{table_name}.#{search_name_column} ILIKE :q OR #{table_name}.description ILIKE :q OR #{number} LIKE :q",
          q: pattern
        )
      end

      case active
      when "true", true then result.where(active: true)
      when "false", false then result.where(active: false)
      else result
      end
    end
  end

  def display_code
    id.to_s.rjust(NUMBER_DIGITS, "0")
  end

  private

  def reject_number_over_limit
    return if id <= MAX_NUMBER

    errors.add(:base, "登録できる番号の上限（99,999）に達しました")
    raise ActiveRecord::RecordInvalid, self
  end
end
