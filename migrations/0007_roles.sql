-- Six roles. SQLite cannot change the CHECK on users.role without rebuilding the table, and dropping
-- users would fire ON DELETE SET NULL on every task, comment and issue. So the full role lives in the new
-- `tier` column (validated by the API) and the old `role` column stays as a coarse legacy value:
-- 'manager' for the three full-access roles, 'shift' for the rest.
ALTER TABLE users ADD COLUMN tier TEXT;
UPDATE users SET tier = CASE role WHEN 'manager' THEN 'operations_manager' ELSE 'team_leader' END WHERE tier IS NULL;
