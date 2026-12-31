//! Changes to a chat. Each carries an operation id, so sending it again cannot do it twice.

use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |since| since.as_millis() as f64)
}

fn random() -> [u8; 16] {
    use std::hash::{BuildHasher, Hasher};
    let mut bytes = [0; 16];
    for half in bytes.chunks_mut(8) {
        let seed = std::collections::hash_map::RandomState::new().build_hasher().finish();
        half.copy_from_slice(&seed.to_ne_bytes());
    }
    bytes
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn uuid() -> String {
    let mut bytes = random();
    bytes[6] = bytes[6] & 0x0f | 0x40;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    let all = hex(&bytes);
    format!("{}-{}-{}-{}-{}", &all[..8], &all[8..12], &all[12..16], &all[16..20], &all[20..])
}

/// `fields` holds no nulls: the engine hashes a missing field and a null one differently.
pub fn fingerprint(method: &str, session: &str, fields: &Value) -> String {
    let whole = json!({ "method": method, "sessionId": session, "fields": fields });
    hex(&Sha256::digest(whole.to_string()))
}

/// The parameters for `method`, signed as `signed_as` (approvals and answers sign another name).
pub fn change(signed_as: &str, session: &str, fence: Option<u64>, fields: Value) -> Value {
    let envelope = json!({
        "sessionId": session,
        "clientOperationId": format!("{:013}-{}", now() as u64, hex(&random())),
        "expectedRuntimeFence": fence,
        "payloadFingerprint": fingerprint(signed_as, session, &fields),
    });
    let mut params = fields;
    params["envelope"] = envelope;
    params
}

#[cfg(test)]
mod tests {
    use super::*;

    // Expected value from the engine's own computeAgentSessionPayloadFingerprint.
    #[test]
    fn signs_as_the_engine_does() {
        let fields = json!({ "delivery": "queue-if-active", "body": crate::attached::Message::from("Café \"two\"\n\tlines \u{1}\u{2028}😀".to_string()).body() });
        assert_eq!(
            fingerprint("agentSession.send", "s-1", &fields),
            "abfc8bac8985043936f249011d43c65d16d11ec326a90a64a5bf3ad177f5ac91"
        );
    }
}
