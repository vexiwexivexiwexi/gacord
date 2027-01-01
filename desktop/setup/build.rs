use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=../app.json");
    println!("cargo:rerun-if-env-changed=APP_VERSION");
    println!("cargo:rerun-if-env-changed=ICON_FOLDER");
    let version = env::var("APP_VERSION").unwrap_or_else(|_| env::var("CARGO_PKG_VERSION").unwrap());
    println!("cargo:rustc-env=APP_VERSION={version}");
    let numbers = version.split('.').fold(0u64, |total, part| (total << 16) | part.parse::<u64>().expect("the version must look like 1.2.3")) << 16;
    let icons = env::var("ICON_FOLDER").unwrap_or_else(|_| format!("{}/../icons", env::var("CARGO_MANIFEST_DIR").unwrap()));
    println!("cargo:rustc-env=ICON_FOLDER={icons}");
    let icon = format!("{icons}/app.ico");
    println!("cargo:rerun-if-changed={icon}");
    println!("cargo:rerun-if-env-changed=PAYLOAD_FOLDER");
    let app: serde_json::Value = serde_json::from_str(&fs::read_to_string("../app.json").expect("app.json")).expect("app.json must be valid JSON");
    for key in ["name", "protocol", "publisher", "url"] {
        println!("cargo:rustc-env=APP_{}={}", key.to_uppercase(), app[key].as_str().unwrap_or_else(|| panic!("app.json needs \"{key}\"")));
    }
    let output = PathBuf::from(env::var("OUT_DIR").unwrap());
    for file in ["app.exe", "WebView2Loader.dll"] {
        let target = output.join(file);
        match env::var("PAYLOAD_FOLDER") {
            Ok(folder) => {
                let source = PathBuf::from(folder).join(file);
                println!("cargo:rerun-if-changed={}", source.display());
                fs::copy(&source, target).unwrap_or_else(|error| panic!("{}: {error}", source.display()));
            }
            Err(_) => fs::write(target, []).unwrap(),
        }
    }
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let name = app["name"].as_str().unwrap();
        let mut resource = winresource::WindowsResource::new();
        resource.set_icon(&icon).set("ProductName", name).set("FileDescription", &format!("{name} Setup")).set("CompanyName", app["publisher"].as_str().unwrap());
        resource.set_manifest(
            r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo></assembly>"#,
        );
        resource.set("FileVersion", &version).set("ProductVersion", &version);
        resource.set_version_info(winresource::VersionInfo::FILEVERSION, numbers).set_version_info(winresource::VersionInfo::PRODUCTVERSION, numbers);
        resource.compile().expect("windows resources");
    }
}
