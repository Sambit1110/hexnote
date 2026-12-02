//! Copies of imported chapters, kept in a hidden `.sources` folder inside the notes folder
//! so a note's page links keep working. No Tauri types here, so they're easy to test.

use std::fs;
use std::io::Write;
use std::path::Path;

pub const DIR: &str = ".sources";
const TYPES: [&str; 5] = ["pdf", "jpg", "jpeg", "png", "webp"];

/// `<16 lowercase hex>[-<1–3 digits>].<pdf|jpg|jpeg|png|webp>`, nothing else.
pub fn valid_source_name(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else { return false };
    if !TYPES.contains(&ext) {
        return false;
    }
    let (id, part) = match stem.split_once('-') {
        Some((id, part)) => (id, Some(part)),
        None => (stem, None),
    };
    let hex = id.len() == 16 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    let part_ok = part.is_none_or(|p| (1..=3).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit()));
    hex && part_ok
}

/// Writes atomically: a hidden temp file, flushed, then renamed into place.
pub fn save(notes_dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<()> {
    let dir = notes_dir.join(DIR);
    fs::create_dir_all(&dir)?;
    let tmp = dir.join(format!(".{name}.tmp"));
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, dir.join(name))
}

pub fn read(notes_dir: &Path, name: &str) -> std::io::Result<Vec<u8>> {
    fs::read(notes_dir.join(DIR).join(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_source_names() {
        assert!(valid_source_name("3f9a0c1e5b7d2a46.pdf"));
        assert!(valid_source_name("3f9a0c1e5b7d2a46-12.jpg"));
        assert!(valid_source_name("3f9a0c1e5b7d2a46-1.webp"));
        for bad in [
            "../x.pdf",
            "3F9A0C1E5B7D2A46.pdf",
            "abc.pdf",
            "3f9a0c1e5b7d2a46.exe",
            "3f9a0c1e5b7d2a46-1234.png",
            "3f9a0c1e5b7d2a46-.png",
            "3f9a0c1e5b7d2a46",
            "3f9a0c1e5b7d2a46/../../x.pdf",
            ".3f9a0c1e5b7d2a4.pdf",
        ] {
            assert!(!valid_source_name(bad), "{bad} should be refused");
        }
    }

    #[test]
    fn saves_and_reads_back_without_showing_up_as_a_note() {
        let dir = tempfile::tempdir().unwrap();
        save(dir.path(), "3f9a0c1e5b7d2a46.pdf", b"%PDF-1.7 bytes").unwrap();
        assert_eq!(read(dir.path(), "3f9a0c1e5b7d2a46.pdf").unwrap(), b"%PDF-1.7 bytes");
        assert!(read(dir.path(), "0000000000000000.pdf").is_err());
        let (notes, skipped) = crate::notes_fs::list(dir.path()).unwrap();
        assert!(notes.is_empty() && skipped.is_empty());
    }
}
