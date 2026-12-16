(function initApp(SSMS) {
  const { escapeHtml, apiRequest, showToast, refreshReferenceData } = SSMS.utils;

  const VIEW_META = {
    dashboard: {
      title: 'Admin Dashboard',
      subtitle: 'Campus overview, real-time academic metrics, and quick actions',
    },
    students: {
      title: 'Student Management',
      subtitle: 'Enroll, search, inspect academic profiles, and manage student records',
    },
    attendance: {
      title: 'Attendance Management',
      subtitle: 'Mark daily/subject rosters, review history, and monitor 75% compliance',
    },
    marks: {
      title: 'Marks & Grade Management',
      subtitle: 'Record evaluations, bulk class scores, and automated grade calculation',
    },
    departments: {
      title: 'Department & Curriculum Management',
      subtitle: 'Manage academic departments, HODs, seat capacity, and subjects',
    },
    reports: {
      title: 'Reports & Printing',
      subtitle: 'Generate official student transcripts, compliance sheets, and printable PDFs',
    },
  };

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.remove('open');
  }

  function openMobileSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.add('open');
  }

  function navigate(viewName, options = {}) {
    if (!VIEW_META[viewName]) return;
    SSMS.state.activeView = viewName;

    document.querySelectorAll('.nav-link[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });

    document.querySelectorAll('.module-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });

    document.getElementById('page-title').textContent = VIEW_META[viewName].title;
    document.getElementById('page-subtitle').textContent = VIEW_META[viewName].subtitle;
    closeMobileSidebar();

    if (!options.skipModuleLoad) {
      if (viewName === 'dashboard') loadDashboard();
      if (viewName === 'students' && SSMS.modules.students) SSMS.modules.students.load();
      if (viewName === 'attendance' && SSMS.modules.attendance) SSMS.modules.attendance.load();
      if (viewName === 'marks' && SSMS.modules.marks) SSMS.modules.marks.load();
      if (viewName === 'departments' && SSMS.modules.departments) SSMS.modules.departments.load();
      if (viewName === 'reports' && SSMS.modules.reports) SSMS.modules.reports.load();
    }
  }

  async function loadDashboard() {
    try {
      const data = await apiRequest('/api/dashboard');
      const { summary, departmentStats, attendanceBreakdown, attendanceTrend, gradeDistribution, topStudents, lowAttendanceAlerts, recentActivity } = data;

      document.getElementById('kpi-total-students').textContent = summary.totalStudents;
      document.getElementById('kpi-students-meta').textContent = `${summary.activeStudents} active • ${summary.graduatedStudents} graduated`;

      document.getElementById('kpi-total-departments').textContent = summary.totalDepartments;
      document.getElementById('kpi-departments-meta').textContent = `${summary.totalSubjects} subjects • ${summary.totalCapacity} total intake`;

      document.getElementById('kpi-attendance-rate').textContent = `${summary.attendanceRate}%`;
      const latestText = summary.latestAttendance && summary.latestAttendance.date
        ? `Latest (${summary.latestAttendance.date}): ${summary.latestAttendance.present}/${summary.latestAttendance.total} present`
        : 'No sessions recorded yet';
      document.getElementById('kpi-attendance-meta').textContent = `${latestText} • ${summary.defaulterCount} alerts`;

      document.getElementById('kpi-average-score').textContent = `${summary.averageScore}%`;
      document.getElementById('kpi-marks-meta').textContent = `Pass rate ${summary.passRate}% across ${summary.totalMarksEntries} evaluations`;

      // Department Bars
      const deptBarsEl = document.getElementById('dash-dept-bars');
      if (departmentStats.length === 0) {
        deptBarsEl.innerHTML = '<div class="empty-state">No departments configured yet.</div>';
      } else {
        deptBarsEl.innerHTML = departmentStats
          .map((d) => {
            const cap = Number(d.intake_capacity) || 1;
            const pct = Math.min(100, Math.round((Number(d.student_count || 0) / cap) * 100));
            return `
              <div>
                <div class="bar-item-head">
                  <span class="bar-item-title">${escapeHtml(d.code)} &mdash; ${escapeHtml(d.name)}</span>
                  <span class="bar-item-value">${escapeHtml(d.student_count)}/${cap} students &bull; Avg ${d.avg_score !== null ? `${escapeHtml(d.avg_score)}%` : 'N/A'}</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width: ${pct}%;"></div></div>
              </div>
            `;
          })
          .join('');
      }

      // Attendance Trend
      const trendEl = document.getElementById('dash-attendance-trend');
      if (attendanceTrend.length === 0) {
        trendEl.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;">No attendance sessions recorded yet.</div>';
      } else {
        trendEl.innerHTML = attendanceTrend
          .map((t) => {
            const label = t.date ? t.date.slice(5) : '';
            return `
              <div class="trend-col" title="${escapeHtml(t.date)}: ${escapeHtml(t.rate)}% (${escapeHtml(t.present)} present, ${escapeHtml(t.absent)} absent)">
                <span class="trend-pct">${escapeHtml(t.rate)}%</span>
                <div class="trend-bar-wrap">
                  <div class="trend-bar-fill" style="height: ${Math.max(4, t.rate)}%;"></div>
                </div>
                <span class="trend-date">${escapeHtml(label)}</span>
              </div>
            `;
          })
          .join('');
      }

      const breakdownMap = Object.fromEntries(attendanceBreakdown.map((b) => [b.status, b.count]));
      document.getElementById('dash-attendance-pills').innerHTML = `
        <span class="badge badge-success">Present: ${escapeHtml(breakdownMap.Present || 0)}</span>
        <span class="badge badge-warning">Late: ${escapeHtml(breakdownMap.Late || 0)}</span>
        <span class="badge badge-purple">Excused: ${escapeHtml(breakdownMap.Excused || 0)}</span>
        <span class="badge badge-danger">Absent: ${escapeHtml(breakdownMap.Absent || 0)}</span>
      `;

      // Grade Distribution
      const gradeEl = document.getElementById('dash-grade-distribution');
      const gradeOrder = ['A+', 'A', 'B+', 'B', 'C', 'D', 'F'];
      const gradeCounts = Object.fromEntries(gradeDistribution.map((g) => [g.grade, g.count]));
      const totalGrades = gradeOrder.reduce((acc, g) => acc + (gradeCounts[g] || 0), 0);

      if (totalGrades === 0) {
        gradeEl.innerHTML = '<div class="empty-state">No exam grades recorded yet.</div>';
      } else {
        gradeEl.innerHTML = gradeOrder
          .map((g) => {
            const count = gradeCounts[g] || 0;
            const pct = Math.round((count / totalGrades) * 100);
            return `
              <div>
                <div class="bar-item-head">
                  <span class="bar-item-title">Grade ${g}</span>
                  <span class="bar-item-value">${count} (${pct}%)</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width: ${pct}%;"></div></div>
              </div>
            `;
          })
          .join('');
      }

      // Top Students Leaderboard
      const topEl = document.getElementById('dash-top-students');
      if (topStudents.length === 0) {
        topEl.innerHTML = '<div class="empty-state">No evaluated student scores yet.</div>';
      } else {
        topEl.innerHTML = topStudents
          .map(
            (st, idx) => `
              <div class="list-row list-row-clickable" data-top-student-id="${st.id}">
                <div class="list-row-left">
                  <span class="rank-circle">#${idx + 1}</span>
                  <div>
                    <div class="list-title">${escapeHtml(st.full_name)}</div>
                    <div class="list-sub">${escapeHtml(st.roll_number)} &bull; ${escapeHtml(st.department_code)} Sem ${escapeHtml(st.semester)}</div>
                  </div>
                </div>
                <span class="badge badge-success">${escapeHtml(st.avg_percentage)}%</span>
              </div>
            `
          )
          .join('');
      }

      // Low Attendance Alerts
      const alertsEl = document.getElementById('dash-low-attendance');
      if (lowAttendanceAlerts.length === 0) {
        alertsEl.innerHTML = '<div class="empty-state">All active students meet the 75% attendance threshold.</div>';
      } else {
        alertsEl.innerHTML = lowAttendanceAlerts
          .map(
            (st) => `
              <div class="list-row list-row-clickable" data-alert-student-id="${st.id}">
                <div>
                  <div class="list-title">${escapeHtml(st.full_name)} (${escapeHtml(st.roll_number)})</div>
                  <div class="list-sub">${escapeHtml(st.department_code)} Sem ${escapeHtml(st.semester)} &bull; Attended ${escapeHtml(st.attended_classes)}/${escapeHtml(st.total_classes)} classes</div>
                </div>
                <span class="badge badge-danger">${escapeHtml(st.attendance_rate)}%</span>
              </div>
            `
          )
          .join('');
      }

      // Recent Activity Log
      const actEl = document.getElementById('dash-activity-log');
      if (recentActivity.length === 0) {
        actEl.innerHTML = '<div class="empty-state">No activity logged yet.</div>';
      } else {
        actEl.innerHTML = recentActivity
          .map(
            (log) => `
              <div class="list-row">
                <div>
                  <div class="list-title">${escapeHtml(log.description)}</div>
                  <div class="list-sub">${escapeHtml(log.module)} &bull; ${escapeHtml(log.created_at)}</div>
                </div>
                <span class="badge badge-purple">${escapeHtml(log.action)}</span>
              </div>
            `
          )
          .join('');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function checkDatabaseHealth() {
    const dot = document.getElementById('db-status-dot');
    const text = document.getElementById('db-status-text');
    try {
      await apiRequest('/api/health');
      dot.classList.remove('offline');
      text.textContent = 'SQLite Connected';
    } catch (_) {
      dot.classList.add('offline');
      text.textContent = 'Server Offline';
    }
  }

  function bindGlobalEvents() {
    document.getElementById('open-sidebar-btn').addEventListener('click', openMobileSidebar);
    document.getElementById('close-sidebar-btn').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    document.querySelectorAll('.nav-link[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-view')));
    });

    document.querySelectorAll('[data-nav-target]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav-target')));
    });

    document.getElementById('topbar-quick-add-student').addEventListener('click', () => {
      if (SSMS.modules.students) SSMS.modules.students.openNewModal();
    });

    document.getElementById('global-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const term = document.getElementById('global-search-input').value.trim();
      navigate('students', { skipModuleLoad: true });
      if (SSMS.modules.students) SSMS.modules.students.setSearchAndLoad(term);
    });

    // Dashboard Quick Actions
    document.getElementById('dash-refresh-btn').addEventListener('click', loadDashboard);
    document.getElementById('qa-enroll-student').addEventListener('click', () => {
      if (SSMS.modules.students) SSMS.modules.students.openNewModal();
    });
    document.getElementById('qa-mark-attendance').addEventListener('click', () => navigate('attendance'));
    document.getElementById('qa-enter-marks').addEventListener('click', () => {
      navigate('marks');
      if (SSMS.modules.marks) SSMS.modules.marks.openNewModal();
    });
    document.getElementById('qa-add-department').addEventListener('click', () => {
      if (SSMS.modules.departments) SSMS.modules.departments.openNewModal();
    });
    document.getElementById('qa-print-reports').addEventListener('click', () => navigate('reports'));

    document.getElementById('dash-view-defaulters-btn').addEventListener('click', () => {
      navigate('attendance', { skipModuleLoad: true });
      if (SSMS.modules.attendance) SSMS.modules.attendance.switchSubtab('defaulters');
    });

    document.getElementById('dash-top-students').addEventListener('click', (e) => {
      const row = e.target.closest('[data-top-student-id]');
      if (!row) return;
      const id = Number(row.getAttribute('data-top-student-id'));
      if (SSMS.modules.students) SSMS.modules.students.viewProfile(id);
    });

    document.getElementById('dash-low-attendance').addEventListener('click', (e) => {
      const row = e.target.closest('[data-alert-student-id]');
      if (!row) return;
      const id = Number(row.getAttribute('data-alert-student-id'));
      if (SSMS.modules.students) SSMS.modules.students.viewProfile(id);
    });
  }

  SSMS.navigate = navigate;
  SSMS.modules.dashboard = { load: loadDashboard };

  document.addEventListener('DOMContentLoaded', async () => {
    bindGlobalEvents();
    if (SSMS.modules.students) SSMS.modules.students.init();
    if (SSMS.modules.attendance) SSMS.modules.attendance.init();
    if (SSMS.modules.marks) SSMS.modules.marks.init();
    if (SSMS.modules.departments) SSMS.modules.departments.init();
    if (SSMS.modules.reports) SSMS.modules.reports.init();

    await checkDatabaseHealth();
    try {
      await refreshReferenceData();
      await loadDashboard();
    } catch (err) {
      showToast(`Unable to load initial data: ${err.message}`, 'error');
    }
  });
})(window.SSMS);
