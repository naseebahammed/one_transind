// App-owned tables live in their own schema so they never collide with the read-only business tables in public.
// Ordered migrations: each runs once, recorded in app.schema_migrations. Never edit one that has shipped; add a new one.
const BASELINE = `
CREATE TABLE IF NOT EXISTS app.deals(seq SERIAL, id TEXT PRIMARY KEY, sector TEXT NOT NULL, acc_ar TEXT NOT NULL, acc_en TEXT NOT NULL,
  cust TEXT, value INTEGER NOT NULL, stage INTEGER NOT NULL, owner INTEGER NOT NULL, close TEXT NOT NULL, so TEXT);
CREATE TABLE IF NOT EXISTS app.invoices(number TEXT PRIMARY KEY, "customerId" TEXT NOT NULL, date TEXT, "dueDate" TEXT,
  amount INTEGER, balance INTEGER, bucket TEXT);
CREATE TABLE IF NOT EXISTS app.companies(id SERIAL PRIMARY KEY, name TEXT NOT NULL, sector TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1);
ALTER TABLE app.companies DROP COLUMN IF EXISTS email;
ALTER TABLE app.companies DROP COLUMN IF EXISTS phone;
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS room_types JSONB NOT NULL DEFAULT '[]';
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS total_rooms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT '';
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS logo BYTEA;
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS logo_type TEXT;
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS erp_code TEXT NOT NULL DEFAULT '';
ALTER TABLE app.companies DROP COLUMN IF EXISTS data_owner;
CREATE TABLE IF NOT EXISTS app.company_files(id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, data BYTEA NOT NULL, created TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE app.company_files ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'other';
CREATE UNIQUE INDEX IF NOT EXISTS companies_name ON app.companies(lower(name));
CREATE TABLE IF NOT EXISTS app.sectors(key TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app.property_types(key TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app.sales_departments(code TEXT PRIMARY KEY, label TEXT, hidden INTEGER NOT NULL DEFAULT 0);
ALTER TABLE app.sales_departments ADD COLUMN IF NOT EXISTS sector TEXT;
CREATE TABLE IF NOT EXISTS app.accounts(id SERIAL PRIMARY KEY, main TEXT NOT NULL, sub TEXT NOT NULL, main_order INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_main_sub ON app.accounts(lower(main), lower(sub));
CREATE TABLE IF NOT EXISTS app.company_figures(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE,
  section TEXT NOT NULL, year INTEGER NOT NULL, month INTEGER NOT NULL CHECK (month BETWEEN 0 AND 11), line TEXT NOT NULL,
  value NUMERIC(18,2) NOT NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(company_id, section, year, month, line));
CREATE TABLE IF NOT EXISTS app.report_files(name TEXT PRIMARY KEY, body TEXT NOT NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS app.log(id SERIAL PRIMARY KEY, t TEXT, job TEXT, ok INTEGER, n INTEGER);
`;

// Every number gets a row, a company and a checked line. Revenue is positive, costs negative, amounts in QAR.
const STANDARD_DATA = `
-- One chart of lines for every section; section 'pnl' is what the Chart of accounts page manages.
ALTER TABLE app.accounts ADD COLUMN section TEXT NOT NULL DEFAULT 'pnl';
DROP INDEX app.accounts_main_sub;
CREATE UNIQUE INDEX accounts_section_main_sub ON app.accounts(section, lower(main), lower(sub));
ALTER TABLE app.accounts ADD CONSTRAINT accounts_section_key UNIQUE(section, main, sub);
INSERT INTO app.accounts(section, main, sub) VALUES
  ('balance','ASSETS','Cash at bank'),
  ('balance','ASSETS','Receivables: current'), ('balance','ASSETS','Receivables: 1-30 days'), ('balance','ASSETS','Receivables: 31-60 days'), ('balance','ASSETS','Receivables: 61-90 days'), ('balance','ASSETS','Receivables: over 90 days'),
  ('balance','ASSETS','Stock'), ('balance','ASSETS','Fixed assets'), ('balance','ASSETS','Other assets'),
  ('balance','FUNDING','Payables: current'), ('balance','FUNDING','Payables: 1-30 days'), ('balance','FUNDING','Payables: 31-60 days'), ('balance','FUNDING','Payables: 61-90 days'), ('balance','FUNDING','Payables: over 90 days'),
  ('balance','FUNDING','Loan balance'), ('balance','FUNDING','Other liabilities'), ('balance','FUNDING','Equity'),
  ('balance','MEMO','Loan repayments due in 12 months'),
  ('budget','BUDGET','Revenue'), ('budget','BUDGET','Direct cost'), ('budget','BUDGET','Overheads'),
  ('people','PEOPLE','Headcount'), ('people','PEOPLE','Payroll cost'), ('people','PEOPLE','Joiners'), ('people','PEOPLE','Leavers'),
  ('sales','REVENUE','Sales'),
  ('units','UNITS','Available'), ('units','UNITS','Long stay'), ('units','UNITS','Short stay'), ('units','UNITS','Room revenue');

-- One row per upload attempt, with the original file. app.company_files was never used.
DROP TABLE app.company_files;
CREATE TABLE app.imports(id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('pnl','sales','units','daily','balance','budget','people')),
  source TEXT NOT NULL DEFAULT 'upload' CHECK (source IN ('upload','legacy','erp')),
  file_name TEXT NOT NULL, file_type TEXT NOT NULL DEFAULT '', file_size INTEGER NOT NULL DEFAULT 0, sha256 TEXT NOT NULL DEFAULT '', file BYTEA,
  status TEXT NOT NULL CHECK (status IN ('loaded','rejected')), error TEXT, rows_loaded INTEGER NOT NULL DEFAULT 0,
  period_from DATE, period_to DATE, uploaded_by TEXT, created TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX imports_company ON app.imports(company_id, created DESC);

-- Every monthly number. No row = not submitted; 0 = a real zero. import_id NULL = typed by hand.
ALTER TABLE app.company_figures RENAME TO company_figures_old;
ALTER TABLE app.company_figures_old DROP CONSTRAINT company_figures_pkey;
CREATE TABLE app.company_figures(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('pnl','sales','units','balance','budget','people')),
  period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1),
  main TEXT NOT NULL, line TEXT NOT NULL, unit_type TEXT NOT NULL DEFAULT '',
  value NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id, section, period, main, line, unit_type),
  FOREIGN KEY(section, main, line) REFERENCES app.accounts(section, main, sub) ON UPDATE CASCADE);
INSERT INTO app.company_figures(company_id, section, period, main, line, value, updated)
  SELECT o.company_id, o.section, make_date(o.year, o.month + 1, 1), a.main, o.line, o.value, o.updated
  FROM app.company_figures_old o JOIN app.accounts a ON a.section = o.section AND a.sub = o.line;
DROP TABLE app.company_figures_old;

-- The daily stay report, typed. Average rate and occupancy are calculated, never stored. No rooms-available figure (0) cannot break the check.
CREATE TABLE app.daily_sales(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE, date DATE NOT NULL,
  long_guests NUMERIC(18,2) NOT NULL DEFAULT 0, long_rate NUMERIC(18,2) NOT NULL DEFAULT 0, long_total NUMERIC(18,2) NOT NULL DEFAULT 0,
  short_guests NUMERIC(18,2) NOT NULL DEFAULT 0, short_rate NUMERIC(18,2) NOT NULL DEFAULT 0, short_total NUMERIC(18,2) NOT NULL DEFAULT 0,
  rooms_occupied NUMERIC(18,2) NOT NULL DEFAULT 0, room_revenue NUMERIC(18,2) NOT NULL DEFAULT 0, other_revenue NUMERIC(18,2) NOT NULL DEFAULT 0,
  rooms_available NUMERIC(18,2) NOT NULL DEFAULT 0, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id, date),
  CONSTRAINT daily_sales_rooms CHECK (rooms_available = 0 OR rooms_occupied <= rooms_available) NOT VALID);

-- Monthly hotel sales always come from the daily rows, so the two cannot drift apart.
CREATE VIEW app.daily_sales_monthly AS
  SELECT d.company_id, date_trunc('month', d.date)::date AS period, v.main, v.line, SUM(v.value) AS value
  FROM app.daily_sales d CROSS JOIN LATERAL (VALUES
    ('GUESTS','Long stay',d.long_guests), ('GUESTS','Short stay',d.short_guests),
    ('REVENUE','Room revenue',d.room_revenue), ('REVENUE','Other revenue',d.other_revenue),
    ('ROOMS','Occupied',d.rooms_occupied), ('ROOMS','Available',d.rooms_available)) v(main, line, value)
  GROUP BY 1, 2, 3, 4;

ALTER TABLE app.companies ADD CONSTRAINT companies_sector_fk FOREIGN KEY(sector) REFERENCES app.sectors(key) ON UPDATE CASCADE;
ALTER TABLE app.log ADD COLUMN at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE app.log DROP COLUMN t;
`;

// The CSV text now lives in app.imports. Dividing by zero stops this migration on any database where a file was not moved yet: run scripts/migrate-report-files.ts there first.
const DROP_REPORT_FILES = `
SELECT 1 / (CASE WHEN EXISTS (SELECT 1 FROM app.report_files r WHERE NOT EXISTS (
  SELECT 1 FROM app.imports i WHERE i.source = 'legacy' AND i.file_name = r.name AND i.file = convert_to(r.body, 'UTF8'))) THEN 0 ELSE 1 END);
DROP TABLE app.report_files;
`;

