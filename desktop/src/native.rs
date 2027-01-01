use desktop::{
    games::{GameList, DETECTED},
    rpc, APP_URL,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    ffi::c_void,
    fs::File,
    io::{Read, Write},
    os::windows::io::FromRawHandle,
    sync::Arc,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use windows::{
    core::{HSTRING, PWSTR},
    Win32::{
        Foundation::{CloseHandle, ERROR_FILE_NOT_FOUND, ERROR_PIPE_CONNECTED, HANDLE, INVALID_HANDLE_VALUE, UNICODE_STRING},
        Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX},
        System::{
            Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS},
            LibraryLoader::{GetModuleHandleW, GetProcAddress},
            Pipes::{ConnectNamedPipe, CreateNamedPipeW, WaitNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES, PIPE_WAIT},
            Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION},
        },
    },
};

const SCAN_EVERY: Duration = Duration::from_secs(5);
const LIST_RETRY: Duration = Duration::from_secs(60);
const LIST_LIMIT: u64 = 64 * 1024 * 1024;
const COMMAND_LINE_INFORMATION: u32 = 60;

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |x| x.as_millis() as u64)
}

pub fn agent() -> ureq::Agent {
    let builder = ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(10)).timeout_read(Duration::from_secs(30));
    match native_tls::TlsConnector::new() {
        Ok(tls) => builder.tls_connector(Arc::new(tls)).build(),
        Err(_) => builder.build(),
    }
}

pub struct Pipe {
    name: HSTRING,
    next: Option<HANDLE>,
}

unsafe impl Send for Pipe {}

fn instance(name: &HSTRING, first: bool) -> Option<HANDLE> {
    let mode = if first { PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE } else { PIPE_ACCESS_DUPLEX };
    let kind = PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS;
    let handle = unsafe { CreateNamedPipeW(name, mode, kind, PIPE_UNLIMITED_INSTANCES, 65536, 65536, 0, None) };
    (handle != INVALID_HANDLE_VALUE).then_some(handle)
}

impl Pipe {
    pub fn claim(name: &str) -> Option<Self> {
        let name = HSTRING::from(format!(r"\\.\pipe\{name}"));
        let waited = unsafe { WaitNamedPipeW(&name, 1) }.ok();
        if !waited.is_err_and(|error| error.code() == ERROR_FILE_NOT_FOUND.to_hresult()) {
            return None;
        }
        let first = instance(&name, true)?;
        Some(Self { name, next: Some(first) })
    }

    pub fn accept(&mut self) -> Option<File> {
        let handle = self.next.take().or_else(|| instance(&self.name, false))?;
        let connected = unsafe { ConnectNamedPipe(handle, None) };
        self.next = instance(&self.name, false);
        if connected.is_err_and(|error| error.code() != ERROR_PIPE_CONNECTED.to_hresult()) {
            let _ = unsafe { CloseHandle(handle) };
            return None;
        }
        Some(unsafe { File::from_raw_handle(handle.0) })
    }
}

pub fn serve_games(send: impl Fn(Value) + Clone + Send + 'static, invite: impl Fn(String) + Clone + Send + 'static) {
    let Some(mut pipe) = (0..10).find_map(|x| Pipe::claim(&format!("discord-ipc-{x}"))) else { return };
    let host = APP_URL.split("//").nth(1).unwrap_or_default();
    thread::spawn(move || {
        for id in 0u64.. {
            let Some(connection) = pipe.accept() else {
                thread::sleep(Duration::from_millis(500));
                continue;
            };
            let (send, invite) = (send.clone(), invite.clone());
            thread::spawn(move || {
                let mut session = rpc::Session::new(format!("ipc-{id}"), host);
                let mut active = false;
                talk(connection, &mut session, &mut active, &send, &invite);
                if active {
                    send(session.cleared());
                }
            });
        }
    });
}

