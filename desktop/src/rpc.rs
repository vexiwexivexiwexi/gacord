use serde_json::{json, Map, Value};

pub const HANDSHAKE: u32 = 0;
pub const FRAME: u32 = 1;
pub const CLOSE: u32 = 2;
pub const PING: u32 = 3;
pub const PONG: u32 = 4;
pub const MAX_FRAME: usize = 64 * 1024;

pub fn encode(kind: u32, data: &Value) -> Vec<u8> {
    let body = data.to_string().into_bytes();
    let mut frame = Vec::with_capacity(body.len() + 8);
    frame.extend(kind.to_le_bytes());
    frame.extend((body.len() as u32).to_le_bytes());
    frame.extend(body);
    frame
}

pub fn header(bytes: [u8; 8]) -> Option<(u32, usize)> {
    let kind = u32::from_le_bytes(bytes[..4].try_into().ok()?);
    let size = u32::from_le_bytes(bytes[4..].try_into().ok()?) as usize;
    (kind <= PONG && size <= MAX_FRAME).then_some((kind, size))
}

#[derive(Default)]
pub struct Outcome {
    pub replies: Vec<Vec<u8>>,
    pub activity: Option<Value>,
    pub invite: Option<String>,
    pub close: bool,
}

pub struct Session {
    socket_id: String,
    client_id: Option<String>,
    pid: Value,
    host: String,
}

fn milliseconds(value: &Value, now: u64) -> Value {
    match value.as_f64() {
        Some(x) if x > 0.0 && x < now as f64 / 100.0 => json!((x * 1000.0) as u64),
        Some(x) => json!(x as u64),
        None => Value::Null,
    }
}

fn refuse(code: u32, message: &str) -> Outcome {
    Outcome { replies: vec![encode(CLOSE, &json!({ "code": code, "message": message }))], close: true, ..Default::default() }
}

impl Session {
    pub fn new(socket_id: String, host: &str) -> Self {
        Self { socket_id, client_id: None, pid: Value::Null, host: host.to_string() }
    }

    pub fn receive(&mut self, kind: u32, body: &[u8], now: u64) -> Outcome {
        let Ok(data) = serde_json::from_slice::<Value>(body) else { return refuse(1003, "Invalid data") };
        match (kind, self.client_id.is_some()) {
            (PING, _) => Outcome { replies: vec![encode(PONG, &data)], ..Default::default() },
            (PONG, _) => Outcome::default(),
            (HANDSHAKE, false) => self.handshake(&data),
            (FRAME, true) => self.request(&data, now),
            (CLOSE, _) => Outcome { close: true, ..Default::default() },
            _ => refuse(1003, "Unexpected message"),
        }
    }

    pub fn cleared(&self) -> Value {
        json!({ "socketId": self.socket_id, "pid": self.pid, "activity": null })
    }

    fn handshake(&mut self, data: &Value) -> Outcome {
        let version = data["v"].as_u64().or_else(|| data["v"].as_str()?.parse().ok()).unwrap_or(1);
        if version != 1 {
            return refuse(4004, "Invalid Version");
        }
        let id = data["client_id"].as_str().map(str::to_string).or_else(|| data["client_id"].as_u64().map(|x| x.to_string()));
        let Some(id) = id.filter(|x| !x.is_empty() && x.len() <= 20 && x.bytes().all(|b| b.is_ascii_digit())) else {
            return refuse(4000, "Invalid Client ID");
        };
        self.client_id = Some(id);
        let ready = json!({
            "cmd": "DISPATCH",
            "evt": "READY",
            "nonce": null,
            "data": {
                "v": 1,
                "config": { "cdn_host": self.host, "api_endpoint": format!("//{}/api", self.host), "environment": "production" },
                "user": { "id": "1", "username": "player", "discriminator": "0", "global_name": null, "avatar": null, "bot": false, "flags": 0, "premium_type": 0 }
            }
        });
        Outcome { replies: vec![encode(FRAME, &ready)], ..Default::default() }
    }

