use serde_json::Value;
use sha2::{Digest, Sha256};

#[derive(Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub file: String,
    pub sha256: String,
}

fn parts(version: &str) -> Option<Vec<u64>> {
    version.split('.').map(|x| x.parse().ok()).collect()
}

pub fn newer(offered: &str, current: &str) -> bool {
    matches!((parts(offered), parts(current)), (Some(a), Some(b)) if a > b)
}

pub fn parse(text: &str) -> Option<Release> {
    let data: Value = serde_json::from_str(text).ok()?;
    let text = |key: &str| data[key].as_str().map(str::to_string);
    let release = Release { version: text("version")?, file: text("file")?, sha256: text("sha256")?.to_lowercase() };
    let plain = release.file.ends_with(".exe") && release.file.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
    (plain && parts(&release.version).is_some() && release.sha256.len() == 64).then_some(release)
}

pub fn verified(bytes: &[u8], sha256: &str) -> bool {
    Sha256::digest(bytes).iter().map(|x| format!("{x:02x}")).collect::<String>() == sha256
}

pub fn page_for(link: &str, protocol: &str) -> Option<String> {
    let rest = link.strip_prefix(protocol)?.strip_prefix("://")?;
    let path = rest.split_once('/').map_or("", |(_, path)| path).trim_end_matches('/');
    let safe = path.bytes().all(|b| b.is_ascii_alphanumeric() || b"/-_@".contains(&b));
    let known = ["invite/", "channels/", "settings/"].iter().any(|x| path.starts_with(x));
    (safe && known).then(|| format!("/{path}"))
}

pub const CURRENT_YEAR: &str = "current";

pub fn is_year(text: &str) -> bool {
    text == CURRENT_YEAR || (text.len() == 4 && text.bytes().all(|b| b.is_ascii_digit()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions_as_numbers() {
        assert!(newer("1.0.10", "1.0.9"));
        assert!(!newer("1.0.9", "1.0.9"));
        assert!(!newer("1.0.8", "1.0.9"));
        assert!(!newer("latest", "1.0.9"));
    }

    #[test]
    fn only_accepts_plain_installer_names() {
        let entry = |file: &str| format!(r#"{{"version":"1.0.1","file":"{file}","sha256":"{}"}}"#, "a".repeat(64));
        assert!(parse(&entry("Setup.exe")).is_some());
        assert!(parse(&entry("../Setup.exe")).is_none());
        assert!(parse(&entry("https://other.example/Setup.exe")).is_none());
        assert!(parse("<html>").is_none());
    }

    #[test]
    fn only_accepts_years() {
        assert!(is_year("2016"));
        assert!(is_year("current"));
        assert!(!is_year(""));
        assert!(!is_year("2016; path=/x"));
    }

    #[test]
    fn checks_the_download() {
        assert!(verified(b"abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
        assert!(!verified(b"abd", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
    }

    #[test]
    fn opens_only_known_links() {
        assert_eq!(page_for("chat://-/invite/abc", "chat").as_deref(), Some("/invite/abc"));
        assert_eq!(page_for("chat://-/channels/@me/", "chat").as_deref(), Some("/channels/@me"));
        assert_eq!(page_for("chat://-/invite/a?x=1", "chat"), None);
        assert_eq!(page_for("https://-/invite/abc", "chat"), None);
        assert_eq!(page_for("chat://-//evil.example", "chat"), None);
    }
}
