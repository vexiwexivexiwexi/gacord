import definePlugin from "@utils/types";

import { FosscordAuthor } from "../fosscordCore/shared";

type SortOption = { value: string; label: string };

export default definePlugin({
    name: "FosscordShopSort",
    description: "Keeps the Shop's sort menu filled in after Shuffle, where Discord's goes back to Select",
    authors: [FosscordAuthor],
    required: true,

    sortOptions(options: SortOption[], current: string) {
        return current === "random" ? [{ value: "random", label: "Shuffled" }, ...options] : options;
    },

    patches: [
        {
            find: "showRecommendationOption:",
            replacement: {
                match: /(sortType:(\i),setSortType:.{0,60}?sortOptions:)(\i\.useMemo\(.{0,600}?\[\i\]\))(?=,showRecommendationOption:)/,
                replace: "$1$self.sortOptions($3,$2)",
            },
        },
    ],
});
