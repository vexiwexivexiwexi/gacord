import definePlugin from "@utils/types";
import { findStoreLazy } from "@webpack";
import { UserStore } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";

const MAX_EXTRA_BOOSTS = 100;
const NITRO_BOOSTS = 2;

const GuildBoostSlotStore = findStoreLazy("GuildBoostSlotStore");

export default definePlugin({
    name: "FosscordBoostQuantity",
    description: "Lets people get as many Server Boosts at once as this instance allows, instead of Discord's 30.",
    authors: [FosscordAuthor],
    required: true,

    maxBoosts() {
        const owned = Object.keys(GuildBoostSlotStore?.boostSlots ?? {}).length;
        const fromNitro = UserStore.getCurrentUser()?.premiumType === 2 ? NITRO_BOOSTS : 0;
        return Math.max(1, MAX_EXTRA_BOOSTS - Math.max(0, owned - fromNitro));
    },

    patches: [
        {
            find: "existingSlotNotice:",
            replacement: {
                match: /minValue:1,maxValue:30\}/,
                replace: "minValue:1,maxValue:$self.maxBoosts()}",
            },
        },
    ],
});
