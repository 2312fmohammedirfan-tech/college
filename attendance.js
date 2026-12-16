const express = require('express');
const db = require('../db/database');

const router = express.Router();

const VALID_ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Excused'];

router.get('/', (req, res) => {
  try {
    const { date, from, to, department_id, semester, subject_id, status, search } = req.query;
    const conditions = [];
    const params = [];

    if (date) {
      conditions.push('a.attendance_date = ?');
      params.push(String(date));
    }
    if (from) {
      conditions.push('a.attendance_date >= ?');
      params.push(String(from));
    }
    if (to) {
      conditions.push('a.attendance_date <= ?');
      params.push(String(to));
    }
    if (department_id) {
      conditions.push('st.department_id = ?');
      params.push(Number(department_id));
    }
    if (semester) {
      conditions.push('st.semester = ?');
      params.push(Number(semester));
    }
    if (subject_id) {
      conditions.push('a.subject_id = ?');
      params.push(Number(subject_id));
    }
    if (status) {
      conditions.push('a.status = ?');
      params.push(String(status));
    }
    if (search && String(search).trim()) {
      const pattern = `%${String(search).trim()}%`;
      conditions.push('(st.roll_number LIKE ? OR st.full_name LIKE ? OR COALESCE(s.name, \'\') LIKE ?)');
      params.push(pattern, pattern, pattern);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db.all(
      `SELECT
        a.*,
        st.roll_number,
        st.full_name,
        st.semester,
        d.code AS department_code,
        d.name AS department_name,
        s.code AS subject_code,
        s.name AS subject_name
      FROM attendance a
      JOIN students st ON st.id = a.student_id
      JOIN departments d ON d.id = st.department_id
      LEFT JOIN subjects s ON s.id = a.subject_id
      ${where}
      ORDER BY a.attendance_date DESC, st.roll_number ASC, a.id DESC
      LIMIT 300`,
      params
    );

    res.json({ records });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch attendance records: ${err.message}` });
  }
});

router.get('/roster', (req, res) => {
  try {
    const { date, department_id, semester, subject_id } = req.query;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ error: 'Valid attendance date (YYYY-MM-DD) is required.' });
    }

    const conditions = ["st.status = 'Active'"];
    const params = [];

    if (department_id) {
      conditions.push('st.department_id = ?');
      params.push(Number(department_id));
    }
    if (semester) {
      conditions.push('st.semester = ?');
      params.push(Number(semester));
    }

    const subjId = subject_id ? Number(subject_id) : null;
    const where = `WHERE ${conditions.join(' AND ')}`;

    const students = db.all(
      `SELECT
        st.id AS student_id,
        st.roll_number,
        st.full_name,
        st.semester,
        d.code AS department_code,
        d.name AS department_name
      FROM students st
      JOIN departments d ON d.id = st.department_id
      ${where}
      ORDER BY d.code ASC, st.semester ASC, st.roll_number ASC`,
      params
    );

    const existingRecords = db.all(
      `SELECT id, student_id, status, remarks
       FROM attendance
       WHERE attendance_date = ?
         AND ${subjId ? 'subject_id = ?' : 'subject_id IS NULL'}`,
      subjId ? [String(date), subjId] : [String(date)]
    );

    const existingMap = new Map();
    for (const row of existingRecords) {
      existingMap.set(row.student_id, row);
    }

    const roster = students.map((student) => {
      const existing = existingMap.get(student.student_id);
      return {
        ...student,
        attendance_id: existing ? existing.id : null,
        status: existing ? existing.status : 'Present',
        remarks: existing ? existing.remarks || '' : '',
        already_marked: Boolean(existing),
      };
    });

    res.json({ roster, date: String(date), subject_id: subjId });
  } catch (err) {
    res.status(500).json({ error: `Failed to load attendance roster: ${err.message}` });
  }
});

router.get('/defaulters', (req, res) => {
  try {
    const threshold = Number(req.query.threshold) || 75;
    const { department_id } = req.query;
    const params = [];
    let deptFilter = '';
    if (department_id) {
      deptFilter = 'AND st.department_id = ?';
      params.push(Number(department_id));
    }
    params.push(threshold);

    const defaulters = db.all(
      `SELECT
        st.id,
        st.roll_number,
        st.full_name,
        st.email,
        st.phone,
        st.semester,
        d.code AS department_code,
        d.name AS department_name,
        COUNT(a.id) AS total_classes,
        SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attended_classes,
        SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_classes,
        ROUND(
          (SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) * 100.0) /
          NULLIF(COUNT(a.id), 0),
          1
        ) AS attendance_rate
      FROM students st
      JOIN departments d ON d.id = st.department_id
      JOIN attendance a ON a.student_id = st.id
      WHERE st.status = 'Active' ${deptFilter}
      GROUP BY st.id
      HAVING total_classes > 0 AND attendance_rate < ?
      ORDER BY attendance_rate ASC, st.roll_number ASC`,
      params
    );

    res.json({ defaulters, threshold });
  } catch (err) {
    res.status(500).json({ error: `Failed to compute attendance defaulters: ${err.message}` });
  }
});

router.post('/bulk', (req, res) => {
  try {
    const { attendance_date, subject_id = null, entries } = req.body || {};
    if (!attendance_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(attendance_date))) {
      return res.status(400).json({ error: 'Valid attendance date (YYYY-MM-DD) is required.' });
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ error: 'At least one student attendance entry is required.' });
    }

    const subjId = subject_id ? Number(subject_id) : null;
    if (subjId !== null) {
      const subj = db.get('SELECT id FROM subjects WHERE id = ?', [subjId]);
      if (!subj) {
        return res.status(404).json({ error: 'Selected subject does not exist.' });
      }
    }

    for (const entry of entries) {
      if (!entry.student_id || !VALID_ATTENDANCE_STATUSES.includes(entry.status)) {
        return res.status(400).json({ error: 'Each attendance entry must include a valid student_id and status.' });
      }
    }

    let savedCount = 0;
    db.transaction(() => {
      for (const entry of entries) {
        const studentId = Number(entry.student_id);
        const remarks = String(entry.remarks || '').trim();
        const existing = db.get(
          `SELECT id FROM attendance
           WHERE student_id = ? AND attendance_date = ?
             AND ${subjId ? 'subject_id = ?' : 'subject_id IS NULL'}`,
          subjId ? [studentId, String(attendance_date), subjId] : [studentId, String(attendance_date)]
        );

        if (existing) {
          db.run(
            `UPDATE attendance
             SET status = ?, remarks = ?, recorded_at = datetime('now', 'localtime')
             WHERE id = ?`,
            [entry.status, remarks, existing.id],
            { skipSave: true }
          );
        } else {
          db.run(
            `INSERT INTO attendance (student_id, subject_id, attendance_date, status, remarks)
             VALUES (?, ?, ?, ?, ?)`,
            [studentId, subjId, String(attendance_date), entry.status, remarks],
            { skipSave: true }
          );
        }
        savedCount += 1;
      }
    });

    db.logActivity('Attendance', 'Bulk Saved', `Saved attendance for ${savedCount} student(s) on ${attendance_date}.`);
    res.json({ message: `Saved attendance for ${savedCount} student(s).`, count: savedCount });
  } catch (err) {
    res.status(500).json({ error: `Failed to save bulk attendance: ${err.message}` });
  }
});

router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM attendance WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const { status, remarks = '' } = req.body || {};
    if (!VALID_ATTENDANCE_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }

    db.run(
      `UPDATE attendance
       SET status = ?, remarks = ?, recorded_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [status, String(remarks || '').trim(), id]
    );

    db.logActivity('Attendance', 'Updated', `Updated attendance #${id} to ${status}.`);
    res.json({ message: 'Attendance record updated.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to update attendance: ${err.message}` });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM attendance WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    db.run('DELETE FROM attendance WHERE id = ?', [id]);
    db.logActivity('Attendance', 'Deleted', `Deleted attendance record on ${existing.attendance_date}.`);
    res.json({ message: 'Attendance record deleted.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete attendance: ${err.message}` });
  }
});

module.exports = router;
