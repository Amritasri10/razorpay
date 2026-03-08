import User from "../models/User.modal.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import crypto from "crypto";
import { generateOTP } from "../utils/generateOTP.js";

import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { sendWhatsappOTP } from "../utils/sendOTP.js";

const OTP_EXPIRATION_TIME = 5 * 60 * 1000;

// Register or Login user using phone number & OTP
const registerOrLogin = asyncHandler(async (req, res) => {
  const { phone } = req.body;

  if (!phone) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Please enter your phone number."));
  }

  // Please enter a valid 10-digit phone number.
  const phoneRegex = /^[0-9]{10}$/;
  if (!phoneRegex.test(phone)) {
    return res
      .status(400)
      .json(
        new apiResponse(400, null, "Please enter a valid 10-digit phone number.")
      );
  }

  try {
    let user = await User.findOne({ phone });

    // OTP generate (special case for test number)
    const otp = phone === "1111111111" ? "0101" : generateOTP();
    const otpExpiration = new Date(Date.now() + OTP_EXPIRATION_TIME);

    await sendWhatsappOTP(phone, otp);

    if (user) {
      // ✅ Existing user → update OTP & set isNew = false (just in case)
      user.otp = otp;
      user.otpExpiration = otpExpiration;
      // user.isNew = false;
      await user.save();

      return res.status(200).json(
        new apiResponse(
          200,
          {
            phone,
            otp,
            isNew: user.isNew,
            _id: user._id,
          },
          "OTP has been sent to your registered phone number."
        )
      );
    }

    // ✅ New user → create and save
    const newUser = new User({
      phone,
      otp,
      otpExpiration,
      isNew: true,
    });

    await newUser.save();

    return res
      .status(200)
      .json(
        new apiResponse(
          200,
          newUser,
          "Your account has been created. OTP has been sent to your phone number."
        )
      );
  } catch (error) {
    console.error("Error in registerOrLogin:", error);
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Verify OTP for user login or registration
const verifyOtp = asyncHandler(async (req, res) => {
  const { phone, otp } = req.body;

  if (!phone || !otp) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Please enter your phone number and OTP."));
  }

  try {
    const user = await User.findOne({ phone });

    if (!user) {
      return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
    }

    // if (new Date() > user.otpExpiration) {
    //   return res.status(400).json(new apiResponse(400, null, "OTP has expired. Please resend the OTP"));
    // }

    if (user.otp !== otp) {
      return res.status(400).json(new apiResponse(400, null, "The OTP you entered is incorrect. Please try again."));
    }

    const token = user.generateAuthToken();

    // const userDetails = {
    //   phone: user.phone,
    //   accountType: user.accountType,
    //   accountId: user.accountId,
    //   authToken: token,
    //   createdAt: user.createdAt,
    //   updatedAt: user.updatedAt
    // };
    const userDetails = {
      _id: user._id,
      phone: user.phone,
      name: user.name,
      email: user.email,
      gender: user.gender,
      accountType: user.accountType,
      isNew: user.isNew,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      authToken: token,
    };

    res
      .status(200)
      .json(new apiResponse(200, userDetails, "Your phone number has been verified successfully."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Resend OTP to user's phone number
const resendOtp = asyncHandler(async (req, res) => {
  const { phone } = req.body;

  if (!phone) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Please enter your phone number."));
  }

  try {
    const user = await User.findOne({ phone });

    if (!user) {
      return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
    }

    // Generate new OTP
    const otp = generateOTP();
    const data = await sendWhatsappOTP(phone, otp);
    const otpExpiration = new Date(Date.now() + OTP_EXPIRATION_TIME); // Set expiration time

    user.otp = otp;
    user.otpExpiration = otpExpiration;
    await user.save();

    const userData = {
      phone,
      otp,
    };

    res
      .status(200)
      .json(new apiResponse(200, userData, "A new OTP has been sent to your phone number."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Create a new user (Admin functionality)
const createUser = asyncHandler(async (req, res) => {
  const {
    name,
    phone,
    role,  // changed from roll -> role
    email,
    gender,
    dob,
    address,
    // password,
    occupation,
    profilePic
  } = req.body;

  if (!phone) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Please enter your phone number."));
  }

  const phoneRegex = /^[0-9]{10}$/;
  if (!phoneRegex.test(phone)) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Please enter a valid 10-digit phone number."));
  }

  try {
    // Check if user already exists
    let existingUser = await User.findOne({ phone });
    if (existingUser) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "An account with this phone number already exists."));
    }

    /*const salt = await bcrypt.genSalt(10);
     const hashedPassword = await bcrypt.hash(password, salt);*/

    // Create new user
    const newUser = new User({
      phone,
      name,
      email,
      gender,
      dob,
      role,  // changed here
      address,
      occupation,
      profilePic,
      occupation,
      // password: hashedPassword,
      isNew: false,
    });

    await newUser.save();

    return res.status(201).json(
      new apiResponse(
        201,
        {
          userId: newUser._id,
          phone: newUser.phone,
          name: newUser.name,
          role: newUser.role,  
          profilePic: newUser.profilepic,
          email: newUser.email,
          gender:newUser.gender,
          //password:newUser.password,
          address: newUser.address,
          occupation: newUser.occupation
        },
        "User account has been created successfully."
      )
    );
  } catch (error) {
    console.error("Error creating user:", error);
    return res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Get all users with pagination, search, and sorting
const getAllUsers = asyncHandler(async (req, res) => {
  try {
    const {
      isPagination = "true",
      page = 1,
      limit = 10,
      search,
      sortBy = "recent",
    } = req.query;

    const match = {};

    let pipeline = [{ $match: match }];

    // Global text search
    if (search) {
      const words = search
        .trim()
        .split(/\s+/)
        .map((word) => new RegExp(word.replace(/’/g, "'"), "i"));

      const orConditions = words.flatMap((regex) => [
        { name: { $regex: regex } },
        { phone: { $regex: regex } },
        { email: { $regex: regex } },
      ]);

      pipeline.push({ $match: { $or: orConditions } });
    }

    // Enhanced sort logic
    if (sortBy === "recent") {
      pipeline.push({ $sort: { createdAt: -1, _id: -1 } }); // recent entries first
    } else if (sortBy === "oldest") {
      pipeline.push({ $sort: { createdAt: 1, _id: 1 } }); // oldest entries first
    } else {
      pipeline.push({ $sort: { _id: -1 } }); // fallback
    }

    // Count total
    const totalUsersArr = await User.aggregate([
      ...pipeline,
      { $count: "count" },
    ]);
    const total = totalUsersArr[0]?.count || 0;

    // Pagination
    if (isPagination === "true") {
      pipeline.push({ $skip: (page - 1) * limit }, { $limit: parseInt(limit) });
    }

    const users = await User.aggregate(pipeline);

    res.status(200).json(
      new apiResponse(
        200,
        {
          users,
          totalUsers: total,
          totalPages: Math.ceil(total / limit),
          currentPage: Number(page),
        },
        "Users retrieved successfully."
      )
    );
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Get user profile
const getProfile = async (req, res) => {
  try {
    const data = req.user;
    res
      .status(200)
      .json(new apiResponse(200, data, "Profile details retrieved successfully."));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

// Update user by ID
const updateUserById = asyncHandler(async (req, res) => {
  const { id } = req.params;

  try {
    // Check if user exists
    let user = await User.findById(id);
    if (!user) {
      return res.status(404).json(new apiResponse(404, null, "We couldn’t find an account associated with this phone number."));
    }

    // Update allowed fields dynamically
    // Object.keys(req.body).forEach((key) => {
    //   user[key] = req.body[key];
    // });

     const fields = ['name', 'phone', 'email', 'role', 'gender', 'address', 'profilePic', 'password', 'occuption'];
    
    for (let key of fields) {
        if (req.body[key] !== undefined) {
        // Password handling
        if (key === 'password' && req.body.password) {
          const salt = await bcrypt.genSalt(10);
          user.password = await bcrypt.hash(req.body.password, salt);
        }
        // Profile pic handling
        else if (key === 'profilePic' && req.body.profilePic) {
          user.profilepic = req.body.profilePic;  // <-- map correctly
        }
        // Other fields
        else if (key !== 'password' && key !== 'profilePic') {
          user[key] = req.body[key];
        }
      }
    }

    user.isNew = false;

    await user.save();
const responseUser = {
      _id: user._id,
      name: user.name,
      phone: user.phone,
      email: user.email,
      password: user.password,
      role: user.role,
      gender: user.gender,
      address: user.address,
      profilePic: user.profilepic || '', // frontend expects camelCase
    };

    res
      .status(200)
      .json(new apiResponse(200, responseUser, "User details have been updated successfully."));
  } catch (error) {
    res
      .status(500)
      .json(
        new apiResponse(500, null, `Error updating user: ${error.message}`)
      );
  }
});

// Delete user by ID
const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;

  try {
    const getData = await User.findById(id);

    if (!getData) {
      return res.status(404).json(new apiResponse(404, null, "We couldn’t find an account associated with this phone number."));
    }

    await User.findByIdAndDelete(id);

    res
      .status(200)
      .json(new apiResponse(200, null, " User account has been deleted successfully."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Login with phone number and password
const loginWithPassword = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;

  if (!phone || !password) {
    return res
      .status(400)
      .json(
        new apiResponse(400, null, "Phone number and password are required")
      );
  }

  try {
    const existingUser = await User.findOne({ phone });

    if (!existingUser) {
      return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
    }

    // Check if Password is not set for this account.
    if (!existingUser.password) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Password is not set for this account."));
    }

    const isPasswordCorrect = await existingUser.matchPassword(password);

    if (!isPasswordCorrect) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Invalid password"));
    }

    // Generate a JWT token for login
    const token = existingUser.generateAuthToken();

    const userData = {
      _id: existingUser._id,
      phone: existingUser.phone,
      name: existingUser.name,
      email: existingUser.email,
      gender: existingUser.gender,
      role: existingUser.role,
      isNew: existingUser.isNew,
      createdAt: existingUser.createdAt,
      updatedAt: existingUser.updatedAt,
      authToken: token,
    };

    res.status(200).json(new apiResponse(200, userData, "You have logged in successfully."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Create password for user
const createPassword = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;

  if (!phone || !password) {
    return res
      .status(400)
      .json(
        new apiResponse(400, null, "Phone number and password are required")
      );
  }

  try {
    const user = await User.findOne({ phone });

    if (!user) {
      return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
    }

    // Check if the user has already set the password
    if (user.password) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Password already set for this user"));
    }

    const salt = await bcrypt.genSalt(10); // You can change the number of rounds if needed

    user.password = await bcrypt.hash(password, salt);

    await user.save();

    res
      .status(200)
      .json(new apiResponse(200, null, "Your password has been set successfully."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

//reset password for user
const resetPassword = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;

  if (!phone || !password) {
    return res
      .status(400)
      .json(
        new apiResponse(400, null, "Phone number and password are required")
      );
  }

  try {
    const user = await User.findOne({ phone });

    if (!user) {
      return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);

    await user.save();

    res
      .status(200)
      .json(new apiResponse(200, null, "Your password has been set successfully."));
  } catch (error) {
    res.status(500).json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

// Update password for user
const updatePassword = asyncHandler(async (req, res) => {
  const { phone, oldPassword, newPassword } = req.body;

  if (!phone || !oldPassword || !newPassword) {
    return res
      .status(400)
      .json(
        new apiResponse(
          400,
          null,
          "Phone number, old password, and new password are required"
        )
      );
  }

  const user = await User.findOne({ phone });

  if (!user) {
    return res.status(400).json(new apiResponse(400, null, "We couldn’t find an account associated with this phone number."));
  }

  // Check if the old password matches
  const isOldPasswordCorrect = await user.matchPassword(oldPassword);
  if (!isOldPasswordCorrect) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "The current password you entered is incorrect."));
  }

  // Hash and update with new password
  const salt = await bcrypt.genSalt(10);
  user.password = await bcrypt.hash(newPassword, salt);

  await user.save();

  res
    .status(200)
    .json(new apiResponse(200, null, "Your password has been updated successfully."));
});

const updateUserRole = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { role } = req.body;

  if (!userId || !role) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "User ID and role are required"));
  }

  if (!["User", "Admin"].includes(role)) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "The selected role is not valid."));
  }

  const user = await User.findById(userId);

  if (!user) {
    return res.status(404).json(new apiResponse(404, null, "We couldn’t find an account associated with this phone number."));
  }

  user.role = role;
  await user.save();

  res
    .status(200)
    .json(
      new apiResponse(
        200,
        { userId: user._id, role: user.role },
        "User role has been updated successfully."
      )
    );
});


export {
  registerOrLogin,
  createUser,
  verifyOtp,
  resendOtp,
  updateUserById,
  getAllUsers,
  getProfile,
  loginWithPassword,
  updateUserRole,
  updatePassword,
  resetPassword,
  deleteUser,
  createPassword,
};