    fn request(&mut self, data: &Value, now: u64) -> Outcome {
        let command = data["cmd"].as_str().unwrap_or_default();
        let reply = |body: Value, event: Value| encode(FRAME, &json!({ "cmd": command, "data": body, "evt": event, "nonce": data["nonce"] }));
        match command {
            "SET_ACTIVITY" => {
                let given = &data["args"]["activity"];
                if data["args"]["pid"].is_number() {
                    self.pid = data["args"]["pid"].clone();
                }
                let Some(given) = given.as_object() else {
                    return Outcome { replies: vec![reply(Value::Null, Value::Null)], activity: Some(self.cleared()), ..Default::default() };
                };
                let mut echoed = given.clone();
                echoed.insert("application_id".into(), json!(self.client_id));
                echoed.insert("name".into(), json!(""));
                echoed.entry("type").or_insert(json!(0));
                Outcome {
                    replies: vec![reply(Value::Object(echoed), Value::Null)],
                    activity: Some(json!({ "socketId": self.socket_id, "pid": self.pid, "activity": self.activity(given, now) })),
                    ..Default::default()
                }
            }
            "INVITE_BROWSER" => {
                let code = data["args"]["code"].as_str().unwrap_or_default();
                if code.is_empty() || code.len() > 64 || !code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
                    return Outcome { replies: vec![reply(json!({ "code": 4011, "message": "Invalid invite" }), json!("ERROR"))], ..Default::default() };
                }
                Outcome { replies: vec![reply(json!({ "code": code }), Value::Null)], invite: Some(code.to_string()), ..Default::default() }
            }
            "SUBSCRIBE" | "UNSUBSCRIBE" => Outcome { replies: vec![reply(json!({ "evt": data["evt"] }), Value::Null)], ..Default::default() },
            _ => Outcome { replies: vec![reply(json!({ "code": 4000, "message": "Not supported" }), json!("ERROR"))], ..Default::default() },
        }
    }

    fn activity(&self, given: &Map<String, Value>, now: u64) -> Value {
        let mut activity = given.clone();
        activity.insert("application_id".into(), json!(self.client_id));
        activity.entry("type").or_insert(json!(0));
        activity.insert("flags".into(), json!(u8::from(given.get("instance").and_then(Value::as_bool) == Some(true))));
        let mut metadata = Map::new();
        if let Some(buttons) = given.get("buttons").and_then(Value::as_array) {
            metadata.insert("button_urls".into(), buttons.iter().map(|x| x["url"].clone()).collect());
            activity.insert("buttons".into(), buttons.iter().map(|x| x["label"].clone()).collect());
        }
        activity.insert("metadata".into(), Value::Object(metadata));
        if let Some(times) = given.get("timestamps").and_then(Value::as_object) {
            let times: Map<String, Value> = times.iter().map(|(key, value)| (key.clone(), milliseconds(value, now))).filter(|(_, value)| !value.is_null()).collect();
            activity.insert("timestamps".into(), Value::Object(times));
        }
        Value::Object(activity)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_790_000_000_000;

    fn decode(frame: &[u8]) -> (u32, Value) {
        let (kind, size) = header(frame[..8].try_into().unwrap()).unwrap();
        assert_eq!(size, frame.len() - 8);
        (kind, serde_json::from_slice(&frame[8..]).unwrap())
    }

    fn connected() -> Session {
        let mut session = Session::new("7".into(), "chat.example");
        let outcome = session.receive(HANDSHAKE, br#"{"v":1,"client_id":"42"}"#, NOW);
        assert_eq!(decode(&outcome.replies[0]).1["evt"], "READY");
        session
    }

    fn send(session: &mut Session, value: Value) -> Outcome {
        session.receive(FRAME, value.to_string().as_bytes(), NOW)
    }

    #[test]
    fn turns_a_game_update_into_an_activity() {
        let mut session = connected();
        let outcome = send(
            &mut session,
            json!({ "cmd": "SET_ACTIVITY", "nonce": "n", "args": { "pid": 12, "activity": {
                "details": "Level 3", "timestamps": { "start": 1_789_999_000 }, "buttons": [{ "label": "Join", "url": "https://a.example" }], "instance": true
            } } }),
        );
        let sent = outcome.activity.unwrap();
        assert_eq!(sent["socketId"], "7");
        assert_eq!(sent["pid"], 12);
        assert_eq!(sent["activity"]["application_id"], "42");
        assert_eq!(sent["activity"]["timestamps"]["start"], 1_789_999_000_000u64);
        assert_eq!(sent["activity"]["buttons"], json!(["Join"]));
        assert_eq!(sent["activity"]["metadata"]["button_urls"], json!(["https://a.example"]));
        assert_eq!(sent["activity"]["flags"], 1);
        let (_, reply) = decode(&outcome.replies[0]);
        assert_eq!((reply["nonce"].as_str(), reply["data"]["details"].as_str()), (Some("n"), Some("Level 3")));
    }

    #[test]
    fn clears_when_asked() {
        let mut session = connected();
        let sent = send(&mut session, json!({ "cmd": "SET_ACTIVITY", "args": { "pid": 12 } })).activity.unwrap();
        assert_eq!(sent, json!({ "socketId": "7", "pid": 12, "activity": null }));
    }

    #[test]
    fn keeps_millisecond_times() {
        assert_eq!(milliseconds(&json!(NOW), NOW), json!(NOW));
        assert_eq!(milliseconds(&json!("x"), NOW), Value::Null);
    }

    #[test]
    fn refuses_bad_starts() {
        for body in [r#"{"v":1}"#, r#"{"v":1,"client_id":"../x"}"#, r#"{"v":2,"client_id":"42"}"#, "nope"] {
            let outcome = Session::new("1".into(), "h").receive(HANDSHAKE, body.as_bytes(), NOW);
            assert!(outcome.close, "{body}");
        }
        assert!(Session::new("1".into(), "h").receive(FRAME, b"{}", NOW).close);
    }

    #[test]
    fn refuses_oversized_frames() {
        let mut bytes = [0u8; 8];
        bytes[4..].copy_from_slice(&(MAX_FRAME as u32 + 1).to_le_bytes());
        assert!(header(bytes).is_none());
    }

    #[test]
    fn only_opens_plain_invite_codes() {
        let mut session = connected();
        assert_eq!(send(&mut session, json!({ "cmd": "INVITE_BROWSER", "args": { "code": "abc-1" } })).invite.as_deref(), Some("abc-1"));
        assert!(send(&mut session, json!({ "cmd": "INVITE_BROWSER", "args": { "code": "../x" } })).invite.is_none());
    }
}
