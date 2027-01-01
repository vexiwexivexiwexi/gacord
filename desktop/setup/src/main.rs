#![windows_subsystem = "windows"]

#[cfg(windows)]
mod install;
#[cfg(windows)]
mod window;

#[cfg(windows)]
fn main() {
    install::run();
}

#[cfg(not(windows))]
fn main() {
    eprintln!("This installer only runs on Windows.");
}
