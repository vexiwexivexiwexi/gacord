import { route } from "@spacebar/api/middlewares";
import { ExternalAssetsSchema } from "@spacebar/schemas";
import { externalProxyPath } from "@spacebar/util/util/MediaProxy";
import { Request, Response, Router } from "express";

const router = Router({ mergeParams: true });

router.post("/", route({ requestBody: "ExternalAssetsSchema", responses: { 200: {} } }), (req: Request, res: Response) => {
    const { urls } = req.body as ExternalAssetsSchema;
    const assets = urls.flatMap((url) => {
        const parsed = url.length <= 1024 ? URL.parse(url) : null;
        if (!parsed || !/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) return [];
        return [{ url, external_asset_path: externalProxyPath(parsed).slice(1) }];
    });
    res.json(assets);
});

export default router;
