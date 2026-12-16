const express = require('express');
const db = require('../db/database');

const router = express.Router();

const VALID_EXAM_TYPES = ['Internal 1', 'Internal 2', 'Mid-Term', 'Final Exam', 'Practical', 'Assignment'];

router.get('/', (req, res) => {
  try {
    const { department_id, semester, subject_id, exam_type, search } = req.query;
    const conditions = [];
    const params = [];

    if (department_id) {
      conditions.push('st.department_id = ?');
      params.push(Number(department_id));
    }
    if (semester) {
      conditions.push('m.semester = ?');
      params.push(Number(semester));
    }
    if (subject_id) {
      conditions.push('m.subject_id = ?');
      params.push(Number(subject_id));
    }
    if (exam_type) {
      conditions.push('m.exam_type = ?');
      params.push(String(exam_type));
    }
    if (search && String(search).trim()) {
      const pattern = `%${String(search).trim()}%`;
      conditions.push('(st.roll_number LIKE ? OR st.full_name LIKE ? OR s.code LIKE ? OR s.name LIKE ?)');
      params.push(pattern, pattern, pattern, pattern);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const marks = db.all(
      `SELECT
        m.*,
        st.roll_number,
        st.full_name,
        st.department_id,
        d.code AS department_code,
        d.name AS department_name,
        s.code AS subject_code,
        s.name AS subject_name,
        s.credits,
        ROUND((m.marks_obtained * 100.0) / m.max_marks, 1) AS percentage,
        CASE WHEN (m.marks_obtained * 100.0) / m.max_marks >= 40 THEN 'Pass' ELSE 'Fail' END AS result_status
      FROM marks m
      JOIN students st ON st.id = m.student_id
      JOIN departments d ON d.id = st.department_id
      JOIN subjects s ON s.id = m.subject_id
      ${where}
      ORDER BY m.evaluated_at DESC, m.id DESC`,
      params
    );

    res.json({ marks });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch marks: ${err.message}` });
  }
});

router.get('/roster', (req, res) => {
  try {
    const { department_id, semester, subject_id, exam_type } = req.query;
    const subjId = Number(subject_id);
    const sem = Number(semester);
    if (!subjId || !Number.isInteger(sem) || sem < 1 || sem > 8 || !VALID_EXAM_TYPES.includes(exam_type)) {
      return res.status(400).json({ error: 'Valid subject, semester, and exam type are required.' });
    }

    const subject = db.get('SELECT * FROM subjects WHERE id = ?', [subjId]);
    if (!subject) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    const conditions = ["st.status = 'Active'", 'st.semester = ?'];
    const params = [sem];

    if (department_id) {
      conditions.push('st.department_id = ?');
      params.push(Number(department_id));
    } else {
      conditions.push('st.department_id = ?');
      params.push(subject.department_id);
    }

    const students = db.all(
      `SELECT st.id AS student_id, st.roll_number, st.full_name, st.semester, d.code AS department_code
       FROM students st
       JOIN departments d ON d.id = st.department_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY st.roll_number ASC`,
      params
    );

    const existingRows = db.all(
      `SELECT id, student_id, marks_obtained, max_marks, grade, remarks, evaluated_at
       FROM marks
       WHERE subject_id = ? AND semester = ? AND exam_type = ?`,
      [subjId, sem, exam_type]
    );
    const existingMap = new Map(existingRows.map((r) => [r.student_id, r]));

    const roster = students.map((st) => {
      const existing = existingMap.get(st.student_id);
      return {
        ...st,
        mark_id: existing ? existing.id : null,
        marks_obtained: existing ? existing.marks_obtained : '',
        max_marks: existing ? existing.max_marks : subject.max_marks,
        grade: existing ? existing.grade : '',
        remarks: existing ? existing.remarks || '' : '',
      };
    });

    res.json({ roster, subject });
  } catch (err) {
    res.status(500).json({ error: `Failed to load marks roster: ${err.message}` });
  }
});

router.post('/', (req, res) => {
  try {
    const {
      student_id,
      subject_id,
      semester,
      exam_type,
      marks_obtained,
      max_marks = 100,
      remarks = '',
      evaluated_at,
    } = req.body || {};

    const studentId = Number(student_id);
    const subjectId = Number(subject_id);
    const sem = Number(semester);
    const obtained = Number(marks_obtained);
    const maxM = Number(max_marks);
    const evalDate = evaluated_at && /^\d{4}-\d{2}-\d{2}$/.test(String(evaluated_at))
      ? String(evaluated_at)
      : new Date().toISOString().slice(0, 10);

    if (!studentId || !subjectId || !Number.isInteger(sem) || sem < 1 || sem > 8) {
      return res.status(400).json({ error: 'Valid student, subject, and semester (1-8) are required.' });
    }
    if (!VALID_EXAM_TYPES.includes(exam_type)) {
      return res.status(400).json({ error: 'Invalid exam type.' });
    }
    if (!Number.isFinite(obtained) || !Number.isFinite(maxM) || maxM <= 0 || obtained < 0 || obtained > maxM) {
      return res.status(400).json({ error: 'Marks obtained must be between 0 and max marks.' });
    }

    const student = db.get('SELECT id, full_name, roll_number FROM students WHERE id = ?', [studentId]);
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const subject = db.get('SELECT id, code, name FROM subjects WHERE id = ?', [subjectId]);
    if (!subject) return res.status(404).json({ error: 'Subject not found.' });

    const duplicate = db.get(
      'SELECT id FROM marks WHERE student_id = ? AND subject_id = ? AND exam_type = ? AND semester = ?',
      [studentId, subjectId, exam_type, sem]
    );
    if (duplicate) {
      return res.status(409).json({
        error: `Marks already recorded for ${student.roll_number} in ${subject.code} (${exam_type}, Sem ${sem}). Edit the existing entry instead.`,
      });
    }

    const { grade } = db.computeGrade(obtained, maxM);
    const result = db.run(
      `INSERT INTO marks (student_id, subject_id, semester, exam_type, marks_obtained, max_marks, grade, remarks, evaluated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [studentId, subjectId, sem, exam_type, obtained, maxM, grade, String(remarks || '').trim(), evalDate]
    );

    const created = db.get('SELECT * FROM marks WHERE id = ?', [result.lastInsertRowid]);
    db.logActivity('Marks', 'Created', `Recorded ${obtained}/${maxM} (${grade}) for ${student.roll_number} in ${subject.code} (${exam_type}).`);
    res.status(201).json({ mark: created, message: 'Marks saved successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to save marks: ${err.message}` });
  }
});

router.post('/bulk', (req, res) => {
  try {
    const { subject_id, semester, exam_type, max_marks = 100, evaluated_at, entries } = req.body || {};
    const subjectId = Number(subject_id);
    const sem = Number(semester);
    const maxM = Number(max_marks);
    const evalDate = evaluated_at && /^\d{4}-\d{2}-\d{2}$/.test(String(evaluated_at))
      ? String(evaluated_at)
      : new Date().toISOString().slice(0, 10);

    if (!subjectId || !Number.isInteger(sem) || sem < 1 || sem > 8 || !VALID_EXAM_TYPES.includes(exam_type)) {
      return res.status(400).json({ error: 'Valid subject, semester, and exam type are required.' });
    }
    if (!Number.isFinite(maxM) || maxM <= 0) {
      return res.status(400).json({ error: 'Max marks must be greater than 0.' });
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ error: 'Provide at least one student mark entry.' });
    }

    const subject = db.get('SELECT id, code, name FROM subjects WHERE id = ?', [subjectId]);
    if (!subject) return res.status(404).json({ error: 'Subject not found.' });

    const validEntries = [];
    for (const item of entries) {
      if (item.marks_obtained === '' || item.marks_obtained === null || item.marks_obtained === undefined) {
        continue;
      }
      const studentId = Number(item.student_id);
      const obtained = Number(item.marks_obtained);
      if (!studentId || !Number.isFinite(obtained) || obtained < 0 || obtained > maxM) {
        return res.status(400).json({ error: `Invalid marks value for student ID ${item.student_id}. Must be 0 to ${maxM}.` });
      }
      validEntries.push({
        studentId,
        obtained,
        remarks: String(item.remarks || '').trim(),
      });
    }

    if (validEntries.length === 0) {
      return res.status(400).json({ error: 'Enter marks for at least one student before saving.' });
    }

    db.transaction(() => {
      for (const item of validEntries) {
        const { grade } = db.computeGrade(item.obtained, maxM);
        const existing = db.get(
          'SELECT id FROM marks WHERE student_id = ? AND subject_id = ? AND exam_type = ? AND semester = ?',
          [item.studentId, subjectId, exam_type, sem]
        );
        if (existing) {
          db.run(
            `UPDATE marks
             SET marks_obtained = ?, max_marks = ?, grade = ?, remarks = ?, evaluated_at = ?
             WHERE id = ?`,
            [item.obtained, maxM, grade, item.remarks, evalDate, existing.id],
            { skipSave: true }
          );
        } else {
          db.run(
            `INSERT INTO marks (student_id, subject_id, semester, exam_type, marks_obtained, max_marks, grade, remarks, evaluated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [item.studentId, subjectId, sem, exam_type, item.obtained, maxM, grade, item.remarks, evalDate],
            { skipSave: true }
          );
        }
      }
    });

    db.logActivity('Marks', 'Bulk Saved', `Saved ${validEntries.length} ${exam_type} mark(s) for ${subject.code} (Sem ${sem}).`);
    res.json({ message: `Saved marks for ${validEntries.length} student(s).`, count: validEntries.length });
  } catch (err) {
    res.status(500).json({ error: `Failed to save bulk marks: ${err.message}` });
  }
});

router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM marks WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Marks entry not found.' });
    }

    const {
      student_id = existing.student_id,
      subject_id = existing.subject_id,
      semester = existing.semester,
      exam_type = existing.exam_type,
      marks_obtained,
      max_marks = existing.max_marks,
      remarks = '',
      evaluated_at = existing.evaluated_at,
    } = req.body || {};

    const studentId = Number(student_id);
    const subjectId = Number(subject_id);
    const sem = Number(semester);
    const obtained = Number(marks_obtained);
    const maxM = Number(max_marks);

    if (!studentId || !subjectId || !Number.isInteger(sem) || sem < 1 || sem > 8 || !VALID_EXAM_TYPES.includes(exam_type)) {
      return res.status(400).json({ error: 'Valid student, subject, semester, and exam type are required.' });
    }
    if (!Number.isFinite(obtained) || !Number.isFinite(maxM) || maxM <= 0 || obtained < 0 || obtained > maxM) {
      return res.status(400).json({ error: 'Marks obtained must be between 0 and max marks.' });
    }

    const duplicate = db.get(
      'SELECT id FROM marks WHERE student_id = ? AND subject_id = ? AND exam_type = ? AND semester = ? AND id != ?',
      [studentId, subjectId, exam_type, sem, id]
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Another mark record already exists for this student, subject, semester, and exam type.' });
    }

    const { grade } = db.computeGrade(obtained, maxM);
    db.run(
      `UPDATE marks
       SET student_id = ?, subject_id = ?, semester = ?, exam_type = ?, marks_obtained = ?,
           max_marks = ?, grade = ?, remarks = ?, evaluated_at = ?
       WHERE id = ?`,
      [studentId, subjectId, sem, exam_type, obtained, maxM, grade, String(remarks || '').trim(), String(evaluated_at || existing.evaluated_at), id]
    );

    db.logActivity('Marks', 'Updated', `Updated mark record #${id} (${obtained}/${maxM}, Grade ${grade}).`);
    res.json({ message: 'Marks updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to update marks: ${err.message}` });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.get('SELECT * FROM marks WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Marks entry not found.' });
    }

    db.run('DELETE FROM marks WHERE id = ?', [id]);
    db.logActivity('Marks', 'Deleted', `Deleted marks entry #${id}.`);
    res.json({ message: 'Marks entry deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete marks: ${err.message}` });
  }
});

module.exports = router;
