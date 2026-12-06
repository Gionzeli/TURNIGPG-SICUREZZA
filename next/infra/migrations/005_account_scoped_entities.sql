-- Scope employee and company identities to the account that created them.
-- Existing rows remain ownerless; do not infer ownership from document names.
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES app_users(id) ON DELETE RESTRICT;
ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES app_users(id) ON DELETE RESTRICT;

DROP INDEX IF EXISTS idx_employees_normalized_name;
DROP INDEX IF EXISTS idx_companies_normalized_name;
ALTER TABLE companies DROP CONSTRAINT IF EXISTS companies_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_owner_normalized_name
  ON employees (owner_user_id, lower(trim(full_name)));
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_owner_normalized_name
  ON companies (owner_user_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_id_owner
  ON employees (id, owner_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_id_owner
  ON companies (id, owner_user_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_documents_employee_owner_fk') THEN
    ALTER TABLE source_documents
      ADD CONSTRAINT source_documents_employee_owner_fk
      FOREIGN KEY (employee_id, owner_user_id)
      REFERENCES employees (id, owner_user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_documents_company_owner_fk') THEN
    ALTER TABLE source_documents
      ADD CONSTRAINT source_documents_company_owner_fk
      FOREIGN KEY (company_id, owner_user_id)
      REFERENCES companies (id, owner_user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_employees_owner
  ON employees(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_companies_owner
  ON companies(owner_user_id);
