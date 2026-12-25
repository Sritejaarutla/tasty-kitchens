import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, select: false },
    tokenVersion: { type: Number, default: 0 },
    // 'kitchen' accounts run the order board. Set it in the database, never by sign-up.
    role: { type: String, enum: ['customer', 'kitchen'], default: 'customer' },
  },
  { timestamps: true },
);
schema.methods.toPublic = function () {
  return { id: this.id, name: this.name, email: this.email, role: this.role };
};
export const User = mongoose.model('User', schema);
