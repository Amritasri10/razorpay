import express from "express";
import dotenv from "dotenv";
import connectDB from "./config/db.js";
import cors from "cors";
import authRoutes from "./router/authRoutes.js";
import orderRoutes from "./router/orderRoutes.js";
import uploadRoutes from "./router/uploadRoutes.js";
import dashboardRoutes from "./router/dashboardRoutes.js";
import mongoose from "mongoose";
// Load environment variables
dotenv.config();
const app = express();

// CORS Configuration
const clientUrl = process.env.CLIENT_URL;
app.use(
  cors({
    origin: clientUrl || "*",
    credentials: true,
  })
);

// app.use(express.json());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/order", orderRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api", dashboardRoutes);


const PORT = process.env.PORT || 5000;
// Start the server and connect to the database
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  connectDB();
});
