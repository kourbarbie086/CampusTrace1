import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        'CREATE_STUDENT',
        'UPDATE_STUDENT',
        'ACTIVATE_STUDENT',
        'SUSPEND_STUDENT',
        'RESET_STUDENT_PASSWORD',
        'DELETE_STUDENT',
        'UPDATE_USER_ROLE',
        'APPROVE_CLAIM',
        'REJECT_CLAIM',
        'DELETE_ITEM',
        'CREATE_POST',
        'UPDATE_POST',
        'DELETE_POST',
        'DELETE_COMMENT',
        'CREATE_HOSTEL',
        'UPDATE_HOSTEL',
        'UPDATE_COMPLAINT',
        'BLOCKED_SELF_SIGNUP',
      ],
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorRollNumber: {
      type: String,
      required: true,
    },
    targetId: {
      type: String,
      required: true,
    },
    targetRollNumber: {
      type: String,
      required: true,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

export default AuditLog;
