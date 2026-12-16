const path = require('path');
const express = require('express');
const { initDatabase, getDbPath } = require('./src/db/database');

const dashboardRoutes = require('./src/routes/dashboard');
const departmentRoutes = require('./src/routes/departments');
const subjectRoutes = require('./src/routes/subjects');
const studentRoutes = require('./src/routes/students');
const attendanceRoutes = require('./src/routes/attendance');
const marksRoutes = require('./src/routes/marks');
const reportRoutes = require('./src/routes/reports');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Smart Student Management System',
    database: 'SQLite (sql.js)',
    dbPath: getDbPath(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/dashboard', dashboardRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/marks', marksRoutes);
app.use('/api/reports', reportRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Requested API endpoint does not exist.' });
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: err.message || 'Internal server error.' });
});

async function startServer() {
  try {
    const { DB_PATH } = await initDatabase();
    app.listen(PORT, () => {
      console.log(`Smart Student Management System running at http://localhost:${PORT}`);
      console.log(`SQLite database persisted at ${DB_PATH}`);
    });
  } catch (err) {
    console.error('Failed to initialize Smart Student Management System:', err);
    process.exit(1);
  }
}

startServer();
