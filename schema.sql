-- Тәп-тәтті · бракераж. Выполните этот файл один раз в консоли базы D1.
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY, product TEXT NOT NULL, category TEXT, made_at TEXT NOT NULL, checked_at TEXT NOT NULL,
  score INTEGER NOT NULL, weight REAL, size TEXT, look TEXT, taste TEXT, smell TEXT, comment TEXT, fio TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_checks_checked ON checks(checked_at);
CREATE INDEX IF NOT EXISTS idx_checks_product ON checks(product);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, name TEXT, pass TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, fails INTEGER NOT NULL, until INTEGER NOT NULL);

INSERT OR IGNORE INTO categories (id, name, sort) VALUES (1, 'Торттар', 1);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (1, 'Red velvet', 1),
  (1, 'Сәбізді', 2),
  (1, 'Шпинат', 3),
  (1, 'Whoopie', 4),
  (1, 'Сникерс', 5),
  (1, 'Тирамису', 6),
  (1, 'Тирамису Фундук', 7),
  (1, 'Тирамису Шоколад', 8),
  (1, 'Молочная Девочка', 9),
  (1, 'Балды', 10),
  (1, 'Трилече', 11),
  (1, 'Наполеон домалақ', 12),
  (1, 'Шоколадты бенто торт', 13),
  (1, 'Таңқурайлы бенто торт', 14),
  (1, 'Рафаэлло бенто торт', 15),
  (1, 'Меренгалы рулет қарақат', 16),
  (1, 'Меренгалы рулет таңқурай', 17),
  (1, 'Испанский чизкейк', 18),
  (1, 'Чизкейк New york', 19),
  (1, 'Құлпынайлы торт', 20),
  (1, '«Balhadisha» торты', 21),
  (1, '«Таңқурай нәзіктігі» торты', 22),
  (1, 'Red Velvet торт (кіші)', 23),
  (1, 'Whoopie торт (кіші)', 24),
  (1, 'Молочная девочка торт (кіші)', 25),
  (1, 'Сәбізді торт (кіші)', 26),
  (1, 'Сникерс торт (кіші)', 27),
  (1, 'Шпинатный торт (кіші)', 28),
  (1, 'Пістелі рулет', 29);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (2, 'Бәліштер', 2);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (2, 'Қара қыз бәліші', 1),
  (2, 'Жидекті сүзбелі бәліш (қарақат)', 2),
  (2, 'Жидекті сүзбелі бәліш (таңқурай)', 3),
  (2, 'Алмалы даршын бәліші', 4),
  (2, 'Лимонды кекс', 5),
  (2, 'Жемісті бәліш', 6),
  (2, 'Баноффи пай бәліші', 7),
  (2, 'Сүзбелі бәліш үлкен', 8),
  (2, 'Сүзбелі бәліш кіші', 9),
  (2, 'Алмалы бәліш', 10),
  (2, 'Шығыс бәліші', 11),
  (2, 'Фин алма бәліш', 12),
  (2, 'Сүзбелі таңқурайлы бәліші', 13),
  (2, 'Тары қосылған қаймақты бәліш', 14),
  (2, 'Баноффи пай бәліші (үлкен)', 15);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (3, 'Пирожное', 3);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (3, 'Капкейк', 1),
  (3, 'Шоколадты капкейк', 2),
  (3, 'Кекс Алмалы', 3),
  (3, 'Шоколадный кекс', 4),
  (3, 'Картошка пирожное', 5),
  (3, 'Пирожное «Тәтті ұя»', 6),
  (3, 'Эклер', 7),
  (3, '«Карамелді» тарт', 8),
  (3, 'Жемісті тарт (мандарин)', 9),
  (3, 'Мини тарт (қорап)', 10),
  (3, 'Тарт «Лимонды»', 11),
  (3, 'Тарт «Шоколадты»', 12),
  (3, 'Трайфл-Милка', 13),
  (3, 'Трайфл-Сникерс', 14),
  (3, 'Трайфл-Шиелі', 15),
  (3, 'Madeleine карамелді', 16),
  (3, 'Madeleine құлпынайлы', 17),
  (3, 'Madeleine лимонды', 18),
  (3, 'Madeleine шоколадты', 19),
  (3, '«Миньон» эскимо', 20),
  (3, 'Наполеон пирожное', 21),
  (3, 'Пирожное Shickers', 22),
  (3, 'Эскимо пирожное', 23),
  (3, 'Dubai тарт', 24),
  (3, 'Шоколадты мейізді жент', 25),
  (3, 'Макаронс «Тәтті қарақат»', 26),
  (3, 'Макаронс «Тәтті латте»', 27),
  (3, 'Макаронс «Тәтті пісте»', 28),
  (3, 'Макаронс «Тәтті таңқурай»', 29),
  (3, 'Макаронс «Тәтті шоколад»', 30),
  (3, 'Корпусты мусс десерті Almurt', 31),
  (3, 'Корпусты мусс десерті Fista', 32),
  (3, 'Корпусты мусс десерті Kofe', 33),
  (3, 'Корпусты мусс десерті Kokos', 34),
  (3, 'Корпусты мусс десерті Mandarini', 35),
  (3, 'Корпусты мусс десерті Mango', 36),
  (3, 'Берлинер ванильді', 37),
  (3, 'Берлинер таңқурайлы', 38),
  (3, 'Берлинер шоколадты', 39),
  (3, 'Берлинер пістелі', 40),
  (3, 'Жемісті профитроли', 41),
  (3, 'Тарт «Баноффи пай»', 42),
  (3, 'Тарт «Сүзбелі-таңқурайлы»', 43),
  (3, 'Профитроль (ваниль)', 44),
  (3, 'Профитроль (шоколад)', 45),
  (3, 'Профитроль (кофе)', 46),
  (3, 'Құлпынайлы тарталетка', 47),
  (3, 'Шоколадты тарталетка', 48),
  (3, 'Таңқурайлы тарталетка', 49),
  (3, 'Павлова пирожное', 50);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (4, 'Шоколад', 4);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (4, 'Dubai chocolate', 1);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (5, 'Печенье', 5);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (5, 'Печенье "Жержаңғақты"', 1),
  (5, 'Печенье Ұн курабиесі', 2),
  (5, 'Печенье Шоколадты', 3),
  (5, 'Печенье с кунжутом', 4),
  (5, 'Печенье Сүзбелі', 5),
  (5, 'Печенье Құрма жаңғақ', 6),
  (5, 'Печенье Whoopie', 7),
  (5, 'Печенье Өрік-жаңғақ', 8),
  (5, 'Печенье "Cookies dubai"', 9),
  (5, 'Печенье "Cookies карамель"', 10),
  (5, 'Печенье "Cookies таңқурай"', 11),
  (5, 'Печенье "Cookies чизкейк"', 12),
  (5, 'Печенье "Cookies шоколад"', 13);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (6, 'Выпечка', 6);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (6, 'Алмалы тоқаш', 1),
  (6, 'Синнабон тоқашы', 2),
  (6, 'Сүзбелі тоқаш', 3),
  (6, 'Бауырсақ', 4),
  (6, 'Пончик Орео', 5),
  (6, 'Шоколадты пончик', 6),
  (6, 'Тоқаш кіші', 7),
  (6, 'Мини булочки', 8),
  (6, 'Сүзбелі құлпынайлы тоқаш', 9),
  (6, 'Сүзбелі шиелі тоқаш', 10),
  (6, 'Чак-чак (грек жаңғағымен)', 11),
  (6, 'Чак-чак (күнжітпен)', 12),
  (6, 'Чак-чак (мейізбен)', 13);
INSERT OR IGNORE INTO categories (id, name, sort) VALUES (7, 'Нан', 7);
INSERT OR IGNORE INTO products (category_id, name, sort) VALUES
  (7, 'Батон', 1),
  (7, 'Чиабатта наны', 2),
  (7, 'Қарақұмық қосылған нан', 3),
  (7, 'Классикалық тартин наны', 4),
  (7, '4 дән қосылған нан', 5),
  (7, 'Деревенский нан', 6),
  (7, 'Даниялық нан', 7),
  (7, 'Бургер нан', 8);
