//! What is running from the install folder, and stopping the Helper the same
//! way the installed uninstaller does (install-agent-task.ps1 -Mode Stop, which
//! keeps the startup task). Builds before 219's Agent can't be asked to stop:
//! ending them ends their servers without saving, and the window says so.

use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

use windows::core::PWSTR;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};

use crate::detect;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
pub const HELPER_TASK: &str = "AnxOSAgent";

fn image_path(pid: u32) -> Option<String> {
  unsafe {
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
    let _ = CloseHandle(handle);
    ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
  }
}

/// Process ids whose program lives in `dir` (the app, its helpers, the Agent).
pub fn running_from(dir: &Path) -> Vec<u32> {
  let prefix = format!("{}\\", dir.to_string_lossy().trim_end_matches('\\')).to_ascii_lowercase();
  let me = std::process::id();
  let mut found = vec![];
  unsafe {
    let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return found };
    let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
    while more {
      let pid = entry.th32ProcessID;
      if pid != me && pid != 0 {
        if let Some(path) = image_path(pid) {
          if path.to_ascii_lowercase().starts_with(&prefix) {
            found.push(pid);
          }
        }
      }
      more = Process32NextW(snapshot, &mut entry).is_ok();
    }
    let _ = CloseHandle(snapshot);
  }
  found
}

/// "Running", "Ready", "Disabled" or None when the Helper is not set up.
pub fn helper_task_state() -> Option<String> {
  let out = Command::new("schtasks.exe")
    .args(["/Query", "/TN", HELPER_TASK, "/FO", "CSV", "/NH"])
    .creation_flags(CREATE_NO_WINDOW)
    .output()
    .ok()?;
  if !out.status.success() {
    return None;
  }
  let text = String::from_utf8_lossy(&out.stdout);
  let fields: Vec<&str> = text.lines().next()?.split("\",\"").collect();
  fields.last().map(|s| s.trim_matches(|c| c == '"' || c == '\r').to_string())
}

fn user_id() -> String {
  let domain = std::env::var("USERDOMAIN").unwrap_or_default();
  let user = std::env::var("USERNAME").unwrap_or_default();
  format!("{domain}\\{user}")
}

/// True when the running Helper can be asked to save and stop its servers: it
/// records its process while it runs (src/shared/agentStopRequest.js).
pub fn helper_saves_servers(install_dir: &Path) -> bool {
  let Some(config) = std::env::var_os("APPDATA").map(|dir| Path::new(&dir).join("AnxHub").join("config")) else { return false };
  let Ok(text) = std::fs::read_to_string(config.join("agent-process.json")) else { return false };
  let Some(pid) = recorded_pid(&text) else { return false };
  running_from(install_dir).contains(&pid)
}

fn recorded_pid(text: &str) -> Option<u32> {
  let record: serde_json::Value = serde_json::from_str(text).ok()?;
  if record["stopped"].as_bool() == Some(true) {
    return None;
  }
  record["pid"].as_u64().and_then(|pid| u32::try_from(pid).ok()).filter(|pid| *pid != 0)
}

/// What happened to the Helper and its servers, for the progress list.
#[derive(Debug, PartialEq)]
pub enum HelperStop {
  /// It stopped its servers itself: how many, and how many would not stop.
  Graceful { servers: u64, failed: u64 },
  /// It was ended, and any servers with it.
  Ended,
  /// Windows did not allow it (a declined or unanswered prompt); the engine
  /// closes what is left.
  Refused,
}

impl HelperStop {
  pub fn to_json(&self) -> serde_json::Value {
    match self {
      HelperStop::Graceful { servers, failed } => serde_json::json!({ "how": "graceful", "servers": servers, "failed": failed }),
      HelperStop::Ended => serde_json::json!({ "how": "ended" }),
      HelperStop::Refused => serde_json::json!({ "how": "refused" }),
    }
  }
}

fn parse_helper_stop(code: i32, output: &str) -> HelperStop {
  let count = |line: &str, key: &str| line.split_whitespace().find_map(|word| word.strip_prefix(key)).and_then(|n| n.parse().ok()).unwrap_or(0);
  if let Some(line) = output.lines().map(str::trim).find(|line| line.starts_with("anx-helper-stop: graceful")) {
    return HelperStop::Graceful { servers: count(line, "servers="), failed: count(line, "failed=") };
  }
  if code == 0 {
    HelperStop::Ended
  } else {
    HelperStop::Refused
  }
}

/// Stops the Helper before the engine replaces its files. Returns what
/// happened and a log line.
pub fn stop_helper(install_dir: &Path) -> Result<(HelperStop, String), String> {
  let script = install_dir.join("resources").join("install-agent-task.ps1");
  if !script.exists() {
    return Ok((HelperStop::Refused, "helper stop: no Helper script in this install".into()));
  }
  let exe = install_dir.join(detect::APP_EXE);
  let out = Command::new("powershell.exe")
    .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
    .arg(&script)
    .arg("-ExecutablePath")
    .arg(&exe)
    .args(["-Mode", "Stop", "-UserId"])
    .arg(user_id())
    .creation_flags(CREATE_NO_WINDOW)
    .output()
    .map_err(|e| format!("The Helper could not be asked to stop ({e})."))?;
  let code = out.status.code().unwrap_or(-1);
  let stop = parse_helper_stop(code, &String::from_utf8_lossy(&out.stdout));
  // After a refusal the engine closes what is left; the Helper's task stays
  // registered either way.
  let line = format!("helper stop: install-agent-task.ps1 -Mode Stop exit {code}, {stop:?}");
  Ok((stop, line))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn helper_stop_outcome_is_read_from_the_script() {
    assert_eq!(parse_helper_stop(0, "anx-helper-stop: graceful servers=2 failed=1\r\n"), HelperStop::Graceful { servers: 2, failed: 1 });
    // An installed build from before the request existed prints nothing.
    assert_eq!(parse_helper_stop(0, ""), HelperStop::Ended);
    assert_eq!(parse_helper_stop(0, "anx-helper-stop: none\r\n"), HelperStop::Ended);
    assert_eq!(parse_helper_stop(1223, "anx-helper-stop: failed\r\n"), HelperStop::Refused);
  }

  #[test]
  fn only_a_running_helper_record_counts() {
    assert_eq!(recorded_pid(r#"{"pid":4242,"stopped":false}"#), Some(4242));
    assert_eq!(recorded_pid(r#"{"pid":4242,"stopped":true}"#), None);
    assert_eq!(recorded_pid("not json"), None);
  }
}
