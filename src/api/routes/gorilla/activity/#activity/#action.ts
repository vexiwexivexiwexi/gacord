import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { HTTPError } from "lambert-server/HTTPError";
import { ACTIVITIES, Activity, completeActivity, startActivity } from "@spacebar/api/util/utility/lastMeadow";

const router = Router({ mergeParams: true });

router.post("/", route({ description: "Last Meadow Online: `start` or `complete` gathering, crafting or combat" }), async (req: Request, res: Response) => {
    const { activity, action } = req.params as { activity: string; action: string };
    if (!ACTIVITIES.includes(activity as Activity) || !["start", "complete"].includes(action)) throw new HTTPError("Unknown activity", 404);
    res.json(await (action === "start" ? startActivity : completeActivity)(req.user_id, activity as Activity));
});

export default router;
