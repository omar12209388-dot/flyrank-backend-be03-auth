const express = require('express');
const bcrypt = require('bcryptjs');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./openapi.json');
const users = require('./users');
const { issueToken, requireAuth } = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

const isBlank = (v) => typeof v !== 'string' || v.trim() === '';
const looksLikeEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
};

app.get('/', (req, res) => {
  res.json({
    name: 'Auth API',
    version: '1.0',
    endpoints: ['/auth/signup', '/auth/login', '/auth/logout', '/protected/profile', '/public/info', '/docs'],
  });
});

app.get('/health', async (req, res) => {
  try {
    await users.ping();
    res.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', db: 'unreachable' });
  }
});

// Stage 1: open auth — sign up and log in
app.post('/auth/signup', async (req, res) => {
  const { email, password } = req.body || {};

  if (isBlank(email) || isBlank(password)) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  if (!looksLikeEmail(email)) {
    return res.status(400).json({ error: 'email must be a valid address' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'password must be at least 8 characters' });
  }

  try {
    if (await users.findUserByEmail(email.trim().toLowerCase())) {
      return res.status(400).json({ error: 'An account with that email already exists' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await users.createUser(email.trim().toLowerCase(), passwordHash);
    res.status(201).json({ user });
  } catch (err) {
    fail(res, err);
  }
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};

  if (isBlank(email) || isBlank(password)) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  try {
    const user = await users.findUserByEmail(email.trim().toLowerCase());
    const ok = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!ok) return res.status(401).json({ error: 'Invalid login credentials' });

    const { token, jti } = issueToken(user);
    await users.recordSession(jti, user.id);
    res.json({
      access_token: token,
      token_type: 'Bearer',
      expires_in: 3600,
      user: { id: user.id, email: user.email },
    });
  } catch (err) {
    fail(res, err);
  }
});

// Stage 2: the public and protected gates
app.get('/public/info', (req, res) => {
  res.json({ message: 'Anyone can read this. No token needed.', timestamp: new Date().toISOString() });
});

// Stage 3 + 4: the guard verifies the token, and logout revokes the session
app.get('/protected/profile', requireAuth, (req, res) => {
  res.json({ user: req.user, note: 'You are seeing this because your bearer token checked out.' });
});

app.post('/auth/logout', requireAuth, async (req, res) => {
  try {
    await users.revokeSession(req.token.jti);
    res.status(204).send();
  } catch (err) {
    fail(res, err);
  }
});

app.use((req, res) => {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
});

users
  .init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Auth API listening on http://localhost:${PORT} (docs at /docs)`);
    });
  })
  .catch((err) => {
    console.error('Could not start: database not reachable.', err.message);
    process.exit(1);
  });

module.exports = app;
