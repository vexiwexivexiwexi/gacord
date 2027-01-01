use desktop::{APP_NAME, APP_PROTOCOL};
use serde_json::{json, Value};
use std::{env, fs, io::Write, path::PathBuf};
use windows::{
    core::{w, HSTRING},
    Win32::{
        System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ},
        UI::{
            Shell::ShellExecuteW,
            WindowsAndMessaging::{AllowSetForegroundWindow, MessageBoxW, ASFW_ANY, MB_ICONERROR, MB_OK, SW_SHOWNORMAL},
        },
    },
};

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

pub fn data_folder() -> PathBuf {
    PathBuf::from(env::var_os("APPDATA").unwrap_or_default()).join(APP_NAME)
}

pub fn control_pipe() -> String {
    format!("{APP_PROTOCOL}-desktop-{}", env::var("USERNAME").unwrap_or_default().replace('\\', "_"))
}

pub fn tell_running_copy(message: &str) -> bool {
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    fs::OpenOptions::new().write(true).open(format!(r"\\.\pipe\{}", control_pipe())).and_then(|mut x| x.write_all(message.as_bytes())).is_ok()
}

pub fn open_outside(url: &str) {
    let known = ["https://", "http://", "mailto:"].iter().any(|x| url.to_lowercase().starts_with(x));
    if known {
        unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), None, None, SW_SHOWNORMAL) };
    }
}

pub fn complain(text: &str) {
    unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(APP_NAME), MB_OK | MB_ICONERROR) };
}

pub fn starts_with_windows() -> bool {
    unsafe { RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(RUN_KEY), &HSTRING::from(APP_NAME), RRF_RT_REG_SZ, None, None, None) }.is_ok()
}

pub fn set_starts_with_windows(enabled: bool) {
    let (key, name) = (HSTRING::from(RUN_KEY), HSTRING::from(APP_NAME));
    let Ok(program) = env::current_exe() else { return };
    let value: Vec<u16> = format!("\"{}\" --autostart", program.display()).encode_utf16().chain([0]).collect();
    unsafe {
        let _ = if enabled {
            RegSetKeyValueW(HKEY_CURRENT_USER, &key, &name, REG_SZ.0, Some(value.as_ptr().cast()), (value.len() * 2) as u32)
        } else {
            RegDeleteKeyValueW(HKEY_CURRENT_USER, &key, &name)
        };
    }
}

pub struct Settings(Value);

impl Settings {
    pub fn load() -> Self {
        let saved = fs::read_to_string(data_folder().join("settings.json")).ok().and_then(|x| serde_json::from_str(&x).ok());
        Self(saved.filter(Value::is_object).unwrap_or_else(|| json!({})))
    }

    pub fn flag(&self, key: &str, fallback: bool) -> bool {
        self.0[key].as_bool().unwrap_or(fallback)
    }

    pub fn number(&self, key: &str) -> Option<f64> {
        self.0[key].as_f64()
    }

    pub fn set(&mut self, key: &str, value: Value) {
        self.0[key] = value;
    }

    pub fn save(&self) {
        let _ = fs::create_dir_all(data_folder());
        let _ = fs::write(data_folder().join("settings.json"), self.0.to_string());
    }
}
