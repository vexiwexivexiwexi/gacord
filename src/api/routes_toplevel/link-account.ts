import fs from "node:fs/promises";
import path from "node:path";
import { Router, Response, Request } from "express";
import { route } from "@spacebar/api/middlewares";
import { readNamedConnectionState } from "@spacebar/api/util/utility/namedConnections";
import { PUBLIC_ASSETS_FOLDER, brandPage } from "@spacebar/util";

const router = Router({ mergeParams: true });

router.get(
    "/",
    route({
        spacebarOnly: true,
        authentication: "never",
    }),
    async (req: Request, res: Response) => {
        const request = readNamedConnectionState(req.query.state);
        const fields = {
            __LINK_TITLE__: request ? `Connect ${request.platform.name}` : "This link has expired",
            __LINK_TEXT__: request
                ? "It shows on your profile without a checkmark, because we can't check that the account is yours."
                : "Close this window and pick the account again.",
            __LINK_FORM__: request ? "" : "hidden",
            __LINK_LABEL__: request?.platform.label ?? "",
            __LINK_EXAMPLE__: request?.platform.example ?? "",
            __LINK_TYPE__: request?.type ?? "",
        };
        const page = await fs.readFile(path.join(PUBLIC_ASSETS_FOLDER, "link-account.html"), "utf8");
        res.status(request ? 200 : 400)
            .set("Cache-Control", "no-store")
            .set("Referrer-Policy", "no-referrer")
            .type("html")
            .send(brandPage(Object.entries(fields).reduce((html, [key, value]) => html.replaceAll(key, value), page)));
    },
);

export default router;
