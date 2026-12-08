CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_normalized_name
  ON employees (lower(trim(full_name)));

-- Companies already have a case-sensitive unique name constraint; this index
-- makes user-entered company names case-insensitive for safe upserts.
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_normalized_name
  ON companies (lower(trim(name)));
