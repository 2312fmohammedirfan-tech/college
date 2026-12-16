const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/transcript/:studentId', (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const student = db.get(
      `SELECT st.*, d.code AS department_code, d.name AS department_name, d.hod_name, d.building
       FROM students st
       JOIN departments d ON d.id = st.department_id
       WHERE st.id = ?`,
      [studentId]
    );
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const attendance = db.get(
      `SELECT
        COUNT(*) AS total_classes,
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) AS late_count,
        SUM(CASE WHEN status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
        SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attended_count
      FROM attendance
      WHERE student_id = ?`,
      [studentId]
    );

    const marks = db.all(
      `SELECT
        m.*,
        s.code AS subject_code,
        s.name AS subject_name,
        s.credits,
        ROUND((m.marks_obtained * 100.0) / m.max_marks, 1) AS percentage,
        CASE WHEN (m.marks_obtained * 100.0) / m.max_marks >= 40 THEN 'Pass' ELSE 'Fail' END AS result_status
      FROM marks m
      JOIN subjects s ON s.id = m.subject_id
      WHERE m.student_id = ?
      ORDER BY m.semester ASC, s.code ASC, m.exam_type ASC`,
      [studentId]
    );

    const totalObtained = marks.reduce((sum, m) => sum + Number(m.marks_obtained), 0);
    const totalMax = marks.reduce((sum, m) => sum + Number(m.max_marks), 0);
    const overallPercentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
    const { grade: overallGrade } = db.computeGrade(totalObtained, totalMax || 100);
    const hasFailed = marks.some((m) => m.result_status === 'Fail');

    const totalAtt = attendance ? attendance.total_classes || 0 : 0;
    const attendedAtt = attendance ? attendance.attended_count || 0 : 0;
    const attendanceRate = totalAtt > 0 ? Math.round((attendedAtt / totalAtt) * 1000) / 10 : 0;

    res.json({
      generatedAt: new Date().toISOString(),
      student,
      attendance: {
        totalClasses: totalAtt,
        present: attendance ? attendance.present_count || 0 : 0,
        absent: attendance ? attendance.absent_count || 0 : 0,
        late: attendance ? attendance.late_count || 0 : 0,
        excused: attendance ? attendance.excused_count || 0 : 0,
        attended: attendedAtt,
        rate: attendanceRate,
      },
      marks,
      totals: {
        examCount: marks.length,
        totalObtained: Math.round(totalObtained * 100) / 100,
        totalMax: Math.round(totalMax * 100) / 100,
        overallPercentage,
        cgpa: marks.length > 0 ? Math.round((overallPercentage / 10) * 100) / 100 : 0,
        overallGrade: marks.length > 0 ? overallGrade : 'N/A',
        resultStatus: marks.length === 0 ? 'Pending' : hasFailed ? 'Compartment / Fail' : 'Pass',
      },
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to generate transcript report: ${err.message}` });
  }
});

router.get('/department', (req, res) => {
  try {
    const { department_id } = req.query;
    const params = [];
    let where = '';
    if (department_id) {
      where = 'WHERE d.id = ?';
      params.push(Number(department_id));
    }

    const rows = db.all(
      `SELECT
        d.id,
        d.code,
        d.name,
        d.hod_name,
        d.building,
        d.intake_capacity,
        COALESCE(st.total_students, 0) AS total_students,
        COALESCE(st.active_students, 0) AS active_students,
        COALESCE(st.graduated_students, 0) AS graduated_students,
        COALESCE(st.male_students, 0) AS male_students,
        COALESCE(st.female_students, 0) AS female_students,
        COALESCE(sub.subject_count, 0) AS subject_count,
        att.attendance_rate,
        mk.avg_score,
        mk.pass_rate
      FROM departments d
      LEFT JOIN (
        SELECT
          department_id,
          COUNT(*) AS total_students,
          SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active_students,
          SUM(CASE WHEN status = 'Graduated' THEN 1 ELSE 0 END) AS graduated_students,
          SUM(CASE WHEN gender = 'Male' THEN 1 ELSE 0 END) AS male_students,
          SUM(CASE WHEN gender = 'Female' THEN 1 ELSE 0 END) AS female_students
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
          ROUND(
            (SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) * 100.0) /
            NULLIF(COUNT(a.id), 0),
            1
          ) AS attendance_rate
        FROM attendance a
        JOIN students s2 ON s2.id = a.student_id
        GROUP BY s2.department_id
      ) att ON att.department_id = d.id
      LEFT JOIN (
        SELECT
          s3.department_id,
          ROUND(AVG((m.marks_obtained * 100.0) / m.max_marks), 1) AS avg_score,
          ROUND(
            (SUM(CASE WHEN (m.marks_obtained * 100.0) / m.max_marks >= 40 THEN 1 ELSE 0 END) * 100.0) /
            NULLIF(COUNT(m.id), 0),
            1
          ) AS pass_rate
        FROM marks m
        JOIN students s3 ON s3.id = m.student_id
        GROUP BY s3.department_id
      ) mk ON mk.department_id = d.id
      ${where}
      ORDER BY d.name ASC`,
      params
    );

    res.json({ generatedAt: new Date().toISOString(), rows });
  } catch (err) {
    res.status(500).json({ error: `Failed to generate department report: ${err.message}` });
  }
});

router.get('/attendance', (req, res) => {
  try {
    const { from, to, department_id, semester } = req.query;
    const studentConditions = [];
    const studentParams = [];
    const dateConditions = [];
    const dateParams = [];

    if (department_id) {
      studentConditions.push('st.department_id = ?');
      studentParams.push(Number(department_id));
    }
    if (semester) {
      studentConditions.push('st.semester = ?');
      studentParams.push(Number(semester));
    }
    if (from) {
      dateConditions.push('a.attendance_date >= ?');
      dateParams.push(String(from));
    }
    if (to) {
      dateConditions.push('a.attendance_date <= ?');
      dateParams.push(String(to));
    }

    const joinFilter = dateConditions.length > 0 ? `AND ${dateConditions.join(' AND ')}` : '';
    const where = studentConditions.length > 0 ? `WHERE ${studentConditions.join(' AND ')}` : '';

    const rows = db.all(
      `SELECT
        st.id,
        st.roll_number,
        st.full_name,
        st.semester,
        st.status AS student_status,
        d.code AS department_code,
        d.name AS department_name,
        COUNT(a.id) AS total_classes,
        SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late_count,
        SUM(CASE WHEN a.status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
        CASE
          WHEN COUNT(a.id) > 0
          THEN ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) * 100.0) / COUNT(a.id), 1)
          ELSE 0
        END AS attendance_percentage
      FROM students st
      JOIN departments d ON d.id = st.department_id
      LEFT JOIN attendance a ON a.student_id = st.id ${joinFilter}
      ${where}
      GROUP BY st.id
      ORDER BY d.code ASC, st.semester ASC, st.roll_number ASC`,
      [...dateParams, ...studentParams]
    );

    const formatted = rows.map((row) => ({
      ...row,
      eligibility: row.total_classes === 0
        ? 'No Records'
        : row.attendance_percentage >= 75
          ? 'Eligible (>=75%)'
          : 'Shortage (<75%)',
    }));

    res.json({ generatedAt: new Date().toISOString(), rows: formatted });
  } catch (err) {
    res.status(500).json({ error: `Failed to generate attendance report: ${err.message}` });
  }
});

router.get('/marks', (req, res) => {
  try {
    const { department_id, semester, subject_id, exam_type } = req.query;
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

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db.all(
      `SELECT
        st.roll_number,
        st.full_name,
        d.code AS department_code,
        m.semester,
        s.code AS subject_code,
        s.name AS subject_name,
        m.exam_type,
        m.marks_obtained,
        m.max_marks,
        ROUND((m.marks_obtained * 100.0) / m.max_marks, 1) AS percentage,
        m.grade,
        CASE WHEN (m.marks_obtained * 100.0) / m.max_marks >= 40 THEN 'Pass' ELSE 'Fail' END AS result_status
      FROM marks m
      JOIN students st ON st.id = m.student_id
      JOIN departments d ON d.id = st.department_id
      JOIN subjects s ON s.id = m.subject_id
      ${where}
      ORDER BY percentage DESC, st.roll_number ASC`,
      params
    );

    const ranked = rows.map((row, index) => ({
      rank: index + 1,
      ...row,
    }));

    res.json({ generatedAt: new Date().toISOString(), rows: ranked });
  } catch (err) {
    res.status(500).json({ error: `Failed to generate marks report: ${err.message}` });
  }
});

module.exports = router;
