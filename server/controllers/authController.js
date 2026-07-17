import jwt    from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler.js';
import { logger }   from '../utils/logger.js';

const JWT_SECRET = process.env.JWT_SECRET || 'examai_dev_secret';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'examai_refresh_dev_secret';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

// In-memory user store for demo (replace with MongoDB User model in production)
const DEMO_USERS = [
  { id: 'admin-1', name: 'Admin User', email: 'admin@examai.in', role: 'admin',
    password: bcrypt.hashSync('Admin@123', 12), institution: 'ExamAI Demo' },
  { id: 'student-1', name: 'Aditya Kumar', email: 'aditya@student.examai.in', role: 'student',
    rollNumber: '2024001', password: bcrypt.hashSync('Student@123', 12) },
  { id: 'student-2', name: 'Priya Sharma', email: 'priya@student.examai.in', role: 'student',
    rollNumber: '2024002', password: bcrypt.hashSync('Student@123', 12) },
];

function signAccessToken(user) {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role, rollNumber: user.rollNumber },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function signRefreshToken(userId) {
  return jwt.sign(
    { id: userId, type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_EXPIRES_IN }
  );
}

export async function login(req, res, next) {
  try {
    console.log("I am here");
    const { email, password, role } = req.body;
    // Allow students to provide either email or rollNumber in the `email` field (demo UX)
    const user = DEMO_USERS.find(u => (
      (u.email && u.email === email) ||
      (u.rollNumber && u.rollNumber === email)
    ) && u.role === role);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
    }

    const { password: _pw, ...safeUser } = user;
    const token        = signAccessToken(safeUser);
    const refreshToken = signRefreshToken(safeUser.id);

    logger.info(`Login: ${email} (${role})`);

    res.json({ success: true, data: { user: safeUser, token, refreshToken } });
  } catch (err) { next(err); }
}

export async function register(req, res, next) {
  try {
    const { name, email, password, role, rollNumber } = req.body;

    if (DEMO_USERS.find(u => u.email === email)) {
      throw new AppError('Email already registered', 409, 'EMAIL_EXISTS');
    }

    const hashed = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '12'));
    const newUser = {
      id: crypto.randomUUID(), name, email, role,
      password: hashed,
      ...(rollNumber && { rollNumber }),
      createdAt: new Date(),
    };
    DEMO_USERS.push(newUser);

    const { password: _pw, ...safeUser } = newUser;
    const token        = signAccessToken(safeUser);
    const refreshToken = signRefreshToken(safeUser.id);

    logger.info(`Register: ${email} (${role})`);
    res.status(201).json({ success: true, data: { user: safeUser, token, refreshToken } });
  } catch (err) { next(err); }
}

export async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) throw new AppError('Refresh token required', 400, 'NO_TOKEN');

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH');
    }

    const user = DEMO_USERS.find(u => u.id === payload.id);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

    const { password: _pw, ...safeUser } = user;
    const newToken        = signAccessToken(safeUser);
    const newRefreshToken = signRefreshToken(safeUser.id);

    res.json({ success: true, data: { token: newToken, refreshToken: newRefreshToken } });
  } catch (err) { next(err); }
}

export async function logout(req, res) {
  logger.info(`Logout: ${req.user?.email}`);
  // In production: invalidate refresh token in DB/Redis
  res.json({ success: true, message: 'Logged out successfully' });
}

export async function getMe(req, res, next) {
  try {
    const user = DEMO_USERS.find(u => u.id === req.user.id);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    const { password: _pw, ...safeUser } = user;
    res.json({ success: true, data: safeUser });
  } catch (err) { next(err); }
}

export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = DEMO_USERS.find(u => u.id === req.user.id);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) throw new AppError('Current password is incorrect', 400, 'WRONG_PASSWORD');

    user.password = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '12'));
    logger.info(`Password changed: ${user.email}`);
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (err) { next(err); }
}
