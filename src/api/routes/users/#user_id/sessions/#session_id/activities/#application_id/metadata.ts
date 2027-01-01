import { route } from "@spacebar/api/middlewares";
import { activityMetadata } from "@spacebar/api/util/utility/activityMetadata";
import { Request, Response, Router } from "express";

const router: Router = Router({ mergeParams: true });

router.get("/", route({ responses: { 200: {}, 404: { body: "APIErrorResponse" } } }), async (req: Request, res: Response) => {
    const { user_id, session_id, application_id } = req.params as Record<string, string>;
    res.json(await activityMetadata(req.user_id, user_id === "@me" ? req.user_id : user_id, session_id, application_id));
});

export default router;
