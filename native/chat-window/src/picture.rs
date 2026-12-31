//! Pictures of a web page as they arrive: unpacked away from the window, and only the newest.

use rune_jpeg::{DecodeLimits, decode_rgba8};
use serde_json::Value;
use std::sync::{Arc, Condvar, Mutex};

const HEAD: usize = 16;

pub struct Picture {
    pub seq: u32,
    pub wide: u32,
    pub tall: u32,
    pub rgba: Vec<u8>,
}

#[derive(Default)]
struct Waiting {
    bytes: Mutex<(Option<String>, bool)>,
    more: Condvar,
}

pub struct Painter(Arc<Waiting>);

impl Painter {
    pub fn new(done: impl Fn(Picture) + Send + 'static) -> Self {
        let waiting = Arc::new(Waiting::default());
        let held = waiting.clone();
        std::thread::spawn(move || {
            loop {
                let mut next = held.bytes.lock().unwrap();
                let bytes = loop {
                    match next.0.take() {
                        Some(bytes) => break bytes,
                        None if next.1 => return,
                        None => next = held.more.wait(next).unwrap(),
                    }
                };
                drop(next);
                if let Some(picture) = unpack(&bytes) {
                    done(picture)
                }
            }
        });
        Painter(waiting)
    }

    pub fn paint(&self, bytes: &str) {
        self.0.bytes.lock().unwrap().0 = Some(bytes.into());
        self.0.more.notify_one()
    }
}

impl Drop for Painter {
    fn drop(&mut self) {
        self.0.bytes.lock().unwrap().1 = true;
        self.0.more.notify_one()
    }
}

fn unpack(words: &str) -> Option<Picture> {
    let (seq, image) = open(&base64(words)?)?;
    let made = decode_rgba8(&image, DecodeLimits::default()).ok()?;
    Some(Picture { seq, wide: made.info.width, tall: made.info.height, rgba: made.pixels })
}

/// The number and the image inside one frame.
fn open(bytes: &[u8]) -> Option<(u32, Vec<u8>)> {
    let number = |at: usize| Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    // The mark, the version, a frame, and a JPEG.
    if bytes.get(..4)? != [0x62, 1, 1, 1] {
        return None;
    }
    let about = HEAD.checked_add(number(8)? as usize)?;
    serde_json::from_slice::<Value>(bytes.get(HEAD..about)?).ok()?;
    Some((number(4)?, bytes.get(about..)?.to_vec()))
}

fn base64(words: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(words.len() / 4 * 3);
    let (mut held, mut bits) = (0u32, 0);
    for byte in words.trim_end_matches('=').bytes() {
        let six = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        held = held << 6 | u32::from(six);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((held >> bits) as u8)
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Made with the engine's own encodeBrowserScreencastFrame.
    #[test]
    fn opens_what_the_engine_sends() {
        let bytes = base64("YgEBAQcAAAATAAAAAAAAAHsiZGV2aWNlV2lkdGgiOjYwMH3/2AEC").unwrap();
        assert_eq!(open(&bytes), Some((7, vec![0xff, 0xd8, 1, 2])));
        assert_eq!(open(&bytes[..20]), None);
        assert_eq!(base64("aGk="), Some(b"hi".to_vec()));
        assert_eq!(base64("a b"), None);
    }
}
