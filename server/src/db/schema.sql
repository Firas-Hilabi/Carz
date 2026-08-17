CREATE TABLE IF NOT EXISTS cars (
  id            CHAR(36)      NOT NULL PRIMARY KEY,
  make          VARCHAR(64)   NOT NULL,
  model         VARCHAR(64)   NOT NULL,
  year          SMALLINT      NOT NULL,
  trim          VARCHAR(64)   NULL,
  body_type     VARCHAR(32)   NOT NULL,
  price_sar     DECIMAL(12,2) NOT NULL,
  image_url     VARCHAR(512)  NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS lease_options (
  id                  CHAR(36)      NOT NULL PRIMARY KEY,
  car_id              CHAR(36)      NOT NULL,
  term_months         SMALLINT      NOT NULL,
  annual_km           INT           NOT NULL,
  down_payment_sar    DECIMAL(12,2) NOT NULL,
  monthly_payment_sar DECIMAL(12,2) NOT NULL,
  KEY idx_lease_car (car_id),
  CONSTRAINT fk_lease_car FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS applications (
  id                          CHAR(36)      NOT NULL PRIMARY KEY,
  reference                   VARCHAR(16)   NOT NULL,
  full_name                   VARCHAR(128)  NOT NULL,
  email                       VARCHAR(160)  NOT NULL,
  phone                       VARCHAR(24)   NOT NULL,
  national_id_ciphertext      VARBINARY(256) NOT NULL,
  national_id_index           CHAR(64)      NOT NULL,
  national_id_last4           CHAR(4)       NOT NULL,
  date_of_birth               DATE          NOT NULL,
  employment_status           VARCHAR(32)   NOT NULL,
  declared_monthly_income_sar DECIMAL(12,2) NOT NULL,
  car_id                      CHAR(36)      NOT NULL,
  lease_option_id             CHAR(36)      NOT NULL,
  status                      VARCHAR(24)   NOT NULL DEFAULT 'draft',
  created_at                  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_app_reference (reference),
  KEY idx_app_index (national_id_index),
  KEY idx_app_status (status),
  CONSTRAINT fk_app_car FOREIGN KEY (car_id) REFERENCES cars(id),
  CONSTRAINT fk_app_lease FOREIGN KEY (lease_option_id) REFERENCES lease_options(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS verifications (
  id               CHAR(36)    NOT NULL PRIMARY KEY,
  application_id   CHAR(36)    NOT NULL,
  status           VARCHAR(24) NOT NULL,
  correlation_id   CHAR(36)    NOT NULL,
  identity_outcome VARCHAR(24) NULL,
  identity_payload JSON        NULL,
  credit_outcome   VARCHAR(24) NULL,
  credit_payload   JSON        NULL,
  started_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at     TIMESTAMP(3) NULL,
  active_flag      TINYINT GENERATED ALWAYS AS (IF(status = 'in_progress', 1, NULL)) STORED,
  UNIQUE KEY uq_verification_active (application_id, active_flag),
  KEY idx_verification_app (application_id),
  CONSTRAINT fk_verification_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS verification_attempts (
  id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  verification_id CHAR(36)     NOT NULL,
  provider        VARCHAR(32)  NOT NULL,
  attempt_number  SMALLINT     NOT NULL,
  outcome         VARCHAR(32)  NOT NULL,
  http_status     SMALLINT     NULL,
  error_class     VARCHAR(64)  NULL,
  latency_ms      INT          NOT NULL,
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_attempt_verification (verification_id),
  CONSTRAINT fk_attempt_verification FOREIGN KEY (verification_id) REFERENCES verifications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS decisions (
  id               CHAR(36)     NOT NULL PRIMARY KEY,
  application_id   CHAR(36)     NOT NULL,
  verification_id  CHAR(36)     NULL,
  outcome          VARCHAR(16)  NOT NULL,
  reasons          JSON         NOT NULL,
  degraded_sources JSON         NOT NULL,
  policy_version   VARCHAR(16)  NOT NULL,
  decided_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_decision_app (application_id),
  CONSTRAINT fk_decision_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

-- @@

CREATE TABLE IF NOT EXISTS consent_records (
  id              CHAR(36)     NOT NULL PRIMARY KEY,
  application_id  CHAR(36)     NOT NULL,
  consent_version VARCHAR(16)  NOT NULL,
  granted         TINYINT(1)   NOT NULL,
  ip_index        CHAR(64)     NULL,
  user_agent      VARCHAR(255) NULL,
  granted_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_consent_app (application_id),
  CONSTRAINT fk_consent_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
