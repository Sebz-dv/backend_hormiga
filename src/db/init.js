import mysql from 'mysql2/promise'
import dotenv from 'dotenv'
import { DATABASE_NAME, TABLES } from './schema.js'

dotenv.config()

const connectionOptions = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
}

export async function initializeDatabase() {
  const adminPool = mysql.createPool({
    ...connectionOptions,
    waitForConnections: true,
    connectionLimit: 1,
    queueLimit: 0,
  })

  try {
    await adminPool.query(`CREATE DATABASE IF NOT EXISTS \`${DATABASE_NAME}\``)
    await adminPool.query(`USE \`${DATABASE_NAME}\``)

    for (const table of TABLES) {
      await adminPool.query(table.createSql)
    }

    const [roleColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'role'
      `,
      [DATABASE_NAME],
    )

    if (Number(roleColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER email`,
      )
    }

    const [statusColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'status'
      `,
      [DATABASE_NAME],
    )

    if (Number(statusColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN status ENUM('pending', 'active', 'blocked') NOT NULL DEFAULT 'pending' AFTER role`,
      )
    }

    const [updatedAtColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'updated_at'
      `,
      [DATABASE_NAME],
    )

    if (Number(updatedAtColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at`,
      )
    }

    const [lastNameColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'last_name'
      `,
      [DATABASE_NAME],
    )

    if (Number(lastNameColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN last_name VARCHAR(120) NOT NULL DEFAULT '' AFTER name`,
      )
    }

    const [professionColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'profession'
      `,
      [DATABASE_NAME],
    )

    if (Number(professionColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN profession VARCHAR(120) NULL AFTER email`,
      )
    }

    const [monthlyIncomeColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'monthly_income'
      `,
      [DATABASE_NAME],
    )

    if (Number(monthlyIncomeColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN monthly_income DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER profession`,
      )
    }

    const [dailySpendLimitColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'daily_spend_limit'
      `,
      [DATABASE_NAME],
    )

    if (Number(dailySpendLimitColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN daily_spend_limit DECIMAL(12, 2) NULL AFTER monthly_income`,
      )
    }

    const [preferredCurrencyColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'preferred_currency'
      `,
      [DATABASE_NAME],
    )

    if (Number(preferredCurrencyColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN preferred_currency CHAR(3) NOT NULL DEFAULT 'USD' AFTER monthly_income`,
      )
    }

    const [passwordChangeAttemptsColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'password_change_attempts'
      `,
      [DATABASE_NAME],
    )

    if (Number(passwordChangeAttemptsColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN password_change_attempts INT UNSIGNED NOT NULL DEFAULT 0 AFTER password_hash`,
      )
    }

    const [passwordChangeLockedUntilColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'password_change_locked_until'
      `,
      [DATABASE_NAME],
    )

    if (Number(passwordChangeLockedUntilColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN password_change_locked_until DATETIME NULL AFTER password_change_attempts`,
      )
    }

    const [economyModeStrategyColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'economy_mode_strategy'
      `,
      [DATABASE_NAME],
    )

    if (Number(economyModeStrategyColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN economy_mode_strategy ENUM('auto', 'off', 'manual') NOT NULL DEFAULT 'auto' AFTER monthly_income`,
      )
    }

    const [economyModeManualLevelColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'economy_mode_manual_level'
      `,
      [DATABASE_NAME],
    )

    if (Number(economyModeManualLevelColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN economy_mode_manual_level ENUM('tight', 'critical') NULL AFTER economy_mode_strategy`,
      )
    }

    const [economyModeCriticalThresholdColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'economy_mode_critical_threshold'
      `,
      [DATABASE_NAME],
    )

    if (Number(economyModeCriticalThresholdColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE users ADD COLUMN economy_mode_critical_threshold TINYINT UNSIGNED NOT NULL DEFAULT 75 AFTER economy_mode_manual_level`,
      )
    }

    const [paymentCardColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'expenses'
        AND COLUMN_NAME = 'payment_card_id'
      `,
      [DATABASE_NAME],
    )

    if (Number(paymentCardColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE expenses ADD COLUMN payment_card_id INT NULL AFTER user_id`,
      )
      await adminPool.query(
        `ALTER TABLE expenses ADD CONSTRAINT fk_expenses_payment_card FOREIGN KEY (payment_card_id) REFERENCES credit_cards(id) ON DELETE SET NULL`,
      )
    }

    const [originalAmountColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'expenses'
        AND COLUMN_NAME = 'original_amount'
      `,
      [DATABASE_NAME],
    )

    if (Number(originalAmountColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE expenses ADD COLUMN original_amount DECIMAL(12, 2) NULL AFTER amount`,
      )
    }

    const [originalCurrencyColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'expenses'
        AND COLUMN_NAME = 'original_currency'
      `,
      [DATABASE_NAME],
    )

    if (Number(originalCurrencyColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE expenses ADD COLUMN original_currency CHAR(3) NULL AFTER original_amount`,
      )
    }

    const [exchangeRateColumns] = await adminPool.query(
      `
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'expenses'
        AND COLUMN_NAME = 'exchange_rate_to_usd'
      `,
      [DATABASE_NAME],
    )

    if (Number(exchangeRateColumns[0].count) === 0) {
      await adminPool.query(
        `ALTER TABLE expenses ADD COLUMN exchange_rate_to_usd DECIMAL(18, 8) NULL AFTER original_currency`,
      )
    }
  } finally {
    await adminPool.end()
  }
}
