import { Router, type IRouter } from "express";
import healthRouter from "./health";
import listingsRouter from "./listings";
import scrapeRouter from "./scrape";
import authRouter from "./auth";
import { requireAuth } from "../middleware/require-auth";

const router: IRouter = Router();

router.use(authRouter);
router.use(healthRouter);
router.use(requireAuth, listingsRouter);
router.use(requireAuth, scrapeRouter);

export default router;
