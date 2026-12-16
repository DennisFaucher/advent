const express = require('express');
const session = require('express-session');
const multer = require('multer');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const app = express();
const port = Number(process.env.PORT || 3000);
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const photoDir = path.join(dataDir, 'photos');
const configFile = path.join(dataDir, 'calendar.json');
const names = ['Dennis', 'Christine', 'Gabriel', 'Chloe', 'Marielle'];
const zones = { Dennis: 'America/New_York', Christine: 'America/New_York', Gabriel: 'America/New_York', Chloe: 'Europe/London', Marielle: 'Europe/London' };
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 }, fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) });

function loadEnv(file) {
  try {
    for (const line of require('fs').readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && !Object.hasOwn(process.env, match[1])) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {}
}
loadEnv(path.join(__dirname, '.env'));
const adminPassword = process.env.ADMIN_PASSWORD || '';

async function readCalendar() {
  try {
    const data = JSON.parse(await fs.readFile(configFile, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch { return {}; }
}
async function writeCalendar(data) {
  await fs.mkdir(dataDir, { recursive: true });
  const temp = `${configFile}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await fs.rename(temp, configFile);
}
function dayInZone(zone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  return { month: Number(parts.find(part => part.type === 'month').value), day: Number(parts.find(part => part.type === 'day').value) };
}
function isAdmin(req) { return Boolean(req.session && req.session.admin); }
function validPerson(person) { return names.includes(person); }

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(session({ secret: process.env.SESSION_SECRET || crypto.randomBytes(48).toString('hex'), resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 8 * 60 * 60 * 1000 } }));
app.use(express.static(path.join(__dirname, 'public'), { etag: true, maxAge: '1h' }));

app.get('/api/calendar/:person', async (req, res) => {
  const person = req.params.person;
  if (!validPerson(person)) return res.status(404).json({ error: 'Person not found' });
  const now = dayInZone(zones[person]);
  const data = await readCalendar();
  const assignments = data[person] || {};
  const sessionOpened = req.session.openedDoors?.[person] || [];
  const doors = [];
  for (let day = 1; day <= 25; day++) {
    const assigned = assignments[String(day)];
    const eligible = now.month === 12 && now.day >= day;
    const opened = eligible && sessionOpened.includes(day);
    const photo = opened && assigned ? { url: `/photos/${encodeURIComponent(assigned.file)}`, year: assigned.year, caption: assigned.caption || '' } : null;
    doors.push({ day, eligible, opened, photo });
  }
  res.json({ person, zone: zones[person], today: now, doors, admin: isAdmin(req) });
});
app.post('/api/calendar/:person/:day/open', async (req, res) => {
  const person = req.params.person;
  const day = Number(req.params.day);
  if (!validPerson(person) || !Number.isInteger(day) || day < 1 || day > 25) return res.status(400).json({ error: 'Invalid person or calendar day' });
  const now = dayInZone(zones[person]);
  if (now.month !== 12 || now.day < day) return res.status(403).json({ error: 'This calendar door is not ready to open' });
  const data = await readCalendar();
  const assigned = data[person]?.[String(day)];
  if (assigned) {
    try { await fs.access(path.join(photoDir, assigned.file)); } catch { return res.status(404).json({ error: 'The photograph for this door is unavailable' }); }
  }
  req.session.openedDoors = req.session.openedDoors || {};
  req.session.openedDoors[person] = [...new Set([...(req.session.openedDoors[person] || []), day])];
  res.json({ ok: true });
});
app.post('/api/calendar/:person/:day/close', (req, res) => {
  const person = req.params.person;
  const day = Number(req.params.day);
  if (!validPerson(person) || !Number.isInteger(day) || day < 1 || day > 25) return res.status(400).json({ error: 'Invalid person or calendar day' });
  const opened = req.session.openedDoors?.[person] || [];
  req.session.openedDoors[person] = opened.filter(openDay => openDay !== day);
  res.json({ ok: true });
});

app.post('/api/admin/login', (req, res) => {
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!adminPassword || !crypto.timingSafeEqual(Buffer.from(password.padEnd(256).slice(0, 256)), Buffer.from(adminPassword.padEnd(256).slice(0, 256))) || password.length !== adminPassword.length) {
    return res.status(401).json({ error: 'Password did not match' });
  }
  req.session.regenerate(error => {
    if (error) return res.status(500).json({ error: 'Could not start admin session' });
    req.session.admin = true;
    res.json({ ok: true });
  });
});
app.post('/api/admin/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/admin/photos/:person', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Admin login required' });
  const person = req.params.person;
  if (!validPerson(person)) return res.status(404).json({ error: 'Person not found' });
  const data = await readCalendar();
  res.json({ person, assignments: data[person] || {} });
});
app.put('/api/admin/photos/:person/:day', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Admin login required' });
  const person = req.params.person;
  const day = Number(req.params.day);
  const { file, year, caption = '' } = req.body || {};
  if (!validPerson(person) || !Number.isInteger(day) || day < 1 || day > 25) return res.status(400).json({ error: 'Invalid person or calendar day' });
  if (typeof file !== 'string' || !/^[a-f0-9]{32}\.(jpg|png|webp|gif)$/.test(file) || !Number.isInteger(Number(year)) || Number(year) < 1999 || Number(year) > 2026) return res.status(400).json({ error: 'Choose a valid uploaded image and year from 1999 to 2026' });
  try { await fs.access(path.join(photoDir, file)); } catch { return res.status(400).json({ error: 'Uploaded photo not found' }); }
  const data = await readCalendar();
  data[person] = data[person] || {};
  data[person][String(day)] = { file, year: Number(year), caption: String(caption).slice(0, 140) };
  await writeCalendar(data);
  res.json({ ok: true });
});
app.delete('/api/admin/photos/:person/:day', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Admin login required' });
  const person = req.params.person;
  const day = Number(req.params.day);
  if (!validPerson(person) || !Number.isInteger(day) || day < 1 || day > 25) return res.status(400).json({ error: 'Invalid person or calendar day' });
  const data = await readCalendar();
  if (data[person]) delete data[person][String(day)];
  await writeCalendar(data);
  res.json({ ok: true });
});
app.post('/api/admin/upload', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Admin login required' });
  upload.single('photo')(req, res, async error => {
    if (error) return res.status(400).json({ error: 'Image must be JPEG, PNG, WebP, or GIF, up to 20 MB' });
    if (!req.file) return res.status(400).json({ error: 'Select an image file' });
    const person = req.body.person;
    const year = Number(req.body.year);
    if (!validPerson(person) || !Number.isInteger(year) || year < 1999 || year > 2026) return res.status(400).json({ error: 'Choose a person and a year from 1999 to 2026' });
    await fs.mkdir(photoDir, { recursive: true });
    const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' })[req.file.mimetype];
    const file = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
    await fs.writeFile(path.join(photoDir, file), req.file.buffer, { mode: 0o640, flag: 'wx' });
    res.json({ file, year, person, url: `/photos/${file}` });
  });
});
app.get('/photos/:file', async (req, res) => {
  if (!/^[a-f0-9]{32}\.(jpg|png|webp|gif)$/.test(req.params.file)) return res.sendStatus(404);
  try {
    const filePath = path.join(photoDir, req.params.file);
    await fs.access(filePath);
    if (!isAdmin(req)) {
      const data = await readCalendar();
      const openedDoors = req.session.openedDoors || {};
      const visible = names.some(person => {
        const now = dayInZone(zones[person]);
        if (now.month !== 12) return false;
        return Object.entries(data[person] || {}).some(([day, photo]) => Number(day) <= now.day && (openedDoors[person] || []).includes(Number(day)) && photo.file === req.params.file);
      });
      if (!visible) return res.sendStatus(404);
    }
    res.sendFile(filePath, { headers: { 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch { res.sendStatus(404); }
});

app.listen(port, '0.0.0.0', () => console.log(`Advent calendar listening on ${port}`));
