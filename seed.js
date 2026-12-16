/**
 * Seed initial academic data for the Smart Student Management System
 * when the SQLite database is newly created.
 */
function formatOffsetDate(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function seedDatabase({ run, computeGrade, transaction }) {
  transaction(() => {
    const departments = [
      ['CSE', 'Computer Science & Engineering', 'Dr. Priya Nair', 'cse.hod@smartcampus.edu', '+91-9876501101', 'Block A - Innovation Tower', 2012, 120, 'Focuses on software engineering, distributed systems, and algorithms.'],
      ['AI', 'Artificial Intelligence & Data Science', 'Dr. Ananya Sharma', 'ai.hod@smartcampus.edu', '+91-9876501102', 'Block B - Turing Center', 2020, 90, 'Specializes in machine learning, deep neural networks, and big data analytics.'],
      ['ECE', 'Electronics & Communication Engineering', 'Dr. Rajesh Kulkarni', 'ece.hod@smartcampus.edu', '+91-9876501103', 'Block C - Faraday Wing', 2010, 90, 'Covers VLSI design, embedded computing, signal processing, and IoT systems.'],
      ['IT', 'Information Technology', 'Prof. Meera Deshmukh', 'it.hod@smartcampus.edu', '+91-9876501104', 'Block A - North Annex', 2014, 60, 'Dedicated to enterprise cloud computing, cybersecurity, and web architectures.'],
      ['ME', 'Mechanical Engineering', 'Dr. Vikram Rathore', 'me.hod@smartcampus.edu', '+91-9876501105', 'Block D - Workshop Complex', 2009, 60, 'Focuses on robotics, CAD/CAM manufacturing, and thermal engineering.'],
    ];

    const deptIds = {};
    for (const dept of departments) {
      const res = run(
        `INSERT INTO departments (code, name, hod_name, email, phone, building, established_year, intake_capacity, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        dept,
        { skipSave: true }
      );
      deptIds[dept[0]] = res.lastInsertRowid;
    }

    const subjects = [
      // CSE
      ['CSE', 'CS701', 'Distributed Cloud Systems', 7, 4, 100],
      ['CSE', 'CS702', 'Software Architecture & Testing', 7, 4, 100],
      ['CSE', 'CS501', 'Database Management Systems', 5, 4, 100],
      ['CSE', 'CS502', 'Operating Systems', 5, 4, 100],
      // AI
      ['AI', 'AI701', 'Deep Learning & Transformers', 7, 4, 100],
      ['AI', 'AI702', 'Big Data Analytics', 7, 4, 100],
      ['AI', 'AI501', 'Machine Learning Foundations', 5, 4, 100],
      // ECE
      ['ECE', 'EC701', 'VLSI Chip Design', 7, 4, 100],
      ['ECE', 'EC501', 'Digital Signal Processing', 5, 4, 100],
      ['ECE', 'EC502', 'Embedded Systems & IoT', 5, 4, 100],
      // IT
      ['IT', 'IT701', 'Full-Stack Web Engineering', 7, 4, 100],
      ['IT', 'IT501', 'Network & Cloud Security', 5, 4, 100],
      // ME
      ['ME', 'ME701', 'Industrial Robotics', 7, 4, 100],
      ['ME', 'ME501', 'CAD/CAM & Automation', 5, 4, 100],
    ];

    const subjectIds = {};
    for (const [deptCode, code, name, semester, credits, maxMarks] of subjects) {
      const res = run(
        `INSERT INTO subjects (department_id, code, name, semester, credits, max_marks)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [deptIds[deptCode], code, name, semester, credits, maxMarks],
        { skipSave: true }
      );
      subjectIds[code] = { id: res.lastInsertRowid, semester, maxMarks, deptCode };
    }

    const students = [
      ['CSE2023001', 'Aarav Mehta', 'aarav.mehta@smartcampus.edu', '+91-9811200101', 'Male', '2004-03-14', 'CSE', 7, 2023, 'Sanjay Mehta', '+91-9811200901', '14 Park Avenue, Pune', 'Active'],
      ['CSE2023002', 'Diya Verma', 'diya.verma@smartcampus.edu', '+91-9811200102', 'Female', '2004-08-22', 'CSE', 7, 2023, 'Ritu Verma', '+91-9811200902', '28 Lotus Enclave, Pune', 'Active'],
      ['CSE2024003', 'Rohan Kapoor', 'rohan.kapoor@smartcampus.edu', '+91-9811200103', 'Male', '2005-01-11', 'CSE', 5, 2024, 'Alok Kapoor', '+91-9811200903', '9 Green Heights, Mumbai', 'Active'],
      ['CSE2024004', 'Sneha Iyer', 'sneha.iyer@smartcampus.edu', '+91-9811200104', 'Female', '2005-06-05', 'CSE', 5, 2024, 'Ramesh Iyer', '+91-9811200904', '42 Lakeview Road, Pune', 'Active'],
      ['AI2023001', 'Kabir Malhotra', 'kabir.malhotra@smartcampus.edu', '+91-9811200105', 'Male', '2004-11-19', 'AI', 7, 2023, 'Neha Malhotra', '+91-9811200905', '77 Horizon Residency, Pune', 'Active'],
      ['AI2023002', 'Ishita Banerjee', 'ishita.banerjee@smartcampus.edu', '+91-9811200106', 'Female', '2004-04-27', 'AI', 7, 2023, 'Subhash Banerjee', '+91-9811200906', '19 Maple Street, Kolkata', 'Active'],
      ['AI2024003', 'Vivaan Joshi', 'vivaan.joshi@smartcampus.edu', '+91-9811200107', 'Male', '2005-09-12', 'AI', 5, 2024, 'Kiran Joshi', '+91-9811200907', '5 Oakwood Colony, Pune', 'Active'],
      ['ECE2023001', 'Anika Reddy', 'anika.reddy@smartcampus.edu', '+91-9811200108', 'Female', '2004-02-08', 'ECE', 7, 2023, 'Prakash Reddy', '+91-9811200908', '88 Jubilee Hills, Hyderabad', 'Active'],
      ['ECE2024002', 'Aditya Kulkarni', 'aditya.kulkarni@smartcampus.edu', '+91-9811200109', 'Male', '2005-05-30', 'ECE', 5, 2024, 'Sunita Kulkarni', '+91-9811200909', '31 Shivaji Nagar, Pune', 'Active'],
      ['ECE2024003', 'Tanvi Gokhale', 'tanvi.gokhale@smartcampus.edu', '+91-9811200110', 'Female', '2005-12-03', 'ECE', 5, 2024, 'Mahesh Gokhale', '+91-9811200910', '12 Deccan Gymkhana, Pune', 'Active'],
      ['IT2023001', 'Arjun Nair', 'arjun.nair@smartcampus.edu', '+91-9811200111', 'Male', '2004-07-17', 'IT', 7, 2023, 'Deepak Nair', '+91-9811200911', '64 Marine Drive, Kochi', 'Active'],
      ['IT2024002', 'Meera Pillai', 'meera.pillai@smartcampus.edu', '+91-9811200112', 'Female', '2005-03-21', 'IT', 5, 2024, 'Lakshmi Pillai', '+91-9811200912', '23 Viman Nagar, Pune', 'Active'],
      ['ME2023001', 'Siddharth Rao', 'siddharth.rao@smartcampus.edu', '+91-9811200113', 'Male', '2004-10-09', 'ME', 7, 2023, 'Venkat Rao', '+91-9811200913', '17 Kothrud, Pune', 'Active'],
      ['ME2024002', 'Nandini Singh', 'nandini.singh@smartcampus.edu', '+91-9811200114', 'Female', '2005-08-14', 'ME', 5, 2024, 'Rajeev Singh', '+91-9811200914', '81 Gomti Nagar, Lucknow', 'Active'],
      ['CSE2022099', 'Karan Bhatia', 'karan.bhatia@smartcampus.edu', '+91-9811200115', 'Male', '2003-01-25', 'CSE', 8, 2022, 'Harish Bhatia', '+91-9811200915', '104 Aundh, Pune', 'Graduated'],
    ];

    const studentIds = {};
    for (const st of students) {
      const [
        roll, name, email, phone, gender, dob, deptCode, sem, admYear, gName, gPhone, addr, status,
      ] = st;
      const res = run(
        `INSERT INTO students (
          roll_number, full_name, email, phone, gender, date_of_birth,
          department_id, semester, admission_year, guardian_name, guardian_phone, address, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [roll, name, email, phone, gender, dob, deptIds[deptCode], sem, admYear, gName, gPhone, addr, status],
        { skipSave: true }
      );
      studentIds[roll] = { id: res.lastInsertRowid, deptCode, sem, status };
    }

    // Seed 8 recent days of attendance for active students
    const primarySubjectByDeptSem = {
      'CSE-7': 'CS701',
      'CSE-5': 'CS501',
      'AI-7': 'AI701',
      'AI-5': 'AI501',
      'ECE-7': 'EC701',
      'ECE-5': 'EC501',
      'IT-7': 'IT701',
      'IT-5': 'IT501',
      'ME-7': 'ME701',
      'ME-5': 'ME501',
    };

    const lowAttendanceRolls = new Set(['CSE2024003', 'ME2023001']);
    const dates = [0, 1, 2, 3, 4, 5, 6, 7].map((d) => formatOffsetDate(d));

    for (const [roll, info] of Object.entries(studentIds)) {
      if (info.status !== 'Active') continue;
      const subjCode = primarySubjectByDeptSem[`${info.deptCode}-${info.sem}`];
      const subjId = subjCode ? subjectIds[subjCode].id : null;

      dates.forEach((dateStr, idx) => {
        let status = 'Present';
        let remarks = '';
        if (lowAttendanceRolls.has(roll)) {
          status = idx % 2 === 0 ? 'Absent' : idx === 1 ? 'Late' : 'Present';
          if (status === 'Absent') remarks = 'Unexcused absence';
        } else if (roll === 'ECE2024002' && idx === 3) {
          status = 'Late';
          remarks = 'Arrived 10 mins late';
        } else if (roll === 'AI2024003' && idx === 5) {
          status = 'Excused';
          remarks = 'Hackathon participation';
        } else if ((idx + info.id) % 11 === 0) {
          status = 'Absent';
          remarks = 'Medical leave';
        }

        run(
          `INSERT INTO attendance (student_id, subject_id, attendance_date, status, remarks)
           VALUES (?, ?, ?, ?, ?)`,
          [info.id, subjId, dateStr, status, remarks],
          { skipSave: true }
        );
      });
    }

    // Seed marks for every active student and graduated alumnus
    const marksSeed = [
      ['CSE2023001', 'CS701', 7, 'Final Exam', 92, 100, 'Outstanding project implementation'],
      ['CSE2023001', 'CS702', 7, 'Final Exam', 88, 100, 'Strong test coverage'],
      ['CSE2023002', 'CS701', 7, 'Final Exam', 95, 100, 'Top scorer in Distributed Systems'],
      ['CSE2023002', 'CS702', 7, 'Final Exam', 91, 100, 'Excellent architecture design'],
      ['CSE2024003', 'CS501', 5, 'Mid-Term', 54, 100, 'Needs improvement in query tuning'],
      ['CSE2024003', 'CS502', 5, 'Mid-Term', 48, 100, 'Borderline synchronization lab'],
      ['CSE2024004', 'CS501', 5, 'Mid-Term', 84, 100, 'Clean normalization work'],
      ['CSE2024004', 'CS502', 5, 'Mid-Term', 79, 100, 'Good scheduling algorithms'],
      ['AI2023001', 'AI701', 7, 'Final Exam', 94, 100, 'Published transformer benchmark'],
      ['AI2023001', 'AI702', 7, 'Final Exam', 86, 100, 'Solid Spark pipeline'],
      ['AI2023002', 'AI701', 7, 'Final Exam', 89, 100, 'High accuracy vision model'],
      ['AI2023002', 'AI702', 7, 'Final Exam', 90, 100, 'Clean visualization dashboard'],
      ['AI2024003', 'AI501', 5, 'Internal 1', 38, 50, 'Strong linear algebra quiz'],
      ['ECE2023001', 'EC701', 7, 'Final Exam', 83, 100, 'Verified CMOS layout'],
      ['ECE2024002', 'EC501', 5, 'Mid-Term', 74, 100, 'Accurate FFT analysis'],
      ['ECE2024002', 'EC502', 5, 'Practical', 44, 50, 'Working STM32 sensor node'],
      ['ECE2024003', 'EC501', 5, 'Mid-Term', 81, 100, 'Clear filter design'],
      ['IT2023001', 'IT701', 7, 'Final Exam', 87, 100, 'Responsive REST application'],
      ['IT2024002', 'IT501', 5, 'Mid-Term', 76, 100, 'Strong firewall lab'],
      ['ME2023001', 'ME701', 7, 'Final Exam', 34, 100, 'Re-appear required for kinematics'],
      ['ME2024002', 'ME501', 5, 'Mid-Term', 68, 100, 'Good CNC toolpath simulation'],
      ['CSE2022099', 'CS701', 7, 'Final Exam', 85, 100, 'Completed final honors project'],
    ];

    for (const [roll, subjCode, sem, examType, obtained, maxMarks, remarks] of marksSeed) {
      const { grade } = computeGrade(obtained, maxMarks);
      run(
        `INSERT INTO marks (student_id, subject_id, semester, exam_type, marks_obtained, max_marks, grade, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [studentIds[roll].id, subjectIds[subjCode].id, sem, examType, obtained, maxMarks, grade, remarks],
        { skipSave: true }
      );
    }

    const logs = [
      ['System', 'Initialized', 'SQLite database initialized with sample departments, students, subjects, attendance, and marks.'],
      ['Attendance', 'Bulk Saved', 'Recent daily roll call recorded across active academic departments.'],
      ['Marks', 'Updated', 'Semester 5 & 7 internal and final exam scores synchronized.'],
    ];

    for (const [mod, action, desc] of logs) {
      run(
        'INSERT INTO activity_logs (module, action, description) VALUES (?, ?, ?)',
        [mod, action, desc],
        { skipSave: true }
      );
    }
  });
}

module.exports = { seedDatabase };
