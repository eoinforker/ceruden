//! On Linux the download brings two small keyboard libraries many systems lack, in `lib` beside the program. On Windows
//! the program carries its icon and name.

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=CERUDEN_WINDOW_NAME");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("linux") {
        println!("cargo:rustc-link-arg-bins=-Wl,-rpath,$ORIGIN/lib,--disable-new-dtags");
    }
    #[cfg(windows)]
    let name = std::env::var("CERUDEN_WINDOW_NAME").unwrap_or_else(|_| "Ceruden Chats".into());
    #[cfg(windows)]
    winresource::WindowsResource::new()
        .set_icon("../../resources/build/icon.ico")
        .set("ProductName", &name)
        .set("FileDescription", &name)
        .compile()
        .expect("the program's icon");
}
