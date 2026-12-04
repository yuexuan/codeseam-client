#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args
        .get(1)
        .is_some_and(|a| a == "--codeseam-network-helper")
    {
        std::process::exit(if args.len() == 3 {
            codeseam_lib::network_helper(&args[2])
        } else {
            1
        });
    }
    if args.get(1).is_some_and(|a| a == "--guest-claude-cleanup") {
        let Some([output, action, ids @ ..]) = args.get(2..) else {
            std::process::exit(1);
        };
        let result = codeseam_lib::claude_cleanup_report(action, ids.to_vec());
        let success = result.is_ok();
        let written = std::fs::write(output, result.unwrap_or_else(|error| error));
        std::process::exit(if success && written.is_ok() { 0 } else { 1 });
    }
    if args.get(1).is_some_and(|a| a == "--codeseam-uninstall") {
        match codeseam_lib::uninstall() {
            Ok(()) => std::process::exit(0),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1)
            }
        }
    }
    codeseam_lib::run();
}
