import { Router, type IRouter } from "express";
import healthRouter from "./health";
import listingsRouter from "./listings";
import scrapeRouter from "./scrape";

const router: IRouter = Router();

router.use(healthRouter);
router.use(listingsRouter);
router.use(scrapeRouter);

export default router;
