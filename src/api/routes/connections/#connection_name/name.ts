import { route } from "@spacebar/api/middlewares";
import { connectByName } from "@spacebar/api/util/utility/namedConnections";
import { NamedConnectionSchema } from "@spacebar/schemas";
import { Request, Response, Router } from "express";

const router = Router({ mergeParams: true });

router.post(
    "/",
    route({ requestBody: "NamedConnectionSchema", authentication: "never", responses: { 204: {}, 400: { body: "APIErrorResponse" }, 409: { body: "APIErrorResponse" } } }),
    async (req: Request, res: Response) => {
        const { state, name } = req.body as NamedConnectionSchema;
        await connectByName(state, name);
        res.sendStatus(204);
    },
);

export default router;
