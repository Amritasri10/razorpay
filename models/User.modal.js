import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";

const UserSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      required: true,
    },
    otp: {
      type: String,
    },
    isNew: {
      type: Boolean,
      default: true,
      required: true,
    },
    otpExpiration: {
      type: Date,
    },
    name: {
      type: String,
    },
    gender: {
      type: String,
    },
    role: {   // changed from roll -> role
      type: String,
      enum: ["User", "Admin"],
      default: "User",
      required: true,
    },
    dob: {
      type: Date,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    profilepic: {
      type: String,
    },
    occupation: {
      type: String,
    },
    address: {
      type: String,
    },
    activeStatus: {
      type: Boolean,
      default: true,
    },
    password: {
      type: String,
    },
    // fcmToken: {
    //   type: String,
    // },
    authToken: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

UserSchema.methods.matchPassword = async function (password) {
  return await bcrypt.compare(password, this.password);
};

UserSchema.methods.generateAuthToken = function () {
  const token = jwt.sign(
    { userId: this._id, accountType: this.accountType },
    process.env.JWT_SECRET
  );
  return token;
};

const User = mongoose.model("User", UserSchema);

export default User;
