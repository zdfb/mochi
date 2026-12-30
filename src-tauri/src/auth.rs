use std::{fs, io::Read};
pub fn nonce() -> std::io::Result<String> {
    let mut bytes = [0u8; 16];
    fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
pub fn proof(key: &str, challenge: &str) -> String {
    extern "C" {
        fn CCHmac(
            algorithm: u32,
            key: *const u8,
            key_len: usize,
            data: *const u8,
            data_len: usize,
            out: *mut u8,
        );
    }
    let mut digest = [0u8; 32];
    // macOS CommonCrypto kCCHmacAlgSHA256 (2) writes exactly 32 bytes.
    unsafe {
        CCHmac(
            2,
            key.as_ptr(),
            key.len(),
            challenge.as_ptr(),
            challenge.len(),
            digest.as_mut_ptr(),
        )
    };
    digest.iter().map(|b| format!("{b:02x}")).collect()
}
