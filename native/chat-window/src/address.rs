//! What someone types where an address goes: an address, a file of this computer's server, or words to look up.

const SEARCH: &str = "https://www.google.com/search?q=";

pub fn address(typed: &str) -> Option<String> {
    let typed = typed.trim();
    if typed.is_empty() {
        return None;
    }
    let schemes = ["http://", "https://", "file://", "about:"];
    if schemes.iter().any(|scheme| typed.get(..scheme.len()).is_some_and(|start| start.eq_ignore_ascii_case(scheme))) {
        return Some(typed.into());
    }
    let host = typed.split(['/', '?', '#']).next().unwrap_or_default();
    let (name, port) = match host.rsplit_once(':') {
        Some((name, port)) => (name, Some(port)),
        None => (host, None),
    };
    let numbered = port.is_some_and(|port| port.parse::<u16>().is_ok());
    let spaced = typed.contains(char::is_whitespace);
    let near = name == "localhost" || name.ends_with(".localhost") || name.parse::<std::net::IpAddr>().is_ok();
    let port_alone = port.is_none() && host.len() <= 5 && host.parse::<u16>().is_ok_and(|port| port >= 80);
    if port_alone && !spaced {
        return Some(format!("http://localhost:{typed}"));
    }
    if !spaced && (near || host.starts_with('[')) {
        return Some(format!("http://{typed}"));
    }
    let dotted = name.contains('.') && !name.starts_with('.') && !name.ends_with('.');
    if !spaced && (port.is_none() && dotted || numbered && !name.is_empty()) {
        return Some(format!("{}://{typed}", if dotted { "https" } else { "http" }));
    }
    let mut whole = SEARCH.to_string();
    for byte in typed.bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => whole.push(byte as char),
            _ => whole.push_str(&format!("%{byte:02X}")),
        }
    }
    Some(whole)
}

/// An address as people read it.
pub fn short(url: &str) -> &str {
    if url == "about:blank" {
        return "";
    }
    let bare = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")).unwrap_or(url);
    match bare.strip_suffix('/') {
        Some(host) if !host.contains('/') => host,
        _ => bare,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_go_where_they_say() {
        let goes = |typed: &str| address(typed).unwrap_or_default();
        assert_eq!(goes("localhost:3000/a?b"), "http://localhost:3000/a?b");
        assert_eq!(goes("3000"), "http://localhost:3000");
        assert_eq!(goes("3000/shop"), "http://localhost:3000/shop");
        assert_eq!(goes("127.0.0.1:5173"), "http://127.0.0.1:5173");
        assert_eq!(goes("ceruden.com/docs"), "https://ceruden.com/docs");
        assert_eq!(goes("HTTP://x.y"), "HTTP://x.y");
        assert_eq!(goes("javascript:alert(1)"), "https://www.google.com/search?q=javascript%3Aalert%281%29");
        assert_eq!(goes("what is 2.5"), "https://www.google.com/search?q=what%20is%202.5");
        assert_eq!(address("  "), None);
    }
}
