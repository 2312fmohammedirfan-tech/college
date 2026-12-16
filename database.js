const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DB_DIR = path.join(__dirname, '..', '..', 'database');
const DB_PATH = path.join(DB_DIR, 'ssms.db');

let rawDb = null;
let inTransaction = false;

/**
 * Replace any undefined bind parameter with null so sql.js never throws.
 */
function sanitizeParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((value) => (value === undefined ? null : value));
}

/**
 * Persist the in-memory SQLite database to disk safely.
 */
function saveDatabase() {
  if (!rawDb) return;
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  const data = rawDb.export();
  const buffer = Buffer.from(data);
  const tempPath = `${DB_PATH}.tmp`;
  try {
    fs.writeFileSync(tempPath, buffer);
    fs.renameSync(tempPath, DB_PATH);
  } catch (err) {
    // Fallback if another process holds a temporary read lock on ssms.db
    fs.writeFileSync(DB_PATH, buffer);
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch (_) {
        // Ignore cleanup failure
      }
    }
  }
}

/**
 * Execute a SELECT query and return all rows as plain objects.
 */
function all(sql, params = []) {
  if (!rawDb) throw new Error('Database not initialized.');
  const stmt = rawDb.prepare(sql);
  try {
    const clean = sanitizeParams(params);
    if (clean.length > 0) {
      stmt.bind(clean);
    }
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

/**
 * Execute a SELECT query and return the first row or null.
 */
function get(sql, params = []) {
  const rows = all(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Execute an INSERT, UPDATE, DELETE, or DDL statement and persist changes.
 */
function run(sql, params = [], options = {}) {
  if (!rawDb) throw new Error('Database not initialized.');
  const clean = sanitizeParams(params);
  if (clean.length > 0) {
    rawDb.run(sql, clean);
  } else {
    rawDb.run(sql);
  }
  const changes = rawDb.getRowsModified();
  const idRow = get('SELECT last_insert_rowid() AS id');
  const lastInsertRowid = idRow ? idRow.id : 0;

  if (!inTransaction && !options.skipSave) {
    saveDatabase();
  }
  return { changes, lastInsertRowid };
}

/**
 * Execute a callback inside an explicit SQLite transaction.
 */
function transaction(fn) {
  if (!rawDb) throw new Error('Database not initialized.');
  if (inTransaction) {
    return fn();
  }
  inTransaction = true;
  rawDb.run('BEGIN TRANSACTION;');
  try {
    const result = fn();
    rawDb.run('COMMIT;');
    inTransaction = false;
    saveDatabase();
    return result;
  } catch (err) {
    try {
      rawDb.run('ROLLBACK;');
    } catch (_) {
      // Ignore rollback errors if SQLite already aborted
    }
    inTransaction = false;
    throw err;
  }
}

/**
 * Record an audit entry for the Admin Dashboard activity feed.
 */
function logActivity(moduleName, action, description) {
  try {
    run(
      'INSERT INTO activity_logs (module, action, description) VALUES (?, ?, ?)',
      [moduleName, action, description]
    );
  } catch (_) {
    // Logging must never break primary mutations
  }
}

/**
 * Calculate percentage, letter grade, and pass/fail status consistently.
 */
function computeGrade(marksObtained, maxMarks) {
  const obtained = Number(marksObtained);
  const max = Number(maxMarks) || 100;
  const pct = max > 0 ? Math.round((obtained / max) * 10000) / 100 : 0;

  let grade = 'F';
  if (pct >= 90) grade = 'A+';
  else if (pct >= 80) grade = 'A';
  else if (pct >= 70) grade = 'B+';
  else if (pct >= 60) grade = 'B';
  else if (pct >= 50) grade = 'C';
  else if (pct >= 40) grade = 'D';

  const status = pct >= 40 ? 'Pass' : 'Fail';
  return { percentage: pct, grade, status };
}

/**
 * Create normalized relational tables and indexes if they do not exist.
 */
function createSchema() {
  rawDb.run('PRAGMA foreign_keys = ON;');

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      hod_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      building TEXT,
      established_year INTEGER,
      intake_capacity INTEGER NOT NULL DEFAULT 60,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
      credits INTEGER NOT NULL DEFAULT 4 CHECK (credits BETWEEN 1 AND 10),
      max_marks INTEGER NOT NULL DEFAULT 100 CHECK (max_marks > 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
    );
  `);

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      roll_number TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      gender TEXT NOT NULL DEFAULT 'Other' CHECK (gender IN ('Male', 'Female', 'Other')),
      date_of_birth TEXT,
      department_id INTEGER NOT NULL,
      semester INTEGER NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 8),
      admission_year INTEGER NOT NULL,
      guardian_name TEXT,
      guardian_phone TEXT,
      address TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Graduated', 'Suspended')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
    );
  `);

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      subject_id INTEGER,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Excused')),
      remarks TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL
    );
  `);

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
      exam_type TEXT NOT NULL CHECK (exam_type IN ('Internal 1', 'Internal 2', 'Mid-Term', 'Final Exam', 'Practical', 'Assignment')),
      marks_obtained REAL NOT NULL CHECK (marks_obtained >= 0),
      max_marks REAL NOT NULL DEFAULT 100 CHECK (max_marks > 0),
      grade TEXT NOT NULL,
      remarks TEXT,
      evaluated_at TEXT NOT NULL DEFAULT (date('now', 'localtime')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      UNIQUE (student_id, subject_id, exam_type, semester)
    );
  `);

  rawDb.run(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  rawDb.run('CREATE INDEX IF NOT EXISTS idx_students_dept ON students(department_id);');
  rawDb.run('CREATE INDEX IF NOT EXISTS idx_students_sem ON students(semester);');
  rawDb.run('CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(attendance_date);');
  rawDb.run('CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);');
  rawDb.run('CREATE INDEX IF NOT EXISTS idx_marks_student ON marks(student_id);');
  rawDb.run('CREATE INDEX IF NOT EXISTS idx_marks_subject ON marks(subject_id);');
}

/**
 * Initialize SQLite via sql.js, apply schema, and seed initial data if empty.
 */
async function initDatabase() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  const SQL = await initSqlJs({
    locateFile: (file) => path.join(path.dirname(require.resolve('sql.js')), file),
  });

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    rawDb = new SQL.Database(fileBuffer);
  } else {
    rawDb = new SQL.Database();
  }

  createSchema();

  const deptCount = get('SELECT COUNT(*) AS count FROM departments');
  if (!deptCount || deptCount.count === 0) {
    const { seedDatabase } = require('./seed');
    seedDatabase({ run, get, transaction, computeGrade });
  }

  saveDatabase();
  return { DB_PATH };
}

function getDbPath() {
  return DB_PATH;
}

module.exports = {
  initDatabase,
  all,
  get,
  run,
  transaction,
  logActivity,
  computeGrade,
  saveDatabase,
  getDbPath,
};
