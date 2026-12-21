USE lamp_lab;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(80)  NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id VARCHAR(128) PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  data       MEDIUMTEXT   NOT NULL,
  updated_at DATETIME     NOT NULL,
  expires_at DATETIME     NOT NULL,
  INDEX idx_sessions_expires (expires_at),
  INDEX idx_sessions_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code         VARCHAR(40)  NOT NULL UNIQUE,
  title        VARCHAR(160) NOT NULL,
  event_time   VARCHAR(60)  NOT NULL,
  venue        VARCHAR(160) NOT NULL,
  price        INT UNSIGNED NOT NULL DEFAULT 0,
  stock        INT UNSIGNED NOT NULL DEFAULT 0,
  max_per_user TINYINT UNSIGNED NOT NULL DEFAULT 2,
  is_demo      TINYINT(1)   NOT NULL DEFAULT 0,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  sale_open    TINYINT(1)   NOT NULL DEFAULT 1,
  poster_key   VARCHAR(255) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (stock >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no     VARCHAR(32)  NOT NULL UNIQUE,
  user_id      INT UNSIGNED NOT NULL,
  event_id     INT UNSIGNED NOT NULL,
  seat_zone    VARCHAR(60)  NOT NULL DEFAULT '一般自由席',
  teacher_name VARCHAR(40)  NOT NULL DEFAULT '',
  qty          TINYINT UNSIGNED NOT NULL,
  unit_price   INT UNSIGNED NOT NULL,
  total_amount INT UNSIGNED NOT NULL,
  status       VARCHAR(24)  NOT NULL DEFAULT 'CONFIRMED',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_orders_user_event (user_id, event_id, status),
  CONSTRAINT fk_orders_user  FOREIGN KEY (user_id)  REFERENCES users(id),
  CONSTRAINT fk_orders_event FOREIGN KEY (event_id) REFERENCES events(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6 場種子活動（DEMO-UAT06 預設 sale_open = 0，需由管理員按「開始搶票」）
INSERT INTO events (code, title, event_time, venue, price, stock, max_per_user, is_demo, sale_open)
VALUES
  ('DEMO-UAT06',    '2026 產業科技實務',       '2026-12-24 14:30', '國立台北教育大學 B505',   0,    4,  1, 1, 0),
  ('CONCERT-2026',  '年末星光電子音樂節',     '2026-12-31 19:00', '台北南港展覽館 1 館',     2200, 0,  4, 0, 1),
  ('CLOUD-SUMMIT',  '2027 AWS 架構實戰年會',  '2027-01-18 09:30', '台北國際會議中心 TICC',   1500, 50, 2, 0, 1),
  ('INDIE-NIGHT',   '冬日獨立樂團不插電之夜', '2027-02-06 20:00', 'Legacy Taipei',           980,  12, 4, 0, 1),
  ('COMEDY-2027',   '2027 開春脫口秀之夜',    '2027-01-09 19:30', '華山1914 烏梅劇院',       850,  0,  2, 0, 1),
  ('ART-EXPO-2027', '光影建築當代藝術特展',   '2027-02-20 10:00', '松山文創園區 1 號倉庫',   380,  4,  4, 0, 1)
ON DUPLICATE KEY UPDATE
  title = IF(code = 'DEMO-UAT06', VALUES(title), title),
  event_time = IF(code = 'DEMO-UAT06', VALUES(event_time), event_time),
  venue = IF(code = 'DEMO-UAT06', VALUES(venue), venue),
  price = IF(code = 'DEMO-UAT06', VALUES(price), price);