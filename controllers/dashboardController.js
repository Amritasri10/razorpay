import mongoose from "mongoose";
import User from "../models/User.modal.js";
import Order from "../models/Order.modal.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asynchandler.js";

// DASHBOARD STATS
const getDashboardStats = asyncHandler(async (req, res) => {
  try {
    // -------------------- Users --------------------
    const totalUsers = await User.countDocuments({});
    const activeUsers = await User.countDocuments({ activeStatus: true });

    // -------------------- Orders / Contributions --------------------
    const contributionsAgg = await Order.aggregate([
      {
        $group: {
          _id: null,
          totalContributions: { $sum: "$amount" },
          totalPayments: { $sum: 1 },
          paidPayments: {
            $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] },
          },
          pendingPayments: {
            $sum: { $cond: [{ $eq: ["$status", "created"] }, 1, 0] },
          },
        },
      },
    ]);

    const contributionsStats = contributionsAgg[0] || {
      totalContributions: 0,
      totalPayments: 0,
      paidPayments: 0,
      pendingPayments: 0,
    };

    // -------------------- Contributions by Type --------------------
    const contributionsByType = await Order.aggregate([
      {
        $group: {
          _id: "$contributeType",
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
          paidCount: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } },
          pendingCount: { $sum: { $cond: [{ $eq: ["$status", "created"] }, 1, 0] } },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]);

    // -------------------- Recent Payments (last 5) --------------------
    const recentPayments = await Order.aggregate([
      { $sort: { createdAt: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: "users",
          localField: "user",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $project: {
          paymentId: "$_id",
          amount: 1,
          contributeType: 1,
          status: 1,
          createdAt: 1,
          "user.userId": "$user._id",
          "user.name": "$user.name",
          "user.phone": "$user.phone",
        },
      },
    ]);

    // -------------------- Response --------------------
    return res.status(200).json(
      new apiResponse(
        200,
        {
          totalUsers,
          activeUsers,
          totalContributions: contributionsStats.totalContributions,
          totalPayments: contributionsStats.totalPayments,
          paidPayments: contributionsStats.paidPayments,
          pendingPayments: contributionsStats.pendingPayments,
          contributionsByType,
          recentPayments,
        },
        "Dashboard statistics retrieved successfully"
      )
    );
  } catch (error) {
    console.error("Dashboard Stats Error:", error);
    return res
      .status(500)
      .json(new apiResponse(500, null, `Error: ${error.message}`));
  }
});

export { getDashboardStats };
