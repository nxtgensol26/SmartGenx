/**
 * Input validation rules using express-validator.
 * Each export is an array: [validation rules..., handleErrors]
 * so routes can spread them directly:
 *   router.post('/login', ...loginRules, handler)
 */

const { body, param, query, validationResult } = require('express-validator');

// ── Error collector — always the last middleware in a rules array ──────────────
const handleErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error: 'Validation failed',
      details: errors.array().map(e => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

// ── Sanitise helpers ──────────────────────────────────────────────────────────
const safeStr   = (field) => body(field).trim().escape();
const safeEmail = (field) => body(field).optional({ nullable: true, checkFalsy: true }).trim().isEmail().normalizeEmail();

// ── Auth ──────────────────────────────────────────────────────────────────────
const loginRules = [
  body('username')
    .trim()
    .notEmpty().withMessage('Username is required')
    .isLength({ max: 80 }).withMessage('Username too long')
    .matches(/^[a-zA-Z0-9_.\-@]+$/).withMessage('Username contains invalid characters'),
  body('password')
    .notEmpty().withMessage('Password is required')
    .isLength({ max: 128 }).withMessage('Password too long'),
  body('schoolId')
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .isLength({ max: 60 }).withMessage('School ID too long')
    .matches(/^[a-zA-Z0-9_\-]+$/).withMessage('School ID contains invalid characters'),
  handleErrors,
];

const registerRules = [
  body('schoolName').trim().notEmpty().withMessage('School name is required').isLength({ max: 120 }),
  body('schoolId')
    .trim().notEmpty().withMessage('School ID is required')
    .isLength({ min: 3, max: 40 }).withMessage('School ID must be 3–40 characters')
    .matches(/^[a-zA-Z0-9_\-]+$/).withMessage('School ID: only letters, numbers, _ and - allowed'),
  body('adminName').trim().notEmpty().withMessage('Admin name is required').isLength({ max: 100 }),
  body('adminUsername')
    .trim().notEmpty().withMessage('Admin username is required')
    .isLength({ min: 3, max: 60 }).withMessage('Username must be 3–60 characters')
    .matches(/^[a-zA-Z0-9_.\-]+$/).withMessage('Username: only letters, numbers, _, . and - allowed'),
  body('adminPassword')
    .notEmpty().withMessage('Password is required')
    .isLength({ min: 8, max: 128 }).withMessage('Password must be 8–128 characters'),
  safeEmail('email'),
  body('phone').optional({ checkFalsy: true }).trim().isLength({ max: 20 }),
  body('principalName').optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body('board').optional({ checkFalsy: true }).trim().isLength({ max: 60 }),
  handleErrors,
];

// ── Students ──────────────────────────────────────────────────────────────────
const AADHAAR_RULE = (field, label) => body(field)
  .optional({ checkFalsy: true }).trim()
  .matches(/^\d{12}$/).withMessage(`${label} must be exactly 12 digits`);

const studentRules = [
  body('name').trim().notEmpty().withMessage('Student name is required').isLength({ max: 120 }),
  body('class').trim().notEmpty().withMessage('Class is required').isLength({ max: 20 }),
  body('rollNo').optional({ checkFalsy: true }).trim().isLength({ max: 20 }),
  body('section').optional({ checkFalsy: true }).trim().isLength({ max: 10 }),
  body('gender').optional({ checkFalsy: true }).isIn(['Male', 'Female', 'Other', '']),
  body('parentPhone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[0-9+\-\s()]*$/).withMessage('Parent phone: invalid characters'),
  safeEmail('email'),
  // identity fields (section 9)
  body('penNo').trim().notEmpty().withMessage('PEN Number is required').isLength({ max: 40 }),
  AADHAAR_RULE('aadhaarNo', 'Student Aadhaar number'),
  AADHAAR_RULE('fatherAadhaarNo', 'Father Aadhaar number'),
  AADHAAR_RULE('motherAadhaarNo', 'Mother Aadhaar number'),
  AADHAAR_RULE('guardianAadhaarNo', 'Guardian Aadhaar number'),
  handleErrors,
];

// ── Teachers ──────────────────────────────────────────────────────────────────
const teacherRules = [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
  body('username')
    .trim().notEmpty().withMessage('Username is required')
    .isLength({ min: 3, max: 60 })
    .matches(/^[a-zA-Z0-9_.\-]+$/).withMessage('Username contains invalid characters'),
  body('password').notEmpty().withMessage('Password is required').isLength({ min: 6, max: 128 }),
  handleErrors,
];

const teacherUpdateRules = [
  body('name').optional().trim().isLength({ max: 100 }),
  body('username').optional().trim().isLength({ min: 3, max: 60 })
    .matches(/^[a-zA-Z0-9_.\-]+$/).withMessage('Username contains invalid characters'),
  handleErrors,
];

// ── Fees ──────────────────────────────────────────────────────────────────────
const feeRules = [
  body('studentId').optional({ checkFalsy: true }).isUUID().withMessage('Invalid student ID'),
  body('totalDue').optional().isFloat({ min: 0 }).withMessage('Total due must be a non-negative number'),
  body('totalPaid').optional().isFloat({ min: 0 }).withMessage('Total paid must be a non-negative number'),
  body('concession').optional().isFloat({ min: 0 }).withMessage('Concession must be a non-negative number'),
  handleErrors,
];

// ── Expenses ──────────────────────────────────────────────────────────────────
const expenseRules = [
  body('date').notEmpty().withMessage('Date is required').isISO8601().withMessage('Invalid date'),
  body('amount').notEmpty().withMessage('Amount is required').isFloat({ gt: 0 }).withMessage('Amount must be greater than 0'),
  body('category').optional().trim().isLength({ max: 60 }),
  body('description').optional().trim().isLength({ max: 255 }),
  body('paidBy').optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body('notes').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
  handleErrors,
];

// ── UUID param guard ──────────────────────────────────────────────────────────
const validId = [
  param('id').isUUID().withMessage('Invalid ID format'),
  handleErrors,
];

module.exports = {
  handleErrors,
  loginRules,
  registerRules,
  studentRules,
  teacherRules,
  teacherUpdateRules,
  feeRules,
  expenseRules,
  validId,
};
