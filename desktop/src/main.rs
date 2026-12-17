#![windows_subsystem = "windows"]
use std::{
    env,
    ffi::c_void,
    fs,
    io::{BufRead, BufReader},
    os::windows::{ffi::OsStringExt, process::CommandExt},
    path::PathBuf,
    process::{Child, Command, Stdio},
    time::{Duration, Instant},
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows},
    window::WindowBuilder,
};
use wry::{WebContext, WebViewBuilder, WebViewBuilderExtWindows};

#[repr(C)]
struct OpenFileNameW {
    l_struct_size: u32,
    hwnd_owner: isize,
    h_instance: isize,
    lpstr_filter: *const u16,
    lpstr_custom_filter: *mut u16,
    n_max_cust_filter: u32,
    n_filter_index: u32,
    lpstr_file: *mut u16,
    n_max_file: u32,
    lpstr_file_title: *mut u16,
    n_max_file_title: u32,
    lpstr_initial_dir: *const u16,
    lpstr_title: *const u16,
    flags: u32,
    n_file_offset: u16,
    n_file_extension: u16,
    lpstr_def_ext: *const u16,
    l_cust_data: isize,
    lpfn_hook: isize,
    lp_template_name: *const u16,
    pv_reserved: *mut c_void,
    dw_reserved: u32,
    flags_ex: u32,
}

#[link(name = "comdlg32")]
extern "system" {
    fn GetSaveFileNameW(lpofn: *mut OpenFileNameW) -> i32;
}

fn save_png_dialog(hwnd: isize, suggested: &PathBuf) -> Option<PathBuf> {
    let mut file_buf = [0u16; 1024];
    let default_name = suggested
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("skin.png");
    for (dst, src) in file_buf.iter_mut().zip(default_name.encode_utf16()) {
        *dst = src;
    }
    let filter: Vec<u16> = "PNG Dosyası (*.png)\0*.png\0\0".encode_utf16().collect();
    let title: Vec<u16> = "Skin PNG Kaydet\0".encode_utf16().collect();
    let def_ext: Vec<u16> = "png\0".encode_utf16().collect();
    let mut ofn = OpenFileNameW {
        l_struct_size: std::mem::size_of::<OpenFileNameW>() as u32,
        hwnd_owner: hwnd,
        h_instance: 0,
        lpstr_filter: filter.as_ptr(),
        lpstr_custom_filter: std::ptr::null_mut(),
        n_max_cust_filter: 0,
        n_filter_index: 1,
        lpstr_file: file_buf.as_mut_ptr(),
        n_max_file: file_buf.len() as u32,
        lpstr_file_title: std::ptr::null_mut(),
        n_max_file_title: 0,
        lpstr_initial_dir: std::ptr::null(),
        lpstr_title: title.as_ptr(),
        flags: 0x0000_0002 | 0x0000_0008 | 0x0000_0800 | 0x0008_0000,
        n_file_offset: 0,
        n_file_extension: 0,
        lpstr_def_ext: def_ext.as_ptr(),
        l_cust_data: 0,
        lpfn_hook: 0,
        lp_template_name: std::ptr::null(),
        pv_reserved: std::ptr::null_mut(),
        dw_reserved: 0,
        flags_ex: 0,
    };
    let ok = unsafe { GetSaveFileNameW(&mut ofn) };
    if ok == 0 {
        return None;
    }
    let len = file_buf
        .iter()
        .position(|&c| c == 0)
        .unwrap_or(file_buf.len());
    Some(PathBuf::from(std::ffi::OsString::from_wide(
        &file_buf[..len],
    )))
}

