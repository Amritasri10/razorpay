import Razorpay from "razorpay";
import crypto from "crypto";
import Order from "../models/Order.modal.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import User from "../models/User.modal.js";
import mongoose from "mongoose";

// ===============================
// CREATE ORDER (Admin Pays)
// ===============================
const createOrder = asyncHandler(async (req, res) => {
  const { contributeType, amount, userId } = req.body;

  // Basic Validation
  if (!userId || !amount || !contributeType) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "All fields are required"));
  }

  if (isNaN(amount) || amount <= 0) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Amount must be a valid number"));
  }

  try {
    // Check if user exists
    const existingUser = await User.findById(userId);
    if (!existingUser) {
      return res
        .status(404)
        .json(new apiResponse(404, null, "User not found"));
    }

    // 🚨 Prevent duplicate order (same user + contributeType + pending/created)
    const duplicateOrder = await Order.findOne({
      user: userId,
      contributeType,
      status: { $in: ["created", "pending"] },
    });

    if (duplicateOrder) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Order already exists for this contribution type"));
    }

    // Razorpay instance
    const instance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_SECRET,
    });

    const razorpayOrder = await instance.orders.create({
      amount: amount * 100,
      currency: "INR",
    });

    // Create new order
    const newOrder = new Order({
      user: userId,
      paidBy: req.user._id, // admin id from JWT
      contributeType,
      amount,
      currency: "INR",
      razorpayOrderId: razorpayOrder.id,
      status: "created",
    });

    await newOrder.save();

    return res.status(201).json(
      new apiResponse(
        201,
        {
          orderId: newOrder._id,
          razorpayOrderId: razorpayOrder.id,
          amount: newOrder.amount,
          currency: newOrder.currency,
          contributeType:newOrder.contributeType,
          status: newOrder.status,
        },
        "Your order has been placed successfully."
      )
    );
  } catch (error) {
    console.error("Error creating order:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});



// ===============================
// PAYMENT VERIFICATION
// ===============================
const paymentVerification = asyncHandler(async (req, res) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

  // Basic validation
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res
      .status(400)
      .json(
        new apiResponse(400, null, "All payment verification fields are required")
      );
  }

  try {
    const existingOrder = await Order.findOne({ razorpayOrderId });

    if (!existingOrder) {
      return res
        .status(404)
        .json(new apiResponse(404, null, "We couldn’t find the requested order."));
    }

    if (existingOrder.status === "paid") {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Payment already processed"));
    }

    // 🔐 Signature Verification
    const body = `${razorpayOrderId}|${razorpayPaymentId}`;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpaySignature) {
      existingOrder.status = "failed";
      await existingOrder.save();

      return res
        .status(400)
        .json(new apiResponse(400, null, "Invalid signature"));
    }

    // Update order on successful verification
    existingOrder.razorpayPaymentId = razorpayPaymentId;
    existingOrder.razorpaySignature = razorpaySignature;
    existingOrder.status = "paid";

    await existingOrder.save();

    return res.status(200).json(
      new apiResponse(
        200,
        {
          orderId: existingOrder._id,
          razorpayOrderId: existingOrder.razorpayOrderId,
          razorpayPaymentId: existingOrder.razorpayPaymentId,
          status: existingOrder.status,
        },
        "Payment verified successfully"
      )
    );
  } catch (error) {
    console.error("Payment verification error:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});




// ===============================
// GET ALL ORDERS (Admin)
// ===============================
// Get all orders with pagination, search, and sorting
const getAllOrders = asyncHandler(async (req, res) => {
  try {
    const {
      isPagination = "true",
      page = 1,
      limit = 10,
      search,
      status,
      contributeType,
      sortBy = "recent",
    } = req.query;

    const parsedPage = parseInt(page);
    const parsedLimit = parseInt(limit);

    const match = {};

    // Direct filters
    if (status) {
      match.status = status;
    }

    if (contributeType) {
      match.contributeType = contributeType;
    }

    let pipeline = [
      {
        $lookup: {
          from: "users",
          localField: "user",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      { $match: match },
    ];

    // Global Search
    if (search) {
      const words = search
        .trim()
        .split(/\s+/)
        .map((word) => new RegExp(word.replace(/’/g, "'"), "i"));

      const orConditions = words.flatMap((regex) => [
        { "user.name": { $regex: regex } },
        { "user.email": { $regex: regex } },
        { status: { $regex: regex } },
        { contributeType: { $regex: regex } },
        ...(isNaN(search) ? [] : [{ amount: Number(search) }]),
      ]);

      pipeline.push({ $match: { $or: orConditions } });
    }

    // Sorting Logic
    if (sortBy === "recent") {
      pipeline.push({ $sort: { createdAt: -1, _id: -1 } });
    } else if (sortBy === "oldest") {
      pipeline.push({ $sort: { createdAt: 1, _id: 1 } });
    } else {
      pipeline.push({ $sort: { _id: -1 } });
    }

    // Count total
    const totalOrdersArr = await Order.aggregate([
      ...pipeline,
      { $count: "count" },
    ]);

    const total = totalOrdersArr[0]?.count || 0;

    pipeline.push({
  $project: {
    _id: 1,
    contributeType: 1,
    amount: 1,
    currency: 1,
    razorpayOrderId: 1,
    status: 1,
    createdAt: 1,
    updatedAt: 1,

    // User fields
    "user._id": 1,
    "user.name": 1,
    "user.phone": 1,
    "user.email": 1,
    "user.role": 1,
    "user.gender": 1,
    "user.profilepic": 1,

    // PaidBy fields
    "paidBy._id": 1,
    "paidBy.name": 1,
    "paidBy.role": 1,
  },
});

    // Pagination
    if (isPagination === "true") {
      pipeline.push(
        { $skip: (parsedPage - 1) * parsedLimit },
        { $limit: parsedLimit }
      );
    }

    const orders = await Order.aggregate(pipeline);

    res.status(200).json(
      new apiResponse(
        200,
        {
          orders,
          totalOrders: total,
          totalPages: Math.ceil(total / parsedLimit),
          currentPage: Number(parsedPage),
        },
        "Orders retrieved successfully"
      )
    );
  } catch (error) {
    res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});



// ===============================
// GET SINGLE ORDER
// ===============================
// ===============================
// GET SINGLE ORDER
// ===============================
const getOrderById = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  if (!orderId) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Order ID is required"));
  }

  try {
    const order = await Order.aggregate([
      {
        $match: { _id: new mongoose.Types.ObjectId(orderId) },
      },

      // Lookup user
      {
        $lookup: {
          from: "users",
          localField: "user",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },

      // Lookup paidBy
      {
        $lookup: {
          from: "users",
          localField: "paidBy",
          foreignField: "_id",
          as: "paidBy",
        },
      },
      {
        $unwind: {
          path: "$paidBy",
          preserveNullAndEmptyArrays: true,
        },
      },

      // Project only required fields
      {
        $project: {
          _id: 1,
          contributeType: 1,
          amount: 1,
          currency: 1,
          razorpayOrderId: 1,
          razorpayPaymentId: 1,
          status: 1,
          createdAt: 1,
          updatedAt: 1,

          "user._id": 1,
          "user.name": 1,
          "user.phone": 1,
          "user.email": 1,
          "user.role": 1,
          "user.gender": 1,
          "user.profilepic": 1,

          "paidBy._id": 1,
          "paidBy.name": 1,
          "paidBy.role": 1,
        },
      },
    ]);

    if (!order || order.length === 0) {
      return res
        .status(404)
        .json(new apiResponse(404, null, "We couldn’t find the requested order."));
    }

    return res.status(200).json(
      new apiResponse(
        200,
        order[0],
        "Order details retrieved successfully."
      )
    );
  } catch (error) {
    console.error("Error fetching order:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});




// ===============================
// DELETE ORDER
// ===============================
// ===============================
// DELETE ORDER
// ===============================
const deleteOrder = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  if (!orderId) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Order ID is required"));
  }

  try {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Invalid Order ID format"));
    }

    const deletedOrder = await Order.findByIdAndDelete(orderId);

    if (!deletedOrder) {
      return res
        .status(404)
        .json(new apiResponse(404, null, "The order you are trying to delete does not exist."));
    }

    return res.status(200).json(
      new apiResponse(
        200,
        {
          orderId: deletedOrder._id,
          contributeType: deletedOrder.contributeType,
          amount: deletedOrder.amount,
          currency: deletedOrder.currency,
          status: deletedOrder.status,
          createddAt: new Date(),
        },
        "The order has been deleted successfully."
      )
    );

  } catch (error) {
    console.error("Error deleting order:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});






// ===============================
// UPDATE ORDER STATUS
// ===============================
// ===============================
// UPDATE ORDER STATUS
// ===============================
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body;

  if (!orderId) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "Order ID is required"));
  }

  const ALLOWED_STATUSES = ["created", "paid", "failed"];

  if (!status || !ALLOWED_STATUSES.includes(status)) {
    return res
      .status(400)
      .json(new apiResponse(400, null, "The provided status value is invalid."));
  }

  try {
    const order = await Order.findById(orderId);

    if (!order) {
      return res
        .status(404)
        .json(new apiResponse(404, null, "We couldn’t find the requested order."));
    }

    // 🚨 Prevent changing status if already paid
    if (order.status === "paid") {
      return res
        .status(400)
        .json(new apiResponse(400, null, "Paid order status cannot be modified"));
    }

    order.status = status;
    await order.save();

    return res.status(200).json(
      new apiResponse(
        200,
        {
          orderId: order._id,
          status: order.status,
          updatedAt: order.updatedAt,
        },
        `Order status has been updated successfully.`
      )
    );
  } catch (error) {
    console.error("Error updating order status:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});



export {getAllOrders, getOrderById, updateOrderStatus, deleteOrder, paymentVerification, createOrder }
