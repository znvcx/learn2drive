-- Une famille : ses parents, ses enfants, leurs programmes. Rien ne se voit d'une famille à l'autre.
CREATE TABLE IF NOT EXISTS families (
  id         INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- login : adresse e-mail (parent) ou identifiant simple (enfant). kind : ce que la personne peut faire dans sa famille.
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  uuid          TEXT NOT NULL UNIQUE,
  login         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  kind          TEXT NOT NULL DEFAULT 'parent' CHECK (kind IN ('parent', 'learner')),
  family_id     INTEGER REFERENCES families(id) ON DELETE SET NULL,
  sso_user      TEXT UNIQUE,
  disabled      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at  TEXT
);
CREATE INDEX IF NOT EXISTS users_family ON users (family_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  device       TEXT NOT NULL DEFAULT '',
  via          TEXT NOT NULL DEFAULT 'password',
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  admin_issued INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

-- user_id NULL : moteur de l'instance, réglé par l'administration.
CREATE TABLE IF NOT EXISTS ai_engines (
  id            INTEGER PRIMARY KEY,
  uuid          TEXT NOT NULL UNIQUE,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL,
  label         TEXT,
  api_key_enc   TEXT,
  key_hint      TEXT,
  base_url      TEXT,
  is_default    INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'ok',
  last_error    TEXT,
  last_error_at TEXT,
  price_in      REAL,
  price_out     REAL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ai_engines_user ON ai_engines (user_id);

CREATE TABLE IF NOT EXISTS usage (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  engine_id   INTEGER REFERENCES ai_engines(id) ON DELETE SET NULL,
  instance_ai INTEGER NOT NULL DEFAULT 1,
  kind        TEXT NOT NULL,
  input       INTEGER NOT NULL DEFAULT 0,
  output      INTEGER NOT NULL DEFAULT 0,
  cost        REAL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS usage_created ON usage (created_at);

-- L'enfant qui apprend. user_id : son compte, s'il en a un (lecture seule).
CREATE TABLE IF NOT EXISTS learners (
  id          INTEGER PRIMARY KEY,
  uuid        TEXT NOT NULL UNIQUE,
  family_id   INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id     INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  country     TEXT NOT NULL DEFAULT 'ch',
  gearbox     TEXT NOT NULL DEFAULT 'manual' CHECK (gearbox IN ('manual', 'auto')),
  permit_date TEXT,
  exam_date   TEXT,
  target_km   INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS learners_family ON learners (family_id);

-- Le programme d'un enfant : un arbre à trois niveaux (étape, leçon, sous-leçon).
-- level se déduit de la dernière remarque qui en porte un ; il est recopié ici pour les listes.
-- planned : choisie par un parent pour la prochaine sortie, jusqu'à ce qu'une sortie la travaille.
CREATE TABLE IF NOT EXISTS lessons (
  id         INTEGER PRIMARY KEY,
  uuid       TEXT NOT NULL UNIQUE,
  learner_id INTEGER NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  parent_id  INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL DEFAULT 0,
  title      TEXT NOT NULL,
  goal       TEXT NOT NULL DEFAULT '',
  how        TEXT NOT NULL DEFAULT '',
  exercise   TEXT NOT NULL DEFAULT '',
  watch      TEXT NOT NULL DEFAULT '',
  level      TEXT NOT NULL DEFAULT 'todo' CHECK (level IN ('todo', 'rework', 'progress', 'acquired')),
  planned    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lessons_learner ON lessons (learner_id, parent_id, position);
-- Sans lui, chaque leçon supprimée fait relire toute la table pour trouver ses sous-leçons.
CREATE INDEX IF NOT EXISTS lessons_parent ON lessons (parent_id);

-- Une sortie en voiture. uuid est choisi par l'appareil : un renvoi après une coupure de réseau ne crée pas de doublon.
CREATE TABLE IF NOT EXISTS drives (
  id          INTEGER PRIMARY KEY,
  uuid        TEXT NOT NULL UNIQUE,
  learner_id  INTEGER NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  happened_on TEXT NOT NULL,
  minutes     INTEGER,
  km          REAL,
  tags        TEXT NOT NULL DEFAULT '[]',
  note        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS drives_learner ON drives (learner_id, happened_on);

-- Remarque et niveau donnés à une leçon, pendant une sortie ou en dehors. title : nom de la leçon à ce moment-là.
CREATE TABLE IF NOT EXISTS remarks (
  id          INTEGER PRIMARY KEY,
  uuid        TEXT NOT NULL UNIQUE,
  learner_id  INTEGER NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  lesson_id   INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
  drive_id    INTEGER REFERENCES drives(id) ON DELETE CASCADE,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author_kind TEXT NOT NULL DEFAULT 'parent' CHECK (author_kind IN ('parent', 'learner')),
  title       TEXT NOT NULL DEFAULT '',
  level       TEXT CHECK (level IN ('todo', 'rework', 'progress', 'acquired')),
  text        TEXT NOT NULL DEFAULT '',
  happened_on TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS remarks_learner ON remarks (learner_id, happened_on);
CREATE INDEX IF NOT EXISTS remarks_lesson ON remarks (lesson_id, happened_on);
-- Sans lui, chaque sortie supprimée fait relire toutes les remarques.
CREATE INDEX IF NOT EXISTS remarks_drive ON remarks (drive_id);

-- Maintient lessons.level aligné sur la remarque parentale la plus récente qui porte un niveau.
CREATE TRIGGER IF NOT EXISTS remarks_level_ai
AFTER INSERT ON remarks
WHEN NEW.lesson_id IS NOT NULL AND NEW.author_kind = 'parent' AND NEW.level IS NOT NULL
BEGIN
  UPDATE lessons SET level = COALESCE(
    (SELECT level FROM remarks WHERE lesson_id = NEW.lesson_id AND level IS NOT NULL AND author_kind = 'parent' ORDER BY happened_on DESC, id DESC LIMIT 1),
    'todo'
  ) WHERE id = NEW.lesson_id;
END;

CREATE TRIGGER IF NOT EXISTS remarks_level_au
AFTER UPDATE OF lesson_id, author_kind, level, happened_on ON remarks
BEGIN
  UPDATE lessons SET level = COALESCE(
    (SELECT level FROM remarks WHERE lesson_id = OLD.lesson_id AND level IS NOT NULL AND author_kind = 'parent' ORDER BY happened_on DESC, id DESC LIMIT 1),
    'todo'
  ) WHERE id = OLD.lesson_id AND OLD.lesson_id IS NOT NULL;
  UPDATE lessons SET level = COALESCE(
    (SELECT level FROM remarks WHERE lesson_id = NEW.lesson_id AND level IS NOT NULL AND author_kind = 'parent' ORDER BY happened_on DESC, id DESC LIMIT 1),
    'todo'
  ) WHERE id = NEW.lesson_id AND NEW.lesson_id IS NOT NULL AND NEW.lesson_id IS NOT OLD.lesson_id;
END;

CREATE TRIGGER IF NOT EXISTS remarks_level_ad
AFTER DELETE ON remarks
WHEN OLD.lesson_id IS NOT NULL AND OLD.author_kind = 'parent' AND OLD.level IS NOT NULL
BEGIN
  UPDATE lessons SET level = COALESCE(
    (SELECT level FROM remarks WHERE lesson_id = OLD.lesson_id AND level IS NOT NULL AND author_kind = 'parent' ORDER BY happened_on DESC, id DESC LIMIT 1),
    'todo'
  ) WHERE id = OLD.lesson_id;
END;

-- Derniers conseils de l'IA. lesson_id NULL : préparation de la prochaine sortie.
CREATE TABLE IF NOT EXISTS advice (
  id         INTEGER PRIMARY KEY,
  uuid       TEXT NOT NULL UNIQUE,
  learner_id INTEGER NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  lesson_id  INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS advice_learner ON advice (learner_id);

-- Réponses de l'IA déjà payées : la même demande, sans rien de nouveau, ne repart pas chez le fournisseur.
CREATE TABLE IF NOT EXISTS ai_cache (
  key        TEXT PRIMARY KEY,
  learner_id INTEGER NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ai_cache_learner ON ai_cache (learner_id);

-- Lien pour rejoindre une famille : un autre parent, ou l'enfant désigné par learner_id.
CREATE TABLE IF NOT EXISTS invites (
  token_hash TEXT PRIMARY KEY,
  family_id  INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  learner_id INTEGER REFERENCES learners(id) ON DELETE CASCADE,
  author_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
