use crate::window;
use std::{
    env,
    ffi::c_void,
    fs,
    io::{self, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    sync::{mpsc, Arc},
    thread,
    time::Duration,
};
use windows::{
    core::{Interface, GUID, HSTRING, PCWSTR},
    Win32::{
        Foundation::HANDLE,
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED},
            Registry::{RegDeleteKeyValueW, RegDeleteTreeW, RegGetValueW, RegSetKeyValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, REG_DWORD, REG_SZ, RRF_RT_REG_SZ},
        },
        UI::Shell::{FOLDERID_Desktop, FOLDERID_Programs, IShellLinkW, SHGetKnownFolderPath, ShellLink, KF_FLAG_DEFAULT},
    },
};

const NAME: &str = env!("APP_NAME");
const PROTOCOL: &str = env!("APP_PROTOCOL");
const PUBLISHER: &str = env!("APP_PUBLISHER");
const URL: &str = env!("APP_URL");
const VERSION: &str = env!("APP_VERSION");
const APP: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/app.exe"));
const LOADER: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/WebView2Loader.dll"));
const RUNTIME: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
const RUNTIME_CLIENT: &str = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const HIDDEN: u32 = 0x0800_0000;

fn folder() -> PathBuf {
    PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default()).join(NAME)
}

fn program() -> PathBuf {
    folder().join(format!("{NAME}.exe"))
}

fn uninstall_key() -> String {
    format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{NAME}")
}

fn write_text(key: &str, name: Option<&str>, text: &str) -> io::Result<()> {
    let value: Vec<u16> = text.encode_utf16().chain([0]).collect();
    let name = name.map(HSTRING::from);
    let name = name.as_ref().map_or(PCWSTR::null(), |x| PCWSTR(x.as_ptr()));
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), name, REG_SZ.0, Some(value.as_ptr().cast()), (value.len() * 2) as u32) }.ok().map_err(io::Error::other)
}

fn write_number(key: &str, name: &str, number: u32) {
    let _ = unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(name), REG_DWORD.0, Some((&raw const number).cast::<c_void>()), 4) };
}

fn read_text(root: HKEY, key: &str, name: &str) -> Option<String> {
    let mut buffer = [0u16; 512];
    let mut size = size_of_val(&buffer) as u32;
    unsafe { RegGetValueW(root, &HSTRING::from(key), &HSTRING::from(name), RRF_RT_REG_SZ, None, Some(buffer.as_mut_ptr().cast()), Some(&mut size)) }.ok().ok()?;
    Some(String::from_utf16_lossy(&buffer[..(size as usize / 2).saturating_sub(1)]))
}

fn has_runtime() -> bool {
    [(HKEY_LOCAL_MACHINE, format!(r"SOFTWARE\WOW6432Node\{RUNTIME_CLIENT}")), (HKEY_LOCAL_MACHINE, format!(r"SOFTWARE\{RUNTIME_CLIENT}")), (HKEY_CURRENT_USER, format!(r"Software\{RUNTIME_CLIENT}"))]
        .iter()
        .any(|(root, key)| read_text(*root, key, "pv").is_some_and(|x| !x.is_empty() && x != "0.0.0.0"))
}

fn agent() -> io::Result<ureq::Agent> {
    let tls = native_tls::TlsConnector::new().map_err(io::Error::other)?;
    Ok(ureq::AgentBuilder::new().tls_connector(Arc::new(tls)).timeout_connect(Duration::from_secs(20)).build())
}

fn offered_years() -> Vec<String> {
    let Ok(agent) = agent() else { return Vec::new() };
    let answer = agent.get(&format!("{URL}/era/years.json")).timeout(Duration::from_secs(8)).call();
    let Ok(text) = answer.map_err(io::Error::other).and_then(|x| x.into_string()) else { return Vec::new() };
    let mut years: Vec<String> = text.split('"').filter(|x| x.len() == 4 && x.bytes().all(|b| b.is_ascii_digit())).map(str::to_string).collect();
    years.sort_by(|a, b| b.cmp(a));
    years.dedup();
    years.truncate(window::MOST_YEARS);
    years
}

fn add_runtime() -> io::Result<()> {
    if has_runtime() {
        return Ok(());
    }
    let file = env::temp_dir().join(format!("{PROTOCOL}-webview2.exe"));
    let response = agent()?.get(RUNTIME).call().map_err(io::Error::other)?;
    io::copy(&mut response.into_reader(), &mut fs::File::create(&file)?)?;
    let status = Command::new(&file).args(["/silent", "/install"]).status()?;
    let _ = fs::remove_file(&file);
    if status.success() || has_runtime() {
        Ok(())
    } else {
        Err(io::Error::other("Microsoft's WebView2 could not be installed."))
    }
}

fn close_running_copy() {
    let pipe = format!(r"\\.\pipe\{PROTOCOL}-desktop-{}", env::var("USERNAME").unwrap_or_default().replace('\\', "_"));
    for _ in 0..50 {
        match fs::OpenOptions::new().write(true).open(&pipe) {
            Ok(mut running) => drop(running.write_all(b"quit")),
            Err(error) if error.kind() == io::ErrorKind::NotFound => return,
            Err(_) => {}
        }
        thread::sleep(Duration::from_millis(200));
    }
}

