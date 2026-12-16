const express = require('express');
const db = require('../db/database');

const router = express.Router();

const VALID_STATUSES = ['Active', 'Inactive', 'Graduated', 'Suspended'];
const VALID_GENDERS = ['Male', 'Female', 'Other'];

function validateStudentPayload(body) {
  const {
    roll_number,
    full_name,
    email,
    phone = '',
    gender = 'Other',
    date_of_birth = '',
    department_id,
    semester = 1,
    admission_year,
    guardian_name = '',
    guardian_phone = '',
    address = '',
    status = 'Active',
  } = body || {};

  const cleanRoll = String(roll_number || '').trim().toUpperCase();
  const cleanName = String(full_name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const deptId = Number(department_id);
  const sem = Number(semester);
  const admYear = Number(admission_year);

  if (!cleanRoll || !cleanName || !cleanEmail) {
    return { error: 'Roll number, full name, and email are required.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!Number.isInteger(deptId) || deptId <= 0) {
    return { error: 'Please select a valid department.' };
  }
  if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
    return { error: 'Semester must be between 1 and 8.' };
  }
  if (!Number.isInteger(admYear) || admYear < 1990 || admYear > 2100) {
    return { error: 'Please enter a valid admission year.' };
  }
  if (!VALID_GENDERS.includes(gender)) {
    return { error: 'Gender must be Male, Female, or Other.' };
  }
  if (!VALID_STATUSES.includes(status)) {
    return { error: 'Invalid student status.' };
  }

  return {
    data: {
      roll_number: cleanRoll,
      full_name: cleanName,
      email: cleanEmail,
      phone: String(phone || '').trim(),
      gender,
      date_of_birth: String(date_of_birth || '').trim(),
      department_id: deptId,
      semester: sem,
      admission_year: admYear,
      guardian_name: String(guardian_name || '').trim(),
      guardian_phone: String(guardian_phone || '').trim(),
      address: String(address || '').trim(),
      status,
    },
  };
}

router.get('/', (req, res) => {
  try {
    const { search, department_id, semester, status } = req.query;
    const conditions = [];
    const params = [];

    if (search && String(search).trim()) {
      const pattern = `%${String(search).trim()}%`;
      conditions.push('(st.roll_number LIKE ? OR st.full_name LIKE ? OR st.email LIKE ? OR st.phone LIKE ?)');
      params.push(pattern, pattern, pattern, pattern);
    }
    if (department_id) {
      conditions.push('st.department_id = ?');
      params.push(Number(department_id));
    }
    if (semester) {
      conditions.push('st.semester = ?');
      params.push(Number(semester));
    }
    if (status) {
      conditions.push('st.status = ?');
      params.push(String(status));
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const students = db.all(
      `SELECT
        st.*,
        d.code AS department_code,
        d.name AS department_name,
        COALESCE(att.total_classes, 0) AS total_classes,
        COALESCE(att.attended_classes, 0) AS attended_classes,
        CASE
          WHEN COALESCE(att.total_classes, 0) > 0
          THEN ROUND((att.attended_classes * 100.0) / att.total_classes, 1)
          ELSE NULL
        END AS attendance_rate,
        COALESCE(mk.exam_count, 0) AS exam_count,
        mk.avg_percentage
      FROM students st
      JOIN departments d ON d.id = st.department_id
      LEFT JOIN (
        SELECT
          student_id,
          COUNT(*) AS total_classes,
          SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attended_classes
        FROM attendance
        GROUP BY student_id
      ) att ON att.student_id = st.id
      LEFT JOIN (
        SELECT
          student_id,
          COUNT(*) AS exam_count,
          ROUND(AVG((marks_obtained * 100.0) / max_marks), 1) AS avg_percentage
        FROM marks
        GROUP BY student_id
      ) mk ON mk.student_id = st.id
      ${where}
      ORDER BY st.created_at DESC, st.roll_number ASC`,
      params
    );

    res.json({ students });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch students: ${err.message}` });
  }
});

router.get('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const student = db.get(
      `SELECT st.*, d.code AS department_code, d.name AS department_name, d.hod_name
       FROM students st
       JOIN departments d ON d.id = st.department_id
       WHERE st.id = ?`,
      [id]
    );
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const attendanceSummary = db.get(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) AS late,
        SUM(CASE WHEN status = 'Excused' THEN 1 ELSE 0 END) AS excused,
        SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attended
      FROM attendance
      WHERE student_id = ?`,
      [id]
    );

    const recentAttendance = db.all(
      `SELECT a.*, s.code AS subject_code, s.name AS subject_name
       FROM attendance a
       LEFT JOIN subjects s ON s.id = a.subject_id
       WHERE a.student_id = ?
       ORDER BY a.attendance_date DESC, a.id DESC
       LIMIT 15`,
      [id]
    );

    const marks = db.all(
      `SELECT
        m.*,
        s.code AS subject_code,
        s.name AS subject_name,
        s.credits,
        ROUND((m.marks_obtained * 100.0) / m.max_marks, 1) AS percentage
      FROM marks m
      JOIN subjects s ON s.id = m.subject_id
      WHERE m.student_id = ?
      ORDER BY m.semester DESC, s.code ASC, m.exam_type ASC`,
      [id]
    );

    const totalAtt = attendanceSummary ? attendanceSummary.total || 0 : 0;
    const attendedAtt = attendanceSummary ? attendanceSummary.attended || 0 : 0;
    const attendanceRate = totalAtt > 0 ? Math.round((attendedAtt / totalAtt) * 1000) / 10 : 0;

    let avgPercentage = null;
    if (marks.length > 0) {
      const sumPct = marks.reduce((acc, row) => acc + Number(row.percentage || 0), 0);
      avgPercentage = Math.round((sumPct / marks.length) * 10) / 10;
    }

    res.json({
      student,
      attendanceSummary: {
        total: totalAtt,
        present: attendanceSummary ? attendanceSummary.present || 0 : 0,
        absent: attendanceSummary ? attendanceSummary.absent || 0 : 0,
        late: attendanceSummary ? attendanceSummary.late || 0 : 0,
        excused: attendanceSummary ? attendanceSummary.excused || 0 : 0,
        rate: attendanceRate,
      },
      recentAttendance,
      marks,
      academicSummary: {
        examCount: marks.length,
        avgPercentage,
        cgpa: avgPercentage !== null ? Math.round((avgPercentage / 10) * 100) / 100 : null,
      },
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch student profile: ${err.message}` });
  }
});

router.post('/', (req, res) => {
  try {
    const validated = validateStudentPayload(req.body);
    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }
    const d = validated.data;

    const dept = db.get('SELECT id, code FROM departments WHERE id = ?', [d.department_id]);
    if (!dept) {
      return res.status(404).json({ error: 'Selected department does not exist.' });
    }

    const dupRoll = db.get('SELECT id FROM students WHERE UPPER(roll_number) = ?', [d.roll_number]);
    if (dupRoll) {
      return res.status(409).json({ error: `Roll number ${d.roll_number} is already registered.` });
    }

    const dupEmail = db.get('SELECT id FROM students WHERE LOWER(email) = ?', [d.email]);
    if (dupEmail) {
      return res.status(409).json({ error: `Email ${d.email} is already registered to another student.` });
    }

    const result = db.run(
      `INSERT INTO students (
        roll_number, full_name, email, phone, gender, date_of_birth,
        department_id, semester, admission_year, guardian_name, guardian_phone, address, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.roll_number,
        d.full_name,
        d.email,
        d.phone,
        d.gender,
        d.date_of_birth,
        d.department_id,
        d.semester,
        d.admission_year,
        d.guardian_name,
        d.guardian_phone,
        d.address,
        d.status,
      ]
    );

    const created = db.get(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st JOIN departments d ON d.id = st.department_id
       WHERE st.id = ?`,
      [result.lastInsertRowid]
    );

    db.logActivity('Students', 'Created', `Enrolled ${d.full_name} (${d.roll_number}) in ${dept.code}, Semester ${d.semester}.`);
    res.status(201).json({ student: created, message: 'Student enrolled successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to create student: ${err.message}` });
  }
});

router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const existing = db.get('SELECT * FROM students WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const validated = validateStudentPayload(req.body);
    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }
    const d = validated.data;

    const dept = db.get('SELECT id, code FROM departments WHERE id = ?', [d.department_id]);
    if (!dept) {
      return res.status(404).json({ error: 'Selected department does not exist.' });
    }

    const dupRoll = db.get('SELECT id FROM students WHERE UPPER(roll_number) = ? AND id != ?', [d.roll_number, id]);
    if (dupRoll) {
      return res.status(409).json({ error: `Another student already uses roll number ${d.roll_number}.` });
    }

    const dupEmail = db.get('SELECT id FROM students WHERE LOWER(email) = ? AND id != ?', [d.email, id]);
    if (dupEmail) {
      return res.status(409).json({ error: `Another student already uses email ${d.email}.` });
    }

    db.run(
      `UPDATE students
       SET roll_number = ?, full_name = ?, email = ?, phone = ?, gender = ?, date_of_birth = ?,
           department_id = ?, semester = ?, admission_year = ?, guardian_name = ?, guardian_phone = ?,
           address = ?, status = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [
        d.roll_number,
        d.full_name,
        d.email,
        d.phone,
        d.gender,
        d.date_of_birth,
        d.department_id,
        d.semester,
        d.admission_year,
        d.guardian_name,
        d.guardian_phone,
        d.address,
        d.status,
        id,
      ]
    );

    const updated = db.get(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st JOIN departments d ON d.id = st.department_id
       WHERE st.id = ?`,
      [id]
    );

    db.logActivity('Students', 'Updated', `Updated student record for ${d.full_name} (${d.roll_number}).`);
    res.json({ student: updated, message: 'Student updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to update student: ${err.message}` });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const existing = db.get('SELECT * FROM students WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    db.run('DELETE FROM students WHERE id = ?', [id]);
    db.logActivity('Students', 'Deleted', `Removed student ${existing.full_name} (${existing.roll_number}).`);
    res.json({ message: 'Student deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete student: ${err.message}` });
  }
});

module.exports = router;
