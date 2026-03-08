import express from "express";
import { getDashboardStats } from "../controllers/dashboardController.js";
import { verifyJWT } from "../middlewares/authTypeMiddleware.js";

const router = express.Router();

// GET dashboard stats
router.get("/dashboard", verifyJWT, getDashboardStats);

export default router;
