window.SSMS = {
  state: {
    departments: [],
    subjects: [],
    students: [],
    activeView: 'dashboard',
    confirmCallback: null,
  },
  modules: {},
};

(function initCore(SSMS) {
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async function apiRequest(url, options = {}) {
    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };

    const response = await fetch(url, config);
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : { error: await response.text() };

    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    return data;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div>${escapeHtml(message)}</div>
      <button class="toast-close" type="button" aria-label="Dismiss">&times;</button>
    `;

    const closeBtn = toast.querySelector('.toast-close');
    const removeToast = () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    closeBtn.addEventListener('click', removeToast);
    container.appendChild(toast);
    setTimeout(removeToast, 4200);
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function confirmAction({ title = 'Confirm Action', message, confirmText = 'Delete', onConfirm }) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    const btn = document.getElementById('confirm-proceed-btn');
    btn.textContent = confirmText;
    SSMS.state.confirmCallback = onConfirm;
    openModal('confirm-modal');
  }

  function computeClientGrade(obtained, max) {
    const obs = Number(obtained);
    const m = Number(max);
    if (!Number.isFinite(obs) || !Number.isFinite(m) || m <= 0 || obs < 0) {
      return null;
    }
    const pct = Math.round((obs / m) * 1000) / 10;
    let grade = 'F';
    if (pct >= 90) grade = 'A+';
    else if (pct >= 80) grade = 'A';
    else if (pct >= 70) grade = 'B+';
    else if (pct >= 60) grade = 'B';
    else if (pct >= 50) grade = 'C';
    else if (pct >= 40) grade = 'D';
    return { percentage: pct, grade, pass: pct >= 40 };
  }

  function badgeForStatus(status) {
    const map = {
      Active: 'badge-success',
      Present: 'badge-success',
      Pass: 'badge-success',
      Graduated: 'badge-purple',
      Excused: 'badge-purple',
      Late: 'badge-warning',
      Inactive: 'badge-muted',
      Suspended: 'badge-danger',
      Absent: 'badge-danger',
      Fail: 'badge-danger',
    };
    const cls = map[status] || 'badge-info';
    return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
  }

  function badgeForGrade(grade) {
    if (grade === 'A+' || grade === 'A') return `<span class="badge badge-success">${escapeHtml(grade)}</span>`;
    if (grade === 'B+' || grade === 'B') return `<span class="badge badge-purple">${escapeHtml(grade)}</span>`;
    if (grade === 'C' || grade === 'D') return `<span class="badge badge-warning">${escapeHtml(grade)}</span>`;
    if (grade === 'F') return `<span class="badge badge-danger">${escapeHtml(grade)}</span>`;
    return `<span class="badge badge-muted">${escapeHtml(grade || 'N/A')}</span>`;
  }

  function populateSelect(selectEl, items, { valueKey = 'id', labelFn, emptyLabel = null, preserveValue = true } = {}) {
    if (!selectEl) return;
    const prev = preserveValue ? selectEl.value : '';
    const options = [];
    if (emptyLabel !== null) {
      options.push(`<option value="">${escapeHtml(emptyLabel)}</option>`);
    }
    for (const item of items) {
      const val = escapeHtml(item[valueKey]);
      const label = escapeHtml(labelFn ? labelFn(item) : item.name);
      options.push(`<option value="${val}">${label}</option>`);
    }
    selectEl.innerHTML = options.join('');
    if (preserveValue && prev && Array.from(selectEl.options).some((o) => o.value === prev)) {
      selectEl.value = prev;
    }
  }

  function downloadCsv(filename, headers, rows) {
    const escapeCell = (cell) => {
      const str = cell === null || cell === undefined ? '' : String(cell);
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [headers.map(escapeCell).join(',')];
    for (const row of rows) {
      lines.push(row.map(escapeCell).join(','));
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function refreshReferenceData() {
    const [deptRes, subjRes, stuRes] = await Promise.all([
      apiRequest('/api/departments'),
      apiRequest('/api/subjects'),
      apiRequest('/api/students'),
    ]);
    SSMS.state.departments = deptRes.departments || [];
    SSMS.state.subjects = subjRes.subjects || [];
    SSMS.state.students = stuRes.students || [];
    syncSharedDropdowns();
  }

  function syncSharedDropdowns() {
    const depts = SSMS.state.departments;
    const deptLabel = (d) => `${d.code} - ${d.name}`;

    const filterDeptSelectors = [
      ['student-filter-dept', 'All Departments'],
      ['att-dept', 'All Departments'],
      ['att-hist-dept', 'All Departments'],
      ['att-def-dept', 'All Departments'],
      ['marks-filter-dept', 'All Departments'],
      ['subj-filter-dept', 'All Departments'],
    ];

    for (const [id, emptyLabel] of filterDeptSelectors) {
      populateSelect(document.getElementById(id), depts, { labelFn: deptLabel, emptyLabel });
    }

    const requiredDeptSelectors = ['st-dept', 'subj-dept', 'bulk-marks-dept'];
    for (const id of requiredDeptSelectors) {
      populateSelect(document.getElementById(id), depts, { labelFn: deptLabel, emptyLabel: null });
    }

    // Subjects filters
    const subjectLabel = (s) => `${s.code} - ${s.name} (Sem ${s.semester})`;
    populateSelect(document.getElementById('marks-filter-subject'), SSMS.state.subjects, {
      labelFn: subjectLabel,
      emptyLabel: 'All Subjects',
    });
    populateSelect(document.getElementById('mk-subject'), SSMS.state.subjects, {
      labelFn: (s) => `${s.department_code} | ${s.code} - ${s.name} (Sem ${s.semester})`,
      emptyLabel: null,
    });

    // Students dropdown in Marks modal
    populateSelect(document.getElementById('mk-student'), SSMS.state.students, {
      labelFn: (s) => `${s.roll_number} - ${s.full_name} (${s.department_code}, Sem ${s.semester})`,
      emptyLabel: null,
    });

    if (SSMS.modules.attendance && SSMS.modules.attendance.syncSubjects) {
      SSMS.modules.attendance.syncSubjects();
    }
    if (SSMS.modules.marks && SSMS.modules.marks.syncBulkSubjects) {
      SSMS.modules.marks.syncBulkSubjects();
    }
    if (SSMS.modules.reports && SSMS.modules.reports.syncOptions) {
      SSMS.modules.reports.syncOptions();
    }
  }

  // Global modal close handlers
  document.addEventListener('click', (e) => {
    const closeTarget = e.target.closest('[data-close-modal]');
    if (closeTarget) {
      closeModal(closeTarget.getAttribute('data-close-modal'));
      return;
    }
    if (e.target.classList.contains('modal-backdrop') && e.target.id) {
      closeModal(e.target.id);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
    }
  });

  document.getElementById('confirm-proceed-btn').addEventListener('click', async () => {
    const cb = SSMS.state.confirmCallback;
    closeModal('confirm-modal');
    SSMS.state.confirmCallback = null;
    if (typeof cb === 'function') {
      await cb();
    }
  });

  SSMS.utils = {
    escapeHtml,
    todayIso,
    apiRequest,
    showToast,
    openModal,
    closeModal,
    confirmAction,
    computeClientGrade,
    badgeForStatus,
    badgeForGrade,
    populateSelect,
    downloadCsv,
    refreshReferenceData,
    syncSharedDropdowns,
  };
})(window.SSMS);
