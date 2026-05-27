export const DATABASE_NAME = process.env.DB_NAME || 'expense_tracker'

export const TABLES = [
  {
    name: 'users',
    createSql: `
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        last_name VARCHAR(120) NOT NULL DEFAULT '',
        email VARCHAR(180) NOT NULL UNIQUE,
        profession VARCHAR(120) NULL,
        monthly_income DECIMAL(12, 2) NOT NULL DEFAULT 0,
        daily_spend_limit DECIMAL(12, 2) NULL,
        preferred_currency CHAR(3) NOT NULL DEFAULT 'USD',
        economy_mode_strategy ENUM('auto', 'off', 'manual') NOT NULL DEFAULT 'auto',
        economy_mode_manual_level ENUM('tight', 'critical') NULL,
        economy_mode_critical_threshold TINYINT UNSIGNED NOT NULL DEFAULT 75,
        role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
        status ENUM('pending', 'active', 'blocked') NOT NULL DEFAULT 'pending',
        password_hash VARCHAR(255) NOT NULL,
        password_change_attempts INT UNSIGNED NOT NULL DEFAULT 0,
        password_change_locked_until DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `,
  },
  {
    name: 'credit_cards',
    createSql: `
      CREATE TABLE IF NOT EXISTS credit_cards (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        alias VARCHAR(80) NOT NULL,
        brand VARCHAR(40) NOT NULL,
        holder_name VARCHAR(180) NOT NULL,
        last4 CHAR(4) NOT NULL,
        billing_day TINYINT UNSIGNED NOT NULL,
        due_day TINYINT UNSIGNED NOT NULL,
        limit_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_credit_cards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_cards_user_active (user_id, is_active)
      )
    `,
  },
  {
    name: 'expenses',
    createSql: `
      CREATE TABLE IF NOT EXISTS expenses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        payment_card_id INT NULL,
        title VARCHAR(120) NOT NULL,
        amount DECIMAL(12, 2) NOT NULL,
        original_amount DECIMAL(12, 2) NULL,
        original_currency CHAR(3) NULL,
        exchange_rate_to_usd DECIMAL(18, 8) NULL,
        category VARCHAR(80) NOT NULL,
        type ENUM('expense', 'income') NOT NULL,
        expense_date DATE NOT NULL,
        notes VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_expenses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_expenses_payment_card FOREIGN KEY (payment_card_id) REFERENCES credit_cards(id) ON DELETE SET NULL,
        INDEX idx_expenses_user_date (user_id, expense_date)
      )
    `,
  },
  {
    name: 'savings_goals',
    createSql: `
      CREATE TABLE IF NOT EXISTS savings_goals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(120) NOT NULL,
        target_amount DECIMAL(12, 2) NOT NULL,
        current_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
        due_date DATE NULL,
        reminder_frequency_hours INT UNSIGNED NOT NULL DEFAULT 24,
        reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        status ENUM('active', 'completed', 'paused') NOT NULL DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_savings_goals_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_savings_goals_user_status (user_id, status)
      )
    `,
  },
  {
    name: 'savings_contributions',
    createSql: `
      CREATE TABLE IF NOT EXISTS savings_contributions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        goal_id INT NOT NULL,
        user_id INT NOT NULL,
        amount DECIMAL(12, 2) NOT NULL,
        contribution_date DATE NOT NULL,
        note VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_savings_contributions_goal FOREIGN KEY (goal_id) REFERENCES savings_goals(id) ON DELETE CASCADE,
        CONSTRAINT fk_savings_contributions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_savings_contrib_goal_date (goal_id, contribution_date)
      )
    `,
  },
  {
    name: 'budgets',
    createSql: `
      CREATE TABLE IF NOT EXISTS budgets (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        month CHAR(7) NOT NULL,
        category VARCHAR(80) NOT NULL,
        limit_amount DECIMAL(12, 2) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_budgets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE KEY uq_budgets_user_month_category (user_id, month, category),
        INDEX idx_budgets_user_month (user_id, month)
      )
    `,
  },
  {
    name: 'notifications',
    createSql: `
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        type VARCHAR(40) NOT NULL,
        title VARCHAR(160) NOT NULL,
        message VARCHAR(255) NOT NULL,
        dedupe_key VARCHAR(190) NULL,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        metadata_json JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        read_at TIMESTAMP NULL,
        CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE KEY uq_notifications_user_dedupe (user_id, dedupe_key),
        INDEX idx_notifications_user_created (user_id, created_at)
      )
    `,
  },
]
