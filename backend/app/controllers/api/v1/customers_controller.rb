class Api::V1::CustomersController < Api::V1::BaseController
  include ApiPagination
  rescue_from ::Customers::CurrentRfQuery::IncompleteHistoryError do |error|
    render_error(message: error.message, status: :unprocessable_content)
  end

  VISIBILITIES = %w[visible hidden all].freeze
  CUSTOMER_KINDS = %w[individual corporate].freeze


  before_action :set_customer,
                only: %i[show update hidden restore detail_fields update_detail_fields]

  def index
    visibility = params[:visibility].presence || "visible"
    customer_kind = params[:customer_kind].presence

    return unless valid_visibility?(visibility)
    return unless valid_customer_kind?(customer_kind)
    return unless valid_customer_rank_filter?

    # 共通Concernでpage・per_pageを変換し、入力値を検証する。
    pagination = pagination_params
    return unless pagination

    customers = Customer.includes(
      :customer_rank,
      created_by_staff: :staff_master,
      updated_by_staff: :staff_master
    )

    customers = filter_by_visibility(customers, visibility)

    if customer_kind
      customers = customers.where(customer_kind: customer_kind)
    end

    # 手動ランクとRFランクは別の分類。ページ分割前に絞って件数も一致させる。
    if params[:customer_rank_id].present?
      rank_id = params[:customer_rank_id] == "unassigned" ? nil : params[:customer_rank_id].to_i
      customers = customers.where(customer_rank_id: rank_id)
    end

    customers = ::Customers::SearchQuery.new(
        relation: customers,
        keyword: params[:query]
      ).call
    customers = ::Customers::VisitFilter.new(params).apply(customers)
    customers = customers.order(id: :desc)

    rf_query = ::Customers::CurrentRfQuery.new
    customers = rf_query.filter(customers, rank_id: params[:rf_rank_id], state: params[:rf_rank_state])

    # 顧客固有の絞り込みが終わったRelationを共通Concernへ渡してページ分割する。
    paginated_customers = paginate(
      customers,
      **pagination
    )

    records = paginated_customers[:records].to_a
    rf_query.load_page(records)
    serialized_customers =
      records.map do |customer|
        serialize_customer(customer).merge(rf_query.fields(customer.id))
      end

    render_success(
      data: {
        customers: serialized_customers,
        pagination: paginated_customers[:metadata],
        rf_reference: rf_query.reference
      }
    )
  end

  def show
    render_success(
        data: {
          customer:
            serialize_customer_detail(@customer)
        }
      )
  end

  def detail_fields
    render_success(data: ::Customers::DetailFields.new(@customer).read)
  end

  def update_detail_fields
    input = params.expect(customer_details: [ :lock_version, answers: [ [ :field_id, { option_ids: [] } ] ] ])
    version = input[:lock_version]
    raise ActionController::BadRequest, "lock_versionは0以上の整数です" unless version.is_a?(Integer) && version >= 0
    answers = input[:answers]
    raise ActionController::BadRequest, "answersを指定してください" unless answers.is_a?(Array)
    parsed = answers.map do |answer|
      field_id = answer[:field_id]
      option_ids = answer[:option_ids]
      unless field_id.is_a?(Integer) && field_id.positive? && option_ids.is_a?(Array) && option_ids.all? { |id| id.is_a?(Integer) && id.positive? }
        raise ActionController::BadRequest, "項目・選択肢IDは正整数で指定してください"
      end
      { field_id: field_id, option_ids: option_ids }
    end
    service = ::Customers::DetailFields.new(@customer)
    service.update!(answers: parsed, lock_version: version, staff: current_staff)
    render_success(data: service.read)
  end

  def create
    customer = ::Customers::IdempotentCreator.call(attributes: customer_create_params,
      current_staff: current_staff, key: request.headers["Idempotency-Key"])
    render_customer(customer, status: :created)
  rescue ::Customers::IdempotentCreator::ConflictingRequestError => error
    render_error(message: error.message, status: :conflict, code: "idempotency_conflict")
  end

  def update
    @customer.assign_attributes(customer_update_params)
    @customer.updated_by_staff = current_staff

    if @customer.save
      render_customer(@customer)
    else
      render_validation_error(@customer)
    end
  end

  def hidden
    @customer.lock_version = required_lock_version

    if @customer.hidden_at.present?
      return render_error(
        message: "顧客はすでに非表示です",
        status: :unprocessable_content
      )
    end

    @customer.hidden_at = Time.current
    @customer.updated_by_staff = current_staff

    if @customer.save
      render_customer(@customer)
    else
      render_validation_error(@customer)
    end
  end

  def restore
    @customer.lock_version = required_lock_version

    if @customer.hidden_at.nil?
      return render_error(
        message: "顧客はすでに表示中です",
        status: :unprocessable_content
      )
    end

    @customer.hidden_at = nil
    @customer.updated_by_staff = current_staff

    if @customer.save
      render_customer(@customer)
    else
      render_validation_error(@customer)
    end
  end

  private

  def set_customer
    @customer = Customer
      .includes(
        :customer_rank,
        created_by_staff: :staff_master,
        updated_by_staff: :staff_master
      )
      .find(params[:id])
  end

  def customer_create_params
    params.expect(
      customer: customer_attributes
    )
  end

  def customer_update_params
    permitted_params = params.expect(
      customer: customer_attributes + [ :lock_version ]
    )

    if permitted_params[:lock_version].nil?
      raise ActionController::ParameterMissing.new(:lock_version)
    end

    permitted_params
  end

  def customer_attributes
    %i[
      customer_kind
      customer_rank_id
      name
      kana
      postal_code
      address
      phone_number
      email
      birthday
      company_name
      company_name_kana
      company_postal_code
      company_address
      company_phone_number
      company_email
      memo
    ]
  end

  def required_lock_version
    permitted_params = params.expect(
      customer: [ :lock_version ]
    )

    lock_version = permitted_params[:lock_version]

    if lock_version.nil?
      raise ActionController::ParameterMissing.new(:lock_version)
    end

    lock_version
  end

  def valid_customer_rank_filter?
    value = params[:customer_rank_id]
    return true if value.blank? || value == "unassigned"

    # 無効ランクの既存割当も検索できるが、他カテゴリのIDは受け付けない。
    if value.is_a?(String) && value.match?(/\A[1-9]\d{0,18}\z/) &&
        StandardListMaster.joins(:standard_master).exists?(
          id: value.to_i, standard_masters: { system_key: "customer_rank" }
        )
      return true
    end

    render_error(
      message: "顧客ランクの検索条件が不正です",
      errors: [ "customer_rank_idには顧客ランクIDまたはunassignedを指定してください" ],
      status: :bad_request
    )
    false
  end

  def valid_visibility?(visibility)
    return true if VISIBILITIES.include?(visibility)

    render_error(
      message: "表示条件が不正です",
      errors: [
        "visibilityにはvisible、hidden、allのいずれかを指定してください"
      ],
      status: :bad_request
    )

    false
  end

  def valid_customer_kind?(customer_kind)
    return true if customer_kind.nil?
    return true if CUSTOMER_KINDS.include?(customer_kind)

    render_error(
      message: "顧客区分が不正です",
      errors: [
        "customer_kindにはindividualまたはcorporateを指定してください"
      ],
      status: :bad_request
    )

    false
  end

  def filter_by_visibility(customers, visibility)
    case visibility
    when "visible"
      customers.where(hidden_at: nil)
    when "hidden"
      customers.where.not(hidden_at: nil)
    when "all"
      customers
    end
  end

  def filter_by_keyword(customers)
    keyword = params[:query].to_s.strip
    return customers if keyword.blank?

    escaped_keyword = ActiveRecord::Base.sanitize_sql_like(keyword)
    partial_keyword = "%#{escaped_keyword}%"
    phone_keyword = keyword.gsub(/\D/, "")

    conditions = <<~SQL.squish
      customers.name ILIKE :keyword
      OR customers.kana ILIKE :keyword
      OR customers.email ILIKE :keyword
      OR customers.company_name ILIKE :keyword
      OR customers.company_name_kana ILIKE :keyword
      OR customers.company_email ILIKE :keyword
    SQL

    bind_values = {
      keyword: partial_keyword
    }

    if phone_keyword.present?
      conditions = <<~SQL.squish
        #{conditions}
        OR customers.phone_number LIKE :phone_keyword
        OR customers.company_phone_number LIKE :phone_keyword
      SQL

      bind_values[:phone_keyword] = "%#{phone_keyword}%"
    end

    customers.where(conditions, bind_values)
  end

  def serialize_customer(customer)
    Api::V1::CustomerSerializer
      .new(customer)
      .as_json
  end
  # 一覧と同じ適用履歴・スナップショット・分類を使い、詳細だけ現在マスタへ切り替えない。
  def serialize_customer_detail(customer)
    rf_query = ::Customers::CurrentRfQuery.new
    rf_query.load_page([ customer ])
    Api::V1::CustomerDetailSerializer.new(customer, rf_fields: rf_query.fields(customer.id)).as_json
  end

  def render_customer(customer, status: :ok)
    render_success(
      data: {
        customer: serialize_customer(customer)
      },
      status: status
    )
  end
end
