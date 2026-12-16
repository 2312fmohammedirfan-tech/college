const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/', (req, res) => {
  try {
    const studentCounts = db.get(`
      SELECT
        COUNT(*) AS totalStudents,
        SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeStudents,
        SUM(CASE WHEN status = 'Graduated' THEN 1 ELSE 0 END) AS graduatedStudents,
        SUM(CASE WHEN status IN ('Inactive', 'Suspended') THEN 1 ELSE 0 END) AS otherStudents
      FROM students
    `);

    const deptCounts = db.get(`
      SELECT
        COUNT(*) AS totalDepartments,
        COALESCE(SUM(intake_capacity), 0) AS totalCapacity
      FROM departments
    `);

    const subjectCountRow = db.get('SELECT COUNT(*) AS totalSubjects FROM subjects');

    const attendanceOverall = db.get(`
      SELECT
        COUNT(*) AS totalRecords,
        SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attendedRecords
      FROM attendance
    `);

    const latestAttendanceDateRow = db.get(`
      SELECT MAX(attendance_date) AS latestDate FROM attendance
    `);
    const latestDate = latestAttendanceDateRow ? latestAttendanceDateRow.latestDate : null;

    let latestAttendanceSummary = { date: latestDate, total: 0, present: 0 };
    if (latestDate) {
      const latestStats = db.get(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS present
         FROM attendance
         WHERE attendance_date = ?`,
        [latestDate]
      );
      latestAttendanceSummary = {
        date: latestDate,
        total: latestStats ? latestStats.total || 0 : 0,
        present: latestStats ? latestStats.present || 0 : 0,
      };
    }

    const marksOverall = db.get(`
      SELECT
        COUNT(*) AS totalEntries,
        ROUND(AVG((marks_obtained * 100.0) / max_marks), 1) AS averageScore,
        ROUND(
          (SUM(CASE WHEN (marks_obtained * 100.0) / max_marks >= 40 THEN 1 ELSE 0 END) * 100.0) /
          NULLIF(COUNT(*), 0),
          1
        ) AS passRate
      FROM marks
    `);

    const departmentStats = db.all(`
      SELECT
        d.id,
        d.code,
        d.name,
        d.hod_name,
        d.intake_capacity,
        COALESCE(st.student_count, 0) AS student_count,
        COALESCE(sub.subject_count, 0) AS subject_count,
        mk.avg_score
      FROM departments d
      LEFT JOIN (
        SELECT department_id, COUNT(*) AS student_count
        FROM students
        WHERE status = 'Active'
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
          ROUND(AVG((m.marks_obtained * 100.0) / m.max_marks), 1) AS avg_score
        FROM marks m
        JOIN students s2 ON s2.id = m.student_id
        WHERE s2.status = 'Active'
        GROUP BY s2.department_id
      ) mk ON mk.department_id = d.id
      ORDER BY student_count DESC, d.name ASC
    `);

    const attendanceBreakdown = db.all(`
      SELECT status, COUNT(*) AS count
      FROM attendance
      GROUP BY status
    `);

    const attendanceTrend = db.all(`
      SELECT
        attendance_date AS date,
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) AS late,
        SUM(CASE WHEN status = 'Excused' THEN 1 ELSE 0 END) AS excused,
        ROUND(
          (SUM(CASE WHEN status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) * 100.0) /
          NULLIF(COUNT(*), 0),
          1
        ) AS rate
      FROM attendance
      GROUP BY attendance_date
      ORDER BY attendance_date DESC
      LIMIT 7
    `).reverse();

    const gradeDistribution = db.all(`
      SELECT grade, COUNT(*) AS count
      FROM marks
      GROUP BY grade
    `);

    const topStudents = db.all(`
      SELECT
        st.id,
        st.roll_number,
        st.full_name,
        st.semester,
        d.code AS department_code,
        COUNT(m.id) AS exam_count,
        ROUND(AVG((m.marks_obtained * 100.0) / m.max_marks), 1) AS avg_percentage
      FROM students st
      JOIN departments d ON d.id = st.department_id
      JOIN marks m ON m.student_id = st.id
      WHERE st.status = 'Active'
      GROUP BY st.id
      HAVING exam_count > 0
      ORDER BY avg_percentage DESC, st.full_name ASC
      LIMIT 5
    `);

    const lowAttendanceAlerts = db.all(`
      SELECT
        st.id,
        st.roll_number,
        st.full_name,
        st.semester,
        d.code AS department_code,
        COUNT(a.id) AS total_classes,
        SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) AS attended_classes,
        ROUND(
          (SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) * 100.0) /
          NULLIF(COUNT(a.id), 0),
          1
        ) AS attendance_rate
      FROM students st
      JOIN departments d ON d.id = st.department_id
      JOIN attendance a ON a.student_id = st.id
      WHERE st.status = 'Active'
      GROUP BY st.id
      HAVING total_classes > 0 AND attendance_rate < 75
      ORDER BY attendance_rate ASC, st.full_name ASC
    `);

    const recentActivity = db.all(`
      SELECT id, module, action, description, created_at
      FROM activity_logs
      ORDER BY id DESC
      LIMIT 8
    `);

    const totalAtt = attendanceOverall ? attendanceOverall.totalRecords || 0 : 0;
    const attendedAtt = attendanceOverall ? attendanceOverall.attendedRecords || 0 : 0;
    const attendanceRate = totalAtt > 0 ? Math.round((attendedAtt / totalAtt) * 1000) / 10 : 0;

    res.json({
      summary: {
        totalStudents: studentCounts ? studentCounts.totalStudents || 0 : 0,
        activeStudents: studentCounts ? studentCounts.activeStudents || 0 : 0,
        graduatedStudents: studentCounts ? studentCounts.graduatedStudents || 0 : 0,
        otherStudents: studentCounts ? studentCounts.otherStudents || 0 : 0,
        totalDepartments: deptCounts ? deptCounts.totalDepartments || 0 : 0,
        totalCapacity: deptCounts ? deptCounts.totalCapacity || 0 : 0,
        totalSubjects: subjectCountRow ? subjectCountRow.totalSubjects || 0 : 0,
        attendanceRate,
        latestAttendance: latestAttendanceSummary,
        averageScore: marksOverall && marksOverall.averageScore !== null ? marksOverall.averageScore : 0,
        passRate: marksOverall && marksOverall.passRate !== null ? marksOverall.passRate : 0,
        totalMarksEntries: marksOverall ? marksOverall.totalEntries || 0 : 0,
        defaulterCount: lowAttendanceAlerts.length,
      },
      departmentStats,
      attendanceBreakdown,
      attendanceTrend,
      gradeDistribution,
      topStudents,
      lowAttendanceAlerts,
      recentActivity,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to load dashboard data: ${err.message}` });
  }
});

module.exports = router;