fn replace(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let fresh = path.with_extension("new");
    let old = path.with_extension("old");
    fs::write(&fresh, bytes)?;
    let _ = fs::remove_file(&old);
    if path.exists() {
        let mut moved = fs::rename(path, &old);
        for _ in 0..25 {
            if moved.is_ok() {
                break;
            }
            thread::sleep(Duration::from_millis(200));
            moved = fs::rename(path, &old);
        }
        moved?;
    }
    if let Err(error) = fs::rename(&fresh, path) {
        let _ = fs::rename(&old, path);
        return Err(error);
    }
    let _ = fs::remove_file(&old);
    Ok(())
}

fn known_folder(id: &GUID) -> Option<PathBuf> {
    unsafe {
        let text = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None::<HANDLE>).ok()?;
        let path = text.to_string().ok().map(PathBuf::from);
        CoTaskMemFree(Some(text.0.cast()));
        path
    }
}

fn shortcuts() -> Vec<PathBuf> {
    [known_folder(&FOLDERID_Desktop), known_folder(&FOLDERID_Programs)].into_iter().flatten().map(|x| x.join(format!("{NAME}.lnk"))).collect()
}

fn add_shortcut(path: &Path) -> windows::core::Result<()> {
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(program().as_path()))?;
        link.SetWorkingDirectory(&HSTRING::from(folder().as_path()))?;
        link.SetDescription(&HSTRING::from(NAME))?;
        link.cast::<IPersistFile>()?.Save(&HSTRING::from(path), true)
    }
}

fn install(update: bool, ask: bool) -> io::Result<Vec<String>> {
    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    window::step(1);
    add_runtime()?;
    window::step(2);
    close_running_copy();
    let first = !program().exists();
    fs::create_dir_all(folder())?;
    replace(&folder().join("WebView2Loader.dll"), LOADER)?;
    replace(&program(), APP)?;
    let remover = folder().join("Uninstall.exe");
    replace(&remover, &fs::read(env::current_exe()?)?)?;

    window::step(3);
    let target = program().display().to_string();
    let key = uninstall_key();
    write_text(&key, Some("DisplayName"), NAME)?;
    write_text(&key, Some("DisplayVersion"), VERSION)?;
    write_text(&key, Some("DisplayIcon"), &target)?;
    write_text(&key, Some("Publisher"), PUBLISHER)?;
    write_text(&key, Some("URLInfoAbout"), URL)?;
    write_text(&key, Some("InstallLocation"), &folder().display().to_string())?;
    write_text(&key, Some("UninstallString"), &format!("\"{}\" --uninstall", remover.display()))?;
    write_text(&key, Some("QuietUninstallString"), &format!("\"{}\" --uninstall --quiet", remover.display()))?;
    write_number(&key, "NoModify", 1);
    write_number(&key, "NoRepair", 1);
    write_number(&key, "EstimatedSize", ((APP.len() + LOADER.len()) / 1024) as u32);
    let link = format!(r"Software\Classes\{PROTOCOL}");
    write_text(&link, None, &format!("URL:{NAME}"))?;
    write_text(&link, Some("URL Protocol"), "")?;
    write_text(&format!(r"{link}\shell\open\command"), None, &format!("\"{target}\" \"%1\""))?;
    if first || !update {
        shortcuts().iter().for_each(|x| drop(add_shortcut(x)));
    }
    if first {
        write_text(RUN_KEY, Some(NAME), &format!("\"{target}\" --autostart"))?;
    }
    let years = if ask { offered_years() } else { Vec::new() };
    window::step(4);
    Ok(years)
}

fn uninstall() {
    close_running_copy();
    for path in shortcuts() {
        let _ = fs::remove_file(path);
    }
    unsafe {
        let _ = RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(uninstall_key()));
        let _ = RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(format!(r"Software\Classes\{PROTOCOL}")));
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(RUN_KEY), &HSTRING::from(NAME));
    }
    for _ in 0..25 {
        if !program().exists() || fs::remove_file(program()).is_ok() {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }
    let _ = fs::remove_file(folder().join("WebView2Loader.dll"));
    let remover = folder().join("Uninstall.exe");
    let script = format!("/c ping 127.0.0.1 -n 3 >nul & del /q \"{}\" & rmdir \"{}\"", remover.display(), folder().display());
    let _ = Command::new("cmd.exe").raw_arg(script).current_dir(env::temp_dir()).creation_flags(HIDDEN).spawn();
}

pub fn run() {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let has = |flag: &str| arguments.iter().any(|x| x == flag);
    if has("--uninstall") {
        return uninstall();
    }
    let (update, quiet) = (has("--update"), has("--quiet"));
    let (sender, done) = mpsc::channel();
    thread::spawn(move || sender.send(install(update, !update && !quiet)));
    let result = if quiet { done.recv().ok().map(|x| (x, None)) } else { window::show_until(NAME, &done, |x| x.as_ref().map_or(Vec::new(), Clone::clone)) };
    match result {
        Some((Ok(years), chosen)) if !quiet => {
            let mut app = Command::new(program());
            if let Some(chosen) = chosen {
                app.arg(if chosen == 0 { "--year=current".to_string() } else { format!("--year={}", years[chosen]) });
            }
            let _ = app.current_dir(folder()).spawn();
        }
        Some((Ok(_), _)) => {}
        Some((Err(error), _)) => {
            if !quiet {
                window::complain(NAME, &format!("{NAME} could not be installed. Check your connection and try again.\n\n{error}"));
            }
            std::process::exit(1);
        }
        None => std::process::exit(1),
    }
}