struct Service(Child);
impl Drop for Service {
    fn drop(&mut self) {
        let _ = self.0.stdin.take();
        for _ in 0..200 {
            if let Ok(Some(_)) = self.0.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

enum UserAction {
    Quit,
    Show,
    Pin(bool),
    Mini(bool),
    Drag,
    Minimize,
    ToggleMaximize,
    OpenUrl(String),
    DownloadDone(Option<PathBuf>, bool),
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateEventW(
        attributes: *const c_void,
        manual: i32,
        initial: i32,
        name: *const u16,
    ) -> isize;
    fn SetEvent(handle: isize) -> i32;
    fn WaitForSingleObject(handle: isize, ms: u32) -> u32;
    fn GetLastError() -> u32;
}
fn start_server(
    root: &std::path::Path,
    data: &std::path::Path,
    requested: u16,
) -> Result<(Service, u16), Box<dyn std::error::Error>> {
    let log = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(data.join("desktop.log"))?;
    let mut service = Service(
        Command::new(root.join("node.exe"))
            .arg(root.join("src/web.mjs"))
            .current_dir(root)
            .env("SKIN_PORT", requested.to_string())
            .env("SKIN_DESKTOP", "1")
            .env("SKIN_STUDIO_DATA", &data)
            .creation_flags(0x08000000)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(log)
            .spawn()?,
    );
    let stdout = service.0.stdout.take().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = BufReader::new(stdout).read_line(&mut line);
        let _ = tx.send(line);
    });
    let line = rx
        .recv_timeout(Duration::from_secs(25))
        .map_err(|_| "Yerel sunucu 25 saniyede yanıt vermedi.")?;
    let port = line
        .trim()
        .strip_prefix("Skin Studio http://127.0.0.1:")
        .ok_or(format!(
            "Sunucu açılamadı. Kayıt dosyası: {}",
            data.join("desktop.log").display()
        ))?
        .parse::<u16>()?;

    Ok((service, port))
}
fn launch(smoke: bool) -> Result<(), Box<dyn std::error::Error>> {
    let exe = env::current_exe()?;
    let root = exe.parent().ok_or("Uygulama klasörü yok")?;
    let root = root.to_path_buf();
    let data = env::var_os("SKIN_STUDIO_DATA")
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(env::var_os("USERPROFILE").unwrap_or_default())
                .join("AppData/Local/Skin Studio/studio-data")
        });
    fs::create_dir_all(&data)?;
    let data = std::path::absolute(data)?;
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    use std::hash::{Hash, Hasher};
    data.canonicalize()?
        .to_string_lossy()
        .to_lowercase()
        .hash(&mut hash);
    let event_name: Vec<u16> = format!("Local\\SkinStudio-{}-{}\0", hash.finish(), smoke)
        .encode_utf16()
        .collect();
    let event = unsafe { CreateEventW(std::ptr::null(), 0, 0, event_name.as_ptr()) };
    if event == 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    if unsafe { GetLastError() } == 183 {
        unsafe { SetEvent(event) };
        return Ok(());
    }
    let (service, port) = start_server(&root, &data, 0)?;
    let prefs = data.join("window.txt");
    let saved = fs::read_to_string(&prefs).unwrap_or_default();
    let sizes: Vec<_> = saved
        .split_whitespace()
        .filter_map(|s| s.parse::<u32>().ok())
        .collect();
    let mut size = match sizes.as_slice() {
        [w, h, ..] if (360..=7680).contains(w) && (480..=4320).contains(h) => (*w, *h),
        _ => (1240, 820),
    };
    let mut pinned = sizes.get(3) == Some(&1);
    let mut pinned_before_mini = pinned;
    let mut mini = false;
    let url = format!("http://127.0.0.1:{port}/");
    let events = EventLoopBuilder::<UserAction>::with_user_event().build();
    let window = WindowBuilder::new()
        .with_title("Skin Studio")
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_visible(false)
        .with_inner_size(LogicalSize::new(size.0, size.1))
        .with_maximized(sizes.get(2) == Some(&1))
        .with_always_on_top(pinned)
        .with_min_inner_size(LogicalSize::new(360, 480))
        .build(&events)?;
    let hwnd = window.hwnd();
    let mut context = WebContext::new(Some(data.join("webview")));
    let proxy = events.create_proxy();
    let dl_proxy = events.create_proxy();
    let base_script = "window.__SKIN_DESKTOP__=true;document.addEventListener('contextmenu',e=>e.preventDefault());document.addEventListener('dragstart',e=>e.preventDefault());";
    let base_script = format!("{base_script}window.__SKIN_PINNED__={pinned};");
    let init_script = if smoke {
        format!("{base_script}const ready=setInterval(()=>{{if(document.querySelector('.stack .row') && document.querySelector('.viewport')?.width>0){{clearInterval(ready);window.ipc.postMessage('ready')}}}},100);")
    } else {
        base_script.to_string()
    };
    let builder = WebViewBuilder::new_with_web_context(&mut context)
        .with_url(&url)
        .with_background_color((17, 17, 24, 255))
        .with_navigation_handler(move |next| next.starts_with(&url))
        .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
        .with_devtools(false)
        .with_hotkeys_zoom(false)
        .with_back_forward_navigation_gestures(false)
        .with_default_context_menus(false)
        .with_browser_accelerator_keys(false)
        .with_initialization_script(&init_script)
        .with_download_started_handler(move |_uri, path| {
            if let Some(chosen) = save_png_dialog(hwnd, path) {
                *path = chosen;
                true
            } else {
                false
            }
        })
        .with_download_completed_handler(move |_uri, path, success| {
            let _ = dl_proxy.send_event(UserAction::DownloadDone(path, success));
        })
        .with_ipc_handler(move |req| match req.body().as_str() {
            "ready" if smoke => {
                let _ = proxy.send_event(UserAction::Quit);
            }
            "win:show" if !smoke => {
                let _ = proxy.send_event(UserAction::Show);
            }
            "pin:on" => {
                let _ = proxy.send_event(UserAction::Pin(true));
            }
            "pin:off" => {
                let _ = proxy.send_event(UserAction::Pin(false));
            }
            "mini:on" => {
                let _ = proxy.send_event(UserAction::Mini(true));
            }
            "mini:off" => {
                let _ = proxy.send_event(UserAction::Mini(false));
            }
            "win:drag" => {
                let _ = proxy.send_event(UserAction::Drag);
            }
            "win:minimize" => {
                let _ = proxy.send_event(UserAction::Minimize);
            }
            "win:maximize" => {
                let _ = proxy.send_event(UserAction::ToggleMaximize);
            }
            "win:close" => {
                let _ = proxy.send_event(UserAction::Quit);
            }
            other if other.starts_with("open:https://") => {
                let target = &other["open:".len()..];
                if target == "https://github.com/ysft1rt-art/Skin-Studio/releases/latest"
                    || target.starts_with("https://mineskin.org/")
                    || target.starts_with("https://minesk.in/")
                {
                    let _ = proxy.send_event(UserAction::OpenUrl(target.to_string()));
                }
            }
            _ => (),
        });
    let webview = builder.build(&window)?;
    let deadline = Instant::now() + Duration::from_secs(20);
    let show_deadline = Instant::now() + Duration::from_millis(1800);
    let hidden_test = env::var_os("SKIN_STUDIO_PROFILE").is_some()
        && env::args().any(|a| a == "--background-test");
    if hidden_test {
        let quit = events.create_proxy();
        std::thread::spawn(move || {
            let mut line = String::new();
            let _ = std::io::stdin().read_line(&mut line);
            let _ = quit.send_event(UserAction::Quit);
        });
    }
    let mut shown = smoke || hidden_test;
    let mut service = Some(service);
    let mut next_check = Instant::now();
    let mut retries = 0;
    let signal = event;
    events.run(move |event, _, flow| {
        let _keep_alive = (&webview, &context);
        *flow = if smoke {
            ControlFlow::WaitUntil(deadline)
        } else if !shown {
            ControlFlow::WaitUntil(show_deadline)
        } else {
            ControlFlow::WaitUntil(next_check)
        };
        if !smoke && Instant::now() >= next_check {
            next_check = Instant::now() + Duration::from_millis(500);
            if !hidden_test && unsafe { WaitForSingleObject(signal, 0) } == 0 {
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
            }
            let down = service.as_mut().is_none_or(|s| !matches!(s.0.try_wait(), Ok(None)));
            if down && retries < 3 {
                drop(service.take());
                retries += 1;
                match start_server(&root, &data, port) {
                    Ok((child, _)) => {
                        retries = 0;
                        service = Some(child);
                        let _ = webview.evaluate_script("location.reload()");
                    }
                    Err(e) => {
                        use std::io::Write;
                        if let Ok(mut log) = fs::OpenOptions::new().append(true).open(data.join("desktop.log")) {
                            let _ = writeln!(log, "{e}");
                        }
                        next_check = Instant::now() + Duration::from_secs(2);
                    }
                }
            } else if down && retries == 3 {
                let _ = webview.evaluate_script("document.body.textContent='Yerel sunucuya bağlanılamadı. Skin Studio’yu yeniden açın. Ayrıntılar studio-data/desktop.log dosyasında.'");
                retries += 1;
            }
            if shown {
                *flow = ControlFlow::WaitUntil(next_check);
            }
        }
        if !shown && Instant::now() >= show_deadline {
            shown = true;
            window.set_visible(true);
            window.set_focus();
        }
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            }
            | Event::UserEvent(UserAction::Quit) => {
                if !smoke {
                    let saved_pin = if mini { pinned_before_mini } else { pinned };
                    let state = format!("{} {} {} {}", size.0, size.1, window.is_maximized() as u8, saved_pin as u8);
                    let _ = fs::write(&prefs, state);
                }
                drop(service.take());
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserAction::Show) => {
                if !shown {
                    shown = true;
                    window.set_visible(true);
                    window.set_focus();
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(_),
                ..
            } => {
                let maxed = window.is_maximized();
                if !maxed && !mini {
                    let s = window.inner_size().to_logical::<u32>(window.scale_factor());
                    if s.width >= 360 && s.height >= 480 {
                        size = (s.width, s.height);
                    }
                }
                let _ = webview.evaluate_script(&format!(
                    "window.__setMaximized && window.__setMaximized({maxed});"
                ));
            }
            Event::UserEvent(UserAction::Drag) => {
                let _ = window.drag_window();
            }
            Event::UserEvent(UserAction::Minimize) => {
                window.set_minimized(true);
            }
            Event::UserEvent(UserAction::ToggleMaximize) => {
                let next = !window.is_maximized();
                window.set_maximized(next);
                let _ = webview.evaluate_script(&format!(
                    "window.__setMaximized && window.__setMaximized({next});"
                ));
            }
            Event::UserEvent(UserAction::Pin(on)) => {
                pinned = on;
                window.set_always_on_top(on);
            }
            Event::UserEvent(UserAction::Mini(on)) => {
                if on {
                    pinned_before_mini = pinned;
                    pinned = true;
                } else {
                    pinned = pinned_before_mini;
                }
                mini = on;
                if on && window.is_maximized() {
                    window.set_maximized(false);
                }
                window.set_always_on_top(pinned);
                window.set_inner_size(if on {
                    LogicalSize::new(420, 560)
                } else {
                    LogicalSize::new(size.0, size.1)
                });
            }
            Event::UserEvent(UserAction::OpenUrl(target)) => {
                let _ = Command::new("explorer.exe")
                    .arg(&target)
                    .creation_flags(0x08000000)
                    .spawn();
            }
            Event::UserEvent(UserAction::DownloadDone(path, success)) => {
                let label = path
                    .as_ref()
                    .and_then(|p| p.file_name())
                    .and_then(|s| s.to_str())
                    .unwrap_or("skin.png")
                    .replace('\\', "\\\\")
                    .replace('\'', "\\'");
                let _ = webview.evaluate_script(&format!(
                    "window.__onDownloadDone && window.__onDownloadDone({success}, '{label}');"
                ));
            }
            _ if smoke && Instant::now() >= deadline => {
                drop(service.take());
                std::process::exit(2)
            }
            _ => (),
        }
    })
}

fn main() {
    let smoke = env::args().any(|a| a == "--smoke-test");
    if let Err(error) = launch(smoke) {
        if !smoke {
            #[link(name = "user32")]
            extern "system" {
                fn MessageBoxW(
                    hwnd: isize,
                    text: *const u16,
                    caption: *const u16,
                    kind: u32,
                ) -> i32;
            }
            let text: Vec<_> = format!("Skin Studio açılamadı.\n{error}\0")
                .encode_utf16()
                .collect();
            let caption: Vec<_> = "Skin Studio\0".encode_utf16().collect();
            unsafe {
                MessageBoxW(0, text.as_ptr(), caption.as_ptr(), 16);
            }
        }
        std::process::exit(1)
    }
}
