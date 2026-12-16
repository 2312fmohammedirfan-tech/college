const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/', (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const params = [];
    let whereClause = '';
    if (search) {
      whereClause = 'WHERE d.code LIKE ? OR d.name LIKE ? OR d.hod_name LIKE ?';
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const departments = db.all(
      `SELECT
        d.*,
        COALESCE(st.student_count, 0) AS student_count,
        COALESCE(st.active_student_count, 0) AS active_student_count,
        COALESCE(sub.subject_count, 0) AS subject_count,
        mk.avg_percentage
      FROM departments d
      LEFT JOIN (
        SELECT
          department_id,
          COUNT(*) AS student_count,
          SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active_student_count
        FROM students
        GROUP BY department_id
      ) st ON st.department_id = d.id
      LEFT JOIN (
        SELECT department_id, COUNT(*) AS subject_count
        FROM subjects
        GROUP BY department_id
      ) sub ON sub.department_id = d.id
      LEFT JOIN (
        SELECT
          s2.department_id,
          ROUND(AVG((m.marks_obtained * 100.0) / m.max_marks), 1) AS avg_percentage
        FROM marks m
        JOIN students s2 ON s2.id = m.student_id
        GROUP BY s2.department_id
      ) mk ON mk.department_id = d.id
      ${whereClause}
      ORDER BY d.name ASC`,
      params
    );

    res.json({ departments });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch departments: ${err.message}` });
  }
});

router.get('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }

    const department = db.get('SELECT * FROM departments WHERE id = ?', [id]);
    if (!department) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const subjects = db.all(
      'SELECT * FROM subjects WHERE department_id = ? ORDER BY semester ASC, code ASC',
      [id]
    );
    const students = db.all(
      'SELECT id, roll_number, full_name, semester, status FROM students WHERE department_id = ? ORDER BY roll_number ASC',
      [id]
    );

    res.json({ department, subjects, students });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch department details: ${err.message}` });
  }
});

router.post('/', (req, res) => {
  try {
    const {
      code,
      name,
      hod_name,
      email = '',
      phone = '',
      building = '',
      established_year = null,
      intake_capacity = 60,
      description = '',
    } = req.body || {};

    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || '').trim();
    const cleanHod = String(hod_name || '').trim();
    const capacity = Number(intake_capacity);
    const estYear = established_year ? Number(established_year) : null;

    if (!cleanCode || !cleanName || !cleanHod) {
      return res.status(400).json({ error: 'Department code, name, and HOD name are required.' });
    }
    if (!Number.isFinite(capacity) || capacity <= 0) {
      return res.status(400).json({ error: 'Intake capacity must be a positive number.' });
    }

    const duplicate = db.get(
      'SELECT id FROM departments WHERE UPPER(code) = ? OR LOWER(name) = LOWER(?)',
      [cleanCode, cleanName]
    );
    if (duplicate) {
      return res.status(409).json({ error: 'A department with this code or name already exists.' });
    }

    const result = db.run(
      `INSERT INTO departments (code, name, hod_name, email, phone, building, established_year, intake_capacity, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanCode,
        cleanName,
        cleanHod,
        String(email || '').trim(),
        String(phone || '').trim(),
        String(building || '').trim(),
        estYear,
        capacity,
        String(description || '').trim(),
      ]
    );

    const created = db.get('SELECT * FROM departments WHERE id = ?', [result.lastInsertRowid]);
    db.logActivity('Departments', 'Created', `Added department ${cleanCode} - ${cleanName} (HOD: ${cleanHod}).`);
    res.status(201).json({ department: created, message: 'Department created successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to create department: ${err.message}` });
  }
});

router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }

    const existing = db.get('SELECT * FROM departments WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const {
      code,
      name,
      hod_name,
      email = '',
      phone = '',
      building = '',
      established_year = null,
      intake_capacity = 60,
      description = '',
    } = req.body || {};

    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || '').trim();
    const cleanHod = String(hod_name || '').trim();
    const capacity = Number(intake_capacity);
    const estYear = established_year ? Number(established_year) : null;

    if (!cleanCode || !cleanName || !cleanHod) {
      return res.status(400).json({ error: 'Department code, name, and HOD name are required.' });
    }
    if (!Number.isFinite(capacity) || capacity <= 0) {
      return res.status(400).json({ error: 'Intake capacity must be a positive number.' });
    }

    const duplicate = db.get(
      'SELECT id FROM departments WHERE (UPPER(code) = ? OR LOWER(name) = LOWER(?)) AND id != ?',
      [cleanCode, cleanName, id]
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Another department already uses this code or name.' });
    }

    db.run(
      `UPDATE departments
       SET code = ?, name = ?, hod_name = ?, email = ?, phone = ?, building = ?,
           established_year = ?, intake_capacity = ?, description = ?
       WHERE id = ?`,
      [
        cleanCode,
        cleanName,
        cleanHod,
        String(email || '').trim(),
        String(phone || '').trim(),
        String(building || '').trim(),
        estYear,
        capacity,
        String(description || '').trim(),
        id,
      ]
    );

    const updated = db.get('SELECT * FROM departments WHERE id = ?', [id]);
    db.logActivity('Departments', 'Updated', `Updated department ${cleanCode} - ${cleanName}.`);
    res.json({ department: updated, message: 'Department updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to update department: ${err.message}` });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }

    const existing = db.get('SELECT * FROM departments WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const enrolled = db.get('SELECT COUNT(*) AS count FROM students WHERE department_id = ?', [id]);
    if (enrolled && enrolled.count > 0) {
      return res.status(409).json({
        error: `Cannot delete ${existing.code}: ${enrolled.count} student(s) are currently assigned to this department. Reassign or remove those students first.`,
      });
    }

    db.run('DELETE FROM departments WHERE id = ?', [id]);
    db.logActivity('Departments', 'Deleted', `Deleted department ${existing.code} - ${existing.name}.`);
    res.json({ message: 'Department deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete department: ${err.message}` });
  }
});

module.exports = router;
