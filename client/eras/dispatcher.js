const activityStore = {
    name: "game activity in the activity store",
    match: /(?<=\()([\w$]+\.(?:default|Z))(?=,\{OVERLAY_INITIALIZE:[\s\S]{0,90}?START_SESSION:[\s\S]{0,60}?LOCAL_ACTIVITY_UPDATE:)/g,
    replace: "window.ERA.dispatcher=$1",
};
const runningGames = {
    name: "game activity in the running game store",
    match: /(?<=\()([\w$]+(?:\["default"\]|\.default))(?=,\{RUNNING_GAMES_CHANGE:\w+,CANDIDATE_GAMES_CHANGE:)/,
    replace: "window.ERA.dispatcher=$1",
};
const testGames = {
    name: "game activity in the first client",
    match: /window\.fakePids=function\(e\)\{(\w+\["default"\])/,
    replace: "window.ERA.dispatcher=$1;$&",
};

module.exports = (year, main) => [{ ...(year === 2015 ? testGames : year < 2018 ? runningGames : activityStore), required: main }];
