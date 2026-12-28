Rails.application.routes.draw do
  get "up", to: "rails/health#show", as: :rails_health_check
  namespace :api do
    namespace :v1 do
      resource :public_booking, only: %i[show create] do
        post :lookup
        post :cancel
      end
      resources :notices, only: %i[index show create update] do
        collection { get :summary }
        member do
          post :cancel
          post :restore
          get :history
        end
        resource :read, only: :create, controller: "notice_reads"
      end
      resource :reservation_calendar, only: :show, controller: "reservation_calendars"
      resource :customer_analytics, only: :show, controller: "customer_analytics"
      resource :dashboard_analytics, only: :show, controller: "dashboard_analytics"
      resource :dashboard, only: :show, controller: "dashboard"
      get "csrf", to: "csrf#show"

      namespace :staff do
        get "/login_options", to: "login_options#index"

        post "login", to: "sessions#create"
        delete "logout", to: "sessions#destroy"
        get "current", to: "sessions#current"
        resource :guide_state, only: %i[show update], controller: "guide_states"
        resource :password, only: :update, controller: "passwords"
      end

      resources :staff_masters, only: %i[index show create update] do
        member do
          patch :retire
          patch :restore
          patch :login_enabled, action: :update_login_enabled
          patch :reset_failed_attempts
          patch :password, action: :reset_password
        end
      end

      resources :standard_masters, only: %i[index show create update] do
        collection do
          get :count
        end

        resources :standard_list_masters,
                  path: "items",
                  as: "items",
                  only: %i[index show create update]
      end

      resources :customers, only: %i[index show create update] do
        member do
          get :detail_fields
          patch :detail_fields, action: :update_detail_fields
          patch :hidden
          patch :restore
        end

        resources :reservations,
            only: :index,
            controller: "customer_reservations"
      end

      resources :restaurant_masters, only: %i[index show create update]
      # 予約席空き状況用
      resources :restaurant_master_availabilities,
                only: :index

      resources :reservations, only: %i[index show create update] do
        member do
          patch :cancel
          patch :reopen
          patch :restore
          patch :no_show
          patch :correct_result
          get :result_changes
          patch :complete
          patch :confirm_details
        end
      end

      resource :rf_setting,
          path: "rf_settings",
          controller: "rf/settings",
          only: :show

      resources :rf_customers, controller: "rf/customers", only: :index

      resource :rf_analysis,
          path: "rf_analysis",
          controller: "rf/analysis",
          only: :show

      resource :rf_rank_drop,
          path: "rf_rank_drops",
          controller: "rf/rank_drops",
          only: :show

      # 過去のランク低下一覧とは別に、将来の低下予定一覧を提供する。
      resource :rf_rank_drop_prediction,
          path: "rf_rank_drop_predictions",
          controller: "rf/rank_drop_predictions",
          only: :show

      resources :rf_customer_transitions,
          controller: "rf/customer_transitions",
          only: [] do
        collection do
          get :compare
          get :periods
        end
      end

      resources :rf_calculation_runs,
          controller: "rf/calculation_runs",
          only: %i[index create show ] do
        member do
          post :retry_delivery
          patch :activate
          get :results
          patch :restore
        end

        collection do
          patch :rollback
        end
      end

      resources :rf_rule_sets,
        controller: "rf/rule_sets",
        only: %i[index show create update destroy] do
        member do
          post :validate
          patch :publish
          patch :archive
        end
      end
    end
  end
end
