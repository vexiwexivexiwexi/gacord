use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

pub const DETECTED: &str = "game";

pub fn detected(activities: &BTreeMap<String, Value>) -> Value {
    let reported = |game: &Value| {
        activities
            .iter()
            .any(|(id, x)| id != DETECTED && (x["activity"]["application_id"] == game["activity"]["application_id"] || (!x["pid"].is_null() && x["pid"] == game["pid"])))
    };
    activities.get(DETECTED).filter(|x| !reported(x)).cloned().unwrap_or_else(|| json!({ "socketId": DETECTED, "activity": null }))
}

struct Executable {
    game: usize,
    path: String,
    exact: bool,
    arguments: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Game {
    pub id: String,
    pub name: String,
}

#[derive(Default)]
pub struct GameList {
    games: Vec<Game>,
    by_file: HashMap<String, Vec<Executable>>,
}

const WIDTH_MARKS: [&str; 4] = ["_64", ".x64", "x64", "64"];

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn normalize(path: &str) -> String {
    path.to_lowercase().replace('\\', "/")
}

impl GameList {
    pub fn parse(text: &str) -> Option<Self> {
        let source: Vec<Value> = serde_json::from_str(text).ok()?;
        let mut list = Self::default();
        for game in &source {
            let (Some(id), Some(name)) = (game["id"].as_str(), game["name"].as_str()) else { continue };
            let index = list.games.len();
            let mut known = false;
            for executable in game["executables"].as_array().into_iter().flatten() {
                if executable["is_launcher"].as_bool() == Some(true) || executable["os"].as_str().is_some_and(|os| os != "win32") {
                    continue;
                }
                let Some(raw) = executable["name"].as_str() else { continue };
                let path = normalize(raw.trim_start_matches('>'));
                if path.is_empty() {
                    continue;
                }
                known = true;
                list.by_file.entry(file_name(&path).to_string()).or_default().push(Executable {
                    game: index,
                    exact: raw.starts_with('>'),
                    arguments: executable["arguments"].as_str().filter(|x| !x.is_empty()).map(str::to_lowercase),
                    path,
                });
            }
            if known {
                list.games.push(Game { id: id.to_string(), name: name.to_string() });
            }
        }
        Some(list)
    }

    pub fn len(&self) -> usize {
        self.games.len()
    }

    pub fn is_empty(&self) -> bool {
        self.games.is_empty()
    }

    pub fn find(&self, path: &str, command_line: impl Fn() -> Option<String>) -> Option<&Game> {
        let path = normalize(path);
        let mut candidates = vec![path.clone()];
        candidates.extend(WIDTH_MARKS.iter().filter(|mark| path.contains(**mark)).map(|mark| path.replace(mark, "")));
        let mut arguments: Option<Option<String>> = None;
        for (turn, candidate) in candidates.iter().enumerate() {
            for executable in self.by_file.get(file_name(candidate)).into_iter().flatten() {
                let matches = if executable.exact {
                    turn == 0 && file_name(candidate) == executable.path
                } else {
                    candidate == &executable.path || candidate.ends_with(&format!("/{}", executable.path))
                };
                if !matches {
                    continue;
                }
                if let Some(wanted) = &executable.arguments {
                    let given = arguments.get_or_insert_with(|| command_line().map(|x| x.to_lowercase()));
                    if !given.as_ref().is_some_and(|x| x.contains(wanted)) {
                        continue;
                    }
                }
                return self.games.get(executable.game);
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIST: &str = r#"[
        {"id":"1","name":"Shooter","executables":[{"name":"shooter/bin/game.exe","os":"win32","is_launcher":false},{"name":"launcher.exe","os":"win32","is_launcher":true}]},
        {"id":"2","name":"Blocks","executables":[{"name":"javaw.exe","os":"win32","arguments":"net.minecraft.client.main.Main"}]},
        {"id":"3","name":"Exact","executables":[{"name":">tiny.exe","os":"win32"}]},
        {"id":"4","name":"Mac only","executables":[{"name":"mac.app","os":"darwin"}]},
        {"id":"5","name":"Racer","executables":[{"name":"racer.exe","os":"win32"}]}
    ]"#;

    fn find(path: &str, arguments: Option<&str>) -> Option<String> {
        GameList::parse(LIST).unwrap().find(path, || arguments.map(str::to_string)).map(|x| x.name.clone())
    }

    #[test]
    fn matches_whole_path_segments() {
        assert_eq!(find(r"C:\Games\Shooter\bin\Game.exe", None).as_deref(), Some("Shooter"));
        assert_eq!(find(r"C:\Games\NotShooter\bin\Game.exe", None), None);
        assert_eq!(find(r"C:\Other\game.exe", None), None);
        assert_eq!(find(r"C:\mytiny.exe", None), None);
        assert_eq!(find(r"C:\tiny.exe", None).as_deref(), Some("Exact"));
    }

    #[test]
    fn ignores_launchers_and_other_systems() {
        assert_eq!(find(r"C:\Games\launcher.exe", None), None);
        assert_eq!(find("/Applications/mac.app", None), None);
        assert_eq!(GameList::parse(LIST).unwrap().len(), 4);
    }

    #[test]
    fn needs_the_listed_arguments() {
        let java = r"C:\Java\bin\javaw.exe";
        assert_eq!(find(java, Some("javaw -cp x net.minecraft.client.main.Main")).as_deref(), Some("Blocks"));
        assert_eq!(find(java, Some("javaw -jar editor.jar")), None);
        assert_eq!(find(java, None), None);
    }

    #[test]
    fn accepts_64_bit_names() {
        for name in ["racer64.exe", "racer_64.exe", "racer.x64.exe", "racerx64.exe"] {
            assert_eq!(find(&format!(r"C:\{name}"), None).as_deref(), Some("Racer"), "{name}");
        }
    }

    #[test]
    fn hides_a_detected_game_that_reports_itself() {
        let entry = |socket: &str, pid: u32, id: &str| (socket.to_string(), json!({ "socketId": socket, "pid": pid, "activity": { "application_id": id } }));
        let shown = |entries: Vec<(String, Value)>| !detected(&entries.into_iter().collect())["activity"].is_null();
        assert!(shown(vec![entry(DETECTED, 5, "1")]));
        assert!(shown(vec![entry(DETECTED, 5, "1"), entry("ipc-0", 9, "2")]));
        assert!(!shown(vec![entry(DETECTED, 5, "1"), entry("ipc-0", 5, "2")]));
        assert!(!shown(vec![entry(DETECTED, 5, "1"), entry("ipc-0", 9, "1")]));
        assert!(!shown(vec![]));
    }

    #[test]
    fn refuses_a_broken_list() {
        assert!(GameList::parse("<html>").is_none());
    }
}