fn talk(mut connection: File, session: &mut rpc::Session, active: &mut bool, send: &impl Fn(Value), invite: &impl Fn(String)) {
    loop {
        let mut head = [0u8; 8];
        if connection.read_exact(&mut head).is_err() {
            return;
        }
        let Some((kind, size)) = rpc::header(head) else { return };
        let mut body = vec![0u8; size];
        if connection.read_exact(&mut body).is_err() {
            return;
        }
        let outcome = session.receive(kind, &body, now());
        for reply in outcome.replies {
            if connection.write_all(&reply).is_err() {
                return;
            }
        }
        if let Some(activity) = outcome.activity {
            *active = !activity["activity"].is_null();
            send(activity);
        }
        if let Some(code) = outcome.invite {
            invite(code);
        }
        if outcome.close {
            return;
        }
    }
}

fn processes() -> Vec<u32> {
    let mut found = Vec::new();
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return found };
        let mut entry = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        while Process32NextW(snapshot, &mut entry).is_ok() {
            found.push(entry.th32ProcessID);
        }
        let _ = CloseHandle(snapshot);
    }
    found
}

fn with_process<T>(pid: u32, read: impl FnOnce(HANDLE) -> Option<T>) -> Option<T> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let value = read(handle);
        let _ = CloseHandle(handle);
        value
    }
}

fn image_path(pid: u32) -> Option<String> {
    with_process(pid, |handle| {
        let mut buffer = vec![0u16; 1024];
        let mut length = buffer.len() as u32;
        unsafe { QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buffer.as_mut_ptr()), &mut length) }.ok()?;
        Some(String::from_utf16_lossy(&buffer[..length as usize]))
    })
}

fn command_line(pid: u32) -> Option<String> {
    type Query = unsafe extern "system" fn(HANDLE, u32, *mut c_void, u32, *mut u32) -> i32;
    with_process(pid, |handle| unsafe {
        let library = GetModuleHandleW(windows::core::w!("ntdll.dll")).ok()?;
        let query: Query = std::mem::transmute(GetProcAddress(library, windows::core::s!("NtQueryInformationProcess"))?);
        let mut buffer = vec![0u64; 8192];
        let mut length = 0;
        if query(handle, COMMAND_LINE_INFORMATION, buffer.as_mut_ptr().cast(), (buffer.len() * 8) as u32, &mut length) < 0 {
            return None;
        }
        let text = &*(buffer.as_ptr().cast::<UNICODE_STRING>());
        (!text.Buffer.is_null()).then(|| String::from_utf16_lossy(std::slice::from_raw_parts(text.Buffer.0, text.Length as usize / 2)))
    })
}

fn game_list() -> Option<GameList> {
    let mut text = String::new();
    let response = agent().get(&format!("{APP_URL}/desktop/games.json")).call().ok()?;
    response.into_reader().take(LIST_LIMIT).read_to_string(&mut text).ok()?;
    GameList::parse(&text).filter(|x| !x.is_empty())
}

pub fn watch_games(send: impl Fn(Value) + Send + 'static) {
    thread::spawn(move || {
        let list = loop {
            match game_list() {
                Some(list) => break list,
                None => thread::sleep(LIST_RETRY),
            }
        };
        let mut checked: HashMap<u32, (String, Option<(String, String, u64)>)> = HashMap::new();
        let mut shown: Option<(u32, String)> = None;
        loop {
            let running = processes();
            checked.retain(|pid, _| running.contains(pid));
            for pid in running {
                let Some(path) = image_path(pid) else { continue };
                if checked.get(&pid).is_some_and(|(known, _)| known == &path) {
                    continue;
                }
                let game = list.find(&path, || command_line(pid)).map(|x| (x.id.clone(), x.name.clone(), now()));
                checked.insert(pid, (path, game));
            }
            let playing = checked.iter().filter_map(|(pid, (_, game))| game.as_ref().map(|x| (*pid, x))).max_by_key(|(_, (_, _, since))| *since);
            let current = playing.map(|(pid, (id, _, _))| (pid, id.clone()));
            if current != shown {
                send(match playing {
                    Some((pid, (id, name, since))) => {
                        json!({ "socketId": DETECTED, "pid": pid, "activity": { "application_id": id, "name": name, "type": 0, "flags": 0, "timestamps": { "start": since } } })
                    }
                    None => json!({ "socketId": DETECTED, "activity": null }),
                });
                shown = current;
            }
            thread::sleep(SCAN_EVERY);
        }
    });
}
