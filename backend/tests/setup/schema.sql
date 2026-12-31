CREATE SCHEMA IF NOT EXISTS fedtucgym;
SET search_path = fedtucgym;

CREATE TABLE roles (
  id INT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO roles (id, name) VALUES
  (1, 'Administrador'),
  (2, 'Juez'),
  (3, 'Gimnasio');

CREATE TABLE user_categories (
  id INT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO user_categories (id, name) VALUES
  (1, 'Sin categoría'),
  (2, 'Activo'),
  (3, 'Adherente');

CREATE TABLE categories (
  id INT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO categories (id, name) VALUES
  (1, 'Pre mini'),
  (2, 'Mini'),
  (3, 'Pre infantil'),
  (4, 'Infantil'),
  (5, 'Juvenil'),
  (6, 'Mayores'),
  (7, 'Pulgas');

CREATE TABLE levels (
  id INT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO levels (id, name) VALUES
  (1, 'Escuelita'),
  (2, '1-B'),
  (3, '1-A'),
  (4, '2'),
  (5, '3'),
  (6, '4'),
  (7, '5'),
  (8, '6'),
  (9, '7'),
  (10, '8'),
  (11, '9'),
  (12, '10');

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  password TEXT NOT NULL,
  id_role INT NOT NULL REFERENCES roles(id),
  id_category INT NOT NULL DEFAULT 1 REFERENCES user_categories(id)
);

CREATE UNIQUE INDEX idx_users_full_name_lower
  ON users (LOWER(full_name));

CREATE TABLE members (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  birth_date DATE NOT NULL,
  age INT NOT NULL,
  id_category INT NOT NULL REFERENCES categories(id),
  id_gym INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dni INT NOT NULL UNIQUE,
  id_level INT NOT NULL REFERENCES levels(id)
);

CREATE INDEX idx_members_gym_name
  ON members (id_gym, full_name, id);

CREATE TABLE tournaments (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  date_range DATERANGE NOT NULL,
  inscription_date_end DATE NOT NULL,
  exported_at TIMESTAMPTZ
);

CREATE INDEX idx_tournaments_inscription_date_end
  ON tournaments (inscription_date_end);

CREATE INDEX idx_tournaments_start_date
  ON tournaments ((lower(date_range)) DESC, id DESC);

CREATE INDEX idx_tournaments_pending_export
  ON tournaments (inscription_date_end)
  WHERE exported_at IS NULL;

CREATE TABLE members_tournaments (
  id_member INT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  id_tournament INT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  paid BOOLEAN NOT NULL DEFAULT false,
  scored BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (id_member, id_tournament)
);

CREATE INDEX idx_members_tournaments_tournament_member
  ON members_tournaments (id_tournament, id_member);

CREATE TABLE refresh_tokens (
  id SERIAL PRIMARY KEY,
  token TEXT NOT NULL,
  id_user INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  attempts INT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL
);

CREATE INDEX login_attempts_window_start_idx
  ON login_attempts (window_start);

CREATE VIEW users_view AS
SELECT
  u.id,
  u.full_name,
  u.id_role,
  r.name AS role,
  uc.name AS category,
  u.id_category
FROM users u
JOIN roles r ON r.id = u.id_role
JOIN user_categories uc ON uc.id = u.id_category;

CREATE VIEW members_view AS
SELECT
  m.id,
  m.full_name,
  m.birth_date,
  m.age,
  m.id_category,
  c.name AS category,
  m.id_gym,
  u.full_name AS gym,
  m.dni,
  m.id_level,
  l.name AS level
FROM members m
JOIN categories c ON c.id = m.id_category
JOIN users u ON u.id = m.id_gym
JOIN levels l ON l.id = m.id_level;

CREATE FUNCTION get_users_by_full_name(p_full_name TEXT)
RETURNS TABLE (
  id INT,
  full_name TEXT,
  password TEXT,
  id_role INT,
  role TEXT,
  category TEXT,
  id_category INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    u.id,
    u.full_name,
    u.password,
    u.id_role,
    r.name AS role,
    uc.name AS category,
    u.id_category
  FROM users u
  JOIN roles r ON r.id = u.id_role
  JOIN user_categories uc ON uc.id = u.id_category
  WHERE LOWER(u.full_name) = LOWER(p_full_name);
$$;

CREATE FUNCTION get_members_tournaments_by_gym(
  p_tid INT,
  p_cid INT,
  p_lid INT,
  p_gid INT,
  p_limit INT,
  p_offset INT
)
RETURNS TABLE (
  full_name TEXT,
  dni INT,
  id_member INT,
  id_tournament INT,
  id_gym INT,
  gym TEXT,
  paid BOOLEAN,
  total_count INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.full_name,
    m.dni,
    mt.id_member,
    mt.id_tournament,
    m.id_gym,
    u.full_name AS gym,
    mt.paid,
    COUNT(*) OVER()::int AS total_count
  FROM members_tournaments mt
  JOIN members m ON m.id = mt.id_member
  JOIN users u ON u.id = m.id_gym
  WHERE mt.id_tournament = p_tid
    AND m.id_category = p_cid
    AND m.id_level = p_lid
    AND m.id_gym = p_gid
  ORDER BY m.full_name, mt.id_member
  LIMIT p_limit OFFSET p_offset;
$$;

CREATE FUNCTION get_members_tournaments_by_category_and_level(
  p_tid INT,
  p_cid INT,
  p_lid INT,
  p_limit INT,
  p_offset INT
)
RETURNS TABLE (
  full_name TEXT,
  dni INT,
  id_member INT,
  id_tournament INT,
  id_gym INT,
  gym TEXT,
  paid BOOLEAN,
  total_count INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.full_name,
    m.dni,
    mt.id_member,
    mt.id_tournament,
    m.id_gym,
    u.full_name AS gym,
    mt.paid,
    COUNT(*) OVER()::int AS total_count
  FROM members_tournaments mt
  JOIN members m ON m.id = mt.id_member
  JOIN users u ON u.id = m.id_gym
  WHERE mt.id_tournament = p_tid
    AND m.id_category = p_cid
    AND m.id_level = p_lid
  ORDER BY m.full_name, mt.id_member
  LIMIT p_limit OFFSET p_offset;
$$;

CREATE FUNCTION get_available_members_for_tournament(
  p_tid INT,
  p_cid INT,
  p_lid INT,
  p_gid INT,
  p_limit INT,
  p_offset INT
)
RETURNS TABLE (
  id INT,
  full_name TEXT,
  birth_date DATE,
  age INT,
  category TEXT,
  gym TEXT,
  dni INT,
  level TEXT,
  total_count INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.id,
    m.full_name,
    m.birth_date,
    m.age,
    c.name AS category,
    u.full_name AS gym,
    m.dni,
    l.name AS level,
    COUNT(*) OVER()::int AS total_count
  FROM members m
  JOIN categories c ON c.id = m.id_category
  JOIN users u ON u.id = m.id_gym
  JOIN levels l ON l.id = m.id_level
  WHERE m.id_gym = p_gid
    AND m.id_category = p_cid
    AND m.id_level = p_lid
    AND NOT EXISTS (
      SELECT 1
      FROM members_tournaments mt
      WHERE mt.id_member = m.id
        AND mt.id_tournament = p_tid
    )
  ORDER BY m.full_name, m.id
  LIMIT p_limit OFFSET p_offset;
$$;

CREATE FUNCTION get_members_tournaments(p_tid INT)
RETURNS TABLE (
  full_name TEXT,
  dni INT,
  gym TEXT,
  category TEXT,
  level TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.full_name,
    m.dni,
    u.full_name AS gym,
    c.name AS category,
    l.name AS level
  FROM members_tournaments mt
  JOIN members m ON m.id = mt.id_member
  JOIN users u ON u.id = m.id_gym
  JOIN categories c ON c.id = m.id_category
  JOIN levels l ON l.id = m.id_level
  WHERE mt.id_tournament = p_tid
  ORDER BY c.id, l.id, m.full_name, m.id;
$$;

CREATE FUNCTION get_registered_members_by_tournament(p_tid INT)
RETURNS TABLE (
  full_name TEXT,
  dni INT,
  gym TEXT,
  category TEXT,
  level TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.full_name,
    m.dni,
    u.full_name AS gym,
    c.name AS category,
    l.name AS level
  FROM members_tournaments mt
  JOIN members m ON m.id = mt.id_member
  JOIN users u ON u.id = m.id_gym
  JOIN categories c ON c.id = m.id_category
  JOIN levels l ON l.id = m.id_level
  WHERE mt.id_tournament = p_tid
  ORDER BY c.id, l.id, m.full_name, m.id;
$$;

CREATE PROCEDURE actualizar_todas_las_categorias()
LANGUAGE plpgsql
AS $$
DECLARE
  v_year INT := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'))::int;
BEGIN
  UPDATE members m
  SET
    age = v_year - EXTRACT(YEAR FROM m.birth_date)::int,
    id_category = CASE
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 2 AND 5 THEN 7
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 6 AND 7 THEN 1
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 8 AND 9 THEN 2
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 10 AND 11 THEN 3
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 12 AND 13 THEN 4
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) BETWEEN 14 AND 15 THEN 5
      WHEN (v_year - EXTRACT(YEAR FROM m.birth_date)::int) >= 16 THEN 6
      ELSE m.id_category
    END;
END;
$$;