// A company-level expenses section on the company page, like budget/people: one monthly total, entered through the same figure grid.
const COMPANY_EXPENSES = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses'));
ALTER TABLE app.company_figures DROP CONSTRAINT company_figures_section_check;
ALTER TABLE app.company_figures ADD CONSTRAINT company_figures_section_check CHECK (section IN ('pnl','sales','units','balance','budget','people','expenses'));
INSERT INTO app.accounts(section, main, sub) VALUES ('expenses','EXPENSES','Expenses');
`;

// A company can have branches (e.g. the 4 Mr. Shawarma restaurants). branch_id NULL = the whole company, so every existing row stays valid.
// The key uses COALESCE(branch_id, 0) because a NULL cannot be part of a primary key.
const COMPANY_BRANCHES = `
CREATE TABLE app.branches(id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX branches_company_name ON app.branches(company_id, lower(name));
ALTER TABLE app.company_figures ADD COLUMN branch_id INTEGER REFERENCES app.branches(id);
ALTER TABLE app.company_figures DROP CONSTRAINT company_figures_pkey;
CREATE UNIQUE INDEX company_figures_key ON app.company_figures(company_id, COALESCE(branch_id, 0), section, period, main, line, unit_type);
ALTER TABLE app.daily_sales ADD COLUMN branch_id INTEGER REFERENCES app.branches(id);
ALTER TABLE app.daily_sales DROP CONSTRAINT daily_sales_pkey;
CREATE UNIQUE INDEX daily_sales_key ON app.daily_sales(company_id, COALESCE(branch_id, 0), date);
`;

// Branches show on the company page only for companies that are marked as having them. Companies that already have branches stay marked.
const COMPANY_HAS_BRANCHES = `
ALTER TABLE app.companies ADD COLUMN has_branches INTEGER NOT NULL DEFAULT 0;
UPDATE app.companies SET has_branches = 1 WHERE id IN (SELECT company_id FROM app.branches);
`;

// Daily takings of a branch by payment channel (cash, card, delivery apps, bank deposit). One row per branch, day and line; gross sales are added up when read.
const DAILY_RECEIPTS = `
CREATE TABLE app.daily_receipts(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE, branch_id INTEGER NOT NULL REFERENCES app.branches(id),
  date DATE NOT NULL, line TEXT NOT NULL, value NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL,
  updated TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(branch_id, date, line));
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts'));
`;

// The deals pipeline page is gone. Dividing by zero stops this migration on any database where app.deals still has rows, so nothing is lost silently.
const DROP_DEALS = `
SELECT 1 / (CASE WHEN EXISTS (SELECT 1 FROM app.deals) THEN 0 ELSE 1 END);
DROP TABLE app.deals;
`;

// Nothing reads app.invoices any more. Same guard as DROP_DEALS: stops if the table still has rows.
const DROP_INVOICES = `
SELECT 1 / (CASE WHEN EXISTS (SELECT 1 FROM app.invoices) THEN 0 ELSE 1 END);
DROP TABLE app.invoices;
`;

// Enterprise foundation, additive only (nothing existing is changed or dropped): staging + reporting schemas, shared lookup tables,
// a calendar, import quality counters and the first plain-named views for Excel. The read-only login is NOT created here (see docs/report-reader-setup.sql).
const ENTERPRISE_FOUNDATION = `
CREATE SCHEMA IF NOT EXISTS stg;
CREATE SCHEMA IF NOT EXISTS rpt;

-- Days of the week and month for "days gone / days remaining" maths. Only Friday is off, as in the sales reports (November 2026 = 26 working days).
-- shortcut: public holidays count as working days, add a holiday list when the reports need it.
CREATE TABLE app.dim_calendar(date DATE PRIMARY KEY, year INTEGER NOT NULL, month INTEGER NOT NULL, day INTEGER NOT NULL,
  month_start DATE NOT NULL, iso_week INTEGER NOT NULL, day_name TEXT NOT NULL, is_working_day BOOLEAN NOT NULL);
INSERT INTO app.dim_calendar
  SELECT d::date, EXTRACT(year FROM d), EXTRACT(month FROM d), EXTRACT(day FROM d), date_trunc('month', d)::date,
    EXTRACT(week FROM d), trim(to_char(d, 'Day')), EXTRACT(isodow FROM d) <> 5
  FROM generate_series('2018-01-01'::date, '2040-12-31'::date, interval '1 day') d;

-- Shared lookups: one row per real thing, so "Rafeeq" and "RAFEEQ " stop being two lines.
CREATE TABLE app.payment_channels(id SERIAL PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('cash','card','delivery_app','bank','discount','other')));
CREATE UNIQUE INDEX payment_channels_name ON app.payment_channels(lower(name));
INSERT INTO app.payment_channels(name) SELECT DISTINCT trim(line) FROM app.daily_receipts WHERE trim(line) <> '' ON CONFLICT DO NOTHING;
CREATE TABLE app.locations(id SERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE app.departments(id SERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE app.brands(id SERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE app.channels(id SERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);

-- Did the file load completely? control_total is the total printed in the sheet, to compare with what was loaded.
ALTER TABLE app.imports ADD COLUMN rows_read INTEGER, ADD COLUMN rows_rejected INTEGER NOT NULL DEFAULT 0, ADD COLUMN control_total NUMERIC(18,2);

-- Rows a parser refused (error cell, bad date, missing key), kept so nothing disappears silently.
CREATE TABLE stg.rejected_rows(id SERIAL PRIMARY KEY, import_id INTEGER NOT NULL REFERENCES app.imports(id) ON DELETE CASCADE,
  sheet TEXT NOT NULL DEFAULT '', row_no INTEGER NOT NULL, reason TEXT NOT NULL, raw JSONB NOT NULL DEFAULT '{}', created TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX rejected_rows_import ON stg.rejected_rows(import_id);

-- Reporting views: stable names, real dates, no app internals. Excel and Power BI read only these.
CREATE VIEW rpt.restaurant_daily AS
  SELECT c.name AS company, b.name AS branch, r.date, r.line AS payment_channel, r.value AS amount_qar
  FROM app.daily_receipts r JOIN app.companies c ON c.id = r.company_id JOIN app.branches b ON b.id = r.branch_id;
CREATE VIEW rpt.stay_daily AS
  SELECT c.name AS company, b.name AS branch, d.date, d.long_guests, d.long_rate, d.long_total, d.short_guests, d.short_rate, d.short_total,
    d.rooms_occupied, d.rooms_available, d.room_revenue AS room_revenue_qar, d.other_revenue AS other_revenue_qar
  FROM app.daily_sales d JOIN app.companies c ON c.id = d.company_id LEFT JOIN app.branches b ON b.id = d.branch_id;
CREATE VIEW rpt.monthly_figures AS
  SELECT c.name AS company, b.name AS branch, f.section, f.period, f.main AS category, f.line, f.unit_type, f.value AS amount
  FROM app.company_figures f JOIN app.companies c ON c.id = f.company_id LEFT JOIN app.branches b ON b.id = f.branch_id;
CREATE VIEW rpt.calendar AS SELECT date, year, month, day, month_start, iso_week, day_name, is_working_day FROM app.dim_calendar;
`;

// A row can be refused (loaded = false), or kept but need a person to check it (loaded = true), e.g. a typed Gross Sales that disagrees with its channels.
const REJECTED_ROWS_LOADED = `
ALTER TABLE stg.rejected_rows ADD COLUMN loaded BOOLEAN NOT NULL DEFAULT false;
`;

// Monthly cost of goods per restaurant. Cost % is calculated in the view, never stored. Costs are negative, so -cogs / net is the percentage.
const RESTAURANT_COGS = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts','cogs'));
ALTER TABLE app.company_figures DROP CONSTRAINT company_figures_section_check;
ALTER TABLE app.company_figures ADD CONSTRAINT company_figures_section_check CHECK (section IN ('pnl','sales','units','balance','budget','people','expenses','cogs'));
INSERT INTO app.accounts(section, main, sub) VALUES ('cogs','COGS','Gross sales'), ('cogs','COGS','Discount'), ('cogs','COGS','Net sales'), ('cogs','COGS','CPU transfer'),
  ('cogs','COGS','Stock GL balance'), ('cogs','COGS','Closing inventory'), ('cogs','COGS','COGS');
CREATE VIEW rpt.restaurant_cogs_month AS
  SELECT c.name AS company, b.name AS branch, f.period,
    SUM(f.value) FILTER (WHERE f.line = 'Gross sales') AS gross_sales_qar,
    SUM(f.value) FILTER (WHERE f.line = 'Discount') AS discount_qar,
    SUM(f.value) FILTER (WHERE f.line = 'Net sales') AS net_sales_qar,
    SUM(f.value) FILTER (WHERE f.line = 'CPU transfer') AS cpu_transfer_qar,
    SUM(f.value) FILTER (WHERE f.line = 'Stock GL balance') AS stock_gl_balance_qar,
    SUM(f.value) FILTER (WHERE f.line = 'Closing inventory') AS closing_inventory_qar,
    SUM(f.value) FILTER (WHERE f.line = 'COGS') AS cogs_qar,
    round(-SUM(f.value) FILTER (WHERE f.line = 'COGS') / NULLIF(SUM(f.value) FILTER (WHERE f.line = 'Net sales'), 0) * 100, 2) AS cost_pct
  FROM app.company_figures f JOIN app.companies c ON c.id = f.company_id LEFT JOIN app.branches b ON b.id = f.branch_id
  WHERE f.section = 'cogs' GROUP BY c.name, b.name, f.period;
`;

// The app stopped using ownership % on 2026-11-04, but the column was never dropped from databases that already had it.
const DROP_OWNERSHIP_PCT = `
ALTER TABLE app.companies DROP COLUMN IF EXISTS ownership_pct;
`;

// FMCG reference data, keyed by the ERP's own codes. Salesman assignments are one snapshot per month, so last month's reporting lines never change when someone moves team.
const FMCG_MASTERS = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts','cogs','masters'));
ALTER TABLE app.brands ADD COLUMN department TEXT, ADD COLUMN manager TEXT, ADD COLUMN category TEXT;
CREATE TABLE app.salesmen(code TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Active', team_lead TEXT, manager TEXT, sales_category TEXT, route TEXT,
  import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE app.customers(code TEXT PRIMARY KEY, name TEXT NOT NULL, group_name TEXT, credit_days INTEGER, accountant TEXT, status TEXT NOT NULL,
  import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE app.items(code TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL REFERENCES app.brands(code) ON UPDATE CASCADE, packing TEXT, size TEXT, item_type TEXT, department TEXT, manager TEXT,
  import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE app.sales_assignments(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), salesman_code TEXT NOT NULL REFERENCES app.salesmen(code), brand TEXT NOT NULL REFERENCES app.brands(code) ON UPDATE CASCADE,
  supervisor TEXT, channel TEXT, department TEXT, target NUMERIC(18,2), import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(period, salesman_code, brand));
CREATE TABLE app.manager_targets(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), manager TEXT NOT NULL, target NUMERIC(18,2) NOT NULL,
  import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(period, manager));
CREATE VIEW rpt.salesmen AS SELECT code, name, status, team_lead, manager, sales_category, route FROM app.salesmen;
CREATE VIEW rpt.customers AS SELECT code, name, group_name, credit_days, accountant, status FROM app.customers;
CREATE VIEW rpt.items AS SELECT i.code, i.name, i.brand, b.manager AS brand_manager, i.packing, i.size, i.item_type, i.department FROM app.items i JOIN app.brands b ON b.code = i.brand;
CREATE VIEW rpt.brands AS SELECT code, name, department, manager, category FROM app.brands;
CREATE VIEW rpt.sales_targets AS SELECT a.period, a.salesman_code, s.name AS salesman, a.brand, a.supervisor, a.channel, a.department, a.target AS target_qar, s.status AS salesman_status FROM app.sales_assignments a JOIN app.salesmen s ON s.code = a.salesman_code;
CREATE VIEW rpt.manager_targets AS SELECT period, manager, target AS target_qar FROM app.manager_targets;
`;

// Workbook aliases on companies and branches, account kind/sign metadata on the chart, and one monthly revenue view across all sources.
const DATA_STANDARDIZATION = `
ALTER TABLE app.companies ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE app.branches ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}';
UPDATE app.companies SET aliases = ARRAY['burger stop'] WHERE lower(name) LIKE '%burger stop%' AND aliases = '{}';
UPDATE app.companies SET aliases = ARRAY['asian wok old airport', 'asian wok'] WHERE lower(name) LIKE '%asian wok%' AND aliases = '{}';
UPDATE app.branches SET aliases = ARRAY['West Bay', 'Westbay'] WHERE lower(name) = 'qatar sports club' AND aliases = '{}';
UPDATE app.branches SET aliases = ARRAY['Mr.Shawarma Bin Omran'] WHERE lower(name) = 'bin omran' AND aliases = '{}';
UPDATE app.branches SET aliases = ARRAY['Mr.Shawarma Gharafa'] WHERE lower(name) = 'gharafa' AND aliases = '{}';
UPDATE app.branches SET aliases = ARRAY['Abu Hamour'] WHERE lower(name) = 'abu hamour' AND aliases = '{}';

ALTER TABLE app.accounts
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'expense'
    CHECK (kind IN ('revenue','expense','asset','liability','equity','metric')),
  ADD COLUMN IF NOT EXISTS normal_sign SMALLINT NOT NULL DEFAULT -1
    CHECK (normal_sign IN (-1, 1));
UPDATE app.accounts SET
  kind = CASE
    WHEN section IN ('pnl', 'sales') AND upper(main) = 'REVENUE' THEN 'revenue'
    WHEN section = 'budget' AND sub = 'Revenue' THEN 'revenue'
    WHEN section = 'units' AND sub = 'Room revenue' THEN 'revenue'
    WHEN section = 'cogs' AND sub IN ('Gross sales', 'Net sales') THEN 'revenue'
    WHEN section = 'balance' AND main = 'ASSETS' THEN 'asset'
    WHEN section = 'cogs' AND sub IN ('Stock GL balance', 'Closing inventory') THEN 'asset'
    WHEN section = 'balance' AND main = 'FUNDING' AND sub = 'Equity' THEN 'equity'
    WHEN section = 'balance' AND main = 'FUNDING' THEN 'liability'
    WHEN section IN ('people', 'units') OR (section = 'balance' AND main = 'MEMO') THEN 'metric'
    ELSE 'expense'
  END,
  normal_sign = CASE
    WHEN section = 'pnl' AND upper(main) <> 'REVENUE' THEN -1
    WHEN section = 'expenses' THEN -1
    WHEN section = 'budget' AND sub <> 'Revenue' THEN -1
    WHEN section = 'cogs' AND sub IN ('Discount', 'CPU transfer', 'COGS') THEN -1
    ELSE 1
  END;

CREATE OR REPLACE VIEW rpt.company_monthly_revenue AS
  SELECT c.id AS company_id, c.name AS company, c.sector, b.id AS branch_id, b.name AS branch,
    src.period, src.source, src.line, SUM(src.value) AS amount_qar
  FROM (
    SELECT f.company_id, f.branch_id, f.period, f.section AS source, f.line, f.value
    FROM app.company_figures f
    JOIN app.accounts a ON a.section = f.section AND a.main = f.main AND a.sub = f.line
    WHERE f.section IN ('pnl', 'sales') AND a.kind = 'revenue'
    UNION ALL
    SELECT d.company_id, d.branch_id, date_trunc('month', d.date)::date AS period, 'daily_sales' AS source, v.line, v.value
    FROM app.daily_sales d
    CROSS JOIN LATERAL (VALUES ('Room revenue', d.room_revenue), ('Other revenue', d.other_revenue)) v(line, value)
    UNION ALL
    SELECT r.company_id, r.branch_id, date_trunc('month', r.date)::date AS period, 'daily_receipts' AS source, 'Sales' AS line, r.value
    FROM app.daily_receipts r
    WHERE r.line <> 'Bank deposits'
  ) src
  JOIN app.companies c ON c.id = src.company_id
  LEFT JOIN app.branches b ON b.id = src.branch_id
  GROUP BY c.id, c.name, c.sector, b.id, b.name, src.period, src.source, src.line;
`;

const SALES_LINES_VIEW = `CREATE VIEW rpt.sales_lines AS SELECT "DOC_DATE" AS date, "DOC_NO" AS document_no, "DOC_TYPE" AS document_type, "DEPT_CODE" AS department_code,
  "SMAN_CODE" AS salesman_code, "SMAN_NAME" AS salesman, "CUST_NO" AS customer_code, "CUST_NAME" AS customer, "GROUP_NAME" AS customer_group, "CUST_CATEGORY" AS customer_category,
  upper(trim("BRAND")) AS brand, "ITEM_CODE" AS item_code, "ITEM_NAME" AS item, "SUPPLIER_NAME" AS supplier, "QTY_PCS" AS qty_pcs, "NET_AMOUNT" AS net_sales_qar, "NET_COST" AS net_cost_qar
  FROM public.invs_daily_sales_v`;
// Every month that has targets: target and actual per salesman and brand, including sales nobody set a target for. data_through shows how far the ERP view has been refreshed.
const SALES_VS_TARGET_VIEW = `CREATE VIEW rpt.sales_vs_target AS
  WITH actual AS (SELECT date_trunc('month', date)::date AS period, salesman_code, max(salesman) AS salesman, brand, SUM(net_sales_qar) AS sales FROM rpt.sales_lines GROUP BY 1, 2, 4)
  SELECT COALESCE(t.period, a.period) AS period, COALESCE(t.salesman_code, a.salesman_code) AS salesman_code, COALESCE(s.name, a.salesman) AS salesman, COALESCE(t.brand, a.brand) AS brand,
    t.supervisor, t.channel, t.department, t.target AS target_qar, COALESCE(a.sales, 0) AS sales_qar, round(a.sales / NULLIF(t.target, 0) * 100, 2) AS achieved_pct,
    (SELECT max(date) FROM rpt.sales_lines) AS data_through
  FROM app.sales_assignments t FULL JOIN actual a ON a.period = t.period AND a.salesman_code = t.salesman_code AND a.brand = t.brand
  LEFT JOIN app.salesmen s ON s.code = COALESCE(t.salesman_code, a.salesman_code)
  WHERE COALESCE(t.period, a.period) IN (SELECT period FROM app.sales_assignments)`;
// Only the live server has the ERP view (staging has none), so these views are created only where it exists. Read-only on the ERP side.
// shortcut: a database that gets the ERP view later won't have these views, add a new migration if staging ever gets it.
const ifErpView = (sql: string) => `DO 'BEGIN IF to_regclass(''public.invs_daily_sales_v'') IS NOT NULL THEN EXECUTE ''${sql.replaceAll("'", "''''")}''; END IF; END';`;
const FMCG_SALES_VIEWS = `${ifErpView(SALES_LINES_VIEW)}\n${ifErpView(SALES_VS_TARGET_VIEW)}`;

// Point-in-time balances: one set of rows per day the file was run, so yesterday's stock is still there tomorrow.
const FMCG_BALANCES = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts','cogs','masters','balances'));
CREATE TABLE app.stock_snapshots(as_of DATE NOT NULL, item_code TEXT NOT NULL REFERENCES app.items(code), location TEXT NOT NULL, qty_current NUMERIC(18,2) NOT NULL, qty_allocated NUMERIC(18,2) NOT NULL,
  qty_balance NUMERIC(18,2) NOT NULL, value NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(as_of, item_code, location));
CREATE TABLE app.salesman_outstanding(as_of DATE NOT NULL, account_code TEXT NOT NULL REFERENCES app.customers(code), posted_date DATE NOT NULL, doc_code TEXT, doc_no TEXT NOT NULL, party_ref TEXT NOT NULL DEFAULT '',
  department TEXT, balance NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(as_of, account_code, doc_no, party_ref));
CREATE VIEW rpt.stock_daily AS SELECT s.as_of, s.as_of = (SELECT max(as_of) FROM app.stock_snapshots) AS is_latest, s.item_code, i.name AS item, i.brand, s.location, s.qty_current, s.qty_allocated, s.qty_balance, s.value AS value_qar
  FROM app.stock_snapshots s JOIN app.items i ON i.code = s.item_code;
CREATE VIEW rpt.salesman_outstanding AS SELECT o.as_of, o.as_of = (SELECT max(as_of) FROM app.salesman_outstanding) AS is_latest, o.account_code, c.name AS account, o.posted_date, o.doc_code, o.doc_no, o.party_ref, o.department, o.balance AS balance_qar, o.as_of - o.posted_date AS age_days,
  CASE WHEN o.as_of - o.posted_date <= 30 THEN '0-30' WHEN o.as_of - o.posted_date <= 60 THEN '31-60' WHEN o.as_of - o.posted_date <= 90 THEN '61-90' ELSE 'Over 90' END AS age_bucket
  FROM app.salesman_outstanding o JOIN app.customers c ON c.code = o.account_code;
`;

// Control reports, each kept as printed. Variances and shortages are calculated in the views, never stored. The Market Audit carries customer balances with no date, so the balance shows when it was last loaded.
const FMCG_CONTROL = `
ALTER TABLE app.customers ADD COLUMN balance NUMERIC(18,2);
CREATE OR REPLACE VIEW rpt.customers AS SELECT code, name, group_name, credit_days, accountant, status, balance AS balance_qar, updated AS balance_updated FROM app.customers;
CREATE TABLE app.delivery_variances(do_date DATE NOT NULL, do_no TEXT NOT NULL, item_code TEXT NOT NULL, location TEXT NOT NULL, customer_code TEXT, customer TEXT, salesman TEXT, store_in_charge TEXT, driver TEXT, item TEXT, brand TEXT, manager TEXT, supervisor TEXT,
  qty_rv NUMERIC(18,2) NOT NULL, qty_do NUMERIC(18,2) NOT NULL, value_rv NUMERIC(18,2) NOT NULL, value_do NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(do_no, item_code, location));
CREATE TABLE app.consignment_receipts(received_date DATE NOT NULL, line_no INTEGER NOT NULL, consignment_no TEXT NOT NULL, order_no TEXT, invoice_no TEXT, invoice_date DATE, supplier TEXT, location TEXT, item_code TEXT NOT NULL, item TEXT, expiry_date DATE, excise TEXT,
  billed_qty NUMERIC(18,2) NOT NULL, received_qty NUMERIC(18,2) NOT NULL, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(received_date, line_no));
CREATE TABLE app.stock_expiry(as_of DATE NOT NULL, report TEXT NOT NULL, line_no INTEGER NOT NULL, item_code TEXT NOT NULL, item TEXT, size TEXT, packing TEXT, brand TEXT, category TEXT, location TEXT, cartons NUMERIC(18,2), outers NUMERIC(18,2), pieces NUMERIC(18,2),
  total_cost NUMERIC(18,2) NOT NULL, expiry_date DATE NOT NULL, remarks TEXT, import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(as_of, report, line_no));
CREATE VIEW rpt.delivery_variances AS SELECT do_date, do_no, item_code, item, brand, location, customer_code, customer, salesman, store_in_charge, driver, manager, supervisor, qty_rv, qty_do, qty_rv - qty_do AS qty_variance, value_rv AS value_rv_qar, value_do AS value_do_qar, value_rv - value_do AS value_variance_qar FROM app.delivery_variances;
CREATE VIEW rpt.consignment_receipts AS SELECT received_date, consignment_no, order_no, invoice_no, invoice_date, supplier, location, item_code, item, expiry_date, excise, billed_qty, received_qty, billed_qty - received_qty AS short_qty FROM app.consignment_receipts;
CREATE VIEW rpt.stock_expiry AS SELECT as_of, report, item_code, item, size, packing, brand, category, location, cartons, outers, pieces, total_cost AS total_cost_qar, expiry_date, expiry_date - as_of AS days_left,
  CASE WHEN expiry_date - as_of <= 30 THEN '0-30' WHEN expiry_date - as_of <= 60 THEN '31-60' WHEN expiry_date - as_of <= 90 THEN '61-90' ELSE 'Over 90' END AS age_bucket, remarks FROM app.stock_expiry;
`;

// Plain-column NULLS NOT DISTINCT keys (so IS NOT DISTINCT FROM uses the index), section/account/company indexes, and deduplicated upload blobs.
const APP_OPTIMIZATIONS = `
DROP INDEX app.company_figures_key;
ALTER TABLE app.company_figures ADD CONSTRAINT company_figures_key UNIQUE NULLS NOT DISTINCT (company_id, branch_id, section, period, main, line, unit_type);
DROP INDEX app.daily_sales_key;
ALTER TABLE app.daily_sales ADD CONSTRAINT daily_sales_key UNIQUE NULLS NOT DISTINCT (company_id, branch_id, date);
CREATE INDEX company_figures_section_period ON app.company_figures(section, company_id, period);
CREATE INDEX company_figures_account ON app.company_figures(section, main, line);
CREATE INDEX daily_receipts_company_date ON app.daily_receipts(company_id, date DESC);
CREATE TABLE app.import_files(sha256 TEXT PRIMARY KEY, file BYTEA NOT NULL);
UPDATE app.imports SET sha256 = encode(sha256(file), 'hex') WHERE file IS NOT NULL AND sha256 = '';
INSERT INTO app.import_files(sha256, file)
  SELECT DISTINCT ON (sha256) sha256, file FROM app.imports WHERE file IS NOT NULL
  ON CONFLICT (sha256) DO NOTHING;
ALTER TABLE app.imports DROP COLUMN file;
DO 'BEGIN IF to_regclass(''app.sector_expenses'') IS NOT NULL THEN PERFORM 1 / (CASE WHEN EXISTS (SELECT 1 FROM app.sector_expenses) THEN 0 ELSE 1 END); DROP TABLE app.sector_expenses; END IF; END';
`;

// People allowed to sign in. Admins are not stored here: they come from the ADMIN_EMAILS setting.
const APP_USERS = `
CREATE TABLE app.users(
  email TEXT PRIMARY KEY CHECK (email = lower(btrim(email))),
  created TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

// TC outstanding and invoices not yet converted to delivery orders now come straight from the ERP tables, not from uploaded Excel. rpt.salesman_outstanding keeps its name so reports built on it still work.
const ERP_OUTSTANDING = `
DROP VIEW IF EXISTS rpt.salesman_outstanding;
DROP TABLE IF EXISTS app.salesman_outstanding;
DO $$ BEGIN IF to_regclass('public.glas_food_cust_oustanding_inv') IS NOT NULL THEN EXECUTE $view$
CREATE VIEW rpt.salesman_outstanding AS SELECT current_date AS as_of, true AS is_latest, COALESCE("ACTUAL_CUSTOMER", "SLTR_SLMAST_ACNO") AS account_code, COALESCE("ACTUAL_CUST_NAME", "COAD_PTY_FULL_NAME") AS account,
  "SALESMAN_NAME" AS salesman, "MANAGER_NAME" AS manager, "PSTNG_DATE1" AS posted_date, "DUE_DATE" AS due_date, "SLTR_DOC_CODE" AS doc_code, "SLTR_OUR_DOC_NO" AS doc_no, COALESCE("SLTR_PTY_REF_NO", '') AS party_ref,
  "FIN_DEPT" AS department, "BALANCE_AMOUNT" AS balance_qar, current_date - "PSTNG_DATE1" AS age_days,
  CASE WHEN current_date - "PSTNG_DATE1" <= 30 THEN '0-30' WHEN current_date - "PSTNG_DATE1" <= 60 THEN '31-60' WHEN current_date - "PSTNG_DATE1" <= 90 THEN '61-90' ELSE 'Over 90' END AS age_bucket
  FROM public.glas_food_cust_oustanding_inv WHERE "CUSTOMER_TYPE" = 'Account Receivable - SALESMAN'
$view$; END IF; END $$;
`;

// The ERP sales table (invs_fdd_fnb_sales_do_t) is loaded with every document several times and holds all document types, so the app reads this copy instead:
// identical rows once, only IN-DTS, IN-OT and CR, amounts without tax under the old NET_AMOUNT / NET_COST names. Refresh it after each ERP load: scripts/refresh-sales.mjs.
// shortcut: a copy refreshed by hand, upgrade to a scheduled refresh (or drop this once the ERP load stops duplicating rows).
const ifTable = (table: string, sql: string) => `DO 'BEGIN IF to_regclass(''${table}'') IS NOT NULL THEN EXECUTE ''${sql.replaceAll("'", "''''")}''; END IF; END';`;
const SALES_CLEAN = [
  `CREATE MATERIALIZED VIEW app.sales_clean AS SELECT "DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT_WOT" AS "NET_AMOUNT", "NET_COST_WOT" AS "NET_COST"
     FROM (SELECT DISTINCT * FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR')) x`,
  `CREATE INDEX sales_clean_doc_date ON app.sales_clean("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// HR staff lists: one row per person. Joined and left dates sit on the same row, so a person in both the new-hires and the leavers file is one employee. Headcount and turnover are counted on demand.
const EMPLOYEES = `
CREATE TABLE app.employees(id TEXT PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL DEFAULT '', designation TEXT NOT NULL DEFAULT '',
  nationality TEXT NOT NULL DEFAULT '', joined DATE NOT NULL, left_on DATE, updated TIMESTAMPTZ NOT NULL DEFAULT now());
`;

// Departments belong to a company. A department_link says which department a staff-file department text (exactly as written in app.employees) counts under; several spellings can link to one department.
const COMPANY_DEPARTMENTS = `
CREATE TABLE app.company_departments(id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE, name TEXT NOT NULL);
CREATE UNIQUE INDEX company_departments_company_name ON app.company_departments(company_id, lower(name));
CREATE TABLE app.department_links(source_name TEXT PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES app.company_departments(id) ON DELETE CASCADE);
`;

// Additive B-tree indexes on foreign keys, query filters, and the ERP sales materialized view. Zero rows or columns are modified.
const PERFORMANCE_INDEXES = [
  `CREATE INDEX IF NOT EXISTS company_figures_import ON app.company_figures(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS daily_sales_import ON app.daily_sales(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS daily_receipts_import ON app.daily_receipts(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS salesmen_import ON app.salesmen(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS customers_import ON app.customers(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS items_import ON app.items(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS sales_assignments_import ON app.sales_assignments(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS manager_targets_import ON app.manager_targets(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS stock_snapshots_import ON app.stock_snapshots(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS delivery_variances_import ON app.delivery_variances(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS consignment_receipts_import ON app.consignment_receipts(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS stock_expiry_import ON app.stock_expiry(import_id) WHERE import_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS imports_sha256 ON app.imports(sha256) WHERE sha256 <> '';`,
  `CREATE INDEX IF NOT EXISTS companies_sector ON app.companies(sector);`,
  `CREATE INDEX IF NOT EXISTS company_figures_branch ON app.company_figures(branch_id) WHERE branch_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS daily_sales_branch ON app.daily_sales(branch_id) WHERE branch_id IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS items_brand ON app.items(brand);`,
  `CREATE INDEX IF NOT EXISTS sales_assignments_salesman ON app.sales_assignments(salesman_code);`,
  `CREATE INDEX IF NOT EXISTS sales_assignments_brand ON app.sales_assignments(brand);`,
  `CREATE INDEX IF NOT EXISTS stock_snapshots_item ON app.stock_snapshots(item_code);`,
  `CREATE INDEX IF NOT EXISTS delivery_variances_date ON app.delivery_variances(do_date);`,
  `CREATE INDEX IF NOT EXISTS department_links_department ON app.department_links(department_id);`,
  `CREATE INDEX IF NOT EXISTS employees_department ON app.employees(department);`,
  ifTable("app.sales_clean", `CREATE INDEX IF NOT EXISTS sales_clean_dept_date ON app.sales_clean("DEPT_CODE", "DOC_DATE") INCLUDE ("NET_AMOUNT", "NET_COST")`),
  ifTable("app.sales_clean", `CREATE INDEX IF NOT EXISTS sales_clean_date_cust ON app.sales_clean("DOC_DATE", "CUST_NO") INCLUDE ("BRAND", "NET_AMOUNT")`),
  ifTable("app.sales_clean", `CREATE INDEX IF NOT EXISTS sales_clean_cust_no ON app.sales_clean("CUST_NO")`),
  ifTable("app.sales_clean", `CREATE INDEX IF NOT EXISTS sales_clean_item_code ON app.sales_clean("ITEM_CODE")`),
].join("\n");

// The balance-sheet section was never used (no figures were ever loaded), so its accounts and any rows go. The CHECK lists that still name it are harmless and left alone.
const DROP_BALANCE_SHEET = `
DELETE FROM app.company_figures WHERE section = 'balance';
DELETE FROM app.imports WHERE section = 'balance';
DELETE FROM app.accounts WHERE section = 'balance';
`;

// Single authoritative revenue source per company and month in rpt.company_monthly_revenue (pnl > daily_sales > daily_receipts > sales > cogs Net sales),
// case-insensitive bank deposit exclusion, and a database check that no employee resign date precedes their joining date.
const FINANCIAL_AND_DATE_INTEGRITY = `
CREATE OR REPLACE VIEW rpt.company_monthly_revenue AS
  WITH raw_sources AS (
    SELECT f.company_id, f.branch_id, f.period, f.section AS source, f.line, f.value,
      CASE f.section WHEN 'pnl' THEN 1 WHEN 'sales' THEN 4 ELSE 5 END AS priority
    FROM app.company_figures f
    JOIN app.accounts a ON a.section = f.section AND a.main = f.main AND a.sub = f.line
    WHERE (f.section IN ('pnl', 'sales') AND a.kind = 'revenue')
       OR (f.section = 'cogs' AND f.line = 'Net sales')
    UNION ALL
    SELECT d.company_id, d.branch_id, date_trunc('month', d.date)::date AS period, 'daily_sales'::text AS source, v.line::text AS line, v.value, 2 AS priority
    FROM app.daily_sales d
    CROSS JOIN LATERAL (VALUES ('Room revenue', d.room_revenue), ('Other revenue', d.other_revenue)) v(line, value)
    UNION ALL
    SELECT r.company_id, r.branch_id, date_trunc('month', r.date)::date AS period, 'daily_receipts'::text AS source, 'Sales'::text AS line, r.value, 3 AS priority
    FROM app.daily_receipts r
    WHERE lower(regexp_replace(btrim(r.line), '\\s+', ' ', 'g')) NOT IN ('bank deposits', 'bank deposit')
  ),
  ranked AS (
    SELECT company_id, branch_id, period, source, line, value,
      DENSE_RANK() OVER (PARTITION BY company_id, period ORDER BY priority) AS source_rank
    FROM raw_sources
  )
  SELECT c.id AS company_id, c.name AS company, c.sector, b.id AS branch_id, b.name AS branch,
    ranked.period, ranked.source, ranked.line, SUM(ranked.value) AS amount_qar
  FROM ranked
  JOIN app.companies c ON c.id = ranked.company_id
  LEFT JOIN app.branches b ON b.id = ranked.branch_id
  WHERE ranked.source_rank = 1
  GROUP BY c.id, c.name, c.sector, b.id, b.name, ranked.period, ranked.source, ranked.line;
UPDATE app.employees SET left_on = NULL, updated = now() WHERE left_on IS NOT NULL AND left_on < joined;
DO 'BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ''employees_dates_valid'' AND conrelid = ''app.employees''::regclass) THEN ALTER TABLE app.employees ADD CONSTRAINT employees_dates_valid CHECK (left_on IS NULL OR left_on >= joined); END IF; END';
`;

// Monthly QAR sales targets per ERP sales department (managed under Admin -> Sales sectors) for Target attainment on Sales and Finance.
const SALES_DEPARTMENT_TARGETS = `
CREATE TABLE app.sales_department_targets(
  code TEXT NOT NULL,
  period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1),
  target NUMERIC(18,2) NOT NULL CHECK (target >= 0),
  updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(code, period)
);
CREATE INDEX sales_department_targets_period ON app.sales_department_targets(period);
CREATE OR REPLACE VIEW rpt.sales_department_targets AS
  SELECT code AS department_code, period, target AS target_qar, updated
  FROM app.sales_department_targets;
`;

// app.sales_clean counted some ERP lines twice: the ERP re-posts a line with a different CREATED_DATE, balance or LPO_NO, or repeats it once per supervisor, and DISTINCT over every column keeps both.
// One row per sales line instead: the key is the posting, document, item, customer, date, quantity, amounts, location, return reason and price. Of the copies, the latest CREATED_DATE is kept.
// Rebuilds the view (the first refresh after this takes a few minutes), so its indexes are created again too. The ERP table is only read.
const SALES_LINE_KEY = ["DOC_TYPE", "DOC_NO", "PROV_NO", "ITEM_CODE", "CUST_NO", "DOC_DATE", "QTY_PCS", "NET_AMOUNT_WOT", "NET_COST_WOT", "LOC_CODE", "SALES_RET_REASON_CODE", "PRICE_ID"].map((c) => `s."${c}"`).join(", ");
const SALES_CLEAN_LINE_KEY = [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_clean`,
  `CREATE MATERIALIZED VIEW app.sales_clean AS SELECT DISTINCT ON (${SALES_LINE_KEY}) s."DOC_DATE", s."DOC_TYPE", s."DOC_NO", s."CUST_NO", s."CUST_NAME", s."CUST_CATEGORY", s."GROUP_NAME", s."BRAND", s."ITEM_CODE", s."ITEM_NAME", s."SUPPLIER_NAME", s."SMAN_NAME", s."DEPT_CODE", s."ROUTE_DESC", s."DRIVER_NAME", s."QTY_PCS", s."NET_AMOUNT_WOT" AS "NET_AMOUNT", s."NET_COST_WOT" AS "NET_COST"
     FROM public.invs_fdd_fnb_sales_do_t s WHERE s."DOC_TYPE" IN ('IN-DTS','IN-OT','CR') ORDER BY ${SALES_LINE_KEY}, s."CREATED_DATE" DESC NULLS LAST`,
  `CREATE INDEX sales_clean_doc_date ON app.sales_clean("DOC_DATE")`,
  `CREATE INDEX sales_clean_dept_date ON app.sales_clean("DEPT_CODE", "DOC_DATE") INCLUDE ("NET_AMOUNT", "NET_COST")`,
  `CREATE INDEX sales_clean_date_cust ON app.sales_clean("DOC_DATE", "CUST_NO") INCLUDE ("BRAND", "NET_AMOUNT")`,
  `CREATE INDEX sales_clean_cust_no ON app.sales_clean("CUST_NO")`,
  `CREATE INDEX sales_clean_item_code ON app.sales_clean("ITEM_CODE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// Manual report records for dashboard, finance, sales, customers, HR and logistics sections that have no live feed yet.
const MANUAL_REPORT_DATA = `
CREATE TABLE IF NOT EXISTS app.sales_sector_indicators(
  department_code TEXT NOT NULL DEFAULT '',
  period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1),
  indicator TEXT NOT NULL CHECK (indicator IN ('van_sales', 'key_accounts', 'horeca', 'wholesale', 'out_of_stock_loss', 'price_realisation', 'promo_uplift')),
  value NUMERIC(18,2) NOT NULL,
  updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(department_code, period, indicator)
);
CREATE INDEX IF NOT EXISTS sales_sector_indicators_period ON app.sales_sector_indicators(period);

CREATE TABLE IF NOT EXISTS app.receivables_snapshots(
  id SERIAL PRIMARY KEY,
  company_id INTEGER REFERENCES app.companies(id) ON DELETE CASCADE,
  as_of DATE NOT NULL DEFAULT current_date,
  dso_days NUMERIC(10,1) CHECK (dso_days IS NULL OR dso_days >= 0),
  not_due NUMERIC(18,2) NOT NULL DEFAULT 0,
  days_1_30 NUMERIC(18,2) NOT NULL DEFAULT 0,
  days_31_60 NUMERIC(18,2) NOT NULL DEFAULT 0,
  days_61_90 NUMERIC(18,2) NOT NULL DEFAULT 0,
  over_90 NUMERIC(18,2) NOT NULL DEFAULT 0,
  updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT receivables_snapshots_company_key UNIQUE NULLS NOT DISTINCT (company_id)
);

CREATE TABLE IF NOT EXISTS app.overdue_invoices(
  id SERIAL PRIMARY KEY,
  invoice_no TEXT NOT NULL UNIQUE,
  account_name TEXT NOT NULL,
  company_id INTEGER REFERENCES app.companies(id) ON DELETE SET NULL,
  due_date DATE NOT NULL,
  amount NUMERIC(18,2) NOT NULL CHECK (amount >= 0),
  balance NUMERIC(18,2) NOT NULL CHECK (balance >= 0),
  status TEXT NOT NULL DEFAULT 'Overdue',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS overdue_invoices_due_date ON app.overdue_invoices(due_date);

CREATE TABLE IF NOT EXISTS app.customer_opportunities(
  id SERIAL PRIMARY KEY,
  customer_code TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL,
  title TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'Qualification',
  value NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  expected_close DATE,
  owner TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_opportunities_customer ON app.customer_opportunities(customer_code);

CREATE TABLE IF NOT EXISTS app.hr_leave_requests(
  id SERIAL PRIMARY KEY,
  employee_id TEXT NOT NULL DEFAULT '',
  employee_name TEXT NOT NULL,
  company_id INTEGER REFERENCES app.companies(id) ON DELETE SET NULL,
  leave_type TEXT NOT NULL DEFAULT 'Annual',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days NUMERIC(6,1) NOT NULL DEFAULT 1 CHECK (days > 0),
  status TEXT NOT NULL DEFAULT 'Pending',
  updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT hr_leave_dates_valid CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS hr_leave_requests_status ON app.hr_leave_requests(status);

CREATE TABLE IF NOT EXISTS app.hr_expiring_documents(
  id SERIAL PRIMARY KEY,
  employee_id TEXT NOT NULL DEFAULT '',
  holder_name TEXT NOT NULL,
  company_id INTEGER REFERENCES app.companies(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL,
  document_no TEXT NOT NULL DEFAULT '',
  expiry_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Expiring soon',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_expiring_documents_expiry ON app.hr_expiring_documents(expiry_date);

CREATE TABLE IF NOT EXISTS app.logistics_kpis(
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  fleet_count INTEGER CHECK (fleet_count IS NULL OR fleet_count >= 0),
  on_route_count INTEGER CHECK (on_route_count IS NULL OR on_route_count >= 0),
  outlets_reached INTEGER CHECK (outlets_reached IS NULL OR outlets_reached >= 0),
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.logistics_fleet(
  id SERIAL PRIMARY KEY,
  vehicle_no TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  route TEXT NOT NULL DEFAULT '',
  temperature_mode TEXT NOT NULL DEFAULT 'Dry',
  status TEXT NOT NULL DEFAULT 'On route',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.logistics_shipments(
  id SERIAL PRIMARY KEY,
  shipment_code TEXT NOT NULL UNIQUE,
  destination TEXT NOT NULL,
  temperature TEXT NOT NULL DEFAULT '',
  vehicle TEXT NOT NULL DEFAULT '',
  eta TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'In transit',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.logistics_warehouses(
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  location TEXT NOT NULL DEFAULT '',
  temperature_zone TEXT NOT NULL DEFAULT 'Dry',
  capacity_pallets INTEGER NOT NULL DEFAULT 0 CHECK (capacity_pallets >= 0),
  occupied_pallets INTEGER NOT NULL DEFAULT 0 CHECK (occupied_pallets >= 0),
  status TEXT NOT NULL DEFAULT 'Operational',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.logistics_customs(
  id SERIAL PRIMARY KEY,
  bol_no TEXT NOT NULL UNIQUE,
  customer TEXT NOT NULL,
  port TEXT NOT NULL DEFAULT '',
  eta DATE,
  status TEXT NOT NULL DEFAULT 'Pending',
  updated TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

// One row per unit of a residential building, replaced as a whole when the monthly occupancy workbook is uploaded. Occupancy is calculated from the dates, never stored.
const TENANCY = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts','cogs','masters','balances','tenancy'));
CREATE TABLE app.tenancies(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE, line_no INTEGER NOT NULL, unit TEXT NOT NULL, tenant TEXT, contract_start DATE, contract_end DATE,
  rent NUMERIC(18,2), import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, PRIMARY KEY(company_id, line_no));
`;

// The line key of 030 merged real lines that look the same (same item and quantity twice on one invoice), so September 2026 came out 4,786.90 QAR below the ERP total.
// No de-duplication any more: every ERP row of IN-DTS, IN-OT and CR counts, so the view equals the ERP sum for those types. The ERP table is only read.
// app.sales_monthly (a monthly summary made by hand in the live database, not used by the app) reads app.sales_clean, so it is dropped first and created again as it was.
// shortcut: it is created on every database that has the ERP table, even one that never had it, remove it here if that ever matters.
const SALES_CLEAN_ALL_LINES = [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_monthly`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_clean`,
  `CREATE MATERIALIZED VIEW app.sales_clean AS SELECT "DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT_WOT" AS "NET_AMOUNT", "NET_COST_WOT" AS "NET_COST"
     FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR')`,
  `CREATE INDEX sales_clean_doc_date ON app.sales_clean("DOC_DATE")`,
  `CREATE INDEX sales_clean_dept_date ON app.sales_clean("DEPT_CODE", "DOC_DATE") INCLUDE ("NET_AMOUNT", "NET_COST")`,
  `CREATE INDEX sales_clean_date_cust ON app.sales_clean("DOC_DATE", "CUST_NO") INCLUDE ("BRAND", "NET_AMOUNT")`,
  `CREATE INDEX sales_clean_cust_no ON app.sales_clean("CUST_NO")`,
  `CREATE INDEX sales_clean_item_code ON app.sales_clean("ITEM_CODE")`,
  `CREATE MATERIALIZED VIEW app.sales_monthly AS SELECT date_trunc('month', "DOC_DATE")::date AS month, "DEPT_CODE", "GROUP_NAME", "BRAND", sum("NET_AMOUNT") AS net_amount, sum("NET_COST") AS net_cost, count(*) AS lines
     FROM app.sales_clean GROUP BY 1, "DEPT_CODE", "GROUP_NAME", "BRAND"`,
  `CREATE INDEX sales_monthly_month_idx ON app.sales_monthly (month)`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// The ERP sales table holds every line of 2024 and 2025 exactly twice (checked month by month against the ERP's own invs_daily_sales_v: 2.00 times in every month, 1.00 from January 2026), which doubled all older sales figures.
// Dated before 2026, each group of identical lines keeps half of its copies (rounded up, so a line that is there once stays); a real repeated line on one invoice is two pairs, so it keeps two. From 2026 every line counts, as in 033.
// shortcut: the cut-off date is fixed, change it here if the ERP load starts doubling 2026 lines too. The "identical" columns are the key of 030, not the whole row.
const SALES_CLEAN_COLUMNS = ["DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS"].map((c) => `"${c}"`).join(", ") + `, "NET_AMOUNT_WOT" AS "NET_AMOUNT", "NET_COST_WOT" AS "NET_COST"`;
const SALES_CLEAN_COPY_KEY = ["DOC_TYPE", "DOC_NO", "PROV_NO", "ITEM_CODE", "CUST_NO", "DOC_DATE", "QTY_PCS", "NET_AMOUNT_WOT", "NET_COST_WOT", "LOC_CODE", "SALES_RET_REASON_CODE", "PRICE_ID"].map((c) => `"${c}"`).join(", ");
const SALES_CLEAN_HALVE_OLD_COPIES = [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_monthly`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_clean`,
  `CREATE MATERIALIZED VIEW app.sales_clean AS
     SELECT "DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT", "NET_COST"
     FROM (SELECT ${SALES_CLEAN_COLUMNS}, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
           FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND "DOC_DATE" < DATE '2026-01-01'
           WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
     WHERE copy_no <= (copy_count + 1) / 2
     UNION ALL
     SELECT ${SALES_CLEAN_COLUMNS} FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')`,
  `CREATE INDEX sales_clean_doc_date ON app.sales_clean("DOC_DATE")`,
  `CREATE INDEX sales_clean_dept_date ON app.sales_clean("DEPT_CODE", "DOC_DATE") INCLUDE ("NET_AMOUNT", "NET_COST")`,
  `CREATE INDEX sales_clean_date_cust ON app.sales_clean("DOC_DATE", "CUST_NO") INCLUDE ("BRAND", "NET_AMOUNT")`,
  `CREATE INDEX sales_clean_cust_no ON app.sales_clean("CUST_NO")`,
  `CREATE INDEX sales_clean_item_code ON app.sales_clean("ITEM_CODE")`,
  `CREATE MATERIALIZED VIEW app.sales_monthly AS SELECT date_trunc('month', "DOC_DATE")::date AS month, "DEPT_CODE", "GROUP_NAME", "BRAND", sum("NET_AMOUNT") AS net_amount, sum("NET_COST") AS net_cost, count(*) AS lines
     FROM app.sales_clean GROUP BY 1, "DEPT_CODE", "GROUP_NAME", "BRAND"`,
  `CREATE INDEX sales_monthly_month_idx ON app.sales_monthly (month)`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// HR settlements ledger: one row per payment to an employee. A re-upload replaces the upload dates the file contains.
const SETTLEMENTS = `
CREATE TABLE app.settlements(id BIGSERIAL PRIMARY KEY, upload_date DATE NOT NULL, employee_id TEXT NOT NULL, employee_name TEXT NOT NULL, division TEXT NOT NULL, settlement_type TEXT NOT NULL, account TEXT, amount NUMERIC(18,2) NOT NULL, scheduled_date DATE, payment_method TEXT);
CREATE INDEX settlements_upload_date ON app.settlements(upload_date);
`;

// Per-user access level. Default "full" keeps every existing user's access unchanged.
const USER_ACCESS = `
ALTER TABLE app.users ADD COLUMN access TEXT NOT NULL DEFAULT 'full' CHECK (access IN ('full', 'finance', 'operations'));
`;

// Per-user page modules (replaces the fixed access levels of 036, whose column is left in place and no longer read).
// NULL = every module. The two levels 036 allowed are carried over as their module lists.
const USER_MODULES = `
ALTER TABLE app.users ADD COLUMN modules TEXT[];
UPDATE app.users SET modules = ARRAY['dashboard','finance','sales','customers'] WHERE access = 'finance';
UPDATE app.users SET modules = ARRAY['dashboard','sales','trading','restaurants','real-estate','health-beauty','retail','logistics','sectors'] WHERE access = 'operations';
`;

// Daily target and sales per segment (sales team, restaurants, shops) from the Group Daily Sales Report. No row = not submitted; 0 = a real zero.
// The TRADING & DISTRIBUTION and TOTAL segments are sums of the others, so reports add the individual segments only.
const GROUP_DAILY_SALES = `
ALTER TABLE app.imports DROP CONSTRAINT imports_section_check;
ALTER TABLE app.imports ADD CONSTRAINT imports_section_check CHECK (section IN ('pnl','sales','units','daily','balance','budget','people','expenses','receipts','cogs','masters','balances','tenancy','group_daily'));
CREATE TABLE app.group_daily_sales(date DATE NOT NULL, segment TEXT NOT NULL, target NUMERIC(18,2), sales NUMERIC(18,2), import_id INTEGER REFERENCES app.imports(id) ON DELETE SET NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(date, segment), CHECK (target IS NOT NULL OR sales IS NOT NULL));
CREATE VIEW rpt.group_daily_sales AS SELECT date, segment, target AS target_qar, sales AS sales_qar FROM app.group_daily_sales;
`;

// Daily sales rollup by date, department and document type so overview, monthly history, sector totals and returns read ~20k rows instead of scanning ~8M lines in app.sales_clean.
// Additive only; refreshed right after app.sales_clean by scripts/refresh-sales.mjs.
const SALES_DAILY = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_daily AS
     SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE",
            SUM("NET_AMOUNT") AS "NET_AMOUNT",
            SUM("NET_COST") AS "NET_COST"
     FROM app.sales_clean
     GROUP BY "DOC_DATE", "DEPT_CODE", "DOC_TYPE"`,
  `CREATE INDEX IF NOT EXISTS sales_daily_doc_date ON app.sales_daily("DOC_DATE")`,
  `CREATE INDEX IF NOT EXISTS sales_daily_dept_date ON app.sales_daily("DEPT_CODE", "DOC_DATE")`,
].map((sql) => ifTable("app.sales_clean", sql)).join("\n");

// Supplier ageing (amounts we owe, by age) as of a date, one row per supplier account. A new report for the same date replaces that date's rows.
const SUPPLIER_AGEING = `
CREATE TABLE app.supplier_ageing(as_of DATE NOT NULL, account_no TEXT NOT NULL, name TEXT NOT NULL,
  days_1_30 NUMERIC(18,2) NOT NULL, days_31_60 NUMERIC(18,2) NOT NULL, days_61_90 NUMERIC(18,2) NOT NULL, days_91_120 NUMERIC(18,2) NOT NULL,
  days_121_180 NUMERIC(18,2) NOT NULL, days_181_360 NUMERIC(18,2) NOT NULL, over_one_year NUMERIC(18,2) NOT NULL, total NUMERIC(18,2) NOT NULL,
  PRIMARY KEY(as_of, account_no));
`;

// Follow mode: where each signed-in user is right now (one row per person, overwritten every few seconds) and who follows whom.
// A follow request is pending until the person being followed accepts it; a decline or stop deletes the row.
const FOLLOW_MODE = `
CREATE TABLE app.user_presence(email TEXT PRIMARY KEY, path TEXT NOT NULL, seen TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE app.follow_requests(follower TEXT PRIMARY KEY, leader TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending','accepted')), created TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (follower <> leader));
CREATE INDEX follow_requests_leader ON app.follow_requests(leader);
`;

// Logistics profitability by month and business line (clearing for outside customers, clearing for group companies, trucking freight, Kuwait). Margin is sales minus cost, worked out when read, never stored.
const LOGISTICS_PROFITABILITY = `
CREATE TABLE app.logistics_profitability(year INTEGER NOT NULL, month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12), line TEXT NOT NULL, sales NUMERIC(18,2) NOT NULL, cost NUMERIC(18,2) NOT NULL, invoices INTEGER NOT NULL,
  PRIMARY KEY(year, month, line));
`;

// Trading & Distribution budget: the yearly brand plan (targets, cost of goods, rebates) and the monthly plan by manager, brand and group. Cost of goods is negative. A missing month row = not submitted; 0 = a real zero.
const BRAND_BUDGET = `
CREATE TABLE app.brand_plan_years(year INTEGER NOT NULL, brand TEXT NOT NULL, prior_actual NUMERIC(18,2), forecast NUMERIC(18,2), target NUMERIC(18,2) NOT NULL, cogs NUMERIC(18,2), rebate NUMERIC(18,2), secondary NUMERIC(18,2), supplier NUMERIC(18,2),
  PRIMARY KEY(year, brand));
CREATE TABLE app.brand_plan_months(year INTEGER NOT NULL, manager TEXT NOT NULL DEFAULT '', brand TEXT NOT NULL, product_group TEXT NOT NULL, month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12), amount NUMERIC(18,2) NOT NULL,
  PRIMARY KEY(year, manager, brand, product_group, month));
`;

// Monthly retail POS reports (Dukan Foods, Top Perfumes): daily sales, item sales with cost, purchases, stock. A month's rows for a company are replaced when its report is loaded again.
// Amounts are as the shop system prints them (cost is positive for a sale, negative for a return, so margin = sales - cost). Customer names and mobile numbers are not stored.
const POS_REPORTS = `
CREATE TABLE app.pos_daily_sales(entity TEXT NOT NULL, period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), location TEXT NOT NULL DEFAULT '', sale_date DATE NOT NULL, tran_type TEXT NOT NULL, user_name TEXT,
  bills INTEGER, qty NUMERIC(18,2), gross NUMERIC(18,2), item_discount NUMERIC(18,2), bill_discount NUMERIC(18,2), net_amount NUMERIC(18,2), bill_amount NUMERIC(18,2) NOT NULL, tenders JSONB NOT NULL DEFAULT '{}');
CREATE INDEX pos_daily_sales_period ON app.pos_daily_sales(entity, period);
CREATE TABLE app.pos_item_sales(entity TEXT NOT NULL, period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), location TEXT NOT NULL DEFAULT '', bill_no TEXT, bill_date DATE, item_code TEXT NOT NULL, item_name TEXT NOT NULL,
  qty NUMERIC(18,2), free_qty NUMERIC(18,2), sales NUMERIC(18,2) NOT NULL, discount NUMERIC(18,2), tax NUMERIC(18,2), cost NUMERIC(18,2) NOT NULL, distributor TEXT);
CREATE INDEX pos_item_sales_period ON app.pos_item_sales(entity, period);
CREATE TABLE app.pos_purchases(entity TEXT NOT NULL, period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), location TEXT NOT NULL DEFAULT '', purchase_no TEXT, purchase_date DATE NOT NULL, invoice_no TEXT, invoice_date DATE,
  supplier TEXT NOT NULL, payment_type TEXT, item_code TEXT, item_name TEXT, qty NUMERIC(18,2), free_qty NUMERIC(18,2), unit_cost NUMERIC(18,2), selling_price NUMERIC(18,2), amount NUMERIC(18,2), tax NUMERIC(18,2), net_amount NUMERIC(18,2) NOT NULL, expiry_date DATE);
CREATE INDEX pos_purchases_period ON app.pos_purchases(entity, period);
CREATE TABLE app.pos_stock(entity TEXT NOT NULL, period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), location TEXT NOT NULL DEFAULT '', item_code TEXT, item_name TEXT NOT NULL, ean TEXT, uom TEXT, mfr TEXT,
  opening_qty NUMERIC(18,2), in_qty NUMERIC(18,2), out_qty NUMERIC(18,2), closing_qty NUMERIC(18,2) NOT NULL, value_cost NUMERIC(18,2) NOT NULL, value_selling NUMERIC(18,2), status TEXT);
CREATE INDEX pos_stock_period ON app.pos_stock(entity, period);
`;

// Bank position by bank, account and facility on a report date. Amounts as the sheet gives them: owed to the bank is negative, cash held is positive. A date is replaced as a whole when loaded again.
const BANK_POSITION = `
CREATE TABLE app.bank_position(as_of DATE NOT NULL, line INTEGER NOT NULL, bank TEXT NOT NULL, account TEXT NOT NULL, facility TEXT NOT NULL,
  credit_limit NUMERIC(18,2), rate NUMERIC(8,5), used NUMERIC(18,2) NOT NULL, available NUMERIC(18,2),
  PRIMARY KEY(as_of, line));
`;

// Daily dimensional and customer rollups of app.sales_clean so customer pages, dimension breakdowns and customer drill-downs read compact rollups instead of scanning ~8M line items.
// Additive only; refreshed right after app.sales_clean by scripts/refresh-sales.mjs.
const SALES_ROLLUPS = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_daily_dims AS
     SELECT "DOC_DATE", "DEPT_CODE", "GROUP_NAME", "BRAND", "DOC_TYPE",
            SUM("NET_AMOUNT") AS "NET_AMOUNT",
            SUM("NET_COST") AS "NET_COST",
            SUM("QTY_PCS") AS "QTY_PCS"
     FROM app.sales_clean
     GROUP BY "DOC_DATE", "DEPT_CODE", "GROUP_NAME", "BRAND", "DOC_TYPE"`,
  `CREATE INDEX IF NOT EXISTS sales_daily_dims_date ON app.sales_daily_dims("DOC_DATE")`,
  `CREATE INDEX IF NOT EXISTS sales_daily_dims_brand_date ON app.sales_daily_dims("BRAND", "DOC_DATE")`,
  `CREATE INDEX IF NOT EXISTS sales_daily_dims_group_date ON app.sales_daily_dims("GROUP_NAME", "DOC_DATE")`,
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_customer_daily AS
     SELECT "DOC_DATE", "CUST_NO", "BRAND",
            MAX("CUST_NAME") AS "CUST_NAME",
            MAX("CUST_CATEGORY") AS "CUST_CATEGORY",
            MAX("GROUP_NAME") AS "GROUP_NAME",
            SUM("NET_AMOUNT") AS "NET_AMOUNT",
            SUM("NET_COST") AS "NET_COST",
            SUM("QTY_PCS") AS "QTY_PCS"
     FROM app.sales_clean
     GROUP BY "DOC_DATE", "CUST_NO", "BRAND"`,
  `CREATE INDEX IF NOT EXISTS sales_customer_daily_date_cust ON app.sales_customer_daily("DOC_DATE", "CUST_NO")`,
  `CREATE INDEX IF NOT EXISTS sales_customer_daily_cust_date ON app.sales_customer_daily("CUST_NO", "DOC_DATE")`,
  `CREATE INDEX IF NOT EXISTS sales_customer_daily_group_date ON app.sales_customer_daily("GROUP_NAME", "DOC_DATE")`,
].map((sql) => ifTable("app.sales_clean", sql)).join("\n");

// Daily value and cost per document type (CR, DO, DR, IN-DTS), FINALIZED lines only, for the document-type report.
// A separate view: app.sales_clean and its rollups are not touched. Same halving of the doubled pre-2026 lines as 039. Refreshed by scripts/refresh-sales.mjs.
const DOC_TYPES_FINALIZED = `"DOC_TYPE" IN ('CR','DO','DR','IN-DTS') AND "TRANS_STATUS" = 'FINALIZED'`;
const SALES_DOC_TYPES = [
  `CREATE MATERIALIZED VIEW app.sales_doc_types AS
     SELECT "DOC_DATE", "DOC_TYPE", SUM("NET_AMOUNT") AS "NET_AMOUNT", SUM("NET_COST") AS "NET_COST"
     FROM (SELECT "DOC_DATE", "DOC_TYPE", "NET_AMOUNT", "NET_COST"
           FROM (SELECT ${SALES_CLEAN_COLUMNS}, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
                 FROM public.invs_fdd_fnb_sales_do_t WHERE ${DOC_TYPES_FINALIZED} AND "DOC_DATE" < DATE '2026-01-01'
                 WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
           WHERE copy_no <= (copy_count + 1) / 2
           UNION ALL
           SELECT "DOC_DATE", "DOC_TYPE", "NET_AMOUNT_WOT", "NET_COST_WOT" FROM public.invs_fdd_fnb_sales_do_t WHERE ${DOC_TYPES_FINALIZED} AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')) lines
     GROUP BY "DOC_DATE", "DOC_TYPE"`,
  `CREATE INDEX sales_doc_types_doc_date ON app.sales_doc_types("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// 048 filtered on 'FINALIZED', but the ERP writes 'Finalized', so that view came out empty. Rebuilt here with every status and TRANS_STATUS kept as a column; the report filters at query time.
// Only app.sales_doc_types is dropped; app.sales_clean and its rollups are not touched.
const SALES_DOC_TYPES_ALL_STATUSES = [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_doc_types`,
  `CREATE MATERIALIZED VIEW app.sales_doc_types AS
     SELECT "DOC_DATE", "DOC_TYPE", "TRANS_STATUS", SUM(amount) AS "NET_AMOUNT", SUM(cost) AS "NET_COST"
     FROM (SELECT "DOC_DATE", "DOC_TYPE", "TRANS_STATUS", amount, cost
           FROM (SELECT "DOC_DATE", "DOC_TYPE", "TRANS_STATUS", "NET_AMOUNT_WOT" AS amount, "NET_COST_WOT" AS cost, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
                 FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('CR','DO','DR','IN-DTS') AND "DOC_DATE" < DATE '2026-01-01'
                 WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
           WHERE copy_no <= (copy_count + 1) / 2
           UNION ALL
           SELECT "DOC_DATE", "DOC_TYPE", "TRANS_STATUS", "NET_AMOUNT_WOT", "NET_COST_WOT" FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('CR','DO','DR','IN-DTS') AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')) lines
     GROUP BY "DOC_DATE", "DOC_TYPE", "TRANS_STATUS"`,
  `CREATE INDEX sales_doc_types_doc_date ON app.sales_doc_types("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// Trading sales now count DO, IN-DTS, DR and CR (IN-OT is no longer counted), every status, so app.sales_clean is rebuilt with those types.
// Same halving of the doubled pre-2026 lines as 039. The three rollups and the hand-made app.sales_monthly read it, so they are dropped first and created again.
// shortcut: the rollups come from SALES_DAILY and SALES_ROLLUPS above, so a change to their definitions needs its own migration.
const rebuildSalesClean = (docTypes: string) => [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_customer_daily`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_daily_dims`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_daily`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_monthly`,
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_clean`,
  `CREATE MATERIALIZED VIEW app.sales_clean AS
     SELECT "DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT", "NET_COST"
     FROM (SELECT ${SALES_CLEAN_COLUMNS}, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
           FROM public.invs_fdd_fnb_sales_do_t WHERE ${docTypes} AND "DOC_DATE" < DATE '2026-01-01'
           WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
     WHERE copy_no <= (copy_count + 1) / 2
     UNION ALL
     SELECT ${SALES_CLEAN_COLUMNS} FROM public.invs_fdd_fnb_sales_do_t WHERE ${docTypes} AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')`,
  `CREATE INDEX sales_clean_doc_date ON app.sales_clean("DOC_DATE")`,
  `CREATE INDEX sales_clean_dept_date ON app.sales_clean("DEPT_CODE", "DOC_DATE") INCLUDE ("NET_AMOUNT", "NET_COST")`,
  `CREATE INDEX sales_clean_date_cust ON app.sales_clean("DOC_DATE", "CUST_NO") INCLUDE ("BRAND", "NET_AMOUNT")`,
  `CREATE INDEX sales_clean_cust_no ON app.sales_clean("CUST_NO")`,
  `CREATE INDEX sales_clean_item_code ON app.sales_clean("ITEM_CODE")`,
  `CREATE MATERIALIZED VIEW app.sales_monthly AS SELECT date_trunc('month', "DOC_DATE")::date AS month, "DEPT_CODE", "GROUP_NAME", "BRAND", sum("NET_AMOUNT") AS net_amount, sum("NET_COST") AS net_cost, count(*) AS lines
     FROM app.sales_clean GROUP BY 1, "DEPT_CODE", "GROUP_NAME", "BRAND"`,
  `CREATE INDEX sales_monthly_month_idx ON app.sales_monthly (month)`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n") + "\n" + SALES_DAILY + "\n" + SALES_ROLLUPS;
const SALES_CLEAN_TRADING_TYPES = rebuildSalesClean(`"DOC_TYPE" IN ('DO','IN-DTS','DR','CR')`);

// Trading sales are IN-OT, IN-DTS and CR only (credit notes already negative), so sales, cost and margin all follow those three. Same rebuild as 050 with the types changed back.
// The document-type report reads its own app.sales_doc_types, so it keeps DO, DR and the rest.
const SALES_CLEAN_IN_TYPES = rebuildSalesClean(`"DOC_TYPE" IN ('IN-DTS','IN-OT','CR')`);

// The document-type report also shows sales by department, so app.sales_doc_types gets DEPT_CODE. Only this view is dropped and rebuilt; app.sales_clean and its rollups are not touched.
const rebuildDocTypes = (docTypes: string) => [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_doc_types`,
  `CREATE MATERIALIZED VIEW app.sales_doc_types AS
     SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS", SUM(amount) AS "NET_AMOUNT", SUM(cost) AS "NET_COST"
     FROM (SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS", amount, cost
           FROM (SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS", "NET_AMOUNT_WOT" AS amount, "NET_COST_WOT" AS cost, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
                 FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ${docTypes} AND "DOC_DATE" < DATE '2026-01-01'
                 WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
           WHERE copy_no <= (copy_count + 1) / 2
           UNION ALL
           SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS", "NET_AMOUNT_WOT", "NET_COST_WOT" FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ${docTypes} AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')) lines
     GROUP BY "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS"`,
  `CREATE INDEX sales_doc_types_doc_date ON app.sales_doc_types("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");
const SALES_DOC_TYPES_BY_DEPARTMENT = rebuildDocTypes(`('CR','DO','DR','IN-DTS')`);

// The trading page's DO selection card (IN-OT, IN-DTS, DO, CR, finalized) reads app.sales_doc_types, which had no IN-OT. Only this view is rebuilt; the document-type report still asks for its own four types.
const SALES_DOC_TYPES_WITH_IN_OT = rebuildDocTypes(`('CR','DO','DR','IN-DTS','IN-OT')`);

// Salesman/channel daily rollup (for manager/salesman tracking, returns, and sector indicators), document-level route/driver rollup (for /logistics),
// plus unique indexes on every rollup view so scripts/refresh-sales.mjs can run REFRESH MATERIALIZED VIEW CONCURRENTLY without blocking reads.
const SALES_PERF_ROLLUPS = [
  ...[
    `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_salesman_daily AS
       SELECT "DOC_DATE", "SMAN_NAME", "BRAND", "DEPT_CODE", "CUST_CATEGORY", "DOC_TYPE",
              SUM("NET_AMOUNT") AS "NET_AMOUNT",
              SUM("NET_COST") AS "NET_COST"
       FROM app.sales_clean
       GROUP BY "DOC_DATE", "SMAN_NAME", "BRAND", "DEPT_CODE", "CUST_CATEGORY", "DOC_TYPE"`,
    `CREATE UNIQUE INDEX IF NOT EXISTS sales_salesman_daily_uniq ON app.sales_salesman_daily("DOC_DATE", "SMAN_NAME", "BRAND", "DEPT_CODE", "CUST_CATEGORY", "DOC_TYPE")`,
    `CREATE INDEX IF NOT EXISTS sales_salesman_daily_date ON app.sales_salesman_daily("DOC_DATE")`,
    `CREATE INDEX IF NOT EXISTS sales_salesman_daily_dept_date ON app.sales_salesman_daily("DEPT_CODE", "DOC_DATE")`,
    `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_doc_routes AS
       SELECT "DOC_DATE", "ROUTE_DESC", "DRIVER_NAME", "CUST_NO", "DOC_NO",
              SUM("NET_AMOUNT") AS "NET_AMOUNT"
       FROM app.sales_clean
       GROUP BY "DOC_DATE", "ROUTE_DESC", "DRIVER_NAME", "CUST_NO", "DOC_NO"`,
    `CREATE UNIQUE INDEX IF NOT EXISTS sales_doc_routes_uniq ON app.sales_doc_routes("DOC_DATE", "ROUTE_DESC", "DRIVER_NAME", "CUST_NO", "DOC_NO")`,
    `CREATE INDEX IF NOT EXISTS sales_doc_routes_date ON app.sales_doc_routes("DOC_DATE")`,
  ].map((sql) => ifTable("app.sales_clean", sql)),
  ifTable("app.sales_daily", `CREATE UNIQUE INDEX IF NOT EXISTS sales_daily_uniq ON app.sales_daily("DOC_DATE", "DEPT_CODE", "DOC_TYPE")`),
  ifTable("app.sales_monthly", `CREATE UNIQUE INDEX IF NOT EXISTS sales_monthly_uniq ON app.sales_monthly(month, "DEPT_CODE", "GROUP_NAME", "BRAND")`),
  ifTable("app.sales_daily_dims", `CREATE UNIQUE INDEX IF NOT EXISTS sales_daily_dims_uniq ON app.sales_daily_dims("DOC_DATE", "DEPT_CODE", "GROUP_NAME", "BRAND", "DOC_TYPE")`),
  ifTable("app.sales_customer_daily", `CREATE UNIQUE INDEX IF NOT EXISTS sales_customer_daily_uniq ON app.sales_customer_daily("DOC_DATE", "CUST_NO", "BRAND")`),
  ifTable("app.sales_doc_types", `CREATE UNIQUE INDEX IF NOT EXISTS sales_doc_types_uniq ON app.sales_doc_types("DOC_DATE", "DEPT_CODE", "DOC_TYPE", "TRANS_STATUS")`),
].join("\n");

// Which mailed attachments were already loaded, so the mail import never loads one twice. A failed attempt stays here until someone deletes the row to retry.
const MAIL_IMPORTS = `CREATE TABLE IF NOT EXISTS app.mail_imports(
  message_id TEXT NOT NULL, attachment_id TEXT NOT NULL, rule TEXT NOT NULL, file_name TEXT NOT NULL,
  ok BOOLEAN NOT NULL, note TEXT NOT NULL DEFAULT '', created TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(message_id, attachment_id, rule))`;

// Monthly sales-team reports mailed as Excel: sales by brand, by manager (with each day) and the manager target tracking snapshot. A month is replaced as a whole when loaded again.
const SALES_REPORTS = `
CREATE TABLE IF NOT EXISTS app.brand_sales(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), brand TEXT NOT NULL, sales NUMERIC(18,2) NOT NULL, budget_to_date NUMERIC(18,2) NOT NULL, budget NUMERIC(18,2) NOT NULL,
  last_year_to_date NUMERIC(18,2) NOT NULL, last_year NUMERIC(18,2) NOT NULL, total_days INTEGER, completed_days INTEGER, PRIMARY KEY(period, brand));
CREATE TABLE IF NOT EXISTS app.manager_sales(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), manager TEXT NOT NULL, budget NUMERIC(18,2) NOT NULL, target_to_date NUMERIC(18,2) NOT NULL, sales NUMERIC(18,2) NOT NULL,
  PRIMARY KEY(period, manager));
CREATE TABLE IF NOT EXISTS app.manager_daily(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), manager TEXT NOT NULL, day DATE NOT NULL, sales NUMERIC(18,2) NOT NULL, PRIMARY KEY(period, manager, day));
CREATE TABLE IF NOT EXISTS app.manager_tracking(period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1), manager TEXT NOT NULL, budget NUMERIC(18,2) NOT NULL, target_to_date NUMERIC(18,2) NOT NULL, achievement NUMERIC(18,2) NOT NULL,
  balance NUMERIC(18,2) NOT NULL, daily_required NUMERIC(18,2) NOT NULL, till_yesterday NUMERIC(18,2) NOT NULL, yesterday NUMERIC(18,2) NOT NULL, total_days INTEGER, time_gone INTEGER, PRIMARY KEY(period, manager));
`;

// Monthly sales of a company split by customer / project (department code), from the GL project-wise report. Revenue positive, QAR. A re-load replaces the same company and month.
const COMPANY_SALES_PROJECTS = `
CREATE TABLE IF NOT EXISTS app.company_sales_projects(company_id INTEGER NOT NULL REFERENCES app.companies(id) ON DELETE CASCADE, period DATE NOT NULL CHECK (EXTRACT(day FROM period) = 1),
  dept_code TEXT NOT NULL, project TEXT NOT NULL, amount NUMERIC(18,2) NOT NULL, updated TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(company_id, period, dept_code));
`;

// Pre-aggregated monthly group & brand stats (sales, cost, distinct item/customer counts) so /trading does not scan millions of app.sales_clean rows twice on every cache rebuild.
const SALES_STATS_MONTHLY = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_stats_monthly AS
     SELECT date_trunc('month', "DOC_DATE")::date AS month, 'group'::text AS kind, COALESCE("GROUP_NAME", '-') AS key,
            SUM("NET_AMOUNT") AS value, SUM("NET_COST") AS cost,
            COUNT(DISTINCT "ITEM_CODE")::int AS items, COUNT(DISTINCT "CUST_NO")::int AS customers
     FROM app.sales_clean GROUP BY 1, 3
     UNION ALL
     SELECT date_trunc('month', "DOC_DATE")::date AS month, 'brand'::text AS kind, COALESCE("BRAND", '-') AS key,
            SUM("NET_AMOUNT") AS value, SUM("NET_COST") AS cost,
            COUNT(DISTINCT "ITEM_CODE")::int AS items, COUNT(DISTINCT "CUST_NO")::int AS customers
     FROM app.sales_clean GROUP BY 1, 3`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sales_stats_monthly_uniq ON app.sales_stats_monthly(month, kind, key)`,
].map((sql) => ifTable("app.sales_clean", sql)).join("\n");

// app.sales_clean holds the invoice lines (IN-DTS, IN-OT, CR), so it is renamed app.sales_inv. Rollups and dependent views follow the rename by themselves; the indexes are renamed to match.
const SALES_INV = `
ALTER MATERIALIZED VIEW IF EXISTS app.sales_clean RENAME TO sales_inv;
ALTER INDEX IF EXISTS app.sales_clean_doc_date RENAME TO sales_inv_doc_date;
ALTER INDEX IF EXISTS app.sales_clean_dept_date RENAME TO sales_inv_dept_date;
ALTER INDEX IF EXISTS app.sales_clean_date_cust RENAME TO sales_inv_date_cust;
ALTER INDEX IF EXISTS app.sales_clean_cust_no RENAME TO sales_inv_cust_no;
ALTER INDEX IF EXISTS app.sales_clean_item_code RENAME TO sales_inv_item_code;
`;

// Owner decision 2026-11-30: the delivery variance report is no longer used. Its page, loader and numbers are gone, so its table and view are dropped (the 2155 rows on file go with them).
const DROP_DELIVERY_VARIANCES = `
DROP VIEW IF EXISTS rpt.delivery_variances;
DROP TABLE IF EXISTS app.delivery_variances;
`;

// Finalized delivery orders (DO, not yet delivered and posted), same columns as app.sales_inv. Trading and Sales add them to posted sales; no other page reads this view.
// 2026 onward only: the older ERP lines are loaded twice and finalized DOs are all recent. Created in the same way as sales_inv, the ERP table is only read. Refresh: scripts/refresh-sales.mjs.
const SALES_DO = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_do AS SELECT "DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT_WOT" AS "NET_AMOUNT", "NET_COST_WOT" AS "NET_COST"
     FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" = 'DO' AND upper("TRANS_STATUS") = 'FINALIZED' AND "DOC_DATE" >= DATE '2026-01-01'`,
  `CREATE INDEX IF NOT EXISTS sales_do_doc_date ON app.sales_do("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// Monthly vehicle/fleet expenses from the Fleet Expense workbook: both the group-wide sheet (scope='group') and Trading Co. sheet (scope='trading').
// Replaced per (scope, year) on each upload/mail import so re-imports never double-count.
const FLEET_EXPENSES = `
CREATE TABLE IF NOT EXISTS app.fleet_expenses(
  scope TEXT NOT NULL CHECK (scope IN ('group', 'trading')),
  year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  plate_no TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT '',
  maintenance NUMERIC(18,2) NOT NULL DEFAULT 0,
  amc NUMERIC(18,2) NOT NULL DEFAULT 0,
  fuel NUMERIC(18,2) NOT NULL DEFAULT 0,
  insurance NUMERIC(18,2) NOT NULL DEFAULT 0,
  vehicle_legal NUMERIC(18,2) NOT NULL DEFAULT 0,
  updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(scope, year, month, plate_no)
);
CREATE INDEX IF NOT EXISTS fleet_expenses_scope_year ON app.fleet_expenses(scope, year, month);
CREATE OR REPLACE VIEW rpt.fleet_expenses AS
  SELECT scope, make_date(year, month, 1) AS period, plate_no, vehicle_type, division,
         maintenance AS maintenance_qar, amc AS amc_qar, fuel AS fuel_qar,
         insurance AS insurance_qar, vehicle_legal AS vehicle_legal_qar,
         (maintenance + amc + fuel + insurance + vehicle_legal) AS total_qar
  FROM app.fleet_expenses;
`;

// app.sales_monthly was made by hand in the live database and the app never read it (only the refresh script rebuilt it every day). Its indexes go with it. app.sales_inv and the other rollups are not touched.
const DROP_SALES_MONTHLY = `DROP MATERIALIZED VIEW IF EXISTS app.sales_monthly;`;

// Six indexes start with the same column as the unique index of their own view, which already serves every date lookup, so they only slow the daily refresh and take disk.
// Each is dropped only when the index that covers it exists. sales_monthly_month_idx went with its view in 063.
const DROP_REDUNDANT_SALES_INDEXES = ([
  ["sales_inv_doc_date", "sales_inv_date_cust"],
  ["sales_daily_doc_date", "sales_daily_uniq"],
  ["sales_daily_dims_date", "sales_daily_dims_uniq"],
  ["sales_doc_types_doc_date", "sales_doc_types_uniq"],
  ["sales_doc_routes_date", "sales_doc_routes_uniq"],
  ["sales_salesman_daily_date", "sales_salesman_daily_uniq"],
] as const).map(([redundant, covering]) => `DO 'BEGIN IF to_regclass(''app.${covering}'') IS NOT NULL THEN DROP INDEX IF EXISTS app.${redundant}; END IF; END';`).join("\n");

// Credit notes (CR) per day, department and return reason (SALES_RET_REASON_DESC), for the Trading page's market returns card. 2026 onward only, like app.sales_do. Refresh: scripts/refresh-sales.mjs.
const SALES_RETURNS_REASONS = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_returns_reasons AS SELECT "DOC_DATE", COALESCE("DEPT_CODE", '-') AS "DEPT_CODE", COALESCE("SALES_RET_REASON_DESC", '-') AS "SALES_RET_REASON_DESC", SUM("NET_AMOUNT_WOT") AS "NET_AMOUNT"
     FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" = 'CR' AND "DOC_DATE" >= DATE '2026-01-01' GROUP BY 1, 2, 3`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sales_returns_reasons_uniq ON app.sales_returns_reasons("DOC_DATE", "DEPT_CODE", "SALES_RET_REASON_DESC")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// Same invoice lines as app.sales_inv (IN-DTS, IN-OT, CR; older doubled lines halved the same way) plus the 8 ERP columns the v2 trading dashboard needs: operation, sale type, item type, packing, salesman code, return reason code and text, and GROUP1.
// A separate view, so app.sales_inv and everything built on it stay untouched. Refresh: scripts/refresh-sales.mjs.
const SALES_TRADING_LINES_COLUMNS = ["DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS",
  "OP_TYPE", "SALE_TYPE_NAME", "TYPE_OF_ITEM", "PACKING", "SMAN_CODE", "SALES_RET_REASON_CODE", "SALES_RET_REASON_DESC", "GROUP1"].map((c) => `"${c}"`).join(", ") + `, "NET_AMOUNT_WOT" AS "NET_AMOUNT", "NET_COST_WOT" AS "NET_COST"`;
const SALES_TRADING_LINES = [
  `CREATE MATERIALIZED VIEW IF NOT EXISTS app.sales_trading_lines AS
     SELECT * FROM (SELECT ${SALES_TRADING_LINES_COLUMNS}, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
           FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND "DOC_DATE" < DATE '2026-01-01'
           WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
     WHERE copy_no <= (copy_count + 1) / 2
     UNION ALL
     SELECT ${SALES_TRADING_LINES_COLUMNS}, 1, 1 FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01')`,
  `CREATE INDEX IF NOT EXISTS sales_trading_lines_doc_date ON app.sales_trading_lines("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// The Sales and Trading pages add finalized delivery orders (DO, current month only: older finalized DOs are nil or already invoiced; current_date is read at every refresh, so the month rolls over by itself) to posted sales, so the v2 dashboard must too or its totals fall short of /sales.
// app.sales_trading_lines (067) is dropped and rebuilt with those lines; nothing else reads it, and the ERP table is only read.
const SALES_TRADING_LINES_WITH_DO = [
  `DROP MATERIALIZED VIEW IF EXISTS app.sales_trading_lines`,
  `CREATE MATERIALIZED VIEW app.sales_trading_lines AS
     SELECT * FROM (SELECT ${SALES_TRADING_LINES_COLUMNS}, row_number() OVER copies AS copy_no, count(*) OVER copies AS copy_count
           FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND "DOC_DATE" < DATE '2026-01-01'
           WINDOW copies AS (PARTITION BY ${SALES_CLEAN_COPY_KEY})) old
     WHERE copy_no <= (copy_count + 1) / 2
     UNION ALL
     SELECT ${SALES_TRADING_LINES_COLUMNS}, 1, 1 FROM public.invs_fdd_fnb_sales_do_t
     WHERE ("DOC_TYPE" IN ('IN-DTS','IN-OT','CR') AND ("DOC_DATE" IS NULL OR "DOC_DATE" >= DATE '2026-01-01'))
        OR ("DOC_TYPE" = 'DO' AND upper("TRANS_STATUS") = 'FINALIZED' AND "DOC_DATE" >= date_trunc('month', current_date))`,
  `CREATE INDEX sales_trading_lines_doc_date ON app.sales_trading_lines("DOC_DATE")`,
].map((sql) => ifTable("public.invs_fdd_fnb_sales_do_t", sql)).join("\n");

// MS 43 was an earlier name of the Umm Salal restaurant: move its rows onto Umm Salal and remove the branch.
// Where both have the same month or day, Umm Salal's figure is kept. Does nothing when either branch is missing.
const MERGE_MS43_INTO_UMM_SALAL = `
DELETE FROM app.company_figures m USING app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal'), app.company_figures u
  WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id AND u.branch_id = d.id AND u.company_id = m.company_id AND u.section = m.section
    AND u.period = m.period AND u.main IS NOT DISTINCT FROM m.main AND u.line IS NOT DISTINCT FROM m.line AND u.unit_type IS NOT DISTINCT FROM m.unit_type;
UPDATE app.company_figures m SET branch_id = d.id FROM app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal') WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id;
DELETE FROM app.daily_sales m USING app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal'), app.daily_sales u
  WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id AND u.branch_id = d.id AND u.company_id = m.company_id AND u.date = m.date;
UPDATE app.daily_sales m SET branch_id = d.id FROM app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal') WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id;
DELETE FROM app.daily_receipts m USING app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal'), app.daily_receipts u
  WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id AND u.branch_id = d.id AND u.date = m.date AND u.line = m.line;
UPDATE app.daily_receipts m SET branch_id = d.id FROM app.branches s JOIN app.branches d ON d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal') WHERE lower(s.name) = 'ms 43' AND m.branch_id = s.id;
UPDATE app.branches b SET aliases = array_append(b.aliases, 'MS 43') FROM app.branches s
  WHERE lower(s.name) = 'ms 43' AND b.company_id = s.company_id AND lower(b.name) IN ('umm salal', 'um salal') AND NOT ('MS 43' = ANY(b.aliases));
DELETE FROM app.branches s WHERE lower(s.name) = 'ms 43'
  AND EXISTS (SELECT 1 FROM app.branches d WHERE d.company_id = s.company_id AND lower(d.name) IN ('umm salal', 'um salal'));
`;

// One row per successful sign-in. The last login of a person is their newest row. ip is "direct" when TRUST_PROXY is off.
const LOGIN_LOG = `
CREATE TABLE app.login_log(id SERIAL PRIMARY KEY, email TEXT NOT NULL, ip TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX login_log_email_at ON app.login_log(email, at DESC);
`;

// Trading & Distribution rebate and sales-expense reports uploaded from Excel. Re-uploading the same period replaces that period's rows.
const REBATE_AND_EXPENSE = `
CREATE TABLE app.customer_rebates(period_from DATE NOT NULL, period_to DATE NOT NULL, accountant TEXT NOT NULL, group_name TEXT NOT NULL, dept_code TEXT NOT NULL,
  sale_value NUMERIC(18,2) NOT NULL, rebate_value NUMERIC(18,2) NOT NULL, progressive_rebate_value NUMERIC(18,2) NOT NULL,
  PRIMARY KEY(period_from, period_to, accountant, group_name, dept_code));
CREATE TABLE app.sales_expenses(period DATE NOT NULL, breakdown TEXT NOT NULL CHECK (breakdown IN ('customer', 'ledger')), label TEXT NOT NULL, doc_code TEXT NOT NULL,
  amount NUMERIC(18,2) NOT NULL, PRIMARY KEY(period, breakdown, label, doc_code));
`;

const MIGRATIONS: readonly (readonly [string, string])[] = [["001_baseline", BASELINE], ["002_standard_data", STANDARD_DATA], ["003_drop_report_files", DROP_REPORT_FILES], ["005_company_expenses", COMPANY_EXPENSES], ["006_company_branches", COMPANY_BRANCHES], ["007_company_has_branches", COMPANY_HAS_BRANCHES], ["008_daily_receipts", DAILY_RECEIPTS], ["009_drop_deals", DROP_DEALS], ["010_drop_invoices", DROP_INVOICES], ["011_enterprise_foundation", ENTERPRISE_FOUNDATION], ["012_rejected_rows_loaded", REJECTED_ROWS_LOADED], ["013_restaurant_cogs", RESTAURANT_COGS], ["014_drop_ownership_pct", DROP_OWNERSHIP_PCT], ["015_fmcg_masters", FMCG_MASTERS], ["016_data_standardization", DATA_STANDARDIZATION], ["017_fmcg_sales_views", FMCG_SALES_VIEWS], ["018_fmcg_balances", FMCG_BALANCES], ["019_fmcg_control", FMCG_CONTROL], ["020_app_optimizations", APP_OPTIMIZATIONS], ["021_app_users", APP_USERS], ["022_erp_outstanding", ERP_OUTSTANDING], ["023_sales_clean", SALES_CLEAN], ["024_employees", EMPLOYEES], ["025_company_departments", COMPANY_DEPARTMENTS], ["026_performance_indexes", PERFORMANCE_INDEXES], ["027_drop_balance_sheet", DROP_BALANCE_SHEET], ["028_financial_and_date_integrity", FINANCIAL_AND_DATE_INTEGRITY], ["029_sales_department_targets", SALES_DEPARTMENT_TARGETS], ["030_sales_clean_line_key", SALES_CLEAN_LINE_KEY], ["031_manual_report_data", MANUAL_REPORT_DATA], ["032_tenancy", TENANCY], ["033_sales_clean_all_lines", SALES_CLEAN_ALL_LINES], ["035_settlements", SETTLEMENTS], ["036_user_access", USER_ACCESS], ["037_user_modules", USER_MODULES], ["038_group_daily_sales", GROUP_DAILY_SALES], ["039_sales_clean_halve_old_copies", SALES_CLEAN_HALVE_OLD_COPIES], ["040_sales_daily", SALES_DAILY], ["041_supplier_ageing", SUPPLIER_AGEING], ["042_follow_mode", FOLLOW_MODE], ["043_logistics_profitability", LOGISTICS_PROFITABILITY], ["044_brand_budget", BRAND_BUDGET], ["045_pos_reports", POS_REPORTS], ["046_bank_position", BANK_POSITION], ["047_sales_rollups", SALES_ROLLUPS], ["048_sales_doc_types", SALES_DOC_TYPES], ["049_sales_doc_types_all_statuses", SALES_DOC_TYPES_ALL_STATUSES], ["050_sales_clean_trading_types", SALES_CLEAN_TRADING_TYPES], ["051_sales_doc_types_by_department", SALES_DOC_TYPES_BY_DEPARTMENT], ["052_sales_clean_in_types", SALES_CLEAN_IN_TYPES], ["053_sales_doc_types_with_in_ot", SALES_DOC_TYPES_WITH_IN_OT], ["054_sales_perf_rollups", SALES_PERF_ROLLUPS], ["055_mail_imports", MAIL_IMPORTS], ["056_sales_reports", SALES_REPORTS], ["057_company_sales_projects", COMPANY_SALES_PROJECTS], ["058_sales_stats_monthly", SALES_STATS_MONTHLY], ["059_sales_inv", SALES_INV], ["060_drop_delivery_variances", DROP_DELIVERY_VARIANCES], ["061_sales_do", SALES_DO], ["062_fleet_expenses", FLEET_EXPENSES], ["063_drop_sales_monthly", DROP_SALES_MONTHLY], ["064_drop_redundant_sales_indexes", DROP_REDUNDANT_SALES_INDEXES], ["065_sales_returns_reasons", SALES_RETURNS_REASONS], ["067_sales_trading_lines", SALES_TRADING_LINES], ["068_sales_trading_lines_with_do", SALES_TRADING_LINES_WITH_DO], ["069_merge_ms43_into_umm_salal", MERGE_MS43_INTO_UMM_SALAL], ["070_login_log", LOGIN_LOG], ["071_rebate_and_expense", REBATE_AND_EXPENSE]];

export const LATEST_MIGRATION_ID = MIGRATIONS[MIGRATIONS.length - 1][0];

/** Applies the migrations not yet recorded, optionally only up to and including one. Run it inside a transaction holding the init lock. */
export async function migrate(c: { query: (text: string, params?: unknown[]) => Promise<{ rows: { id: string }[] }> }, upTo?: string) {
  await c.query("CREATE SCHEMA IF NOT EXISTS app");
  await c.query("CREATE TABLE IF NOT EXISTS app.schema_migrations(id TEXT PRIMARY KEY, applied TIMESTAMPTZ NOT NULL DEFAULT now())");
  const done = new Set((await c.query("SELECT id FROM app.schema_migrations")).rows.map((r) => r.id));
  for (const [id, sql] of MIGRATIONS) {
    if (!done.has(id)) {
      await c.query(sql);
      await c.query("INSERT INTO app.schema_migrations(id) VALUES($1)", [id]);
    }
    if (id === upTo) break;
  }
}
