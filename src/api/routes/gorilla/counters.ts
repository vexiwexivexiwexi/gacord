import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { counters } from "@spacebar/api/util/utility/lastMeadow";

const router = Router({ mergeParams: true });

router.get("/", route({ description: "Last Meadow Online: supplies and players shared by the whole instance" }), async (req: Request, res: Response) => {
    res.json(await counters());
});

export default router;
