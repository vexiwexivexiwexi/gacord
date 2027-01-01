import { route } from "@spacebar/api/middlewares";
import { Request, Response, Router } from "express";

const router = Router({ mergeParams: true });

router.get("/", route({}), (req: Request, res: Response) => {
    res.json({ age_group: "adult", teen_audit_log: null, linked_users: [], users: [] });
});

router.get("/link-code", route({}), (req: Request, res: Response) => {
    res.json({ link_code: null, expires_at: null });
});

export default router;
