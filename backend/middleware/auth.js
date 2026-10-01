const jwt = require('jsonwebtoken');

// Valid roles in the system
const VALID_ROLES = ['superadmin', 'admin', 'teacher', 'cashier', 'parent'];

/**
 * Verify JWT and attach decoded payload to req.user.
 * Rejects tokens that are missing required fields (id, role) or contain unknown roles.
 */
const authenticate = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = header.split(' ')[1];
  if (!token || token.length < 10) {
    return res.status(401).json({ error: 'Malformed token' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],   // Reject none-algorithm and RS256 etc.
    });
  } catch (err) {
    const msg = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
    return res.status(401).json({ error: msg });
  }

  // Validate required payload fields
  if (!decoded.id || !decoded.role) {
    return res.status(401).json({ error: 'Invalid token payload' });
  }

  // Reject unknown roles (prevents privilege escalation via crafted tokens)
  if (!VALID_ROLES.includes(decoded.role)) {
    return res.status(401).json({ error: 'Invalid token role' });
  }

  // Non-superadmin tokens must carry a schoolId
  if (decoded.role !== 'superadmin' && !decoded.schoolId) {
    return res.status(401).json({ error: 'Invalid token: missing school context' });
  }

  // Expose only what routes need — never forward raw decoded object wholesale
  req.user = {
    id:             decoded.id,
    username:       decoded.username,
    role:           decoded.role,
    schoolId:       decoded.schoolId || null,
    plan:           decoded.plan    || null,
    permissions:    decoded.permissions || null,
    assignedClasses:  decoded.assignedClasses  || null,
    assignedSubjects: decoded.assignedSubjects || null,
    studentId:        decoded.studentId || null,
  };

  next();
};

/**
 * Require one of the listed roles. Always call after authenticate().
 */
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Access denied' });
  }
  next();
};

const requireAdmin   = requireRole('admin', 'superadmin');
const requireTeacher = requireRole('teacher', 'admin', 'superadmin');
const requireParent  = requireRole('parent');
// Fee/finance operations: cashier, plus admins/superadmins.
const requireCashier = requireRole('cashier', 'admin', 'superadmin');
// Read student records for finance/teaching (cashier is NOT class-scoped).
const requireStaff   = requireRole('cashier', 'teacher', 'admin', 'superadmin');

module.exports = { authenticate, requireRole, requireAdmin, requireTeacher, requireParent, requireCashier, requireStaff };
