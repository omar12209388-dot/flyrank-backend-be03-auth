// Token issuing and the reusable guard that protects routes.
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const users = require('./users');

const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env first.');
  process.exit(1);
}

const EXPIRES_IN = '1h';

function issueToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: String(user.id), email: user.email }, SECRET, {
    expiresIn: EXPIRES_IN,
    jwtid: jti,
  });
  return { token, jti };
}

// Reusable middleware: any route that needs a logged-in user goes through this.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }

  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    if (!(await users.isSessionLive(payload.jti))) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    const user = await users.findUserById(Number(payload.sub));
    if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
    req.user = user;
    req.token = { jti: payload.jti, raw: token };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { issueToken, requireAuth, EXPIRES_IN };
