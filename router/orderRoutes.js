import { Router } from "express";
import {
    createOrder,
    paymentVerification,
    getAllOrders,
    getOrderById,
    deleteOrder,
    updateOrderStatus,
} from "../controllers/OrderController.js";
import { verifyJWT , authorizeUserType} from "../middlewares/authTypeMiddleware.js";

const routes = Router();

// routes.route("/create-order").post(createOrder);
routes.post(
  "/create-order",
  verifyJWT,
  authorizeUserType("Admin"),
  createOrder
);

routes.route("/payment-verification").post(paymentVerification);
routes.route("/all-orders").get(getAllOrders);
routes.route("/:orderId").get(getOrderById);
routes.route("/:orderId").delete(deleteOrder);
routes.route("/update-status/:orderId").patch(updateOrderStatus);

export default routes;
