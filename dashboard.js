import express from 'express';
import session from 'express-session';
import { feedDb, sessionDb } from './db.js';
import { pairingManager } from './pairing.js';

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Custom session store using node:sqlite
class SQLiteStore extends session.Store {
  get(sid, cb) {
    try {
      const row = sessionDb.prepare('SELECT sess FROM sessions WHERE sid = ? AND expire > ?').get(sid, Date.now());
      cb(null, row ? JSON.parse(row.sess) : null);
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try {
      const expire = Date.now() + (sess.cookie.maxAge || 86400000);
      sessionDb.prepare('INSERT OR REPLACE INTO sessions (sid, sess, expire) VALUES (?, ?, ?)').run(sid, JSON.stringify(sess), expire);
      cb(null);
    } catch (e) { cb(e); }
  }
  destroy(sid, cb) {
    try {
      sessionDb.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      cb(null);
    } catch (e) { cb(e); }
  }
}

app.use(session({
  store: new SQLiteStore(),
  secret: process.env.SESSION_SECRET || 'fallback-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, httpOnly: true }
}));

// Auth Routes
app.get('/login', (req, res) => {
  res.send(`
    <link rel="stylesheet" href="/theme.css">
    <div class="login-panel">
      <h1>RUWEIDA // AUTH</h1>
      <form method="POST" action="/login">
        <input type="text" name="username" placeholder="Username" required>
        <input type="password" name="password" placeholder="Password" required>
        <button type="submit">LOGIN</button>
      </form>
    </div>
  `);
});

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  const users = (process.env.DASH_USERS || 'owner:admin').split(',');
  
  for (const u of users) {
    const [user, role, botId] = u.split(':');
    if (user === username && password === '5662') {
      req.session.user = user;
      req.session.role = role;
      req.session.botId = botId || 'you';
      return res.redirect('/feed');
    }
  }
  res.redirect('/login?error=1');
});

// Feed Route
app.get('/feed', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  
  let query = 'SELECT * FROM statuses';
  let params = [];
  if (req.session.role !== 'admin') {
    query += ' WHERE source = ?';
    params.push(req.session.botId);
  }
  query += ' ORDER BY posted_at DESC LIMIT 50';
  
  const rows = feedDb.prepare(query).all(...params);
  
  res.send(`
    <link rel="stylesheet" href="/theme.css">
    <div class="header">
      <h1>RUWEIDA // FEED</h1>
      <span>${req.session.user} | <a href="/pair">PAIR</a></span>
    </div>
    <div class="feed">
      ${rows.map(r => `
        <div class="card">
          <div><strong>${r.participant.split('@')[0]}</strong> (via ${r.source})</div>
          <div>[${r.kind}] ${r.text || '(media)'}</div>
        </div>
      `).join('')}
    </div>
  `);
});

// Pairing Routes
app.get('/pair', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  res.send(`
    <link rel="stylesheet" href="/theme.css">
    <div class="header"><h1>PAIRING</h1></div>
    <div id="qr-container" style="text-align:center; padding: 20px;">
      <p>Status: <span id="status">Initializing...</span></p>
      <div id="qr"></div>
      <button onclick="fetch('/pair/start', {method:'POST'})" style="margin-top:20px;">GENERATE QR</button>
    </div>
    <script>
      const evtSource = new EventSource('/pair/events/${req.session.botId}');
      evtSource.onmessage = (e) => {
        const data = JSON.parse(e.data);
        document.getElementById('status').innerText = data.status;
        if (data.qr) {
          document.getElementById('qr').innerHTML = '<img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=' + encodeURIComponent(data.qr) + '"/>';
        }
      };
    </script>
  `);
});

app.post('/pair/start', (req, res) => {
  if (!req.session.user) return res.status(401).send('Unauthorized');
  pairingManager.startPairing(req.session.botId);
  res.json({ success: true });
});

app.get('/pair/events/:botId', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  pairingManager.addSubscriber(req.params.botId, res);
});

// Theme CSS
app.get('/theme.css', (req, res) => {
  res.type('text/css').send(`
    body { background: #0a0a0f; color: #00f0ff; font-family: monospace; }
    .login-panel { max-width: 300px; margin: 100px auto; text-align: center; border: 1px solid #00f0ff; padding: 20px; }
    input, button { background: transparent; border: 1px solid #00f0ff; color: #00f0ff; padding: 10px; margin: 5px; width: 100%; box-sizing: border-box; cursor: pointer; }
    input:hover, button:hover { background: #00f0ff; color: #0a0a0f; }
    .header { display: flex; justify-content: space-between; border-bottom: 1px solid #00f0ff; padding: 10px; }
    .header a { color: #ff00aa; text-decoration: none; }
    .feed { padding: 20px; max-width: 800px; margin: 0 auto; }
    .card { border: 1px solid #1e1e2e; padding: 10px; margin-bottom: 10px; background: #0d0d14; }
  `);
});

export { app };