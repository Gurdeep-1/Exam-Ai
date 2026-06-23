import User       from '../models/User.js';
import Attempt    from '../models/Attempt.js';
import { AppError } from '../middleware/errorHandler.js';

export async function getUsers(req, res, next) {
  try {
    const { role, page = 1, limit = 20, search } = req.query;
    const filter = {};
    if (role)   filter.role = role;
    if (search) filter.$or = [
      { name:  { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { rollNumber: { $regex: search, $options: 'i' } },
    ];

    const [users, total] = await Promise.all([
      User.find(filter).select('-password').sort({ createdAt: -1 }).skip((page-1)*limit).limit(+limit),
      User.countDocuments(filter),
    ]);

    res.json({ success: true, data: { data: users, total, page: +page, limit: +limit, totalPages: Math.ceil(total/limit) } });
  } catch (err) { next(err); }
}

export async function getUser(req, res, next) {
  try {
    // Students can only get themselves
    if (req.user.role === 'student' && req.params.id !== req.user.id) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }
    const user = await User.findById(req.params.id).select('-password');
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    res.json({ success: true, data: user });
  } catch (err) { next(err); }
}

export async function updateUser(req, res, next) {
  try {
    const allowed = ['name', 'institution', 'isActive'];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true }).select('-password');
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    res.json({ success: true, data: user });
  } catch (err) { next(err); }
}

export async function deleteUser(req, res, next) {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    res.json({ success: true, message: 'User deleted' });
  } catch (err) { next(err); }
}

export async function getUserStats(req, res, next) {
  try {
    const [total, students, admins, active] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'admin' }),
      Attempt.countDocuments({ status: 'in_progress' }),
    ]);
    res.json({ success: true, data: { total, students, admins, activeInExam: active } });
  } catch (err) { next(err); }
}
