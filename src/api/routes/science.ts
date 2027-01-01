import { route } from "@spacebar/api/middlewares";
import { logClientCrashes } from "@spacebar/api/util/utility/clientCrashes";
import { Request, Response, Router } from "express";

const router = Router({ mergeParams: true });

router.post(
    "/",
    route({
        responses: {
            204: {},
        },
        authentication: "never",
    }),
    (req: Request, res: Response) => {
        logClientCrashes(req.body, req.get("user-agent"));
        res.sendStatus(204);
    },
);

export default router;
