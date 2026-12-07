-- 0007 turned every old manager into an Operations Manager, and only an Owner may create an Owner, so an
-- upgraded install had no way to get one. Promote the first account ('admin', created from ADMIN_PASSWORD),
-- which a new install already creates as Owner. Does nothing if an Owner exists.
UPDATE users SET tier = 'owner'
WHERE username = 'admin' AND role = 'manager' AND NOT EXISTS (SELECT 1 FROM users WHERE tier = 'owner');
