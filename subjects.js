const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/', (req, res) => {
  try {
    const { department_id, semester, search } = req.query;
    const conditions = [];
    const params = [];

    if (department_id) {
      conditions.push('s.department_id = ?');
      params.push(Number(department_id));
    }
    if (semester) {
      conditions.push('s.semester = ?');
      params.push(Number(semester));
    }
    if (search && String(search).trim()) {
      const pattern = `%${String(search).trim()}%`;
      conditions.push('(s.code LIKE ? OR s.name LIKE ?)');
      params.push(pattern, pattern);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const subjects = db.all(
      `SELECT
        s.*,
        d.code AS department_code,
        d.name AS department_name
      FROM subjects s
      JOIN departments d ON d.id = s.department_id
      ${where}
      ORDER BY d.code ASC, s.semester ASC, s.code ASC`,
      params
    );

    res.json({ subjects });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch subjects: ${err.message}` });
  }
});

router.post('/', (req, res) => {
  try {
    const { department_id, code, name, semester, credits = 4, max_marks = 100 } = req.body || {};
    const deptId = Number(department_id);
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || '').trim();
    const sem = Number(semester);
    const cr = Number(credits);
    const maxM = Number(max_marks);

    if (!deptId || !cleanCode || !cleanName || !Number.isInteger(sem) || sem < 1 || sem > 8) {
      return res.status(400).json({ error: 'Valid department, subject code, name, and semester (1-8) are required.' });
    }
    if (!Number.isFinite(cr) || cr < 1 || cr > 10 || !Number.isFinite(maxM) || maxM <= 0) {
      return res.status(400).json({ error: 'Credits must be 1-10 and max marks must be greater than 0.' });
    }

    const dept = db.get('SELECT id, code FROM departments WHERE id = ?', [deptId]);
    if (!dept) {
      return res.status(404).json({ error: 'Selected department does not exist.' });
    }

    const duplicate = db.get('SELECT id FROM subjects WHERE UPPER(code) = ?', [cleanCode]);
    if (duplicate) {
      return res.status(409).json({ error: `Subject code ${cleanCode} already exists.` });
    }

    const result = db.run(
      `INSERT INTO subjects (department_id, code, name, semester, credits, max_marks)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [deptId, cleanCode, cleanName, sem, cr, maxM]
    );

    const created = db.get(
      `SELECT s.*, d.code AS department_code, d.name AS department_name
       FROM subjects s JOIN departments d ON d.id = s.department_id
       WHERE s.id = ?`,
      [result.lastInsertRowid]
    );
    db.logActivity('Subjects', 'Created', `Added subject ${cleanCode} - ${cleanName} (${dept.code}, Sem ${sem}).`);
    res.status(201).json({ subject: created, message: 'Subject added successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to create subject: ${err.message}` });
  }
});

router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM subjects WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    const { department_id, code, name, semester, credits = 4, max_marks = 100 } = req.body || {};
    const deptId = Number(department_id);
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || '').trim();
    const sem = Number(semester);
    const cr = Number(credits);
    const maxM = Number(max_marks);

    if (!deptId || !cleanCode || !cleanName || !Number.isInteger(sem) || sem < 1 || sem > 8) {
      return res.status(400).json({ error: 'Valid department, subject code, name, and semester (1-8) are required.' });
    }
    if (!Number.isFinite(cr) || cr < 1 || cr > 10 || !Number.isFinite(maxM) || maxM <= 0) {
      return res.status(400).json({ error: 'Credits must be 1-10 and max marks must be greater than 0.' });
    }

    const duplicate = db.get('SELECT id FROM subjects WHERE UPPER(code) = ? AND id != ?', [cleanCode, id]);
    if (duplicate) {
      return res.status(409).json({ error: `Another subject already uses code ${cleanCode}.` });
    }

    db.run(
      `UPDATE subjects
       SET department_id = ?, code = ?, name = ?, semester = ?, credits = ?, max_marks = ?
       WHERE id = ?`,
      [deptId, cleanCode, cleanName, sem, cr, maxM, id]
    );

    const updated = db.get(
      `SELECT s.*, d.code AS department_code, d.name AS department_name
       FROM subjects s JOIN departments d ON d.id = s.department_id
       WHERE s.id = ?`,
      [id]
    );
    db.logActivity('Subjects', 'Updated', `Updated subject ${cleanCode} - ${cleanName}.`);
    res.json({ subject: updated, message: 'Subject updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to update subject: ${err.message}` });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM subjects WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    db.run('DELETE FROM subjects WHERE id = ?', [id]);
    db.logActivity('Subjects', 'Deleted', `Deleted subject ${existing.code} - ${existing.name}.`);
    res.json({ message: 'Subject deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete subject: ${err.message}` });
  }
});

module.exports = router;
