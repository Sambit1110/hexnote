//! Plain file operations on the notes folder. No Tauri types here, so they're easy to test.

use std::fs;
use std::io::Write;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, serde::Serialize)]
pub struct FileEntry {
    pub name: String,
    pub text: String,
    pub mtime: u64,
}

/// A note file name: a plain `.md` name with no path parts, not hidden.
pub fn valid_name(name: &str) -> bool {
    name.len() > 3
        && name.len() <= 255
        && name.ends_with(".md")
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
}

pub fn mtime_ms(path: &Path) -> std::io::Result<u64> {
    let t = fs::metadata(path)?.modified()?;
    Ok(t.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0))
}

/// Every readable `.md` note in the folder, plus the names of files that aren't valid UTF-8.
pub fn list(dir: &Path) -> std::io::Result<(Vec<FileEntry>, Vec<String>)> {
    let mut files = Vec::new();
    let mut skipped = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().to_string();
        if !valid_name(&name) || !entry.file_type()?.is_file() {
            continue;
        }
        let path = entry.path();
        match fs::read(&path).map(String::from_utf8) {
            Ok(Ok(text)) => files.push(FileEntry { name, text, mtime: mtime_ms(&path)? }),
            _ => skipped.push(name),
        }
    }
    files.sort_by(|a, b| a.name.cmp(&b.name));
    skipped.sort();
    Ok((files, skipped))
}

/// Write to a hidden temp file, flush it to disk, then rename over the real file.
/// A crash at any point leaves either the old note or the new one, never half of one.
pub fn write_atomic(dir: &Path, name: &str, text: &str) -> std::io::Result<u64> {
    let tmp = dir.join(format!(".{name}.tmp"));
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(text.as_bytes())?;
        f.sync_all()?;
    }
    let dest = dir.join(name);
    fs::rename(&tmp, &dest)?;
    mtime_ms(&dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsafe_names() {
        assert!(valid_name("thesis-plan.md"));
        assert!(valid_name("Thesis plan (conflict).md"));
        for bad in ["../x.md", "a/b.md", "a\\b.md", "x.txt", ".hidden.md", "", ".md"] {
            assert!(!valid_name(bad), "{bad} should be rejected");
        }
    }

    #[test]
    fn atomic_write_leaves_no_temp_file() {
        let dir = tempfile::tempdir().unwrap();
        let t = write_atomic(dir.path(), "a.md", "hello").unwrap();
        assert!(t > 0);
        assert_eq!(std::fs::read_to_string(dir.path().join("a.md")).unwrap(), "hello");
        let names: Vec<_> = std::fs::read_dir(dir.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names.len(), 1, "only a.md should exist, found {names:?}");
    }

    #[test]
    fn list_skips_unreadable_and_non_markdown_files() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("good.md"), "# Good").unwrap();
        std::fs::write(dir.path().join("bad.md"), [0xff, 0xfe, 0x00, 0x9f]).unwrap();
        std::fs::write(dir.path().join("photo.png"), [1, 2, 3]).unwrap();
        std::fs::write(dir.path().join(".a.md.tmp"), "temp").unwrap();
        let (files, skipped) = list(dir.path()).unwrap();
        assert_eq!(files.iter().map(|f| f.name.as_str()).collect::<Vec<_>>(), vec!["good.md"]);
        assert_eq!(files[0].text, "# Good");
        assert_eq!(skipped, vec!["bad.md".to_string()]);
    }
}
